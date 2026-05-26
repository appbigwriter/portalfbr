import { fileURLToPath } from 'node:url';
import { GET as listSocialJobs } from '../app/api/proxy/social/jobs/route';
import { PATCH as updateSocialJobStatus } from '../app/api/proxy/social/jobs/[id]/route';
import type { SocialJobStatus } from '../lib/social/types';

const DEFAULT_IDLE_POLL_MS = 3000;
const DEFAULT_ERROR_POLL_MS = 5000;

const NEXT_STATUS: Partial<Record<SocialJobStatus, SocialJobStatus>> = {
  fila: 'brand_kit',
  brand_kit: 'templates',
  templates: 'assets',
  assets: 'composicao',
  composicao: 'render',
  render: 'quality_check',
  quality_check: 'storage',
  storage: 'revisao',
};

export type SocialWorkerBatchOptions = {
  limit?: number;
  origin?: string;
  companyId?: string;
  userId?: string;
};

export type SocialWorkerBatchResult = {
  processed: number;
  results: Array<{ id: string; from: SocialJobStatus; to: SocialJobStatus }>;
};

export async function runSocialWorkerBatch(options: SocialWorkerBatchOptions = {}): Promise<SocialWorkerBatchResult> {
  const origin = resolveWorkerOrigin(options.origin);
  const headers = buildWorkerHeaders(options);
  const pageSize = Math.max(1, options.limit ?? 5);
  const pendingStatuses = Object.keys(NEXT_STATUS).join(',');

  const listResponse = await listSocialJobs(new Request(
    new URL(`/api/proxy/social/jobs?status=${pendingStatuses}&page_size=${pageSize}`, origin),
    { headers },
  ));
  const listBody = await readJsonResponse(listResponse) as {
    jobs?: Array<{ id?: string; status?: SocialJobStatus }>;
  };
  if (!listResponse.ok) {
    throw new Error(responseMessage(listBody, `Social job batch failed with status ${listResponse.status}`));
  }

  const results: SocialWorkerBatchResult['results'] = [];
  for (const job of listBody.jobs ?? []) {
    if (!job.id || !job.status) continue;
    const nextStatus = NEXT_STATUS[job.status];
    if (!nextStatus) continue;

    const updateResponse = await updateSocialJobStatus(
      new Request(
        new URL(`/api/proxy/social/jobs/${job.id}`, origin),
        {
          body: JSON.stringify({ status: nextStatus }),
          headers,
          method: 'PATCH',
        },
      ),
      { params: Promise.resolve({ id: job.id }) },
    );
    const updateBody = await readJsonResponse(updateResponse);
    if (!updateResponse.ok) {
      throw new Error(responseMessage(updateBody, `Social job ${job.id} status update failed with status ${updateResponse.status}`));
    }
    results.push({ id: job.id, from: job.status, to: nextStatus });
  }

  return { processed: results.length, results };
}

export async function startSocialWorkerLoop(options: SocialWorkerBatchOptions & {
  idlePollMs?: number;
  errorPollMs?: number;
  shouldContinue?: () => boolean;
} = {}) {
  const idlePollMs = options.idlePollMs ?? DEFAULT_IDLE_POLL_MS;
  const errorPollMs = options.errorPollMs ?? DEFAULT_ERROR_POLL_MS;
  const shouldContinue = options.shouldContinue ?? (() => true);

  while (shouldContinue()) {
    try {
      const result = await runSocialWorkerBatch(options);
      if (result.processed === 0) {
        await sleep(idlePollMs);
      }
    } catch (error) {
      console.error('[FBR-Social Worker] Batch failed:', error);
      await sleep(errorPollMs);
    }
  }
}

function buildWorkerHeaders(options: SocialWorkerBatchOptions) {
  const companyId = options.companyId ?? process.env.SOCIAL_WORKER_COMPANY_ID;
  const userId = options.userId ?? process.env.SOCIAL_WORKER_USER_ID;

  if (!companyId || !userId) {
    throw new Error('SOCIAL_WORKER_COMPANY_ID and SOCIAL_WORKER_USER_ID are required for the Social worker context.');
  }

  return new Headers({
    'content-type': 'application/json',
    'x-company-id': companyId,
    'x-module-source': 'social-worker',
    'x-user-id': userId,
  });
}

function resolveWorkerOrigin(origin?: string) {
  const resolved = origin ?? process.env.SOCIAL_WORKER_ORIGIN ?? process.env.APP_URL ?? process.env.NEXTAUTH_URL;
  if (!resolved) {
    throw new Error('SOCIAL_WORKER_ORIGIN, APP_URL, or NEXTAUTH_URL is required for the Social worker route origin.');
  }

  return resolved;
}

async function readJsonResponse(response: Response) {
  return await response.json().catch(() => ({}));
}

function responseMessage(body: unknown, fallback: string) {
  if (!body || typeof body !== 'object') return fallback;
  const value = body as { message?: unknown; code?: unknown };
  return String(value.message ?? value.code ?? fallback);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isMainModule() {
  return Boolean(process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]);
}

if (isMainModule()) {
  void startSocialWorkerLoop();
}
