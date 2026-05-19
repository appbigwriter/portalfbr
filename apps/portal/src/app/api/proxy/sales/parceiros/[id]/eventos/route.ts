import { NextRequest } from 'next/server';
import { listPartnerEvents } from '@/lib/sales/store';
import { contextOrResponse, jsonError, jsonSuccess } from '../../../_shared';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const contextOr = contextOrResponse(request);
  if (contextOr instanceof Response) return contextOr;

  try {
    const eventos = await listPartnerEvents(contextOr, id);
    return jsonSuccess(eventos);
  } catch (error) {
    return jsonError(error);
  }
}
