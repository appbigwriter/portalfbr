import { getAgentPanel } from '@/lib/social/store-db';
import { contextOrResponse, jsonError } from '../../_shared';

export async function GET(request: Request) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const panel = await getAgentPanel(context);
    const payload = [
      'retry: 5000',
      'event: agent_status',
      `data: ${JSON.stringify({
        source: 'persisted-social-agent-logs',
        reconnect: { mode: 'polling', retryMs: 5000, persistentBootstrap: true },
        slots: panel.slots,
        events: panel.events.slice(0, 5),
      })}`,
      '',
      'event: done',
      'data: {}',
      '',
    ].join('\n');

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
