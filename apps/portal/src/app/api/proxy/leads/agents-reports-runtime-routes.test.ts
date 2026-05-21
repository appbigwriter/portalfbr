import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as agentsRoute from './agents/route';
import * as reportsRoute from './reports/route';
import {
  listAgentsDb,
  listAgentLogsDb,
  listReportsDb,
  toggleAgentPauseDb,
} from '@/lib/leads/store-db';

const mockState = vi.hoisted(() => ({
  context: {
    companyId: '11111111-1111-4111-8111-111111111111',
    userId: '33333333-3333-4333-8333-333333333333',
    moduleSource: 'leads',
  },
}));

vi.mock('@fbr/auth', () => ({
  getSession: vi.fn(async () => ({ role: 'admin', empresaId: mockState.context.companyId, userId: mockState.context.userId })),
}));

vi.mock('@/lib/leads/context', () => ({
  getLeadsRequestContext: vi.fn(async () => mockState.context),
}));

vi.mock('@/lib/leads/store-db', () => ({
  listAgentsDb: vi.fn(async () => [
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      company_id: mockState.context.companyId,
      nome: 'Scorer',
      time_numero: 2,
      time_nome: 'Qualificacao',
      role: 'Calcula score e ICP',
      status: 'online',
      paused: false,
    },
  ]),
  listAgentLogsDb: vi.fn(async () => [
    {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      agent_nome: 'Scorer',
      tipo: 'agent_complete',
      mensagem: 'Score persistido recalculado.',
      timestamp: '2026-05-20T10:00:00.000Z',
    },
  ]),
  listReportsDb: vi.fn(async () => [
    {
      company_id: mockState.context.companyId,
      periodo: 'operacional_atual',
      tipo: 'custom',
      leads_captados: 2,
      leads_qualificados: 1,
      sqls_entregues: 1,
      taxa_resposta: 0,
      bounce_rate: 0,
      score_medio: 78,
      icp_perfomance: [],
      sugestoes: ['Auditar handoffs entregues no Click.'],
      gerado_por: 'time6_inteligencia',
    },
  ]),
  toggleAgentPauseDb: vi.fn(async () => ({
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    company_id: mockState.context.companyId,
    nome: 'Scorer',
    paused: true,
  })),
}));

describe('Leads agents and reports runtime routes', () => {
  beforeEach(() => {
    vi.mocked(listAgentsDb).mockClear();
    vi.mocked(listAgentLogsDb).mockClear();
    vi.mocked(listReportsDb).mockClear();
    vi.mocked(toggleAgentPauseDb).mockClear();
  });

  it('serves agents and logs from the persisted store', async () => {
    const response = await agentsRoute.GET(new Request('http://localhost/api/proxy/leads/agents?logs=true'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(listAgentsDb).toHaveBeenCalledWith(mockState.context);
    expect(listAgentLogsDb).toHaveBeenCalledWith(mockState.context, 50);
    expect(body.agents).toEqual([expect.objectContaining({ nome: 'Scorer' })]);
    expect(body.agent_logs).toEqual([expect.objectContaining({ agent_nome: 'Scorer' })]);
  });

  it('toggles agent pause through the persisted store with company context', async () => {
    const response = await agentsRoute.POST(new Request('http://localhost/api/proxy/leads/agents', {
      method: 'POST',
      body: JSON.stringify({ agent_nome: 'Scorer' }),
    }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(toggleAgentPauseDb).toHaveBeenCalledWith(mockState.context, 'Scorer');
    expect(body.agent).toEqual(expect.objectContaining({ nome: 'Scorer', paused: true }));
  });

  it('serves operational reports from persisted Leads data contracts', async () => {
    const response = await reportsRoute.GET(new Request('http://localhost/api/proxy/leads/reports'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(listReportsDb).toHaveBeenCalledWith(mockState.context);
    expect(body.reports).toEqual([
      expect.objectContaining({
        periodo: 'operacional_atual',
        gerado_por: 'time6_inteligencia',
      }),
    ]);
  });

  it('does not import the legacy in-memory Leads store from agents or reports surfaces', () => {
    const files = [
      'src/app/api/proxy/leads/agents/route.ts',
      'src/app/api/proxy/leads/reports/route.ts',
      'src/app/leads/agents/page.tsx',
      'src/app/leads/reports/page.tsx',
    ];

    for (const file of files) {
      const source = readFileSync(resolve(process.cwd(), file), 'utf8');
      expect(source).toContain('@/lib/leads/store-db');
      expect(source).not.toMatch(/from ['"]@\/lib\/leads\/store['"]/);
    }
  });
});
