import {
  emitPortalNotification,
  listPortalNotifications,
  markPortalNotificationRead,
  PortalNotificationInputSchema,
} from '@/lib/portal-notifications';
import { contextOrResponse, jsonError } from '../redacao/_shared';

export async function GET(request: Request) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const url = new URL(request.url);
    const filters: { userId?: string; modulo?: string; unreadOnly?: boolean; includeExpired?: boolean } = {
      userId: context.userId,
      unreadOnly: url.searchParams.get('unread') === 'true',
      includeExpired: url.searchParams.get('include_expired') === 'true',
    };
    const modulo = url.searchParams.get('modulo');
    if (modulo) filters.modulo = modulo;

    const notifications = await listPortalNotifications(context.companyId, filters);
    return Response.json({ notifications });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const body = await request.json();
    const input = PortalNotificationInputSchema.parse({
      empresaId: body.empresa_id ?? body.empresaId ?? context.companyId,
      userId: body.user_id ?? body.userId ?? context.userId,
      modulo: body.modulo ?? body.module ?? 'portal',
      tipo: body.tipo,
      titulo: body.titulo,
      mensagem: body.mensagem,
      link: body.link,
      referenciaId: body.referencia_id ?? body.referenciaId,
    });
    const result = await emitPortalNotification(input);
    return Response.json(result, { status: result.deduped ? 200 : 201 });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const body = await request.json();
    const notificationId = body.notification_id ?? body.id;
    if (!notificationId) {
      return Response.json({ code: 'BAD_REQUEST', message: 'notification_id is required.' }, { status: 400 });
    }
    return Response.json({ marked: await markPortalNotificationRead(notificationId, context.companyId) });
  } catch (error) {
    return jsonError(error);
  }
}
