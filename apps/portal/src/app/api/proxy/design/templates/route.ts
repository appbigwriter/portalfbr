import { listTemplates } from '@/lib/design/store-db';
import { contextOrResponse, jsonError } from '../_shared';

export async function GET(request: Request) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    return Response.json({ templates: await listTemplates() });
  } catch (error) {
    return jsonError(error);
  }
}
