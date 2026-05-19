import { createManualDeal, getKpis, listDeals } from '@/lib/click/store';
import { contextOrResponse, jsonError } from '../_shared';

export async function GET(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  return Response.json({ deals: await listDeals(context), kpis: await getKpis(context) });
}

export async function POST(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const deal = await createManualDeal(context, await request.json());
    return Response.json({ deal }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
