import { listDealDocuments, uploadDealDocument } from '@/lib/click/store';
import { contextOrResponse, jsonError } from '../../../_shared';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  const { id } = await params;
  const documents = await listDealDocuments(context, id);
  if (!documents) {
    return Response.json({ code: 'DEAL_NOT_FOUND', message: 'Deal not found.' }, { status: 404 });
  }

  return Response.json({ documents });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const { id } = await params;
    const contentType = request.headers.get('content-type') ?? '';
    const payload = contentType.includes('multipart/form-data')
      ? await documentPayloadFromFormData(request)
      : await request.json();
    const document = await uploadDealDocument(context, id, payload);
    if (!document) {
      return Response.json({ code: 'DEAL_NOT_FOUND', message: 'Deal not found.' }, { status: 404 });
    }

    return Response.json({ document }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}

async function documentPayloadFromFormData(request: Request) {
  const formData = await request.formData();
  const file = formData.get('file');

  if (!(file instanceof File)) {
    return { name: '', mimeType: '', size: 0 };
  }

  return {
    name: file.name,
    mimeType: file.type,
    size: file.size,
    data: await file.arrayBuffer(),
  };
}
