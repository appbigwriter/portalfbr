import { z } from 'zod';
import { publishArtigoToWordPress } from '@/lib/redacao/store-db';
import { contextOrResponse, jsonError } from '../../../_shared';

const PublishWordPressSchema = z.object({
  status: z.enum(['publish', 'draft', 'pending']).optional(),
});

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const options = PublishWordPressSchema.parse(body);
    const result = await publishArtigoToWordPress(context, id, options);
    return Response.json(result, { status: 'error' in result ? 502 : 200 });
  } catch (error) {
    return jsonError(error);
  }
}
