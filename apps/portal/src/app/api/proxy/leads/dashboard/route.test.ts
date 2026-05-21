import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';
import { getDashboardKpisDb } from '@/lib/leads/store-db';

const mockState = vi.hoisted(() => ({
  context: {
    companyId: '11111111-1111-4111-8111-111111111111',
    userId: '33333333-3333-4333-8333-333333333333',
    moduleSource: 'leads',
  },
}));

vi.mock('@/lib/leads/context', () => ({
  getLeadsRequestContext: vi.fn(async () => mockState.context),
}));

vi.mock('@/lib/leads/store-db', () => ({
  getDashboardKpisDb: vi.fn(async () => ({
    leads_captados_hoje: 1,
    leads_semana: 2,
    taxa_validacao: 50,
    emails_enviados_hoje: 1,
    bounce_rate: 10,
    sqls_entregues: 1,
    score_medio: 75,
    total_leads: 2,
    leads_por_etapa: [{ etapa: 'cadencia', count: 1 }],
    leads_por_fonte: [{ fonte: 'site', count: 1 }],
    leads_por_icp: [{ icp: 'SaaS B2B', count: 1 }],
    saude_dominios: [],
    ultimos_sqls: [],
  })),
}));

describe('Leads dashboard route', () => {
  beforeEach(() => {
    vi.mocked(getDashboardKpisDb).mockClear();
  });

  it('serves dashboard KPIs from the persisted Leads store', async () => {
    const response = await GET(new Request('http://localhost/api/proxy/leads/dashboard'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(getDashboardKpisDb).toHaveBeenCalledWith(mockState.context);
    expect(body.kpis).toMatchObject({
      total_leads: 2,
      leads_por_etapa: [{ etapa: 'cadencia', count: 1 }],
    });
  });

  it('does not import the legacy in-memory Leads store', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/app/api/proxy/leads/dashboard/route.ts'), 'utf8');

    expect(source).not.toContain("@/lib/leads/store'");
    expect(source).toContain("@/lib/leads/store-db'");
  });
});
