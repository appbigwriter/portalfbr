import { contextOrResponse, jsonError } from '../_shared';
import { getQueueStatus } from '@/lib/mkt/queue';
import { checkPersistentRateLimit, MKT_RATE_LIMITS, rateLimitHeaders, rateLimitResponse, withSecurityHeaders } from '@/lib/mkt/security';

export async function GET(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const rl = await checkPersistentRateLimit(
      `observability:${context.userId}:${context.companyId}:queue-status`,
      MKT_RATE_LIMITS.observability ?? { windowMs: 60_000, maxRequests: 60 },
    );
    if (!rl.allowed) return withSecurityHeaders(rateLimitResponse(rl));

    const status = await getQueueStatus(context.companyId);
    const response = Response.json({ queues: status });
    const headers = rateLimitHeaders(rl);
    for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
    return withSecurityHeaders(response);
  } catch (error) {
    return jsonError(error);
  }
}
