import { listJobs, createJob, parseSocialJobsQuery } from '@/lib/social/store-db';
import { contextOrResponse, jsonError } from '../_shared';

export async function GET(request: Request) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const result = await listJobs(context, parseSocialJobsQuery(request.url));
    return Response.json({ jobs: result.items, pagination: result.pagination, deprecated: true });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  const context = contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    return Response.json({ job: await createJob(context, await request.json()), deprecated: true }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
