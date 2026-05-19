import { listArtigos } from '@/lib/redacao/store-db';
import { contextOrResponse, jsonError } from '../_shared';

export async function GET(request: Request) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const result = await listArtigos(context, { etapa: ['publicado'], page_size: 100 });
    const metricas = {
      total_publicados: result.items.length,
      media_por_dia: result.items.length,
      artigo_mais_recente: result.items[0]?.id ?? null,
    };

    return Response.json({ publicados: result.items, metricas });
  } catch (error) {
    return jsonError(error);
  }
}

