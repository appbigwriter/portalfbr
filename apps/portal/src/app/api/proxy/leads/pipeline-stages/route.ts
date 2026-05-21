import { listSystemPipelineStagesDb } from '@/lib/leads/store-db';
import { jsonError } from '../_shared';

export async function GET() {
  try {
    return Response.json({ stages: listSystemPipelineStagesDb() });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST() {
  try {
    return Response.json({
      code: 'PIPELINE_STAGES_READ_ONLY',
      message: 'Lead pipeline stages are the official PRD lifecycle and cannot be mutated through this route.',
    }, { status: 405 });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH() {
  try {
    return Response.json({
      code: 'PIPELINE_STAGES_READ_ONLY',
      message: 'Lead pipeline stages are the official PRD lifecycle and cannot be mutated through this route.',
    }, { status: 405 });
  } catch (error) {
    return jsonError(error);
  }
}
