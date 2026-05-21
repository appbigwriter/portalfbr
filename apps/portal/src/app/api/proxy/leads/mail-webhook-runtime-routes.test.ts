import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as mailReplyRoute from './webhooks/mail/resposta/route';
import { ingestLeadMailProviderEventDb } from '@/lib/leads/store-db';

const mockState = vi.hoisted(() => ({
  context: {
    companyId: '11111111-1111-4111-8111-111111111111',
    userId: '33333333-3333-4333-8333-333333333333',
    moduleSource: 'leads',
  },
}));

vi.mock('@/lib/leads/context', () => ({
  getLeadsRequestContext: vi.fn(async () => mockState.context),
}));

vi.mock('@/lib/leads/store-db', () => ({
  ingestLeadMailProviderEventDb: vi.fn(async () => ({
    lead_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    handoff_ready: true,
    classification: {
      status: 'respondido',
      resposta_tipo: 'positiva',
      reason: 'positive_reply',
    },
  })),
}));

describe('Leads mail provider webhook runtime route', () => {
  beforeEach(() => {
    vi.mocked(ingestLeadMailProviderEventDb).mockClear();
    delete process.env.LEADS_MAIL_WEBHOOK_SECRET;
  });

  it('ingests provider replies through the persisted Leads store', async () => {
    const payload = {
      from: 'Lead <lead@example.com>',
      subject: 'Re: Primeiro toque',
      body: 'Tenho interesse em conversar.',
      timestamp: '2026-05-21T10:00:00.000Z',
    };

    const response = await mailReplyRoute.POST(new Request('http://localhost/api/proxy/leads/webhooks/mail/resposta', {
      body: JSON.stringify(payload),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    }));
    const body = await response.json();

    expect(response.status).toBe(202);
    expect(ingestLeadMailProviderEventDb).toHaveBeenCalledWith(mockState.context, payload);
    expect(body.result).toMatchObject({ handoff_ready: true });
  });

  it('rejects invalid provider webhook secrets when configured', async () => {
    process.env.LEADS_MAIL_WEBHOOK_SECRET = 'expected-secret';

    const response = await mailReplyRoute.POST(new Request('http://localhost/api/proxy/leads/webhooks/mail/resposta', {
      body: JSON.stringify({ from: 'lead@example.com', body: 'interesse' }),
      headers: { 'x-leads-webhook-secret': 'wrong-secret' },
      method: 'POST',
    }));

    expect(response.status).toBe(401);
    expect(ingestLeadMailProviderEventDb).not.toHaveBeenCalled();
  });
});
