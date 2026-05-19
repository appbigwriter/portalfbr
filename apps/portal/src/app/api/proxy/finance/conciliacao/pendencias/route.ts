import { listPendingReconciliation } from '@/lib/finance/store-db';
import { contextOrResponse, jsonError, jsonList } from '../../_shared';

export async function GET(request: Request) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const result = await listPendingReconciliation(context);
    return jsonList(result.items, { total: result.total });
  } catch (error) {
    return jsonError(error);
  }
}
