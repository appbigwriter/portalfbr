import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LeadQualifiedEvent } from '@/lib/leads/types';

const mockState = vi.hoisted(() => ({
  companyId: '11111111-1111-4111-8111-111111111111',
  userId: '33333333-3333-4333-8333-333333333333',
  leadId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
}));

const handoffEvent = vi.hoisted((): LeadQualifiedEvent => ({
  event: 'lead.qualified',
  timestamp: '2026-05-20T12:00:00.000Z',
  module_source: 'fbr-leads',
  data: {
    lead_id: mockState.leadId,
    empresa_id: mockState.companyId,
    empresa_nome: 'Qualified Lead',
    empresa_cnpj: null,
    contato_nome: 'Ana SQL',
    contato_email: 'ana.sql@qualified.example',
    contato_cargo: 'Diretor de Marketing',
    contato_linkedin: null,
    contato_telefone: null,
    score: 82,
    icp_id: '22222222-2222-4222-8222-222222222222',
    icp_nome: 'ICP Persistido',
    icp_origem: 'ICP Persistido',
    etapa_final: 'sql_entregue',
    historico_interacoes: [
      {
        tipo: 'email_respondido',
        data: '2026-05-20T11:00:00.000Z',
        conteudo: 'Vamos conversar.',
        agente: 'redator-principal',
        metadata: { toque_numero: 2, subject: 'Segundo toque' },
      },
    ],
    dados_enriquecimento: {
      cnpj: null,
      setor: null,
      porte: null,
      funcionarios: null,
      faturamento_estimado: null,
      regiao: null,
      site: 'https://qualified.example',
      presenca_digital: null,
      tecnologias: [],
    },
    cadencia: {
      total_toques: 4,
      toques_enviados: 2,
      cadencia_completa: false,
      primeiro_envio: '2026-05-20T10:00:00.000Z',
      ultimo_envio: '2026-05-20T11:00:00.000Z',
      total_emails: 2,
      total_aberturas: 0,
      total_cliques: 0,
      dominio_utilizado: 'outreach.example',
    },
    deduplicacao: {
      fontes_origem: ['site'],
      hash_principal: 'email:ana.sql@qualified.example',
      duplicatas_encontradas: 0,
    },
    cadencia_completa: false,
    total_respostas: 1,
    prioridade: 'alta',
    motivo_prioridade: 'Respondeu positivamente com score 82.',
    sugestao_acao: 'Agendar conversa comercial com contexto completo do lead.',
  },
}));

const mocks = vi.hoisted(() => ({
  handoffToClickDb: vi.fn(),
  recordLeadHandoffDeliveryDb: vi.fn(),
  postLeadQualifiedToClick: vi.fn(),
}));

vi.mock('@/lib/leads/context', () => ({
  getLeadsRequestContext: vi.fn(async (request: Request) => ({
    companyId: request.headers.get('x-company-id') ?? '',
    userId: request.headers.get('x-user-id') ?? '',
    moduleSource: request.headers.get('x-module-source') ?? 'leads',
  })),
}));

vi.mock('@/lib/leads/store-db', async () => {
  const actual = await vi.importActual<typeof import('@/lib/leads/store-db')>('@/lib/leads/store-db');
  return {
    ...actual,
    handoffToClickDb: mocks.handoffToClickDb,
    recordLeadHandoffDeliveryDb: mocks.recordLeadHandoffDeliveryDb,
  };
});

vi.mock('@/app/api/proxy/click/deals/from-lead/route', () => ({
  POST: mocks.postLeadQualifiedToClick,
}));

import { POST } from './route';

function leadsRequest(body: unknown, url = 'https://portal.example/api/proxy/leads/handoff') {
  return new Request(url, {
    body: JSON.stringify(body),
    headers: {
      'content-type': 'application/json',
      'x-company-id': mockState.companyId,
      'x-module-source': 'leads',
      'x-user-id': mockState.userId,
    },
    method: 'POST',
  });
}

