import type { LeadWorkerBatchOptions } from './leadWorker';
import { runLeadWorkerBatch } from './leadWorker';

async function run() {
  const options: LeadWorkerBatchOptions = {};
  const cadenceLimit = parsePositiveInteger(process.env.LEADS_WORKER_CADENCE_LIMIT);
  const handoffRetryLimit = parsePositiveInteger(process.env.LEADS_WORKER_HANDOFF_RETRY_LIMIT);

  if (typeof cadenceLimit === 'number') options.cadenceLimit = cadenceLimit;
  if (typeof handoffRetryLimit === 'number') options.handoffRetryLimit = handoffRetryLimit;
  if (process.env.LEADS_WORKER_NOW_ISO) options.nowIso = process.env.LEADS_WORKER_NOW_ISO;

  const result = await runLeadWorkerBatch(options);

  console.log('[FBR-Leads Worker] Manual batch completed:', result);
  process.exit(0);
}

function parsePositiveInteger(value?: string) {
  if (!value) return undefined;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

void run();
