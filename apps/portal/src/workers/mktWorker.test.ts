import { beforeEach, describe, expect, it, vi } from 'vitest';

const routeMock = vi.hoisted(() => ({
  POST: vi.fn(async (request: Request) => Response.json({
    processed: 1,
    ids: ['job-1'],
    url: request.url,
    authorization: request.headers.get('authorization'),
  })),
}));

vi.mock('../app/api/proxy/mkt/worker/route', () => ({
  POST: routeMock.POST,
}));

import { resolveMktWorkerUrl, runMktWorkerBatch } from './mktWorker';

describe('MKT standalone worker adapter', () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    routeMock.POST.mockClear();
    delete process.env.MKT_WORKER_URL;
    delete process.env.NEXTAUTH_URL;
    delete process.env.APP_URL;
    delete process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.VERCEL_URL;
    delete process.env.CRON_SECRET;
  });

  it('derives the persisted worker route from configured application base URL instead of assuming localhost', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    process.env.APP_URL = 'https://portal.example';
    process.env.CRON_SECRET = 'worker-secret';

    const result = await runMktWorkerBatch();

    expect(routeMock.POST).toHaveBeenCalledOnce();
    expect(result).toEqual({
      processed: 1,
      ids: ['job-1'],
      url: 'https://portal.example/api/proxy/mkt/worker',
      authorization: 'Bearer worker-secret',
    });
  });

  it('normalizes Vercel hostnames and keeps explicit worker URL precedence', () => {
    process.env.VERCEL_URL = 'fbr-portal.vercel.app';

    expect(resolveMktWorkerUrl()).toBe('https://fbr-portal.vercel.app/api/proxy/mkt/worker');
    expect(resolveMktWorkerUrl('https://ops.example/internal/mkt-worker')).toBe('https://ops.example/internal/mkt-worker');
  });

  it('fails closed outside development when no worker URL or app base URL is configured', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    process.env.CRON_SECRET = 'worker-secret';

    await expect(runMktWorkerBatch()).rejects.toThrow(
      'MKT_WORKER_URL or an application base URL is required to run the MKT worker outside development.',
    );
    expect(routeMock.POST).not.toHaveBeenCalled();
  });

  it('keeps localhost only as an explicit development fallback', () => {
    vi.stubEnv('NODE_ENV', 'development');

    expect(resolveMktWorkerUrl()).toBe('http://localhost/api/proxy/mkt/worker');
  });
});
