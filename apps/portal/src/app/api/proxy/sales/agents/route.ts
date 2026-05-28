import { listSalesAgents } from '@/lib/sales/store';
import { contextOrResponse, jsonError, jsonSuccess } from '../_shared';

export async function GET(request: Request) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    return jsonSuccess(await listSalesAgents(context));
  } catch (error) {
    return jsonError(error);
  }
}
