import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const routeMocks = vi.hoisted(() => ({
  listRequest: null as Request | null,
  updateRequests: [] as Request[],
  listSocialJobs: vi.fn(async (request: Request) => {
    routeMocks.listRequest = request;
    return Response.json({
      jobs: [
        { id: 'ccccccc1-cccc-4ccc-8ccc-ccccccccccc1', status: 'fila' },
        { id: 'ccccccc2-cccc-4ccc-8ccc-ccccccccccc2', status: 'render' },
      ],
    });
  }),
  updateSocialJobStatus: vi.fn(async (request: Request) => {
    routeMocks.updateRequests.push(request);
    return Response.json({ job: { id: request.url.split('/').at(-1), status: 'brand_kit' } });
  }),
}));

vi.mock('../app/api/proxy/social/jobs/route', () => ({
  GET: routeMocks.listSocialJobs,
}));

vi.mock('../app/api/proxy/social/jobs/[id]/route', () => ({
  PATCH: routeMocks.updateSocialJobStatus,
}));

import { runSocialWorkerBatch } from './socialWorker';

describe('Social standalone worker adapter', () => {
  beforeEach(() => {
    routeMocks.listRequest = null;
    routeMocks.updateRequests = [];
    routeMocks.listSocialJobs.mockClear();
    routeMocks.updateSocialJobStatus.mockClear();
    process.env.SOCIAL_WORKER_COMPANY_ID = '11111111-1111-4111-8111-111111111111';
    process.env.SOCIAL_WORKER_USER_ID = '33333333-3333-4333-8333-333333333333';
    process.env.SOCIAL_WORKER_ORIGIN = 'https://portal.test';
  });

  it('delegates production job progression to persisted Social route contracts', async () => {
    const result = await runSocialWorkerBatch({ limit: 2 });

    expect(result).toEqual({
      processed: 2,
      results: [
        { id: 'ccccccc1-cccc-4ccc-8ccc-ccccccccccc1', from: 'fila', to: 'brand_kit' },
        { id: 'ccccccc2-cccc-4ccc-8ccc-ccccccccccc2', from: 'render', to: 'quality_check' },
      ],
    });
    expect(routeMocks.listSocialJobs).toHaveBeenCalledOnce();
    expect(routeMocks.updateSocialJobStatus).toHaveBeenCalledTimes(2);
    expect(routeMocks.listRequest?.url).toBe(
      'https://portal.test/api/proxy/social/jobs?status=fila,brand_kit,templates,assets,composicao,render,quality_check,storage&page_size=2',
    );
    expect(routeMocks.listRequest?.headers.get('x-company-id')).toBe(process.env.SOCIAL_WORKER_COMPANY_ID);
    expect(routeMocks.listRequest?.headers.get('x-user-id')).toBe(process.env.SOCIAL_WORKER_USER_ID);
    expect(routeMocks.listRequest?.headers.get('x-module-source')).toBe('social-worker');
    await expect(routeMocks.updateRequests[0]?.json()).resolves.toEqual({ status: 'brand_kit' });
    await expect(routeMocks.updateRequests[1]?.json()).resolves.toEqual({ status: 'quality_check' });
  });

  it('blocks reintroducing the simulated Social render worker path', () => {
    const source = readFileSync(join(process.cwd(), 'src/workers/socialWorker.ts'), 'utf8');

    expect(source).toMatch(/api\/proxy\/social\/jobs\/route/);
    expect(source).toMatch(/api\/proxy\/social\/jobs\/\[id\]\/route/);
    expect(source).not.toMatch(/@supabase\/supabase-js|social_jobs|social_artes|supabase\.from|via\.placeholder|Template Dummy/);
    expect(source).not.toContain('00000000-0000-0000-0000-000000000000');
  });
});
