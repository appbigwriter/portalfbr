import { contextOrResponse, jsonError } from '../_shared';
import { processDueDealClosedRetries } from '@/lib/click/store';

export async function POST(request: Request) {
  const authHeader = request.headers.get('authorization');
  const authError = validateRetryWorkerAuth(authHeader);
  if (authError) return authError;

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

function validateRetryWorkerAuth(authHeader: string | null): Response | null {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const isDevelopment = process.env.NODE_ENV === 'development';

  if (!cronSecret && !isDevelopment) {
    return Response.json({
      code: 'CLICK_RETRY_WORKER_SECRET_NOT_CONFIGURED',
      message: 'CRON_SECRET is required to run Click deal.closed retries outside development.',
    }, { status: 503 });
  }

  if (!isDevelopment && authHeader !== `Bearer ${cronSecret}`) {
    return Response.json({ message: 'Unauthorized' }, { status: 401 });
  }

  return null;
}