describe('Leads handoff proxy route', () => {
  beforeEach(() => {
    mocks.handoffToClickDb.mockReset();
    mocks.recordLeadHandoffDeliveryDb.mockReset();
    mocks.postLeadQualifiedToClick.mockReset();
    mocks.handoffToClickDb.mockResolvedValue(handoffEvent);
    mocks.recordLeadHandoffDeliveryDb.mockResolvedValue({
      id: 'delivery-sent',
      lead_id: mockState.leadId,
      status: 'sent',
      event: 'lead.qualified',
    });
    mocks.postLeadQualifiedToClick.mockResolvedValue(Response.json({
      created: true,
      deal: { id: 'deal-qualified', leadId: mockState.leadId, source: 'fbr_leads' },
    }, { status: 201 }));
  });

  it('sends a persisted lead.qualified handoff to Click with score and ICP context', async () => {
    const response = await POST(leadsRequest({ lead_id: mockState.leadId }));
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(mocks.handoffToClickDb).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: mockState.companyId, userId: mockState.userId }),
      mockState.leadId,
    );
    expect(mocks.postLeadQualifiedToClick).toHaveBeenCalledWith(expect.objectContaining({
      method: 'POST',
    }));
    const forwardedRequest = mocks.postLeadQualifiedToClick.mock.calls[0]?.[0] as Request;
    expect(forwardedRequest.url).toBe('https://portal.example/api/proxy/click/deals/from-lead');
    const forwarded = await forwardedRequest.json();
    expect(forwarded).toMatchObject({
      event: 'lead.qualified',
      module_source: 'fbr-leads',
      data: {
        lead_id: mockState.leadId,
        score: 82,
        icp_id: '22222222-2222-4222-8222-222222222222',
        cadencia: expect.objectContaining({ toques_enviados: 2 }),
      },
    });
    expect(body).toMatchObject({
      deal_id: 'deal-qualified',
      created: true,
      delivery: expect.objectContaining({ status: 'sent' }),
      handoff: expect.objectContaining({ event: 'lead.qualified' }),
    });
    expect(mocks.recordLeadHandoffDeliveryDb).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: mockState.companyId }),
      expect.objectContaining({
        leadId: mockState.leadId,
        eventPayload: handoffEvent,
        status: 'sent',
        clickDealId: 'deal-qualified',
        httpStatus: 201,
        nextAttemptAt: null,
      }),
    );
  });

  it('persists retry state when Click returns a retryable failure', async () => {
    mocks.recordLeadHandoffDeliveryDb.mockResolvedValue({
      id: 'delivery-retry',
      lead_id: mockState.leadId,
      status: 'retry_pending',
      event: 'lead.qualified',
      next_attempt_at: '2026-05-20T12:05:00.000Z',
    });
    mocks.postLeadQualifiedToClick.mockResolvedValue(Response.json({
      code: 'CLICK_UNAVAILABLE',
      message: 'Click unavailable.',
    }, { status: 503 }));

    const response = await POST(leadsRequest({ lead_id: mockState.leadId }));
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body.delivery).toMatchObject({
      status: 'retry_pending',
      next_attempt_at: '2026-05-20T12:05:00.000Z',
    });
    expect(mocks.recordLeadHandoffDeliveryDb).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: mockState.companyId }),
      expect.objectContaining({
        leadId: mockState.leadId,
        eventPayload: handoffEvent,
        status: 'retry_pending',
        httpStatus: 503,
        responseBody: expect.objectContaining({ code: 'CLICK_UNAVAILABLE' }),
        errorMessage: 'Click unavailable.',
        nextAttemptAt: expect.any(String),
      }),
    );
  });

  it('does not import the legacy in-memory Leads store from the runtime route', async () => {
    const source = await import('node:fs/promises')
      .then((fs) => fs.readFile('src/app/api/proxy/leads/handoff/route.ts', 'utf8'));

    expect(source).toContain('@/lib/leads/store-db');
    expect(source).not.toMatch(/from ['"]@\/lib\/leads\/store['"]/);
  });
});
