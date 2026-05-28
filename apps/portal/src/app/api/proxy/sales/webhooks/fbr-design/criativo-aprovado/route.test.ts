import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildSalesDesignWebhookSignature,
  resetSalesStoreForTests,
} from '@/lib/sales/store';
import { POST } from './route';

const secret = 'design-sales-contract-secret';

const payload = {
  event: 'criativo_aprovado',
  data: {
    arte_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    empresa_id: '11111111-1111-4111-8111-111111111111',
    job_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    brand_kit_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    formato: 'ig-feed-square',
    status: 'aprovado',
    approved_at: '2026-05-27T17:00:00.000Z',
  },
};

function signedRequest(body: string, signature = buildSalesDesignWebhookSignature(body, secret)) {
  return new Request('http://localhost/api/proxy/sales/webhooks/fbr-design/criativo-aprovado', {
    method: 'POST',
    body,
    headers: {
      'content-type': 'application/json',
      'x-module-source': 'fbr-design',
      'x-webhook-signature': signature,
    },
  });
}

describe('Sales FBR-Design criativo_aprovado webhook', () => {
  beforeEach(async () => {
    await resetSalesStoreForTests();
    process.env.FBR_SALES_WEBHOOK_SECRET = secret;
  });

  afterEach(() => {
    delete process.env.FBR_SALES_WEBHOOK_SECRET;
    delete process.env.DESIGN_SALES_WEBHOOK_SECRET;
  });

  it('receives signed creative approval events without user context and deduplicates by creative', async () => {
    const body = JSON.stringify(payload);

    const created = await POST(signedRequest(body));
    const duplicate = await POST(signedRequest(body));

    const createdBody = await created.json();
    const duplicateBody = await duplicate.json();

    expect(created.status).toBe(201);
    expect(duplicate.status).toBe(200);
    expect(createdBody.data).toEqual(expect.objectContaining({
      company_id: payload.data.empresa_id,
      arte_id: payload.data.arte_id,
      job_id: payload.data.job_id,
      brand_kit_id: payload.data.brand_kit_id,
      formato: 'ig-feed-square',
      status: 'aprovado',
      source_event: 'criativo_aprovado',
      delivery_status: 'received',
      payload,
    }));
    expect(duplicateBody.data).toEqual(expect.objectContaining({
      id: createdBody.data.id,
      arte_id: payload.data.arte_id,
      delivery_status: 'received',
    }));
  });

  it('rejects unsigned or wrong-source creative approval deliveries', async () => {
    const body = JSON.stringify(payload);
    const invalidSignature = await POST(signedRequest(body, '00'));
    const invalidSource = await POST(new Request('http://localhost/api/proxy/sales/webhooks/fbr-design/criativo-aprovado', {
      method: 'POST',
      body,
      headers: {
        'content-type': 'application/json',
        'x-module-source': 'fbr-social',
        'x-webhook-signature': buildSalesDesignWebhookSignature(body, secret),
      },
    }));

    expect(invalidSignature.status).toBe(401);
    expect(await invalidSignature.json()).toEqual({
      success: false,
      error: {
        code: 'UNAUTHORIZED',
        message: 'Invalid webhook signature.',
      },
    });
    expect(invalidSource.status).toBe(422);
  });
});
