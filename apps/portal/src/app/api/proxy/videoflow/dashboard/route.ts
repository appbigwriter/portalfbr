import { getVideoFlowDashboardKpis, listConcepts, listProductions, listTemplates } from '@/lib/videoflow/store-db';
import { contextOrResponse, jsonError } from '../_shared';

export async function GET(request: Request) {
  const contextOr = contextOrResponse(request);
  if (contextOr instanceof Response) return contextOr;
  const { userId } = contextOr;
  const companyId = contextOr.companyId;
  const context = { companyId, userId, moduleSource: 'fbr-portal' };

  try {
    const [kpis, productionsResult, templates, concepts] = await Promise.all([
      getVideoFlowDashboardKpis(context),
      listProductions(context),
      listTemplates(context),
      listConcepts(context),
    ]);
    return Response.json({
      kpis,
      productions: productionsResult.items,
      templates,
      concepts,
    });
  } catch (error) {
    return jsonError(error);
  }
}
