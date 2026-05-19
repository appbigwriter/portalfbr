import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';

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
  getEstrategia: vi.fn(async () => ({
    id: mockState.estrategiaId,
    empresa_id: mockState.companyId,
    user_id: mockState.userId,
    nome: 'Estrategia Report Outputs',
    status: 'ativa',
    versao: 2,
  })),
}));

vi.mock('@/lib/supabase-admin', () => ({
  createSupabaseServerClient: vi.fn(() => ({
    from: vi.fn(),
  })),
}));

vi.mock('@/lib/mkt/queue', () => ({
  enqueueJob: vi.fn(async (category: string, estrategiaId: string, empresaId: string, payload: Record<string, unknown>) => ({
    id: 'job-report-outputs-1',
    category,
    estrategiaId,
    empresaId,
    payload,
    status: 'pending',
  })),
}));

vi.mock('@/lib/mkt/security', () => ({
  MKT_RATE_LIMITS: { generacao: { windowMs: 60_000, maxRequests: 5 } },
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
import { POST } from './route';

function request(body: unknown) {
  return new Request(`http://localhost/api/proxy/mkt/estrategias/${mockState.estrategiaId}/report-outputs`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-user-id': mockState.userId,
      'x-company-id': mockState.companyId,
    },
    body: JSON.stringify(body),
  });
}

describe('MKT report outputs route', () => {
  beforeEach(() => {
    vi.mocked(enqueueJob).mockClear();
  });

  it('queues report output generation instead of running it in the request process', async () => {
    const response = await POST(
      request({ project_id: 'project-1', versao: 2 }) as NextRequest,
      { params: Promise.resolve({ id: mockState.estrategiaId }) },
    );
    const body = await response.json();

    expect(response.status).toBe(202);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('x-ratelimit-remaining')).toBe('4');
    expect(body).toEqual({
      status: 'pending',
      job_id: 'job-report-outputs-1',
      message: 'Report outputs job queued. Follow progress via MKT status SSE.',
    });
    expect(enqueueJob).toHaveBeenCalledWith(
      'report_outputs',
      mockState.estrategiaId,
      mockState.companyId,
      { project_id: 'project-1', versao: 2 },
    );
    expect(checkPersistentRateLimit).toHaveBeenCalledWith(
      `report_outputs:${mockState.userId}:${mockState.companyId}:${mockState.estrategiaId}`,
      { windowMs: 60_000, maxRequests: 5 },
    );
  });

  it('rejects report output requests without a source project', async () => {
    const response = await POST(
      request({ versao: 2 }) as NextRequest,
      { params: Promise.resolve({ id: mockState.estrategiaId }) },
    );

    expect(response.status).toBe(400);
    expect(enqueueJob).not.toHaveBeenCalled();
  });
});
