import { getDashboardKpis } from '@/lib/leads/store';
import { contextOrResponse, jsonError } from '../_shared';

export async function GET(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    return Response.json({ kpis: await getDashboardKpis(context) });
  } catch (error) {
    return jsonError(error);
  }
}
