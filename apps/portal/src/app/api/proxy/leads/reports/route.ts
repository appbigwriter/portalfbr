import { listReportsDb } from '@/lib/leads/store-db';
import { contextOrResponse, jsonError } from '../_shared';

export async function GET(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    return Response.json({ reports: await listReportsDb(context) });
  } catch (error) {
    return jsonError(error);
  }
}
