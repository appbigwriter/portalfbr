import { contextOrResponse, jsonError } from '../../../_shared';
import { getEstrategia, listVersoes } from '@/lib/mkt/store-db';
import { enqueueJob } from '@/lib/mkt/queue';
import { withSecurityHeaders, checkPersistentRateLimit, rateLimitHeaders, rateLimitResponse, MKT_RATE_LIMITS } from '@/lib/mkt/security';
import type { MIRReport } from '@/lib/mkt/types';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const { id } = await params;
    await getEstrategia(id, context);
    const versoes = await listVersoes(id, context);
    const latest = versoes[0];

    if (!latest) {
      return withSecurityHeaders(Response.json({ mir: null }));
    }

    const content = latest.conteudo as Record<string, unknown>;
    const mir = (content.mir_report as MIRReport) ?? null;

    return withSecurityHeaders(Response.json({ mir }));
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const { id } = await params;
    await getEstrategia(id, context);

    const rl = await checkPersistentRateLimit(
      `mir:${context.userId}:${context.companyId}:${id}`,
      MKT_RATE_LIMITS.mir ?? { windowMs: 60_000, maxRequests: 5 },
    );
    if (!rl.allowed) return withSecurityHeaders(rateLimitResponse(rl));

    const body = await request.json().catch(() => ({}));
    const versao = (body as { versao?: number }).versao ?? 1;

    const job = await enqueueJob('mir_generation', id, context.companyId, {
      versao,
      gerado_por: context.userId,
    });

    const resp = Response.json({
      status: 'pending',
      job_id: job.id,
      message: 'MIR generation job queued. Follow progress via MKT status SSE.',
    }, { status: 202 });
    const headers = rateLimitHeaders(rl);
    for (const [k, v] of Object.entries(headers)) resp.headers.set(k, v);
    return withSecurityHeaders(resp);
  } catch (error) {
    return jsonError(error);
  }
}
