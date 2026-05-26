import { fileURLToPath } from 'node:url';
import { POST as processMktWorkerBatch } from '../app/api/proxy/mkt/worker/route';

const WORKER_ROUTE_PATH = '/api/proxy/mkt/worker';
const LOCAL_DEV_WORKER_BASE_URL = 'http://localhost';
const DEFAULT_IDLE_POLL_MS = 3000;
const DEFAULT_ERROR_POLL_MS = 5000;

export type MktWorkerBatchResult = {
  message?: string;
  processed?: number;
  ids?: string[];
};

export async function runMktWorkerBatch(workerUrl = resolveMktWorkerUrl()) {
  const cronSecret = resolveWorkerCronSecret();
  const response = await processMktWorkerBatch(new Request(workerUrl, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${cronSecret}`,
    },
  }));
  const body = await response.json() as MktWorkerBatchResult;

  if (!response.ok) {
    throw new Error(body.message ?? `MKT worker batch failed with status ${response.status}`);
  }

  return body;
}

export function resolveMktWorkerUrl(explicitUrl = process.env.MKT_WORKER_URL) {
  if (explicitUrl?.trim()) return explicitUrl.trim();

  const baseUrl = process.env.NEXTAUTH_URL
    ?? process.env.APP_URL
    ?? process.env.NEXT_PUBLIC_APP_URL
    ?? process.env.VERCEL_URL;

  if (baseUrl?.trim()) {
    const normalizedBaseUrl = /^https?:\/\//i.test(baseUrl) ? baseUrl : `https://${baseUrl}`;
    return new URL(WORKER_ROUTE_PATH, normalizedBaseUrl).toString();
  }

  if (process.env.NODE_ENV === 'development') {
    return new URL(WORKER_ROUTE_PATH, LOCAL_DEV_WORKER_BASE_URL).toString();
  }

  throw new Error('MKT_WORKER_URL or an application base URL is required to run the MKT worker outside development.');
}

function resolveWorkerCronSecret() {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) return cronSecret;
  if (process.env.NODE_ENV === 'development') return 'dev-secret';
  throw new Error('CRON_SECRET is required to run the MKT worker outside development.');
}

export async function startMktWorkerLoop(options: {
  idlePollMs?: number;
  errorPollMs?: number;
  workerUrl?: string;
  shouldContinue?: () => boolean;
} = {}) {
  const idlePollMs = options.idlePollMs ?? DEFAULT_IDLE_POLL_MS;
  const errorPollMs = options.errorPollMs ?? DEFAULT_ERROR_POLL_MS;
  const shouldContinue = options.shouldContinue ?? (() => true);

  while (shouldContinue()) {
    try {
      const result = await runMktWorkerBatch(options.workerUrl);
      if ((result.processed ?? 0) === 0) {
        await sleep(idlePollMs);
      }
    } catch (error) {
      console.error('[MKT Worker] Batch failed:', error);
      await sleep(errorPollMs);
    }
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isMainModule() {
  return Boolean(process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]);
}

if (isMainModule()) {
  void startMktWorkerLoop();
}
