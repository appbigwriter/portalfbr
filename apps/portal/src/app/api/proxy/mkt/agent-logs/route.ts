import { checkObservabilityRateLimit, contextOrResponse, jsonError, jsonWithRateLimit } from '../_shared';
import { listAgentLogs } from '@/lib/mkt/store-db';

export async function GET(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const rl = await checkObservabilityRateLimit(context, 'agent-logs');
    if (rl instanceof Response) return rl;

    const url = new URL(request.url);
    const limit = Math.min(Number(url.searchParams.get('limit') ?? '50'), 200);
    const logs = await listAgentLogs(context, limit);
    return jsonWithRateLimit({ logs }, rl);
  } catch (error) {
    return jsonError(error);
  }
}
