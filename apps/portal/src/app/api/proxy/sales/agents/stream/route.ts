import { listSalesAgents } from '@/lib/sales/store';
import { contextOrResponse, jsonError } from '../../_shared';

export async function GET(request: Request) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const snapshot = await listSalesAgents(context);
    const latestLog = snapshot.logs[0];
    const payload = [
      'retry: 5000',
      latestLog?.id ? `id: sales-agents:${latestLog.id}` : undefined,
      'event: agents_snapshot',
      `data: ${JSON.stringify({
        source: snapshot.source,
        reconnect: { mode: 'polling', retryMs: 5000, persistentBootstrap: true },
        total_agents: snapshot.agents.length,
        total_logs: snapshot.logs.length,
        agents: snapshot.agents,
        logs: snapshot.logs,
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
