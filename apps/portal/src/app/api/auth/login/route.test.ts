import { beforeEach, describe, expect, it, vi } from 'vitest';

const signInWithPassword = vi.hoisted(() => vi.fn());
const save = vi.hoisted(() => vi.fn());
const consumePersistentRateLimit = vi.hoisted(() => vi.fn());

vi.mock('@/lib/supabase-admin', () => ({
  createSupabaseServerClient: () => ({
    auth: {
      signInWithPassword,
    },
  }),
}));

vi.mock('iron-session', () => ({
  getIronSession: vi.fn(async () => ({
    save,
    destroy: vi.fn(),
  })),
}));

vi.mock('@/lib/persistent-rate-limit', () => ({
  consumePersistentRateLimit,
}));

function createRequest(body: unknown, ip = '127.0.0.1'): Request {
  return new Request('http://localhost/api/auth/login', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-for': ip,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('/api/auth/login', () => {
  beforeEach(() => {
    process.env.SESSION_SECRET = 'a'.repeat(32);
    signInWithPassword.mockReset();
    save.mockReset();
    consumePersistentRateLimit.mockReset();
    consumePersistentRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 4,
      resetAt: Date.now() + 60_000,
      source: 'supabase',
    });
  });

  it('returns a generic error for malformed JSON', async () => {
    const { POST } = await import('./route');
    const response = await POST(createRequest('{') as never);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'Credenciais invalidas.' });
  });

  it('uses the persistent IP-scoped auth limiter before sign-in', async () => {
    const { POST } = await import('./route');
    signInWithPassword.mockResolvedValue({
      data: { user: null },
      error: { code: 'invalid_credentials', status: 400, message: 'Invalid login credentials' },
    });

    const response = await POST(
      createRequest({ email: 'bad@example.com', password: 'bad' }, '10.0.0.1') as never,
    );

    expect(response.status).toBe(401);
    expect(consumePersistentRateLimit).toHaveBeenCalledWith('auth:login:10.0.0.1', {
      windowMs: 60_000,
      maxRequests: 5,
    });
  });

  it('rate-limits denied attempts without touching Supabase auth', async () => {
    const { POST } = await import('./route');
    consumePersistentRateLimit.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      resetAt: Date.now() + 60_000,
      source: 'supabase',
    });

    const blocked = await POST(
      createRequest({ email: 'bad@example.com', password: 'bad' }, '10.0.0.1') as never,
    );

    expect(blocked.status).toBe(429);
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it('fails closed when persistent rate-limit infrastructure is unavailable', async () => {
    const { POST } = await import('./route');
    consumePersistentRateLimit.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      resetAt: Date.now() + 60_000,
      source: 'supabase',
      unavailable: true,
    });

    const response = await POST(
      createRequest({ email: 'bad@example.com', password: 'bad' }, '10.0.0.1') as never,
    );

    expect(response.status).toBe(503);
    expect(signInWithPassword).not.toHaveBeenCalled();
  });

  it('creates a local session without returning Supabase tokens', async () => {
    signInWithPassword.mockResolvedValue({
      data: {
        user: {
          id: 'supabase-user-id',
          email: 'operator@example.com',
          user_metadata: {
            role: 'operator',
            empresaId: 'empresa-1',
          },
        },
        session: {
          access_token: 'secret-token',
        },
      },
      error: null,
    });

    const { POST } = await import('./route');
    const response = await POST(
      createRequest({ email: 'operator@example.com', password: 'secret' }) as never,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(save).toHaveBeenCalledOnce();
  });
});
