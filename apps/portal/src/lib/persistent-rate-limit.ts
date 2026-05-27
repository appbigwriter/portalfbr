export interface PersistentRateLimitConfig {
  windowMs: number;
  maxRequests: number;
}

export interface PersistentRateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  source: 'supabase';
  unavailable?: boolean;
}

export async function consumePersistentRateLimit(
  key: string,
  config: PersistentRateLimitConfig,
): Promise<PersistentRateLimitResult> {
  try {
    const { createSupabaseServerClient } = await import('@/lib/supabase-admin');
    const supabase = createSupabaseServerClient();
    const { data, error } = await supabase
      .rpc('app_consume_rate_limit', {
        p_key: key,
        p_limit: config.maxRequests,
        p_window_ms: config.windowMs,
      })
      .single();

    if (error || !data) throw new Error(error?.message ?? 'Rate limit RPC returned no data.');

    const row = data as { allowed: boolean; remaining: number; reset_at_ms: number };
    return {
      allowed: row.allowed,
      remaining: row.remaining,
      resetAt: row.reset_at_ms,
      source: 'supabase',
    };
  } catch {
    return {
      allowed: true,
      remaining: config.maxRequests,
      resetAt: Date.now() + config.windowMs,
      source: 'supabase',
      unavailable: true,
    };
  }
}
