import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  buildSalesClickWebhookSignature,
  getSalesTestCompanyIds,
  resetSalesStoreForTests,
} from '@/lib/sales/store';
import { POST } from './route';

function signedRequest(body: string, secret: string) {
  const { alpha, user } = getSalesTestCompanyIds();

  return new Request('http://localhost/api/proxy/sales/webhooks/fbr-click/deal-closed', {
    body,
    headers: {
      'content-type': 'application/json',
      'x-company-id': alpha,
      'x-module-source': 'fbr-click',
      'x-user-id': user,
      'x-webhook-signature': buildSalesClickWebhookSignature(body, secret),
    },
    method: 'POST',
  });
}

describe('Sales FBR-Click deal.closed webhook', () => {
  const secret = 'sales-click-contract-secret';

  beforeEach(async () => {
    await resetSalesStoreForTests();
    process.env.SALES_FBR_CLICK_WEBHOOK_SECRET = secret;
  });

  afterEach(() => {
    delete process.env.SALES_FBR_CLICK_WEBHOOK_SECRET;
  });

  it('creates Click-origin partners in the approved prospect initial stage', async () => {
    const payload = {
      event: 'deal.closed',
      data: {
        deal_id: crypto.randomUUID(),
        empresa_nome: `Cliente Sales Prospect ${crypto.randomUUID()}`,
        contato_nome: 'Marina Cliente',
        contato_email: 'marina.cliente@example.com',
        valor_estimado: 18500,
        moeda: 'BRL',
        produto_fechado: 'Patrocinio Revista Online',
        historico_deal: [
          {
            estagio: 'fechamento',
            data_entrada: '2026-05-20T10:00:00.000Z',
            data_saida: '2026-05-21T10:00:00.000Z',
            responsavel: 'Closer FBR',
          },
        ],
        dados_cliente: {
          site: 'https://cliente.example.com',
        },
      },
    };
    const body = JSON.stringify(payload);

    const created = await POST(signedRequest(body, secret));
    const duplicate = await POST(signedRequest(body, secret));

    expect(created.status).toBe(201);
    expect(duplicate.status).toBe(200);

    const createdBody = await created.json();
    const duplicateBody = await duplicate.json();
    expect(createdBody.data).toMatchObject({
      nome: payload.data.empresa_nome,
      contato_email: payload.data.contato_email,
      estagio: 'prospect',
      valor_estimado: payload.data.valor_estimado,
    });
    expect(duplicateBody.data).toMatchObject({
      id: createdBody.data.id,
      estagio: 'prospect',
    });
  });
});
