import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getFinanceTestCompanyIds, resetFinanceStoreForTests } from '@/lib/finance/store';
import { resetSalesStoreForTests } from '@/lib/sales/store';

function request(path: string, init: RequestInit = {}) {
  const { alpha, user } = getFinanceTestCompanyIds();

  return new Request(`http://localhost${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      'x-company-id': alpha,
      'x-user-id': user,
      ...init.headers,
    },
  });
}

describe('Sales receitas proxy routes', () => {
  beforeEach(async () => {
    await resetSalesStoreForTests();
    resetFinanceStoreForTests();
    delete process.env.SALES_FINANCE_INTAKE_URL;
  });

  afterEach(() => {
    delete process.env.SALES_FINANCE_INTAKE_URL;
    vi.restoreAllMocks();
  });

  it('delivers payment.received to the configured Finance intake route instead of only returning the payload', async () => {
    const receitas = await import('./route');
    const parceiros = await import('../parceiros/route');
    const endpoint = 'http://localhost/api/proxy/finance/recebimentos/sales-intake';
    process.env.SALES_FINANCE_INTAKE_URL = endpoint;

    const originalFetch = globalThis.fetch;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes('supabase.co')) {
        return originalFetch(input, init);
      }
      if (url !== endpoint) {
        throw new Error(`Unexpected Finance endpoint: ${url}`);
      }

      const financeIntake = await import('../../finance/recebimentos/sales-intake/route');
      const requestInit: RequestInit = {};
      if (init?.method) requestInit.method = init.method;
      if (init?.headers) requestInit.headers = init.headers;
      if (init && 'body' in init) requestInit.body = init.body ?? null;

      return financeIntake.POST(new Request(url, requestInit));
    });

    const partnerName = 'Parceiro Finance Bridge ' + Math.random().toString(36).substring(2, 7);

    const partnerResponse = await parceiros.POST(request('/api/proxy/sales/parceiros', {
      body: JSON.stringify({
        nome: partnerName,
        tipo: 'patrocinio_direto',
        contato_email: 'finance-bridge@example.com',
      }),
      method: 'POST',
    }));
    const partnerBody = await partnerResponse.json();
    const partnerId = partnerBody.data.id as string;

    const receitaResponse = await receitas.POST(request('/api/proxy/sales/receitas', {
      body: JSON.stringify({
        parceiro_id: partnerId,
        periodo_ref: '2026-05',
        valor_esperado: 12500,
        valor_recebido: 12500,
        data_recebimento: '2026-05-14T12:00:00.000Z',
        status: 'reconciliado',
        observacoes: 'Pagamento confirmado por Sales.',
      }),
      method: 'POST',
    }));
    const receitaBody = await receitaResponse.json();

    const delivered = await receitas.POST(request('/api/proxy/sales/receitas?action=forward_finance', {
      body: JSON.stringify({ receita_id: receitaBody.data.id }),
      method: 'POST',
    }));
    const duplicate = await receitas.POST(request('/api/proxy/sales/receitas?action=forward_finance', {
      body: JSON.stringify({ receita_id: receitaBody.data.id }),
      method: 'POST',
    }));
    delete process.env.SALES_FINANCE_INTAKE_URL;
    const skipped = await receitas.POST(request('/api/proxy/sales/receitas?action=forward_finance', {
      body: JSON.stringify({ receita_id: receitaBody.data.id }),
      method: 'POST',
    }));

    expect(delivered.status).toBe(200);
    expect(duplicate.status).toBe(200);
    expect(skipped.status).toBe(200);

    const intakeCalls = fetchSpy.mock.calls.filter(call => {
      const url = call[0] instanceof Request ? call[0].url : String(call[0]);
      return url === endpoint;
    });
    expect(intakeCalls.length).toBe(2);

    const firstIntakeCall = intakeCalls[0];
    expect(firstIntakeCall?.[0]).toBe(endpoint);
    expect(firstIntakeCall?.[1]).toMatchObject({
      method: 'POST',
      body: expect.stringContaining('"event":"payment.received"'),
      headers: expect.objectContaining({ 'x-module-source': 'fbr-sales' }),
    });

    const deliveredBody = await delivered.json();
    const duplicateBody = await duplicate.json();
    const skippedBody = await skipped.json();
    expect(deliveredBody.data.delivery).toMatchObject({
      status: 'sent',
      statusCode: 201,
      attempt: {
        receita_id: receitaBody.data.id,
        event_name: 'payment.received',
        status: 'sent',
        status_code: 201,
        endpoint,
      },
    });
    expect(duplicateBody.data.delivery).toMatchObject({
      status: 'sent',
      statusCode: 200,
      attempt: {
        receita_id: receitaBody.data.id,
        event_name: 'payment.received',
        status: 'sent',
        status_code: 200,
        endpoint,
      },
    });
    expect(skippedBody.data.delivery).toMatchObject({
      status: 'skipped',
      reason: 'SALES_FINANCE_INTAKE_URL_NOT_CONFIGURED',
      attempt: {
        receita_id: receitaBody.data.id,
        event_name: 'payment.received',
        status: 'skipped',
        endpoint: null,
        error_message: 'SALES_FINANCE_INTAKE_URL_NOT_CONFIGURED',
      },
    });
    expect(deliveredBody.data.event).toMatchObject({
      event: 'payment.received',
      data: {
        parceiro_id: partnerId,
        parceiro_nome: partnerName,
        empresa_id: getFinanceTestCompanyIds().alpha,
        valor: 12500,
        periodo_ref: '2026-05',
        tipo_parceria: 'patrocinio_direto',
      },
    });

    expect(deliveredBody.data.delivery.response.data).toMatchObject({
      created: true,
      receivable: expect.objectContaining({
        parceiro_id: partnerId,
        partner_name: partnerName,
        amount: 12500,
        statement_ref: '2026-05',
        status: 'pendente',
      }),
    });
    expect(duplicateBody.data.delivery.response.data).toMatchObject({
      created: false,
      receivable: expect.objectContaining({
        parceiro_id: partnerId,
        statement_ref: '2026-05',
      }),
    });
  }, 30000);

  it('exposes the PRD canonical POST /sales/receitas/reconciliar route', async () => {
    const salesStore = await import('@/lib/sales/store');
    const runSpy = vi.spyOn(salesStore, 'runReconciliation').mockResolvedValue({
      processadas: 1,
      reconciliadas: 1,
      anomalias_encontradas: 0,
    });
    const reconciliar = await import('./reconciliar/route');

    const response = await reconciliar.POST(request('/api/proxy/sales/receitas/reconciliar', { method: 'POST' }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(runSpy).toHaveBeenCalledWith({
      companyId: getFinanceTestCompanyIds().alpha,
      userId: getFinanceTestCompanyIds().user,
      moduleSource: 'fbr-portal',
    });
    expect(body.data).toEqual({
      processadas: 1,
      reconciliadas: 1,
      anomalias_encontradas: 0,
    });
  }, 30000);
});
