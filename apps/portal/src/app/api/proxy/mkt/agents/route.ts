import { checkObservabilityRateLimit, contextOrResponse, jsonError, jsonWithRateLimit } from '../_shared';
import { getAgentsByEmpresa } from '@/lib/mkt/store-db';

export async function GET(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const rl = await checkObservabilityRateLimit(context, 'agents');
    if (rl instanceof Response) return rl;

    const agentsData = await getAgentsByEmpresa(context);
    return jsonWithRateLimit({ agents: agentsData }, rl);
  } catch (error) {
    return jsonError(error);
  }
}
