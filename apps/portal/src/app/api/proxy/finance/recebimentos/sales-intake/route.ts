import { processSalesIntake } from '@/lib/finance/store-db';
import { contextOrResponse, jsonError, jsonSuccess } from '../../_shared';

export async function POST(request: Request) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const receivable = await processSalesIntake(context, await request.json());
    return jsonSuccess(receivable, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
