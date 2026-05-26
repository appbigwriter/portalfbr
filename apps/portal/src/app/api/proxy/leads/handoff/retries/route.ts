import {
  listDueLeadHandoffRetriesDb,
  recordLeadHandoffDeliveryDb,
} from '@/lib/leads/store-db';
import { POST as postLeadQualifiedToClick } from '@/app/api/proxy/click/deals/from-lead/route';
import { contextOrResponse, jsonError } from '../../_shared';
import type { LeadHandoffDelivery, LeadQualifiedEvent } from '@/lib/leads/types';

function nextRetryAt(attempt: number) {
  const delayMs = 5 * 60 * 1000 * 2 ** Math.max(attempt - 1, 0);
  return new Date(Date.now() + delayMs).toISOString();
}

function terminalFailure(attempt: number) {
  return attempt >= 3;
}

function clickLeadQualifiedRouteUrl(requestUrl: string) {
  return new URL('/api/proxy/click/deals/from-lead', requestUrl).toString();
}

export async function POST(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const body = await request.json().catch(() => ({})) as { limit?: number };
    const retryOptions = typeof body.limit === 'number' ? { limit: body.limit } : {};
    const pending = await listDueLeadHandoffRetriesDb(context, retryOptions);
    const results = [];
    const clickRouteUrl = clickLeadQualifiedRouteUrl(request.url);

    for (const delivery of pending) {
      const result = await retryLeadHandoffDelivery(context, delivery, clickRouteUrl);
      results.push(result);
    }

    return Response.json({
      processed: results.length,
      results,
    });
  } catch (error) {
    return jsonError(error);
  }
}

async function retryLeadHandoffDelivery(
  context: Awaited<ReturnType<typeof contextOrResponse>>,
  delivery: LeadHandoffDelivery,
  clickRouteUrl: string,
) {
  if (context instanceof Response) throw context;

  const nextAttempt = delivery.attempt + 1;
  const payload = delivery.event_payload as LeadQualifiedEvent;

  try {
    const clickResponse = await postLeadQualifiedToClick(
      new Request(clickRouteUrl, {
        body: JSON.stringify(payload),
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
    const retryable = !delivered && clickResponse.status >= 500 && !terminalFailure(nextAttempt);
    const status = delivered ? 'sent' : retryable ? 'retry_pending' : 'failed';

    const recorded = await recordLeadHandoffDeliveryDb(context, {
      leadId: delivery.lead_id,
      eventPayload: payload,
      status,
      clickDealId: typeof clickDeal?.id === 'string' ? clickDeal.id : null,
      httpStatus: clickResponse.status,
      responseBody: clickPayload,
      errorMessage: delivered ? null : String(clickPayload.message ?? clickPayload.code ?? 'Click handoff retry failed.'),
      attempt: nextAttempt,
      nextAttemptAt: retryable ? nextRetryAt(nextAttempt) : null,
    });

    return {
      lead_id: delivery.lead_id,
      previous_delivery_id: delivery.id,
      delivery_id: recorded.id,
      status: recorded.status,
      attempt: recorded.attempt,
    };
  } catch (error) {
    const retryable = !terminalFailure(nextAttempt);
    const recorded = await recordLeadHandoffDeliveryDb(context, {
      leadId: delivery.lead_id,
      eventPayload: payload,
      status: retryable ? 'retry_pending' : 'failed',
      errorMessage: error instanceof Error ? error.message : String(error),
      attempt: nextAttempt,
      nextAttemptAt: retryable ? nextRetryAt(nextAttempt) : null,
    });

    return {
      lead_id: delivery.lead_id,
      previous_delivery_id: delivery.id,
      delivery_id: recorded.id,
      status: recorded.status,
      attempt: recorded.attempt,
    };
  }
}
