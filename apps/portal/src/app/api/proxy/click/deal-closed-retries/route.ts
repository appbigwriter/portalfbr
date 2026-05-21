import { contextOrResponse, jsonError } from '../_shared';
import { processDueDealClosedRetries } from '@/lib/click/store';

export async function POST(request: Request) {
  const authHeader = request.headers.get('authorization');
  if (authHeader !== `Bearer ${process.env.CRON_SECRET || 'dev-secret'}` && process.env.NODE_ENV !== 'development') {
    return Response.json({ message: 'Unauthorized' }, { status: 401 });
  }

  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const url = new URL(request.url);
    const limit = Number(url.searchParams.get('limit') ?? 5);
    const result = await processDueDealClosedRetries(context, {
      limit: Number.isFinite(limit) && limit > 0 ? limit : 5,
    });

    return Response.json({
      message: 'Processed Click deal.closed retries',
      processed: result.processed,
      retries: result.retries,
    });
  } catch (error) {
    return jsonError(error);
  }
}
