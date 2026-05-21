import { ingestLeadMailProviderEventDb } from '@/lib/leads/store-db';
import { contextOrResponse, jsonError } from '../../../_shared';

function isAuthorizedWebhook(request: Request) {
  const expected = process.env.LEADS_MAIL_WEBHOOK_SECRET?.trim();
  if (!expected) return true;

  const authorization = request.headers.get('authorization') ?? '';
  const bearer = authorization.toLowerCase().startsWith('bearer ') ? authorization.slice(7).trim() : '';
  const provided = request.headers.get('x-leads-webhook-secret') ?? bearer;
  return provided === expected;
}

export async function POST(request: Request) {
  if (!isAuthorizedWebhook(request)) {
    return Response.json({ code: 'UNAUTHORIZED_WEBHOOK', message: 'Invalid mail webhook secret.' }, { status: 401 });
  }

  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const result = await ingestLeadMailProviderEventDb(context, await request.json());
    return Response.json({ result }, { status: 202 });
  } catch (error) {
    return jsonError(error);
  }
}
