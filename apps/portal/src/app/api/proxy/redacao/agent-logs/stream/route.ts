import { listArtigoLogs } from '@/lib/redacao/store-db';
import { contextOrResponse, jsonError } from '../../_shared';

export async function GET(request: Request) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const url = new URL(request.url);
    const artigoId = url.searchParams.get('artigo_id') ?? undefined;
    const agent = url.searchParams.get('agent') ?? undefined;
    const limitParam = Number(url.searchParams.get('limit') ?? 20);
    const limit = Number.isFinite(limitParam) ? Math.min(Math.max(limitParam, 1), 100) : 20;
    const filters: { artigoId?: string; agent?: string; limit: number } = { limit };
    if (artigoId) filters.artigoId = artigoId;
    if (agent) filters.agent = agent;
    const logs = await listArtigoLogs(context, filters);
    const latestLog = logs[0];
    const payload = [
      'retry: 5000',
      latestLog?.id ? `id: redacao-logs:${latestLog.id}` : undefined,
      'event: logs_snapshot',
      `data: ${JSON.stringify({
        source: 'persisted-redacao-article-history',
        reconnect: { mode: 'polling', retryMs: 5000, persistentBootstrap: true },
        filters: { artigo_id: artigoId ?? null, agent: agent ?? null },
        total: logs.length,
        logs,
      })}`,
      '',
      'event: done',
      'data: {}',
      '',
    ].filter((line) => line !== undefined).join('\n');

    return new Response(payload, {
      headers: {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        'x-accel-buffering': 'no',
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
