import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = vi.hoisted(() => ({
  companyId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  userId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  getMktRequestContext: vi.fn(async (request: Request) => {
    const requestUser = request.headers.get('x-user-id');
    const requestCompany = request.headers.get('x-company-id') ?? request.headers.get('x-workspace-id');

    if (!requestUser || !requestCompany) {
      return Response.json({ code: 'UNAUTHORIZED_CONTEXT' }, { status: 401 });
    }

    return {
      companyId: requestCompany,
      userId: requestUser,
      moduleSource: request.headers.get('x-module-source') ?? 'fbr-portal',
    };
  }),
}));

vi.mock('@/lib/mkt/context', () => ({
  getMktRequestContext: mockState.getMktRequestContext,
}));

vi.mock('@/lib/mkt/queue', () => ({
  getQueueStatus: vi.fn(async () => ({
    'mkt:upload': { pending: 1, ready: 1, delayed: 0, processing: 0, done: 0, failed: 0 },
    'mkt:estrategia': { pending: 0, ready: 0, delayed: 0, processing: 1, done: 0, failed: 0 },
    'mkt:copy': { pending: 0, ready: 0, delayed: 0, processing: 0, done: 0, failed: 0 },
    'mkt:calendario': { pending: 0, ready: 0, delayed: 0, processing: 0, done: 0, failed: 0 },
    'mkt:export': { pending: 0, ready: 0, delayed: 0, processing: 0, done: 0, failed: 0 },
    'mkt:fbr_click': { pending: 0, ready: 0, delayed: 0, processing: 0, done: 0, failed: 0 },
    'mkt:onboarding': { pending: 0, ready: 0, delayed: 0, processing: 0, done: 0, failed: 0 },
  })),
}));

vi.mock('@/lib/mkt/security', () => ({
  MKT_RATE_LIMITS: { observability: { windowMs: 60_000, maxRequests: 60 } },
  checkPersistentRateLimit: vi.fn(async () => ({ allowed: true, remaining: 58, resetAt: Date.now() + 60_000 })),
  rateLimitHeaders: vi.fn(() => ({ 'x-ratelimit-remaining': '58' })),
  rateLimitResponse: vi.fn(() => Response.json({ code: 'RATE_LIMITED' }, { status: 429 })),
  withSecurityHeaders: vi.fn((response: Response) => {
    response.headers.set('x-content-type-options', 'nosniff');
    return response;
  }),
}));

import { getQueueStatus } from '@/lib/mkt/queue';
import { checkPersistentRateLimit } from '@/lib/mkt/security';
import { GET } from './route';

function request() {
  return new Request('http://localhost/api/proxy/mkt/queue-status', {
    headers: {
      'x-user-id': mockState.userId,
      'x-company-id': mockState.companyId,
    },
  });
}

describe('MKT queue-status route', () => {
  beforeEach(() => {
    vi.mocked(checkPersistentRateLimit).mockClear();
    vi.mocked(getQueueStatus).mockClear();
  });

  it('uses the persisted observability rate limit before returning queue state', async () => {
    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('x-ratelimit-remaining')).toBe('58');
    expect(checkPersistentRateLimit).toHaveBeenCalledWith(
      `observability:${mockState.userId}:${mockState.companyId}:queue-status`,
      { windowMs: 60_000, maxRequests: 60 },
    );
    expect(getQueueStatus).toHaveBeenCalledWith(mockState.companyId);
    expect(body.queues['mkt:onboarding']).toEqual({ pending: 0, ready: 0, delayed: 0, processing: 0, done: 0, failed: 0 });
  });

  it('keeps security headers on persisted rate-limit rejections', async () => {
    vi.mocked(checkPersistentRateLimit).mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      resetAt: Date.now() + 60_000,
      source: 'supabase',
    });

    const response = await GET(request());

    expect(response.status).toBe(429);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(getQueueStatus).not.toHaveBeenCalled();
  });
});
