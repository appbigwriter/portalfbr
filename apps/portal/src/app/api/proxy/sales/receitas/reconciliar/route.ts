import { runReconciliation } from '@/lib/sales/store';
import { contextOrResponse, jsonError, jsonSuccess } from '../../_shared';

export async function POST(request: Request) {
  const contextOr = contextOrResponse(request);
  if (contextOr instanceof Response) return contextOr;
  const { userId } = contextOr;
  const companyId = contextOr.companyId;
  const context = { companyId, userId, moduleSource: 'fbr-portal' };

  try {
    const reconciles = await runReconciliation(context);
    return jsonSuccess(reconciles);
  } catch (error) {
    return jsonError(error);
  }
}
