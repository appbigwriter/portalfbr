import { beforeEach, describe, expect, it, vi } from 'vitest';

const supabaseMocks = vi.hoisted(() => ({
  rpc: vi.fn(),
}));

vi.mock('@/lib/supabase-admin', () => ({
  createSupabaseServerClient: () => ({
    rpc: supabaseMocks.rpc,
  }),
}));

import { consumePersistentRateLimit } from './persistent-rate-limit';

describe('consumePersistentRateLimit', () => {
  beforeEach(() => {
    supabaseMocks.rpc.mockReset();
  });

  it('uses the shared persistent Supabase limiter RPC', async () => {
    supabaseMocks.rpc.mockReturnValue({
      single: async () => ({
        data: { allowed: true, remaining: 4, reset_at_ms: 1778733600000 },
        error: null,
      }),
    });

    await expect(consumePersistentRateLimit('auth:login:127.0.0.1', { windowMs: 60_000, maxRequests: 5 }))
      .resolves
      .toEqual({ allowed: true, remaining: 4, resetAt: 1778733600000, source: 'supabase' });
    expect(supabaseMocks.rpc).toHaveBeenCalledWith('app_consume_rate_limit', {
      p_key: 'auth:login:127.0.0.1',
      p_limit: 5,
      p_window_ms: 60_000,
    });
  });

  it('fails closed when the persistent limiter is unavailable', async () => {
    supabaseMocks.rpc.mockReturnValue({
      single: async () => ({
        data: null,
        error: { message: 'RPC unavailable' },
      }),
    });

    await expect(consumePersistentRateLimit('auth:login:127.0.0.1', { windowMs: 60_000, maxRequests: 5 }))
      .resolves
      .toMatchObject({ allowed: false, remaining: 0, source: 'supabase', unavailable: true });
  });
});
