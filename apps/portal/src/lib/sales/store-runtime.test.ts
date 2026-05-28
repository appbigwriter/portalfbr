import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildSalesMediaKitPdfBuffer, buildSalesMediaKitSections, buildSalesMediaKitStoragePath } from './store';

describe('Sales production store runtime guards', () => {
  it('replaces permissive Sales RLS policies with company-scoped isolation', () => {
    const migration = readFileSync(
      join(process.cwd(), '../../supabase/migrations/20260527000003_sales_design_creative_approvals.sql'),
      'utf8',
    ).replace(/\s+/g, ' ').toLowerCase();

    [
      'sales_partners',
      'sales_partner_events',
      'sales_espacos',
      'sales_rate_cards',
      'sales_receitas',
      'sales_anomalies',
      'sales_media_kits',
      'sales_finance_delivery_attempts',
      'sales_design_creative_approvals',
    ].forEach((table) => {
      expect(migration).toContain(`drop policy if exists "${table}_allow_all" on public.${table}`);
      expect(migration).toContain(`create policy "${table}_company_isolation" on public.${table}`);
    });

    expect(migration).toContain('create or replace function public.sales_current_company_id()');
    expect(migration).toContain('auth.jwt()');
    expect(migration).toContain('company_id = public.sales_current_company_id()');
    expect(migration).not.toContain('using (true) with check (true)');
  });

  it('does not use random values for fallback company identifiers', () => {
    const source = readFileSync(join(process.cwd(), 'src/lib/sales/store.ts'), 'utf8');

    expect(source).not.toContain('Math.random');
    expect(source).toContain('empresa-alpha-${dummyId.slice(0, 8)}');
  });

  it('keeps fixture-array duplicate checks behind the test fixture gate', () => {
    const source = readFileSync(join(process.cwd(), 'src/lib/sales/store.ts'), 'utf8');
    const ingestDealClosed = source.slice(
      source.indexOf('export async function ingestDealClosed'),
      source.indexOf('export async function createPartner'),
    );

    expect(ingestDealClosed.indexOf('const existingFixture = testPartners.find'))
      .toBeGreaterThan(ingestDealClosed.indexOf('if (useFixtureStore()) {'));
    expect(ingestDealClosed).toMatch(/if \(useFixtureStore\(\)\) \{\s+const existingFixture = testPartners\.find/s);
  });

  it('builds media kit artifacts from the PRD Supabase storage path instead of example domains', async () => {
    const source = readFileSync(join(process.cwd(), 'src/lib/sales/store.ts'), 'utf8');
    const companyId = '11111111-1111-4111-8111-111111111111';
    const mediaKitId = '22222222-2222-4222-8222-222222222222';
    const pdf = await buildSalesMediaKitPdfBuffer({
      kitId: mediaKitId,
      produtoId: '33333333-3333-4333-8333-333333333333',
      periodoInicio: '2026-05-01',
      periodoFim: '2026-06-15',
    });

    expect(source).not.toContain('storage.example.com');
    expect(source).not.toContain('share.example.com');
    expect(source).toContain("from(SALES_MEDIA_KITS_BUCKET)");
    expect(source).toContain('createSignedUrl');
    expect(buildSalesMediaKitStoragePath(companyId, mediaKitId)).toBe(`${companyId}/${mediaKitId}.pdf`);
    expect(pdf.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });

  it('assembles PRD media kit sections from inventory and active rate cards', () => {
    const sections = buildSalesMediaKitSections({
      kitId: '22222222-2222-4222-8222-222222222222',
      produtoId: '33333333-3333-4333-8333-333333333333',
      periodoInicio: '2026-05-01',
      periodoFim: '2026-06-15',
      formatos: ['pdf', 'rate-card'],
      inventario: [
        {
          id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeee101',
          company_id: '11111111-1111-4111-8111-111111111111',
          produto_id: '33333333-3333-4333-8333-333333333333',
          nome: 'Banner Leaderboard',
          tipo: 'banner',
          posicao: 'topo',
          dimensao_largura: 728,
          dimensao_altura: 90,
          cpm_base: 15,
          ocupacao: 72,
          demanda: 'alta',
          ativo: true,
        },
      ],
      rateCards: [
        {
          id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeee201',
          company_id: '11111111-1111-4111-8111-111111111111',
          espaco_id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeee101',
          nome: 'Rate Card Premium',
          cpm: 22,
          modelo: 'cpm',
          ativo: true,
        },
      ],
    });

    expect(sections.map((section) => section.title)).toEqual([
      'Resumo comercial',
      'Inventario publicitario',
      'Rate cards ativos',
      'Indicadores para proposta',
    ]);
    expect(sections[1]?.lines.join('\n')).toContain('Banner Leaderboard | banner | topo | 728x90 | CPM base R$ 15.00 | ocupacao 72.0% | demanda alta');
    expect(sections[2]?.lines.join('\n')).toContain('Rate Card Premium | CPM | R$ 22.00 | validade aberta');
    expect(sections[3]?.lines).toEqual([
      'Espacos ativos: 1',
      'Ocupacao media: 72.0%',
      'CPM medio ativo: R$ 22.00',
    ]);
  });
});
