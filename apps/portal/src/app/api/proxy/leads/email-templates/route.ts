import { createEmailTemplateDb, listEmailTemplatesDb } from '@/lib/leads/store-db';
import { contextOrResponse, jsonError } from '../_shared';

export async function GET(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const url = new URL(request.url);
    const icpId = url.searchParams.get('icp_id') ?? undefined;
    return Response.json({ templates: await listEmailTemplatesDb(context, icpId) });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    return Response.json({ template: await createEmailTemplateDb(context, await request.json()) }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
