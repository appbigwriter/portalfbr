import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildSalesMediaKitPdfBuffer, buildSalesMediaKitSections, buildSalesMediaKitStoragePath } from './store';

describe('Sales production store runtime guards', () => {
  it('does not use random values for fallback company identifiers', () => {
    const source = readFileSync(join(process.cwd(), 'src/lib/sales/store.ts'), 'utf8');

    expect(source).not.toContain('Math.random');
    expect(source).toContain('empresa-alpha-${dummyId.slice(0, 8)}');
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
