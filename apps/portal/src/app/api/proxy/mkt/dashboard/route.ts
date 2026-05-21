import { checkObservabilityRateLimit, contextOrResponse, jsonError, jsonWithRateLimit } from '../_shared';
import { getDashboardKpis } from '@/lib/mkt/store-db';

export async function GET(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const rl = await checkObservabilityRateLimit(context, 'dashboard');
    if (rl instanceof Response) return rl;

    return jsonWithRateLimit({ kpis: await getDashboardKpis(context) }, rl);
  } catch (error) {
    return jsonError(error);
  }
}
