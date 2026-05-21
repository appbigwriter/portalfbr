import { listBrandKits } from '@/lib/social/store-db';
import { contextOrResponse, jsonError } from '../_shared';

export async function GET(request: Request) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    return Response.json({ brand_kits: await listBrandKits(context) });
  } catch (error) {
    return jsonError(error);
  }
}
