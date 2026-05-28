import { describe, expect, it, beforeEach } from 'vitest';
import { getSalesTestCompanyIds, resetSalesStoreForTests } from '@/lib/sales/store';
import * as agents from './route';
import * as agentsStream from './stream/route';
import * as agentLogs from './[agentId]/logs/route';
import * as parceiros from '../parceiros/route';
import * as receitas from '../receitas/route';

const { alpha, user } = getSalesTestCompanyIds();

function request(path: string, init: RequestInit = {}) {
  return new Request(`http://localhost${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      'x-user-id': user,
      'x-company-id': alpha,
      ...(init.headers ?? {}),
    },
  });
}

describe('Sales agents operational routes', () => {
  beforeEach(async () => {
    await resetSalesStoreForTests();
    delete process.env.SALES_FINANCE_INTAKE_URL;
  });

  it('serves the 9 PRD Sales agents from operational runtime state instead of static UI cards', async () => {
    const partnerResponse = await parceiros.POST(request('/api/proxy/sales/parceiros', {
      method: 'POST',
      body: JSON.stringify({
        nome: `Parceiro Agent Runtime ${crypto.randomUUID()}`,
        tipo: 'ad_network',
        ad_network: 'taboola',
        contato_nome: 'Maia Mendes',
        contato_email: 'maia.agents@example.com',
        valor_estimado: 12000,
      }),
    }));
    const partnerBody = await partnerResponse.json();
    const partnerId = partnerBody.data.id;

    const receitaResponse = await receitas.POST(request('/api/proxy/sales/receitas', {
      method: 'POST',
      body: JSON.stringify({
        parceiro_id: partnerId,
        periodo_ref: '2026-05',
        valor_esperado: 12000,
        valor_recebido: 12000,
        status: 'reconciliado',
        data_recebimento: '2026-05-27T12:00:00.000Z',
      }),
    }));
    const receitaBody = await receitaResponse.json();

    await receitas.POST(request('/api/proxy/sales/receitas?action=forward_finance', {
      method: 'POST',
      body: JSON.stringify({ receita_id: receitaBody.data.id }),
    }));

    const response = await agents.GET(request('/api/proxy/sales/agents'));
    expect(response.status).toBe(200);
    const body = await response.json();

    expect(body.data.source).toBe('fixture-sales-runtime');
    expect(body.data.agents).toHaveLength(9);
    expect(body.data.agents.map((agent: { slot: string }) => agent.slot)).toEqual([
      'maia_mendes',
      'prospector',
      'proposta_bot',
      'onboarding_bot',
      'monitor_sla',
      'reconciliador',
      'anomaly_detector',
      'media_kit_bot',
      'notification_agent',
    ]);
    expect(body.data.agents).toEqual(expect.arrayContaining([
      expect.objectContaining({
        slot: 'maia_mendes',
        status: 'running',
        metrics: expect.objectContaining({ open_partners: 1 }),
      }),
      expect.objectContaining({
        slot: 'reconciliador',
        status: 'running',
        metrics: expect.objectContaining({ skipped_finance_attempts: 1 }),
      }),
    ]));
    expect(body.data.logs).toEqual(expect.arrayContaining([
      expect.objectContaining({ agent_slot: 'maia_mendes', event_type: 'transicao_estagio' }),
      expect.objectContaining({ agent_slot: 'reconciliador', event_type: 'finance_delivery.skipped' }),
    ]));
  });

  it('returns paginated runtime logs for a specific Sales agent and exposes available agents on 404', async () => {
    await parceiros.POST(request('/api/proxy/sales/parceiros', {
      method: 'POST',
      body: JSON.stringify({
        nome: `Parceiro Agent Logs ${crypto.randomUUID()}`,
        tipo: 'ad_network',
        ad_network: 'taboola',
        contato_nome: 'Maia Mendes',
        contato_email: 'maia.logs@example.com',
        valor_estimado: 12000,
      }),
    }));

    const response = await agentLogs.GET(
      request('/api/proxy/sales/agents/maia_mendes/logs?limit=1'),
      { params: Promise.resolve({ agentId: 'maia_mendes' }) },
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data.agent).toEqual(expect.objectContaining({ slot: 'maia_mendes' }));
    expect(body.data.logs).toHaveLength(1);
    expect(body.data.logs[0]).toEqual(expect.objectContaining({
      agent_slot: 'maia_mendes',
      event_type: 'transicao_estagio',
      message: expect.any(String),
      duration_ms: null,
      success: true,
      created_at: expect.any(String),
    }));
    expect(body.data.pagination).toEqual({
      limit: 1,
      returned: 1,
      before: null,
      nextBefore: null,
      hasMore: false,
    });

    const missing = await agentLogs.GET(
      request('/api/proxy/sales/agents/agente-inexistente/logs'),
      { params: Promise.resolve({ agentId: 'agente-inexistente' }) },
    );
    const missingBody = await missing.json();

    expect(missing.status).toBe(404);
    expect(missingBody.error).toEqual(expect.objectContaining({
      code: 'NOT_FOUND',
      issues: expect.objectContaining({
        available_agents: expect.arrayContaining(['maia_mendes', 'reconciliador']),
      }),
    }));
  });

  it('streams a reconnectable Sales agents snapshot with terminal done event', async () => {
    const response = await agentsStream.GET(request('/api/proxy/sales/agents/stream'));
    expect(response.headers.get('content-type')).toContain('text/event-stream');

    const text = await response.text();
    expect(text).toContain('retry: 5000');
    expect(text).toContain('event: agents_snapshot');
    expect(text).toContain('"total_agents":9');
    expect(text).toContain('"persistentBootstrap":true');
    expect(text).toContain('event: done');
  });
});
