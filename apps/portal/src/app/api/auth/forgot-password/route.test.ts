import { beforeEach, describe, expect, it, vi } from 'vitest';

const resetPasswordForEmail = vi.hoisted(() => vi.fn());
const consumePersistentRateLimit = vi.hoisted(() => vi.fn());

vi.mock('@/lib/supabase-admin', () => ({
  createSupabaseServerClient: () => ({
    auth: {
      resetPasswordForEmail,
    },
  }),
}));

vi.mock('@/lib/persistent-rate-limit', () => ({
  consumePersistentRateLimit,
}));

function createRequest(body: unknown, ip = '127.0.0.1'): Request {
  return new Request('http://localhost/api/auth/forgot-password', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': ip,
      origin: 'http://localhost:3000',
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('/api/auth/forgot-password', () => {
  beforeEach(() => {
    resetPasswordForEmail.mockReset();
    consumePersistentRateLimit.mockReset();
    consumePersistentRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 2,
      resetAt: Date.now() + 600_000,
      source: 'supabase',
    });
  });

  it('uses the persistent IP-scoped forgot-password limiter before reset dispatch', async () => {
    const { POST } = await import('./route');
    const response = await POST(createRequest({ email: 'operator@example.com' }, '10.0.0.2') as never);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(consumePersistentRateLimit).toHaveBeenCalledWith('auth:forgot:10.0.0.2', {
      windowMs: 600_000,
      maxRequests: 3,
    });
    expect(resetPasswordForEmail).toHaveBeenCalledWith('operator@example.com', {
      redirectTo: 'http://localhost:3000/reset-password',
    });
  });

  it('rate-limits denied reset attempts without calling Supabase auth', async () => {
    const { POST } = await import('./route');
    consumePersistentRateLimit.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      resetAt: Date.now() + 600_000,
      source: 'supabase',
    });

    const response = await POST(createRequest({ email: 'operator@example.com' }, '10.0.0.2') as never);

    expect(response.status).toBe(429);
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });

  it('fails closed when persistent rate-limit infrastructure is unavailable', async () => {
    const { POST } = await import('./route');
    consumePersistentRateLimit.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      resetAt: Date.now() + 600_000,
      source: 'supabase',
      unavailable: true,
    });

    const response = await POST(createRequest({ email: 'operator@example.com' }, '10.0.0.2') as never);

    expect(response.status).toBe(503);
    expect(resetPasswordForEmail).not.toHaveBeenCalled();
  });
});
