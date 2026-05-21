import { checkObservabilityRateLimit, contextOrResponse, jsonError, jsonWithRateLimit } from '../_shared';
import { listNotifications, markNotificationRead } from '@/lib/mkt/notifications';

export async function GET(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const rl = await checkObservabilityRateLimit(context, 'notifications');
    if (rl instanceof Response) return rl;

    const url = new URL(request.url);
    const unreadOnly = url.searchParams.get('unread') === 'true';
    const items = await listNotifications(context.companyId, { userId: context.userId, unreadOnly });
    return jsonWithRateLimit({ notifications: items }, rl);
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const rl = await checkObservabilityRateLimit(context, 'notifications:read');
    if (rl instanceof Response) return rl;

    const body = await request.json();
    const { notification_id } = body as { notification_id?: string };
    if (!notification_id) {
      return jsonWithRateLimit({ code: 'BAD_REQUEST', message: 'notification_id required.' }, rl, { status: 400 });
    }
    const marked = await markNotificationRead(notification_id, context.companyId);
    return jsonWithRateLimit({ ok: marked }, rl);
  } catch (error) {
    return jsonError(error);
  }
}
