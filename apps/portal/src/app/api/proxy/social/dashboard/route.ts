import { getDashboardSnapshot } from '@/lib/social/store-db';
import { contextOrResponse, jsonError } from '../_shared';

export async function GET(request: Request) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    return Response.json({ dashboard: await getDashboardSnapshot(context) });
  } catch (error) {
    return jsonError(error);
  }
}
