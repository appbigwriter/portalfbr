import { processLeadCadenceBatchDb } from '@/lib/leads/store-db';
import { contextOrResponse, jsonError } from '../../../_shared';

function authorizedN8nRequest(request: Request) {
  const configuredSecret = process.env.N8N_WEBHOOK_SECRET?.trim();
  if (!configuredSecret) return true;

  return request.headers.get('x-n8n-secret') === configuredSecret;
}

export async function POST(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  if (!authorizedN8nRequest(request)) {
    return Response.json({ code: 'UNAUTHORIZED_N8N_WEBHOOK', message: 'Invalid n8n webhook secret.' }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const limit = typeof body.limit === 'number' ? body.limit : undefined;
    const nowIso = typeof body.nowIso === 'string' ? body.nowIso : undefined;
    const result = await processLeadCadenceBatchDb(context, { limit, nowIso });

    return Response.json({ result });
  } catch (error) {
    return jsonError(error);
  }
}
