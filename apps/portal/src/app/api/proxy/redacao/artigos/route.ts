import { listArtigos, createArtigo, parseArtigosQuery } from '@/lib/redacao/store-db';
import { contextOrResponse, jsonError } from '../_shared';

export async function GET(request: Request) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const result = await listArtigos(context, parseArtigosQuery(request.url));
    return Response.json({ artigos: result.items, pagination: result.pagination });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const artigo = await createArtigo(context, await request.json());
    return Response.json({ artigo }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

