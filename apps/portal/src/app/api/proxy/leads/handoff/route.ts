import { handoffToClickDb, recordLeadHandoffDeliveryDb } from '@/lib/leads/store-db';
import { POST as postLeadQualifiedToClick } from '@/app/api/proxy/click/deals/from-lead/route';
import { contextOrResponse, jsonError } from '../_shared';

function nextRetryAt() {
  return new Date(Date.now() + 5 * 60 * 1000).toISOString();
}

function clickLeadQualifiedRouteUrl(requestUrl: string) {
  return new URL('/api/proxy/click/deals/from-lead', requestUrl).toString();
}

export async function POST(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  let leadId: string | undefined;
  let handoff: Awaited<ReturnType<typeof handoffToClickDb>> | undefined;

  try {
    const body = await request.json();
    leadId = body.lead_id as string;
    if (!leadId) return Response.json({ code: 'BAD_REQUEST', message: 'lead_id is required.' }, { status: 400 });

    handoff = await handoffToClickDb(context, leadId);
    const clickResponse = await postLeadQualifiedToClick(
      new Request(clickLeadQualifiedRouteUrl(request.url), {
        body: JSON.stringify(handoff),
        headers: {
          'content-type': 'application/json',
          'x-company-id': context.companyId,
          'x-module-source': 'leads',
          'x-user-id': context.userId,
        },
        method: 'POST',
      }),
    );

    const clickPayload = await clickResponse.json() as Record<string, unknown>;
    const clickDeal = clickPayload.deal as Record<string, unknown> | undefined;
    const delivered = clickResponse.ok;
    const retryable = !delivered && clickResponse.status >= 500;
    const delivery = await recordLeadHandoffDeliveryDb(context, {
      leadId,
      eventPayload: handoff,
      status: delivered ? 'sent' : retryable ? 'retry_pending' : 'failed',
      clickDealId: typeof clickDeal?.id === 'string' ? clickDeal.id : null,
      httpStatus: clickResponse.status,
      responseBody: clickPayload,
      errorMessage: delivered ? null : String(clickPayload.message ?? clickPayload.code ?? 'Click handoff failed.'),
      nextAttemptAt: retryable ? nextRetryAt() : null,
    });

    return Response.json(
      {
        deal_id: typeof clickDeal?.id === 'string' ? clickDeal.id : undefined,
        click: clickDeal,
        created: clickPayload.created,
        delivery,
        handoff,
      },
      { status: clickResponse.status },
    );
  } catch (error) {
    if (leadId && handoff) {
      try {
        await recordLeadHandoffDeliveryDb(context, {
          leadId,
          eventPayload: handoff,
          status: 'retry_pending',
          errorMessage: error instanceof Error ? error.message : String(error),
          nextAttemptAt: nextRetryAt(),
        });
      } catch {
        // Preserve the original handoff failure response.
      }
    }
    return jsonError(error);
  }
}
