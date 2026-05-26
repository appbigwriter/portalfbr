import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LeadHandoffDelivery, LeadQualifiedEvent } from '@/lib/leads/types';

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
    empresa_nome: 'Retry Lead',
    empresa_cnpj: null,
    contato_nome: 'Ana Retry',
    contato_email: 'ana.retry@example.com',
    contato_cargo: 'Diretora',
    contato_linkedin: null,
    contato_telefone: null,
    score: 81,
    icp_id: '22222222-2222-4222-8222-222222222222',
    icp_nome: 'ICP Persistido',
    etapa_final: 'sql_entregue',
    historico_interacoes: [],
    dados_enriquecimento: {
      cnpj: null,
      setor: null,
      porte: null,
      funcionarios: null,
      faturamento_estimado: null,
      regiao: null,
      site: 'https://retry.example',
      presenca_digital: null,
      tecnologias: [],
    },
    cadencia: {
      total_toques: 4,
      toques_enviados: 4,
      cadencia_completa: true,
      primeiro_envio: '2026-05-20T10:00:00.000Z',
      ultimo_envio: '2026-05-20T11:00:00.000Z',
      total_emails: 4,
      total_aberturas: 1,
      total_cliques: 0,
      dominio_utilizado: 'outreach.example',
    },
    deduplicacao: {
      fontes_origem: ['site'],
      hash_principal: 'email:ana.retry@example.com',
      duplicatas_encontradas: 0,
    },
    cadencia_completa: true,
    total_respostas: 0,
    prioridade: 'alta',
    motivo_prioridade: 'Score 81 classificado como prioridade alta.',
    sugestao_acao: 'Revisar contexto de cadencia antes do contato comercial.',
  },
}));

const mocks = vi.hoisted(() => ({
  listDueLeadHandoffRetriesDb: vi.fn(),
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
    listDueLeadHandoffRetriesDb: mocks.listDueLeadHandoffRetriesDb,
    recordLeadHandoffDeliveryDb: mocks.recordLeadHandoffDeliveryDb,
  };
});

vi.mock('@/app/api/proxy/click/deals/from-lead/route', () => ({
  POST: mocks.postLeadQualifiedToClick,
}));

import { POST } from './route';

function request(body: unknown = {}, url = 'https://portal.example/api/proxy/leads/handoff/retries') {
  return new Request(url, {
    body: JSON.stringify(body),
    headers: {
      'content-type': 'application/json',
      'x-company-id': mockState.companyId,
      'x-user-id': mockState.userId,
    },
    method: 'POST',
  });
}

function pendingDelivery(overrides: Partial<LeadHandoffDelivery> = {}): LeadHandoffDelivery {
  return {
    id: 'delivery-pending',
    company_id: mockState.companyId,
    lead_id: mockState.leadId,
    event: 'lead.qualified',
    status: 'retry_pending',
    attempt: 1,
    next_attempt_at: '2026-05-20T12:05:00.000Z',
    event_payload: handoffEvent,
    created_at: '2026-05-20T12:00:00.000Z',
    ...overrides,
  };
}

describe('Leads handoff retry route', () => {
  beforeEach(() => {
    mocks.listDueLeadHandoffRetriesDb.mockReset();
    mocks.recordLeadHandoffDeliveryDb.mockReset();
    mocks.postLeadQualifiedToClick.mockReset();
    mocks.listDueLeadHandoffRetriesDb.mockResolvedValue([pendingDelivery()]);
    mocks.recordLeadHandoffDeliveryDb.mockImplementation(async (_context, input) => ({
      id: `delivery-${input.status}`,
      lead_id: input.leadId,
      event: 'lead.qualified',
      status: input.status,
      attempt: input.attempt,
      next_attempt_at: input.nextAttemptAt,
    }));
    mocks.postLeadQualifiedToClick.mockResolvedValue(Response.json({
      created: false,
      deal: { id: 'deal-retried', leadId: mockState.leadId, source: 'fbr_leads' },
    }, { status: 200 }));
  });

  it('replays due retry_pending lead.qualified payloads to Click and appends a sent delivery row', async () => {
    const response = await POST(request({ limit: 3 }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.listDueLeadHandoffRetriesDb).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: mockState.companyId }),
      { limit: 3 },
    );
    const forwardedRequest = mocks.postLeadQualifiedToClick.mock.calls[0]?.[0] as Request;
    expect(forwardedRequest.url).toBe('https://portal.example/api/proxy/click/deals/from-lead');
    const forwarded = await forwardedRequest.json();
    expect(forwarded).toEqual(handoffEvent);
    expect(mocks.recordLeadHandoffDeliveryDb).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: mockState.companyId }),
      expect.objectContaining({
        leadId: mockState.leadId,
        eventPayload: handoffEvent,
        status: 'sent',
        clickDealId: 'deal-retried',
        httpStatus: 200,
        attempt: 2,
        nextAttemptAt: null,
      }),
    );
    expect(body).toEqual({
      processed: 1,
      results: [
        expect.objectContaining({
          previous_delivery_id: 'delivery-pending',
          status: 'sent',
          attempt: 2,
        }),
      ],
    });
  });

  it('keeps retryable Click failures observable until the terminal attempt', async () => {
    mocks.postLeadQualifiedToClick.mockResolvedValue(Response.json({
      code: 'CLICK_UNAVAILABLE',
      message: 'Click unavailable.',
    }, { status: 503 }));

    const response = await POST(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(mocks.recordLeadHandoffDeliveryDb).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: mockState.companyId }),
      expect.objectContaining({
        status: 'retry_pending',
        httpStatus: 503,
        errorMessage: 'Click unavailable.',
        attempt: 2,
        nextAttemptAt: expect.any(String),
      }),
    );
    expect(body.results[0]).toEqual(expect.objectContaining({ status: 'retry_pending', attempt: 2 }));
  });
});
