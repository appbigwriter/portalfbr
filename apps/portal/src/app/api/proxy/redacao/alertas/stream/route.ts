import { listAlertas } from '@/lib/redacao/store-db';
import { contextOrResponse, jsonError } from '../../_shared';

export async function GET(request: Request) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const url = new URL(request.url);
    const resolvido = url.searchParams.get('resolvido');
    const filters: { nivel?: string; tipo?: string; resolvido?: boolean } = {
      resolvido: resolvido === null ? false : resolvido === 'true',
    };
    const nivel = url.searchParams.get('nivel');
    const tipo = url.searchParams.get('tipo');
    if (nivel) filters.nivel = nivel;
    if (tipo) filters.tipo = tipo;

    const alertas = await listAlertas(context, filters);

    const latestAlert = alertas[0];
    const payload = [
      'retry: 5000',
      latestAlert?.id ? `id: redacao-alertas:${latestAlert.id}` : undefined,
      'event: alertas_snapshot',
      `data: ${JSON.stringify({
        source: 'persisted-redacao-alertas',
        reconnect: { mode: 'polling', retryMs: 5000, persistentBootstrap: true },
        total: alertas.length,
        unresolved: alertas.filter((alerta) => !alerta.resolvido).length,
        alertas: alertas.slice(0, 20),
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
