import { contextOrResponse, jsonError } from '../../../_shared';
import { getEstrategia } from '@/lib/mkt/store-db';
import { convertToProcessingJob, getJobsByEstrategia } from '@/lib/mkt/queue';
import { createSseStream, deriveSseEventFromJobs } from '@/lib/mkt/sse';
import { checkPersistentRateLimit, MKT_RATE_LIMITS, rateLimitHeaders, rateLimitResponse, withSecurityHeaders } from '@/lib/mkt/security';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const { id } = await params;
    const rl = await checkPersistentRateLimit(
      `observability:${context.userId}:${context.companyId}:${id}:status`,
      MKT_RATE_LIMITS.observability ?? { windowMs: 60_000, maxRequests: 60 },
    );
    if (!rl.allowed) return withSecurityHeaders(rateLimitResponse(rl));

    await getEstrategia(id, context);
    const loadPersistedEvent = async () => deriveSseEventFromJobs(
      (await getJobsByEstrategia(id, context.companyId)).map(convertToProcessingJob),
    );
    const bootstrapEvent = await loadPersistedEvent();

    const accept = request.headers.get('accept') ?? '';
    if (accept.includes('text/event-stream')) {
      const stream = createSseStream(id, bootstrapEvent, {
        persistedEventProvider: loadPersistedEvent,
      });
      const response = new Response(stream, {
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        },
      });
      const headers = rateLimitHeaders(rl);
      for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      withSecurityHeaders(response);
      response.headers.set('Cache-Control', 'no-cache');
      return response;
    }

    const response = Response.json({ status: bootstrapEvent?.stage ?? 'pending', event: bootstrapEvent });
    const headers = rateLimitHeaders(rl);
    for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
    return withSecurityHeaders(response);
  } catch (error) {
    return jsonError(error);
  }
}
