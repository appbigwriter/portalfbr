import { ZodError } from 'zod';
import { MktValidationError, type MktRequestContext } from '@/lib/mkt/store-db';
import {
  checkPersistentRateLimit,
  MKT_RATE_LIMITS,
  rateLimitHeaders,
  rateLimitResponse,
  withSecurityHeaders,
  type MktRateLimitResult,
} from '@/lib/mkt/security';
import { getMktRequestContext } from '@/lib/mkt/context';

export async function contextOrResponse(request: Request) {
  return getMktRequestContext(request);
}

export async function checkObservabilityRateLimit(
  context: MktRequestContext,
  scope: string,
): Promise<MktRateLimitResult | Response> {
  const result = await checkPersistentRateLimit(
    `observability:${context.userId}:${context.companyId}:${scope}`,
    MKT_RATE_LIMITS.observability ?? { windowMs: 60_000, maxRequests: 60 },
  );

  if (!result.allowed) {
    if (result.unavailable) return result;
    return withSecurityHeaders(rateLimitResponse(result));
  }
  return result;
}

export function jsonWithRateLimit(body: unknown, result: MktRateLimitResult, init?: ResponseInit): Response {
  const response = Response.json(body, init);
  for (const [key, value] of Object.entries(rateLimitHeaders(result))) {
    response.headers.set(key, value);
  }
  return withSecurityHeaders(response);
}

export function jsonError(error: unknown) {
  if (error instanceof MktValidationError) {
    return withSecurityHeaders(
      Response.json(
        { code: error.status === 400 ? 'BAD_REQUEST' : 'VALIDATION_ERROR', message: error.message, issues: error.issues },
        { status: error.status },
      ),
    );
  }

  if (error instanceof ZodError) {
    return withSecurityHeaders(
      Response.json({ code: 'VALIDATION_ERROR', issues: error.issues }, { status: 400 }),
    );
  }

  if (error instanceof Error && error.message.includes('not found')) {
    return withSecurityHeaders(
      Response.json({ code: 'NOT_FOUND', message: error.message }, { status: 404 }),
    );
  }

  return withSecurityHeaders(
    Response.json(
      { code: 'MKT_PROXY_ERROR', message: error instanceof Error ? error.message : 'Unexpected MKT proxy error.' },
      { status: 500 },
    ),
  );
}
