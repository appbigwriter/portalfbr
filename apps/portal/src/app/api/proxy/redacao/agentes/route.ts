import { listAgentes } from '@/lib/redacao/store-db';
import { jsonError } from '../_shared';

export async function GET() {
  try {
    return Response.json({ agentes: await listAgentes() });
  } catch (error) {
    return jsonError(error);
  }
}

