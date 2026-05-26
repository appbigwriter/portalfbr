import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const routeMocks = vi.hoisted(() => ({
  cadenceRequest: null as Request | null,
  handoffRetryRequest: null as Request | null,
  processLeadCadenceBatch: vi.fn(async (request: Request) => {
    routeMocks.cadenceRequest = request;
    return Response.json({ result: { processed: 2 } });
  }),
  processLeadHandoffRetries: vi.fn(async (request: Request) => {
    routeMocks.handoffRetryRequest = request;
    return Response.json({ processed: 1, results: [] });
  }),
}));

vi.mock('../app/api/proxy/leads/webhooks/n8n/cadencia/route', () => ({
  POST: routeMocks.processLeadCadenceBatch,
}));

vi.mock('../app/api/proxy/leads/handoff/retries/route', () => ({
  POST: routeMocks.processLeadHandoffRetries,
}));

import { runLeadWorkerBatch } from './leadWorker';

describe('Leads standalone worker adapter', () => {
  beforeEach(() => {
    routeMocks.cadenceRequest = null;
    routeMocks.handoffRetryRequest = null;
    routeMocks.processLeadCadenceBatch.mockClear();
    routeMocks.processLeadHandoffRetries.mockClear();
    process.env.LEADS_WORKER_COMPANY_ID = '11111111-1111-4111-8111-111111111111';
    process.env.LEADS_WORKER_USER_ID = '33333333-3333-4333-8333-333333333333';
    process.env.LEADS_WORKER_ORIGIN = 'https://portal.test';
    process.env.N8N_WEBHOOK_SECRET = 'secret-32-chars-for-test';
  });

  it('delegates cadence and handoff retry work to persisted route contracts', async () => {
    const result = await runLeadWorkerBatch({
      cadenceLimit: 5,
      handoffRetryLimit: 3,
      nowIso: '2026-05-22T10:00:00.000Z',
    });

    expect(result.processed).toBe(3);
    expect(routeMocks.processLeadCadenceBatch).toHaveBeenCalledOnce();
    expect(routeMocks.processLeadHandoffRetries).toHaveBeenCalledOnce();
    expect(routeMocks.cadenceRequest?.url).toBe('https://portal.test/api/proxy/leads/webhooks/n8n/cadencia');
    expect(routeMocks.handoffRetryRequest?.url).toBe('https://portal.test/api/proxy/leads/handoff/retries');
    expect(routeMocks.cadenceRequest?.headers.get('x-company-id')).toBe(process.env.LEADS_WORKER_COMPANY_ID);
    expect(routeMocks.cadenceRequest?.headers.get('x-user-id')).toBe(process.env.LEADS_WORKER_USER_ID);
    expect(routeMocks.cadenceRequest?.headers.get('x-module-source')).toBe('leads-worker');
    expect(routeMocks.cadenceRequest?.headers.get('x-n8n-secret')).toBe('secret-32-chars-for-test');
    await expect(routeMocks.cadenceRequest?.json()).resolves.toEqual({
      limit: 5,
      nowIso: '2026-05-22T10:00:00.000Z',
    });
    await expect(routeMocks.handoffRetryRequest?.json()).resolves.toEqual({ limit: 3 });
  });

  it('blocks reintroducing the simulated BullMQ scraping worker path', () => {
    const workerSource = readFileSync(join(process.cwd(), 'src/workers/leadWorker.ts'), 'utf8');
    const manualEntrypointSource = readFileSync(join(process.cwd(), 'src/workers/test-lead.ts'), 'utf8');
    const source = `${workerSource}\n${manualEntrypointSource}`;

    expect(source).toMatch(/webhooks\/n8n\/cadencia\/route/);
    expect(source).toMatch(/handoff\/retries\/route/);
    expect(manualEntrypointSource).toMatch(/runLeadWorkerBatch/);
    expect(source).not.toMatch(/bullmq|ioredis|Math\.random|localhost|fetch\(/);
    expect(source).not.toContain('00000000-0000-0000-0000-000000000000');
    expect(source).not.toMatch(/from ['"]\.\.?\/lib\/leads\/store['"]/);
  });
});
