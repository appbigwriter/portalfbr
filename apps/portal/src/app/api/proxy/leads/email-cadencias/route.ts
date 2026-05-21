import { createEmailCadenciaDb, listEmailCadenciasDb } from '@/lib/leads/store-db';
import { contextOrResponse, jsonError } from '../_shared';

export async function GET(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const url = new URL(request.url);
    const leadId = url.searchParams.get('lead_id') ?? undefined;
    return Response.json({ cadencias: await listEmailCadenciasDb(context, leadId) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    return Response.json({ cadencia: await createEmailCadenciaDb(context, await request.json()) }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
