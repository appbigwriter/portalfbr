import { listWorkspaceTasks } from '@/lib/click/store';
import { clickTaskStatuses, type ClickTaskStatus } from '@/lib/click/types';
import { contextOrResponse, jsonError } from '../_shared';

export async function GET(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const url = new URL(request.url);
    const status = url.searchParams.get('status');
    const assigneeId = url.searchParams.get('assignee_id');
    const dueBefore = url.searchParams.get('due_before');
    const dueAfter = url.searchParams.get('due_after');
    const tasks = await listWorkspaceTasks(context, {
      ...(assigneeId ? { assigneeId } : {}),
      ...(dueBefore ? { dueBefore } : {}),
      ...(dueAfter ? { dueAfter } : {}),
      ...(isClickTaskStatus(status) ? { status } : {}),
    });

    return Response.json({ tasks });
  } catch (error) {
    return jsonError(error);
  }
}

function isClickTaskStatus(value: string | null): value is ClickTaskStatus {
  return Boolean(value && clickTaskStatuses.includes(value as ClickTaskStatus));
}
