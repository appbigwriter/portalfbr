import { fileURLToPath } from 'node:url';
import { POST as processLeadCadenceBatch } from '../app/api/proxy/leads/webhooks/n8n/cadencia/route';
import { POST as processLeadHandoffRetries } from '../app/api/proxy/leads/handoff/retries/route';

const DEFAULT_IDLE_POLL_MS = 3000;
const DEFAULT_ERROR_POLL_MS = 5000;

export type LeadWorkerBatchOptions = {
  cadenceLimit?: number;
  handoffRetryLimit?: number;
  nowIso?: string;
  origin?: string;
  companyId?: string;
  userId?: string;
};

export type LeadWorkerBatchResult = {
  cadence: unknown;
  handoffRetries: unknown;
  processed: number;
};

export async function runLeadWorkerBatch(options: LeadWorkerBatchOptions = {}): Promise<LeadWorkerBatchResult> {
  const origin = resolveWorkerOrigin(options.origin);
  const headers = buildWorkerHeaders(options);

  const cadenceResponse = await processLeadCadenceBatch(new Request(
    new URL('/api/proxy/leads/webhooks/n8n/cadencia', origin),
    {
      body: JSON.stringify({
        ...(typeof options.cadenceLimit === 'number' ? { limit: options.cadenceLimit } : {}),
        ...(options.nowIso ? { nowIso: options.nowIso } : {}),
      }),
      headers,
      method: 'POST',
    },
  ));
  const cadenceBody = await readJsonResponse(cadenceResponse);
  if (!cadenceResponse.ok) {
    throw new Error(responseMessage(cadenceBody, `Leads cadence batch failed with status ${cadenceResponse.status}`));
  }

  const handoffRetryResponse = await processLeadHandoffRetries(new Request(
    new URL('/api/proxy/leads/handoff/retries', origin),
    {
      body: JSON.stringify({
        ...(typeof options.handoffRetryLimit === 'number' ? { limit: options.handoffRetryLimit } : {}),
      }),
      headers,
      method: 'POST',
    },
  ));
  const handoffRetryBody = await readJsonResponse(handoffRetryResponse);
  if (!handoffRetryResponse.ok) {
    throw new Error(responseMessage(handoffRetryBody, `Leads handoff retry batch failed with status ${handoffRetryResponse.status}`));
  }

  return {
    cadence: cadenceBody,
    handoffRetries: handoffRetryBody,
    processed: processedCount(cadenceBody) + processedCount(handoffRetryBody),
  };
}

export async function startLeadWorkerLoop(options: LeadWorkerBatchOptions & {
  idlePollMs?: number;
  errorPollMs?: number;
  shouldContinue?: () => boolean;
} = {}) {
  const idlePollMs = options.idlePollMs ?? DEFAULT_IDLE_POLL_MS;
  const errorPollMs = options.errorPollMs ?? DEFAULT_ERROR_POLL_MS;
  const shouldContinue = options.shouldContinue ?? (() => true);

  while (shouldContinue()) {
    try {
      const result = await runLeadWorkerBatch(options);
      if (result.processed === 0) {
        await sleep(idlePollMs);
      }
    } catch (error) {
      console.error('[FBR-Leads Worker] Batch failed:', error);
      await sleep(errorPollMs);
    }
  }
}

function buildWorkerHeaders(options: LeadWorkerBatchOptions) {
  const companyId = options.companyId ?? process.env.LEADS_WORKER_COMPANY_ID;
  const userId = options.userId ?? process.env.LEADS_WORKER_USER_ID;

  if (!companyId || !userId) {
    throw new Error('LEADS_WORKER_COMPANY_ID and LEADS_WORKER_USER_ID are required for the Leads worker context.');
  }

  const headers = new Headers({
    'content-type': 'application/json',
    'x-company-id': companyId,
    'x-module-source': 'leads-worker',
    'x-user-id': userId,
  });
  const n8nSecret = process.env.N8N_WEBHOOK_SECRET?.trim();
  if (n8nSecret) headers.set('x-n8n-secret', n8nSecret);

  return headers;
}

function resolveWorkerOrigin(origin?: string) {
  const resolved = origin ?? process.env.LEADS_WORKER_ORIGIN ?? process.env.APP_URL ?? process.env.NEXTAUTH_URL;
  if (!resolved) {
    throw new Error('LEADS_WORKER_ORIGIN, APP_URL, or NEXTAUTH_URL is required for the Leads worker route origin.');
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

function processedCount(body: unknown) {
  if (!body || typeof body !== 'object') return 0;
  const value = body as { processed?: unknown; result?: { processed?: unknown } };
  const count = value.processed ?? value.result?.processed;
  return typeof count === 'number' ? count : 0;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isMainModule() {
  return Boolean(process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]);
}

if (isMainModule()) {
  void startLeadWorkerLoop();
}
