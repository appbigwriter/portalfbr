import { z } from 'zod';
import { importRssSources } from '@/lib/redacao/store-db';
import { contextOrResponse, jsonError } from '../../_shared';

const RssImportSchema = z.object({
  fonte_id: z.string().uuid().optional(),
  limit_per_fonte: z.number().int().positive().max(20).optional(),
});

export async function POST(request: Request) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const body = await request.json().catch(() => ({}));
    const options = RssImportSchema.parse(body);
    return Response.json({
      result: await importRssSources(context, {
        ...(options.fonte_id ? { fonte_id: options.fonte_id } : {}),
        ...(options.limit_per_fonte ? { limit_per_fonte: options.limit_per_fonte } : {}),
      }),
    });
  } catch (error) {
    return jsonError(error);
  }
}
