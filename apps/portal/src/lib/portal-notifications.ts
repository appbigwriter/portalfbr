import { z } from 'zod';

export const PortalNotificationSchema = z.object({
  id: z.string().uuid(),
  empresaId: z.string().uuid(),
  userId: z.string().uuid().optional(),
  modulo: z.string().min(1),
  tipo: z.string().min(1),
  titulo: z.string().min(1),
  mensagem: z.string().min(1),
  link: z.string().min(1).optional(),
  referenciaId: z.string().optional(),
  lida: z.boolean(),
  deliveryStatus: z.enum(['pending', 'sent', 'failed']),
  retryCount: z.number().int().nonnegative(),
  expiresAt: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type PortalNotification = z.infer<typeof PortalNotificationSchema>;

export const PortalNotificationInputSchema = z.object({
  empresaId: z.string().uuid(),
  userId: z.string().uuid().optional(),
  modulo: z.string().min(1),
  tipo: z.string().min(1),
  titulo: z.string().min(1),
  mensagem: z.string().min(1),
  link: z.string().min(1).optional(),
  referenciaId: z.string().optional(),
});
export type PortalNotificationInput = z.infer<typeof PortalNotificationInputSchema>;

export type EmitPortalNotificationResult = {
  notification: PortalNotification;
  deduped: boolean;
};

type PortalNotificationRow = {
  id: string;
  empresa_id: string;
  user_id?: string | null;
  modulo: string;
  tipo: string;
  titulo: string;
  mensagem: string;
  link?: string | null;
  referencia_id?: string | null;
  lida: boolean;
  delivery_status: 'pending' | 'sent' | 'failed';
  retry_count: number;
  expires_at: string;
  created_at: string;
  updated_at: string;
};

let fixtureNotifications: PortalNotification[] = [];

function useFixtureStore() {
  return process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST_WORKER_ID);
}

function nowDate() {
  return new Date();
}

function addDays(date: Date, days: number) {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function isInsideDedupeWindow(createdAt: string, now: Date) {
  return now.getTime() - new Date(createdAt).getTime() <= 60 * 60 * 1000;
}

function matchesDedupe(input: PortalNotificationInput, notification: PortalNotification, now: Date) {
  if (notification.empresaId !== input.empresaId) return false;
  if (notification.modulo !== input.modulo) return false;
  if (notification.tipo !== input.tipo) return false;
  if (notification.referenciaId !== input.referenciaId) return false;
  return isInsideDedupeWindow(notification.createdAt, now);
}

function mapNotification(row: PortalNotificationRow): PortalNotification {
  return {
    id: row.id,
    empresaId: row.empresa_id,
    userId: row.user_id ?? undefined,
    modulo: row.modulo,
    tipo: row.tipo,
    titulo: row.titulo,
    mensagem: row.mensagem,
    link: row.link ?? undefined,
    referenciaId: row.referencia_id ?? undefined,
    lida: row.lida,
    deliveryStatus: row.delivery_status,
    retryCount: row.retry_count,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toRow(notification: PortalNotification): PortalNotificationRow {
  return {
    id: notification.id,
    empresa_id: notification.empresaId,
    user_id: notification.userId ?? null,
    modulo: notification.modulo,
    tipo: notification.tipo,
    titulo: notification.titulo,
    mensagem: notification.mensagem,
    link: notification.link ?? null,
    referencia_id: notification.referenciaId ?? null,
    lida: notification.lida,
    delivery_status: notification.deliveryStatus,
    retry_count: notification.retryCount,
    expires_at: notification.expiresAt,
    created_at: notification.createdAt,
    updated_at: notification.updatedAt,
  };
}

export async function emitPortalNotification(input: PortalNotificationInput): Promise<EmitPortalNotificationResult> {
  const parsed = PortalNotificationInputSchema.parse(input);
  const now = nowDate();

  if (useFixtureStore()) {
    const existing = fixtureNotifications.find((notification) => matchesDedupe(parsed, notification, now));
    if (existing) return { notification: existing, deduped: true };

    const notification: PortalNotification = {
      id: crypto.randomUUID(),
      ...parsed,
      lida: false,
      deliveryStatus: 'sent',
      retryCount: 0,
      expiresAt: addDays(now, 7).toISOString(),
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    };
    fixtureNotifications.unshift(notification);
    return { notification, deduped: false };
  }

  const supabase = await getSupabaseClient();
  const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
  let dedupeQuery = supabase
    .from('notificacoes')
    .select('*')
    .eq('empresa_id', parsed.empresaId)
    .eq('modulo', parsed.modulo)
    .eq('tipo', parsed.tipo)
    .gte('created_at', oneHourAgo)
    .order('created_at', { ascending: false })
    .limit(1);

  if (parsed.referenciaId) {
    dedupeQuery = dedupeQuery.eq('referencia_id', parsed.referenciaId);
  } else {
    dedupeQuery = dedupeQuery.is('referencia_id', null);
  }

  const { data: existing, error: dedupeError } = await dedupeQuery.maybeSingle();
  if (dedupeError) throw new Error(dedupeError.message);
  if (existing) return { notification: mapNotification(existing as PortalNotificationRow), deduped: true };

  const row = toRow({
    id: crypto.randomUUID(),
    ...parsed,
    lida: false,
    deliveryStatus: 'sent',
    retryCount: 0,
    expiresAt: addDays(now, 7).toISOString(),
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  });

  const { data, error } = await supabase.from('notificacoes').insert(row).select().single();
  if (error) throw new Error(error.message);
  return { notification: mapNotification(data as PortalNotificationRow), deduped: false };
}

export async function listPortalNotifications(
  empresaId: string,
  filters: { userId?: string; modulo?: string; unreadOnly?: boolean; includeExpired?: boolean } = {},
) {
  const now = nowDate().toISOString();

  if (useFixtureStore()) {
    return fixtureNotifications
      .filter((notification) => notification.empresaId === empresaId)
      .filter((notification) => !filters.modulo || notification.modulo === filters.modulo)
      .filter((notification) => !filters.unreadOnly || !notification.lida)
      .filter((notification) => !filters.userId || !notification.userId || notification.userId === filters.userId)
      .filter((notification) => filters.includeExpired || notification.expiresAt > now)
      .slice(0, 50);
  }

  const supabase = await getSupabaseClient();
  let query = supabase
    .from('notificacoes')
    .select('*')
    .eq('empresa_id', empresaId)
    .order('created_at', { ascending: false })
    .limit(50);

  if (filters.modulo) query = query.eq('modulo', filters.modulo);
  if (filters.unreadOnly) query = query.eq('lida', false);
  if (filters.userId) query = query.or(`user_id.is.null,user_id.eq.${filters.userId}`);
  if (!filters.includeExpired) query = query.gt('expires_at', now);

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return ((data as PortalNotificationRow[] | null) ?? []).map(mapNotification);
}

export async function markPortalNotificationRead(notificationId: string, empresaId: string) {
  if (useFixtureStore()) {
    const notification = fixtureNotifications.find((item) => item.id === notificationId && item.empresaId === empresaId);
    if (!notification) return false;
    notification.lida = true;
    notification.updatedAt = nowDate().toISOString();
    return true;
  }

  const supabase = await getSupabaseClient();
  const { data, error } = await supabase
    .from('notificacoes')
    .update({ lida: true, updated_at: nowDate().toISOString() })
    .eq('id', notificationId)
    .eq('empresa_id', empresaId)
    .select('id')
    .maybeSingle();

  if (error) throw new Error(error.message);
  return Boolean(data);
}

export function resetPortalNotificationsForTests() {
  fixtureNotifications = [];
}

async function getSupabaseClient() {
  const { createSupabaseServerClient } = await import('./supabase-admin');
  return createSupabaseServerClient();
}
