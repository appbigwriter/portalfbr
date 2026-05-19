import { resolveAllAlertas } from '@/lib/redacao/store-db';
import { contextOrResponse, jsonError } from '../../_shared';

export async function PATCH(request: Request) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    return Response.json({ resolved: await resolveAllAlertas(context) });
  } catch (error) {
    return jsonError(error);
  }
}

