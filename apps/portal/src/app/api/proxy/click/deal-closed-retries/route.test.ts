import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  processDueDealClosedRetries: vi.fn(),
}));

vi.mock('@/lib/click/store', () => ({
  contextFromHeaders: (headers: Headers, fallbackModuleSource = 'click') => {
    const userId = headers.get('x-user-id');
    const workspaceId = headers.get('x-workspace-id');
    if (!userId || !workspaceId) {
      return Response.json({ code: 'UNAUTHORIZED_CONTEXT' }, { status: 401 });
    }

    return {
      moduleSource: headers.get('x-module-source') ?? fallbackModuleSource,
      role: 'admin',
      userId,
      workspaceId,
    };
  },
  processDueDealClosedRetries: mocks.processDueDealClosedRetries,
}));

vi.mock('@fbr/auth', () => ({
  getSession: async () => null,
}));

describe('Click deal.closed retry worker route', () => {
  beforeEach(() => {
    mocks.processDueDealClosedRetries.mockReset();
    mocks.processDueDealClosedRetries.mockResolvedValue({
      processed: 1,
      retries: [
        {
          sourceEventId: 'retry-event-1',
          dealId: '44444444-4444-4444-8444-444444444444',
          attempt: 1,
          result: { status: 'sent', statusCode: 201 },
        },
      ],
    });
    process.env.CRON_SECRET = 'test-secret';
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('requires cron authorization before executing retries', async () => {
    const { POST } = await import('./route');

    const response = await POST(
      new Request('http://localhost/api/proxy/click/deal-closed-retries', {
        method: 'POST',
      }),
    );

    expect(response.status).toBe(401);
    expect(mocks.processDueDealClosedRetries).not.toHaveBeenCalled();
  });

  it('fails closed before processing retries when CRON_SECRET is missing outside development', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    delete process.env.CRON_SECRET;
    const { POST } = await import('./route');

    const response = await POST(
      new Request('http://localhost/api/proxy/click/deal-closed-retries', {
        method: 'POST',
        headers: {
          authorization: 'Bearer dev-secret',
          'x-user-id': '6d25339f-b3df-4984-8ba5-d4d18d61d9c3',
          'x-workspace-id': '11111111-1111-4111-8111-111111111111',
        },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(body).toEqual({
      code: 'CLICK_RETRY_WORKER_SECRET_NOT_CONFIGURED',
      message: 'CRON_SECRET is required to run Click deal.closed retries outside development.',
    });
    expect(mocks.processDueDealClosedRetries).not.toHaveBeenCalled();
  });

  it('executes due retries for the provided workspace context', async () => {
    const { POST } = await import('./route');

    const response = await POST(
      new Request('http://localhost/api/proxy/click/deal-closed-retries?limit=2', {
        method: 'POST',
        headers: {
          authorization: 'Bearer test-secret',
          'x-user-id': '6d25339f-b3df-4984-8ba5-d4d18d61d9c3',
          'x-workspace-id': '11111111-1111-4111-8111-111111111111',
        },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({
      message: 'Processed Click deal.closed retries',
      processed: 1,
      retries: [expect.objectContaining({ sourceEventId: 'retry-event-1' })],
    });
    expect(mocks.processDueDealClosedRetries).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: '6d25339f-b3df-4984-8ba5-d4d18d61d9c3',
        workspaceId: '11111111-1111-4111-8111-111111111111',
      }),
      { limit: 2 },
    );
  });
});
