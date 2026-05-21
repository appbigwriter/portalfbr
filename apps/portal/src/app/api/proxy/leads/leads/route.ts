import { createLeadDb, listLeadsDb, parseLeadsQueryDb, updateLeadDb, updateLeadStageDb } from '@/lib/leads/store-db';
import { contextOrResponse, jsonError } from '../_shared';

export async function GET(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const result = await listLeadsDb(context, parseLeadsQueryDb(request.url));
    return Response.json({ leads: result.items, pagination: result.pagination });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    return Response.json({ lead: await createLeadDb(context, await request.json()) }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const body = await request.json();
    const id = body.id as string;
    if (!id) return Response.json({ code: 'BAD_REQUEST', message: 'id is required.' }, { status: 400 });

    if (typeof body.etapa === 'string') {
      const reason = typeof body.reason === 'string'
        ? body.reason
        : (typeof body.motivo === 'string' ? body.motivo : undefined);
      return Response.json({ lead: await updateLeadStageDb(context, id, body.etapa, { reason }) });
    }

    const data = Object.fromEntries(Object.entries(body).filter(([key]) => key !== 'id'));
    return Response.json({ lead: await updateLeadDb(context, id, data) });
  } catch (error) {
    return jsonError(error);
  }
}
