import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = vi.hoisted(() => ({
  companyId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  userId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
}));

vi.mock('@/lib/mkt/context', () => ({
  getMktRequestContext: vi.fn(async (request: Request) => ({
    companyId: request.headers.get('x-company-id') ?? mockState.companyId,
    userId: request.headers.get('x-user-id') ?? mockState.userId,
    moduleSource: request.headers.get('x-module-source') ?? 'fbr-portal',
  })),
}));

vi.mock('@/lib/mkt/security', () => ({
  MKT_RATE_LIMITS: { observability: { windowMs: 60_000, maxRequests: 60 } },
  checkPersistentRateLimit: vi.fn(async () => ({
    allowed: true,
    remaining: 42,
    resetAt: Date.parse('2026-05-20T12:00:00.000Z'),
    source: 'supabase',
  })),
  rateLimitHeaders: vi.fn((result: { remaining: number; resetAt: number }) => ({
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(Math.ceil(result.resetAt / 1000)),
  })),
  rateLimitResponse: vi.fn((result: { unavailable?: boolean }) =>
    Response.json({ code: result.unavailable ? 'RATE_LIMIT_UNAVAILABLE' : 'RATE_LIMITED' }, { status: result.unavailable ? 503 : 429 }),
  ),
  withSecurityHeaders: vi.fn((response: Response) => {
    response.headers.set('X-Content-Type-Options', 'nosniff');
    return response;
  }),
}));

vi.mock('@/lib/mkt/store-db', async () => {
  const actual = await vi.importActual<typeof import('@/lib/mkt/store-db')>('@/lib/mkt/store-db');
  return {
    ...actual,
    getDashboardKpis: vi.fn(async () => ({ estrategias_ativas: 1 })),
    getAgentsByEmpresa: vi.fn(async () => [{ slot: 'estrategista', nome: 'Estrategista Bot' }]),
    listAgentLogs: vi.fn(async () => [{ acao: 'job_status_changed' }]),
  };
});

vi.mock('@/lib/mkt/notifications', () => ({
  listNotifications: vi.fn(async () => [{ id: 'notification-1', read_at: null }]),
  markNotificationRead: vi.fn(async () => true),
}));

import { checkPersistentRateLimit } from '@/lib/mkt/security';
import { getAgentsByEmpresa, getDashboardKpis, listAgentLogs } from '@/lib/mkt/store-db';
import { listNotifications, markNotificationRead } from '@/lib/mkt/notifications';
import { GET as getDashboard } from './dashboard/route';
import { GET as getAgents } from './agents/route';
import { GET as getAgentLogs } from './agent-logs/route';
import { GET as getNotifications, PATCH as patchNotifications } from './notifications/route';

function request(path: string, init: RequestInit = {}) {
  return new Request(`http://localhost/api/proxy/mkt/${path}`, {
    ...init,
    headers: {
      'x-user-id': mockState.userId,
      'x-company-id': mockState.companyId,
      ...init.headers,
    },
  });
}

describe('MKT operational route rate limits', () => {
  beforeEach(() => {
    vi.mocked(checkPersistentRateLimit).mockClear();
    vi.mocked(getDashboardKpis).mockClear();
    vi.mocked(getAgentsByEmpresa).mockClear();
    vi.mocked(listAgentLogs).mockClear();
    vi.mocked(listNotifications).mockClear();
    vi.mocked(markNotificationRead).mockClear();
  });

  it('uses the persistent observability limiter on dashboard, agent, log, and notification reads', async () => {
    const responses = await Promise.all([
      getDashboard(request('dashboard')),
      getAgents(request('agents')),
      getAgentLogs(request('agent-logs?limit=10')),
      getNotifications(request('notifications?unread=true')),
    ]);

    expect(responses.map((response) => response.status)).toEqual([200, 200, 200, 200]);
    expect(responses.map((response) => response.headers.get('x-ratelimit-remaining'))).toEqual(['42', '42', '42', '42']);
    expect(checkPersistentRateLimit).toHaveBeenCalledWith(
      `observability:${mockState.userId}:${mockState.companyId}:dashboard`,
      { windowMs: 60_000, maxRequests: 60 },
    );
    expect(checkPersistentRateLimit).toHaveBeenCalledWith(
      `observability:${mockState.userId}:${mockState.companyId}:agents`,
      { windowMs: 60_000, maxRequests: 60 },
    );
    expect(checkPersistentRateLimit).toHaveBeenCalledWith(
      `observability:${mockState.userId}:${mockState.companyId}:agent-logs`,
      { windowMs: 60_000, maxRequests: 60 },
    );
    expect(checkPersistentRateLimit).toHaveBeenCalledWith(
      `observability:${mockState.userId}:${mockState.companyId}:notifications`,
      { windowMs: 60_000, maxRequests: 60 },
    );
    expect(listAgentLogs).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: mockState.companyId }),
      10,
    );
  });

  it('rate-limits notification mutation before updating persisted state', async () => {
    vi.mocked(checkPersistentRateLimit).mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      resetAt: Date.parse('2026-05-20T12:00:00.000Z'),
      source: 'supabase',
    });

    const response = await patchNotifications(request('notifications', {
      method: 'PATCH',
      body: JSON.stringify({ notification_id: 'notification-1' }),
    }));

    expect(response.status).toBe(429);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(checkPersistentRateLimit).toHaveBeenCalledWith(
      `observability:${mockState.userId}:${mockState.companyId}:notifications:read`,
      { windowMs: 60_000, maxRequests: 60 },
    );
    expect(markNotificationRead).not.toHaveBeenCalled();
  });

  it('fails closed when the persistent observability limiter is unavailable', async () => {
    vi.mocked(checkPersistentRateLimit).mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      resetAt: Date.parse('2026-05-20T12:00:00.000Z'),
      unavailable: true,
      source: 'supabase',
    });

    const response = await getDashboard(request('dashboard'));

    expect(response.status).toBe(503);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(getDashboardKpis).not.toHaveBeenCalled();
  });
});
