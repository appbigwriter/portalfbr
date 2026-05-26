import { emitPortalNotification } from '@/lib/portal-notifications';
import type { Alerta } from './types';

export async function emitRedacaoAlertNotification(alerta: Alerta, opts: { userId?: string } = {}) {
  if (alerta.nivel !== 'error') return { notification: null, deduped: false, skipped: true };

  const referenciaId = alerta.artigo_id ?? alerta.id;
  const link = `/redacao/alertas?nivel=error&tipo=${encodeURIComponent(alerta.tipo)}`;

  const result = await emitPortalNotification({
    empresaId: alerta.company_id,
    userId: opts.userId,
    modulo: 'redacao',
    tipo: alerta.tipo,
    titulo: 'Alerta critico da Redacao',
    mensagem: alerta.mensagem,
    link,
    referenciaId,
  });

  return { ...result, skipped: false };
}
