import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = vi.hoisted(() => ({
  estrategiaId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  companyId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  userId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
}));

vi.mock('@/lib/mkt/context', () => ({
  getMktRequestContext: vi.fn(async (request: Request) => {
    const userId = request.headers.get('x-user-id');
    const companyId = request.headers.get('x-company-id');
    if (!userId || !companyId) return Response.json({ code: 'UNAUTHORIZED_CONTEXT' }, { status: 401 });
    return { userId, companyId, moduleSource: 'fbr-portal' };
  }),
}));

vi.mock('@/lib/mkt/store-db', () => ({
  MktValidationError: class MktValidationError extends Error {
    constructor(
      message: string,
      readonly status: 400 | 409 | 422,
      readonly issues?: unknown,
    ) {
      super(message);
    }
  },
  getEstrategia: vi.fn(async () => ({
    id: mockState.estrategiaId,
    empresa_id: mockState.companyId,
    user_id: mockState.userId,
    nome: 'Estrategia MIR',
    status: 'ativa',
    versao: 2,
  })),
  listVersoes: vi.fn(async () => [
    {
      estrategia_id: mockState.estrategiaId,
      versao: 2,
      conteudo: {
        mir_report: {
          id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
          estrategia_id: mockState.estrategiaId,
          versao: 2,
          resumo_executivo: 'Plano de captacao frio para CRM.',
          fluxo_captacao: [],
          email_acoes: [],
          facebook_leads: [],
          whatsapp_captacao: [],
          parcerias_sugestoes: [],
          trafego_pago: [],
          kpis_frio: {
            meta_leads_frios_mes: 120,
            meta_cpl_frio: 'R$ 40',
            meta_mql_rate: '18%',
            meta_parcerias_ativas: 4,
            meta_grupos_whatsapp: 2,
            budget_total_mensal: 'R$ 8.000',
          },
        },
      },
    },
  ]),
}));

vi.mock('@/lib/mkt/queue', () => ({
  enqueueJob: vi.fn(async (category: string, estrategiaId: string, empresaId: string, payload: Record<string, unknown>) => ({
    id: 'job-mir-1',
    category,
    estrategiaId,
    empresaId,
    payload,
    status: 'pending',
  })),
}));

vi.mock('@/lib/mkt/security', () => ({
  MKT_RATE_LIMITS: { mir: { windowMs: 60_000, maxRequests: 5 } },
  checkPersistentRateLimit: vi.fn(async () => ({ allowed: true, remaining: 4, resetAt: Date.now() + 60_000 })),
  rateLimitHeaders: vi.fn(() => ({ 'x-ratelimit-remaining': '4' })),
  rateLimitResponse: vi.fn(() => Response.json({ code: 'RATE_LIMITED' }, { status: 429 })),
  withSecurityHeaders: vi.fn((response: Response) => {
    response.headers.set('x-content-type-options', 'nosniff');
    return response;
  }),
}));

import { enqueueJob } from '@/lib/mkt/queue';
import { checkPersistentRateLimit } from '@/lib/mkt/security';
import { GET, POST } from './route';

function request(method = 'GET', body?: unknown) {
  const init: RequestInit = {
    method,
    headers: {
      'content-type': 'application/json',
      'x-user-id': mockState.userId,
      'x-company-id': mockState.companyId,
    },
  };
  if (body !== undefined) init.body = JSON.stringify(body);
  return new Request(`http://localhost/api/proxy/mkt/estrategias/${mockState.estrategiaId}/mir`, init);
}

describe('MKT MIR route', () => {
  beforeEach(() => {
    vi.mocked(enqueueJob).mockClear();
    vi.mocked(checkPersistentRateLimit).mockClear();
  });

  it('returns the persisted MIR from the active strategy version', async () => {
    const response = await GET(
      request(),
      { params: Promise.resolve({ id: mockState.estrategiaId }) },
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(body.mir).toEqual(expect.objectContaining({
      estrategia_id: mockState.estrategiaId,
      resumo_executivo: 'Plano de captacao frio para CRM.',
    }));
  });

  it('queues MIR generation instead of running IA in the request process', async () => {
    const response = await POST(
      request('POST', { versao: 2 }),
      { params: Promise.resolve({ id: mockState.estrategiaId }) },
    );
    const body = await response.json();

    expect(response.status).toBe(202);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('x-ratelimit-remaining')).toBe('4');
    expect(body).toEqual({
      status: 'pending',
      job_id: 'job-mir-1',
      message: 'MIR generation job queued. Follow progress via MKT status SSE.',
    });
    expect(enqueueJob).toHaveBeenCalledWith(
      'mir_generation',
      mockState.estrategiaId,
      mockState.companyId,
      { versao: 2, gerado_por: mockState.userId },
    );
    expect(checkPersistentRateLimit).toHaveBeenCalledWith(
      `mir:${mockState.userId}:${mockState.companyId}:${mockState.estrategiaId}`,
      { windowMs: 60_000, maxRequests: 5 },
    );
  });
});
