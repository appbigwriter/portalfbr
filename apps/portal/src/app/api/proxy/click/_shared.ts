import { ZodError } from 'zod';
import { getClickRequestContext } from '@/lib/click/context';

export async function contextOrResponse(request: Request) {
  return getClickRequestContext(request);
}

export function jsonError(error: unknown) {
  if (error instanceof ZodError) {
    return Response.json({ code: 'VALIDATION_ERROR', issues: error.issues }, { status: 400 });
  }

  const errorMessage = error instanceof Error ? error.message : String(error);
  const errorStack = error instanceof Error ? error.stack : undefined;
  return Response.json({ code: 'CLICK_PROXY_ERROR', message: errorMessage, stack: errorStack }, { status: 500 });
}
