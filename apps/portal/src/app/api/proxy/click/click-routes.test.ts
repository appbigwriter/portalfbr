import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type FakeTable =
  | 'empresas'
  | 'deals'
  | 'deal_events'
  | 'messages'
  | 'tasks'
  | 'click_agents'
  | 'sales_partners'
  | 'sales_partner_events'
  | 'sales_receitas'
  | 'sales_anomalies'
  | 'sales_rate_cards'
  | 'sales_espacos'
  | 'sales_media_kits';
type FakeRow = Record<string, unknown>;

const fakeDb = vi.hoisted(() => ({
  empresas: [] as FakeRow[],
  deals: [] as FakeRow[],
  deal_events: [] as FakeRow[],
  messages: [] as FakeRow[],
  tasks: [] as FakeRow[],
  click_agents: [] as FakeRow[],
  sales_partners: [] as FakeRow[],
  sales_partner_events: [] as FakeRow[],
  sales_receitas: [] as FakeRow[],
  sales_anomalies: [] as FakeRow[],
  sales_rate_cards: [] as FakeRow[],
  sales_espacos: [] as FakeRow[],
  sales_media_kits: [] as FakeRow[],
}));

const consumePersistentRateLimit = vi.hoisted(() => vi.fn());

class FakeQuery {
  private filters: Array<(row: FakeRow) => boolean> = [];
  private containsFilters: Array<(row: FakeRow) => boolean> = [];
  private inserted: FakeRow[] | null = null;
  private pendingUpdate: FakeRow | null = null;
  private pendingDelete = false;
  private sort: { field: string; ascending: boolean } | null = null;
  private rangeWindow: { from: number; to: number } | null = null;
  private limitCount: number | null = null;
  private wantsCount = false;
  private headOnly = false;

  constructor(private table: FakeTable) {}

  select(columns = '*', options: { count?: string; head?: boolean } = {}) {
    void columns;
    this.wantsCount = Boolean(options.count);
    this.headOnly = Boolean(options.head);
    return this;
  }

  eq(field: string, value: unknown) {
    this.filters.push((row) => row[field] === value);
    return this;
  }

  neq(field: string, value: unknown) {
    this.filters.push((row) => row[field] !== value);
    return this;
  }

  in(field: string, values: unknown[]) {
    this.filters.push((row) => values.includes(row[field]));
    return this;
  }

  contains(field: string, value: Record<string, unknown>) {
    this.containsFilters.push((row) => {
      const current = row[field] as Record<string, unknown> | undefined;
      return Object.entries(value).every(([key, expected]) => current?.[key] === expected);
    });
    return this;
  }

  ilike(field: string, pattern: string) {
    const normalized = pattern.replaceAll('%', '').toLowerCase();
    this.filters.push((row) => String(row[field] ?? '').toLowerCase().includes(normalized));
    return this;
  }

  order(field: string, options: { ascending?: boolean } = {}) {
    this.sort = { field, ascending: options.ascending ?? true };
    return this;
  }

  range(from: number, to: number) {
    this.rangeWindow = { from, to };
    return this;
  }

  limit(count: number) {
    this.limitCount = count;
    return this;
  }

  insert(input: FakeRow | FakeRow[]) {
    const rows = (Array.isArray(input) ? input : [input]).map((row) => ({
      id: row.id ?? crypto.randomUUID(),
      created_at: row.created_at ?? new Date().toISOString(),
      updated_at: row.updated_at ?? new Date().toISOString(),
      ...row,
    }));
    fakeDb[this.table].push(...rows);
    this.inserted = rows;
    return this;
  }

  upsert(input: FakeRow | FakeRow[]) {
    const rows = Array.isArray(input) ? input : [input];
    const stored: FakeRow[] = [];
    for (const row of rows) {
      const id = row.id;
      const existing = id ? fakeDb[this.table].find((item) => item.id === id) : undefined;
      if (existing) {
        Object.assign(existing, row, { updated_at: row.updated_at ?? new Date().toISOString() });
        stored.push(existing);
      } else {
        const created = {
          id: id ?? crypto.randomUUID(),
          created_at: row.created_at ?? new Date().toISOString(),
          updated_at: row.updated_at ?? new Date().toISOString(),
          ...row,
        };
        fakeDb[this.table].push(created);
        stored.push(created);
      }
    }
    this.inserted = stored;
    return this;
  }

  update(input: FakeRow) {
    this.pendingUpdate = input;
    return this;
  }

  delete() {
    this.pendingDelete = true;
    return this;
  }

  async maybeSingle() {
    const rows = this.rows();
    return { data: rows[0] ?? null, error: null };
  }

  async single() {
    const rows = this.inserted ?? this.rows();
    return { data: rows[0] ?? null, error: rows[0] ? null : { message: 'Not found' } };
  }

  then<TResult1 = unknown, TResult2 = never>(
    onfulfilled?: ((value: { data: FakeRow[] | null; count: number | null; error: null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ) {
    const rows = this.inserted ?? this.rows();
    return Promise.resolve({
      data: this.headOnly ? null : rows,
      count: this.wantsCount ? rows.length : null,
      error: null,
    }).then(onfulfilled, onrejected);
  }

  private rows() {
    let rows = fakeDb[this.table]
      .filter((row) => this.filters.every((filter) => filter(row)))
      .filter((row) => this.containsFilters.every((filter) => filter(row)));

    if (this.pendingDelete) {
      const toDelete = new Set(rows);
      fakeDb[this.table] = fakeDb[this.table].filter((row) => !toDelete.has(row));
      this.pendingDelete = false;
      return [];
    }

    if (this.pendingUpdate) {
      for (const row of rows) {
        Object.assign(row, this.pendingUpdate);
      }
      this.inserted = rows;
      this.pendingUpdate = null;
    }

    if (this.sort) {
      rows = [...rows].sort((left, right) => {
        const leftValue = String(left[this.sort!.field] ?? '');
        const rightValue = String(right[this.sort!.field] ?? '');
        return this.sort!.ascending ? leftValue.localeCompare(rightValue) : rightValue.localeCompare(leftValue);
      });
    }

    if (this.rangeWindow) rows = rows.slice(this.rangeWindow.from, this.rangeWindow.to + 1);
    if (this.limitCount !== null) rows = rows.slice(0, this.limitCount);
    return rows;
  }
}

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      admin: {
        listUsers: async () => ({
          data: {
            users: [
              { id: '33333333-3333-4333-8333-333333333333' },
              { id: '6d25339f-b3df-4984-8ba5-d4d18d61d9c3' },
            ],
          },
          error: null,
        }),
        createUser: async (input: { id?: string }) => ({
          data: { user: { id: input.id ?? '33333333-3333-4333-8333-333333333333' } },
          error: null,
        }),
      },
    },
    from: (table: FakeTable) => new FakeQuery(table),
    storage: {
      from: () => ({
        upload: async () => ({ data: { path: 'document.pdf' }, error: null }),
        createSignedUrl: async (path: string) => ({ data: { signedUrl: `https://storage.test/${path}` }, error: null }),
      }),
    },
  }),
}));

vi.mock('@/lib/persistent-rate-limit', () => ({
  consumePersistentRateLimit,
}));

import { buildDealClosedEvent } from '@/lib/click/store';
import { buildSalesClickWebhookSignature, getSalesTestCompanyIds } from '@/lib/sales/store';

const TEST_COMPANY_1 = '11111111-1111-4111-8111-111111111111';
const TEST_COMPANY_2 = '22222222-2222-4222-8222-222222222222';
const TEST_USER = '6d25339f-b3df-4984-8ba5-d4d18d61d9c3';
const TEST_DEAL_1 = '44444444-4444-4444-8444-444444444444';
const TEST_DEAL_MISSING = '77777777-7777-4777-8777-777777777777';
const TEST_STRATEGY_1 = '66666666-6666-4666-8666-666666666666';

function request(path: string, init: RequestInit = {}) {
  return new Request(`http://localhost${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      'x-user-id': TEST_USER,
      'x-user-role': 'admin',
      'x-workspace-id': TEST_COMPANY_1,
      ...init.headers,
    },
  });
}

function resetFakeDb() {
  for (const table of Object.keys(fakeDb) as FakeTable[]) {
    fakeDb[table] = [];
  }

  fakeDb.empresas.push(
    { id: TEST_COMPANY_1, nome: 'Empresa Alpha', slug: 'empresa-alpha' },
    { id: TEST_COMPANY_2, nome: 'Empresa Beta', slug: 'empresa-beta' },
  );

  fakeDb.deals.push({
    id: TEST_DEAL_1,
    empresa_id: TEST_COMPANY_1,
    user_id: TEST_USER,
    titulo: 'Deal 1',
    empresa_nome: 'Cliente Deal 1',
    contato_nome: 'Maria Cliente',
    contato_email: 'maria@cliente.example',
    estagio: 'contato_inicial',
    score: 50,
    source: 'manual',
    value_cents: 50000,
    prioridade: 'media',
    created_at: '2026-05-20T10:00:00.000Z',
    updated_at: '2026-05-20T10:00:00.000Z',
  });
}

describe('Click proxy routes', () => {
  beforeEach(() => {
    process.env.SUPABASE_URL = 'http://supabase.test';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role';
    delete process.env.SALES_FBR_CLICK_WEBHOOK_SECRET;
    consumePersistentRateLimit.mockReset();
    consumePersistentRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 0,
      resetAt: Date.now() + 30_000,
      source: 'supabase',
    });
    resetFakeDb();
  });

  afterEach(() => {
    delete process.env.SALES_FBR_CLICK_WEBHOOK_SECRET;
  });

  it('creates manual deals with user context and rejects missing context', async () => {
    const { POST } = await import('./deals/route');
    const unauthorized = await POST(new Request('http://localhost/api/proxy/click/deals'));
    const response = await POST(
      request('/api/proxy/click/deals', {
        body: JSON.stringify({
          title: 'Novo deal',
          companyName: 'Gamma',
          valueCents: 50000,
          stage: 'contato_inicial',
          source: 'manual',
          priority: 'media',
          score: 44,
        }),
        method: 'POST',
      }),
    );
    const body = await response.json();

    expect(unauthorized.status).toBe(401);
    expect(response.status).toBe(201);
    expect(body.deal).toMatchObject({ companyName: 'Gamma', source: 'manual', workspaceId: TEST_COMPANY_1, valueCents: 50000 });
    expect(fakeDb.deal_events).toEqual([
      expect.objectContaining({ deal_id: body.deal.id, tipo: 'created', metadata: { source: 'manual' } }),
    ]);
  });

  it('creates FBR-Leads handoff idempotently in contato_inicial', async () => {
    const { POST } = await import('./deals/from-lead/route');
    const audit = await import('./audit/route');
    const dynamicLeadId = crypto.randomUUID();
    const payload = {
      event: 'lead.qualified',
      data: {
        lead_id: dynamicLeadId,
        empresa_nome: 'Lead Co',
        contato_nome: 'Ana Lead',
        contato_email: 'lead@example.com',
        score: 88,
        historico_interacoes: [],
        dados_enriquecimento: {},
        cadencia_completa: true,
        total_respostas: 1,
      },
    };

    const first = await POST(request('/api/proxy/click/deals/from-lead', {
      body: JSON.stringify(payload),
      headers: { 'x-module-source': 'leads' },
      method: 'POST',
    }));
    const second = await POST(request('/api/proxy/click/deals/from-lead', {
      body: JSON.stringify(payload),
      headers: { 'x-module-source': 'leads' },
      method: 'POST',
    }));

    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(await second.json()).toMatchObject({ created: false, deal: { leadId: dynamicLeadId, stage: 'contato_inicial', source: 'fbr_leads' } });

    const auditBody = await (await audit.GET(request('/api/proxy/click/audit'))).json();
    const createdEvents = auditBody.audit.filter((event: { metadata?: { leadId?: string }; type: string }) => event.metadata?.leadId === dynamicLeadId && event.type === 'created');
    expect(createdEvents).toHaveLength(1);
    expect(createdEvents[0]).toMatchObject({ metadata: { moduleSource: 'leads' } });
    expect(JSON.stringify(createdEvents)).not.toContain('manual');
  });

  it('accepts strategy.exported events from FBR-MKT into Click audit', async () => {
    const events = await import('./events/route');
    const audit = await import('./audit/route');
    const payload = {
      event: 'strategy.exported',
      data: {
        estrategia_id: TEST_STRATEGY_1,
        nome: 'Plano MKT',
        nicho: 'SaaS',
        documento_original: 'uploads/empresa/doc.pdf',
        score_viabilidade: 82,
        canais_sugeridos: ['linkedin', 'google_ads'],
        exportado_por: TEST_USER,
      },
    };

    const accepted = await events.POST(request('/api/proxy/click/events', {
      body: JSON.stringify(payload),
      headers: { 'x-module-source': 'fbr-mkt' },
      method: 'POST',
    }));

    expect(accepted.status).toBe(202);
    expect(await accepted.json()).toEqual({ accepted: true, event: 'strategy.exported' });
    expect(fakeDb.deals).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: TEST_STRATEGY_1, source: 'fbr_mkt' }),
      ]),
    );

    const body = await (await audit.GET(request(`/api/proxy/click/audit?deal_id=${TEST_STRATEGY_1}`))).json();
    expect(body.audit).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          dealId: TEST_STRATEGY_1,
          type: 'cross_module_event',
          metadata: expect.objectContaining({ event: 'strategy.exported', moduleSource: 'fbr-mkt' }),
        }),
      ]),
    );
  });

  it('builds deal.closed from a closed Click deal and delivers it to the official Sales webhook with HMAC', async () => {
    const deals = await import('./deals/route');
    const stage = await import('./deals/[id]/stage/route');
    const salesWebhook = await import('../sales/webhooks/fbr-click/deal-closed/route');
    const salesPartners = await import('../sales/parceiros/route');
    const { alpha, user } = getSalesTestCompanyIds();
    const secret = 'test-click-sales-secret';
    process.env.SALES_FBR_CLICK_WEBHOOK_SECRET = secret;

    const dynamicCompanyName = `Cliente Click Sales ${crypto.randomUUID().slice(0, 8)}`;

    const created = await deals.POST(request('/api/proxy/click/deals', {
      body: JSON.stringify({
        title: 'Patrocinio Revista Online',
        companyName: dynamicCompanyName,
        contactName: 'Marina Cliente',
        contactEmail: 'marina@cliente.example',
        contactPhone: '+55 11 99999-0101',
        valueCents: 2500000,
        stage: 'negociacao',
        source: 'manual',
        priority: 'alta',
        score: 91,
      }),
      headers: { 'x-workspace-id': alpha },
      method: 'POST',
    }));
    const createdBody = await created.json();
    const dealId = createdBody.deal.id as string;

    await stage.PATCH(request(`/api/proxy/click/deals/${dealId}/stage`, {
      body: JSON.stringify({ stage: 'fechamento' }),
      headers: { 'x-workspace-id': alpha },
      method: 'PATCH',
    }), { params: Promise.resolve({ id: dealId }) });

    const payload = await buildDealClosedEvent({
      userId: user,
      workspaceId: alpha,
      role: 'admin',
      moduleSource: 'click',
    }, dealId);
    expect(payload).toMatchObject({
      event: 'deal.closed',
      data: {
        deal_id: dealId,
        empresa_nome: dynamicCompanyName,
        valor_estimado: 25000,
        moeda: 'BRL',
        produto_fechado: 'Patrocinio Revista Online',
      },
    });

    const body = JSON.stringify(payload);
    const delivered = await salesWebhook.POST(new Request('http://localhost/api/proxy/sales/webhooks/fbr-click/deal-closed', {
      body,
      headers: {
        'content-type': 'application/json',
        'x-company-id': alpha,
        'x-module-source': 'fbr-click',
        'x-user-id': user,
        'x-webhook-signature': buildSalesClickWebhookSignature(body, secret),
      },
      method: 'POST',
    }));
    const duplicate = await salesWebhook.POST(new Request('http://localhost/api/proxy/sales/webhooks/fbr-click/deal-closed', {
      body,
      headers: {
        'content-type': 'application/json',
        'x-company-id': alpha,
        'x-module-source': 'fbr-click',
        'x-user-id': user,
        'x-webhook-signature': buildSalesClickWebhookSignature(body, secret),
      },
      method: 'POST',
    }));
    const invalidSignature = await salesWebhook.POST(new Request('http://localhost/api/proxy/sales/webhooks/fbr-click/deal-closed', {
      body,
      headers: {
        'content-type': 'application/json',
        'x-company-id': alpha,
        'x-module-source': 'fbr-click',
        'x-user-id': user,
        'x-webhook-signature': 'bad-signature',
      },
      method: 'POST',
    }));

    expect(delivered.status).toBe(201);
    expect(duplicate.status).toBe(200);
    expect(invalidSignature.status).toBe(401);

    const partners = await salesPartners.GET(new Request(`http://localhost/api/proxy/sales/parceiros?busca=${encodeURIComponent(dynamicCompanyName)}`, {
      headers: { 'x-company-id': alpha, 'x-user-id': user },
    }));
    const partnersBody = await partners.json();
    expect(partnersBody.data).toEqual([
      expect.objectContaining({
        nome: dynamicCompanyName,
        contato_email: 'marina@cliente.example',
        estagio: 'prospect',
        valor_estimado: 25000,
      }),
    ]);
  });

  it('creates append-only events for stage movement, messages, and task updates', async () => {
    const stage = await import('./deals/[id]/stage/route');
    const messages = await import('./deals/[id]/messages/route');
    const tasks = await import('./deals/[id]/tasks/route');
    const audit = await import('./audit/route');

    await stage.PATCH(request(`/api/proxy/click/deals/${TEST_DEAL_1}/stage`, { body: JSON.stringify({ stage: 'descoberta' }), method: 'PATCH' }), {
      params: Promise.resolve({ id: TEST_DEAL_1 }),
    });
    await messages.POST(request(`/api/proxy/click/deals/${TEST_DEAL_1}/messages`, { body: JSON.stringify({ body: 'Nova mensagem' }), method: 'POST' }), {
      params: Promise.resolve({ id: TEST_DEAL_1 }),
    });
    const createdTask = await tasks.POST(request(`/api/proxy/click/deals/${TEST_DEAL_1}/tasks`, {
      body: JSON.stringify({
        title: 'Ligar',
        priority: 'alta',
        dueAt: '2026-05-21T12:00:00.000Z',
        status: 'open',
      }),
      method: 'POST',
    }), {
      params: Promise.resolve({ id: TEST_DEAL_1 }),
    });
    const createdTaskBody = await createdTask.json();
    await tasks.PATCH(request(`/api/proxy/click/deals/${TEST_DEAL_1}/tasks`, {
      body: JSON.stringify({
        id: createdTaskBody.task.id,
        title: 'Ligar',
        priority: 'alta',
        dueAt: '2026-05-21T12:00:00.000Z',
        status: 'done',
      }),
      method: 'PATCH',
    }), {
      params: Promise.resolve({ id: TEST_DEAL_1 }),
    });

    const body = await (await audit.GET(request(`/api/proxy/click/audit?deal_id=${TEST_DEAL_1}`))).json();
    const personalTasks = await import('./tasks/route');
    const personalTasksBody = await (await personalTasks.GET(request('/api/proxy/click/tasks?status=done&due_before=2026-05-22T00:00:00.000Z'))).json();

    expect(personalTasksBody.tasks).toEqual([
      expect.objectContaining({
        id: createdTaskBody.task.id,
        priority: 'alta',
        status: 'done',
        dueAt: '2026-05-21T12:00:00.000Z',
      }),
    ]);
    expect(body.audit.map((event: { type: string }) => event.type)).toEqual(
      expect.arrayContaining(['stage_changed', 'message_sent', 'task_updated']),
    );
  });

  it('handles agent status, trigger errors, duplicate trigger, and admin-only controls', async () => {
    const status = await import('./agents/status/route');
    const trigger = await import('./agents/[agentId]/trigger/route');
    const agent = await import('./agents/[agentId]/route');

    expect((await (await status.GET(request('/api/proxy/click/agents/status'))).json()).agents).toHaveLength(6);
    expect(
      (
        await trigger.POST(request(`/api/proxy/click/agents/agent-sdr/trigger?deal_id=${TEST_DEAL_MISSING}`, { method: 'POST' }), {
          params: Promise.resolve({ agentId: 'agent-sdr' }),
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await trigger.POST(request(`/api/proxy/click/agents/agent-closer/trigger?deal_id=${TEST_DEAL_1}`, { method: 'POST' }), {
          params: Promise.resolve({ agentId: 'agent-closer' }),
        })
      ).status,
    ).toBe(503);
    consumePersistentRateLimit
      .mockResolvedValueOnce({
        allowed: true,
        remaining: 0,
        resetAt: Date.now() + 30_000,
        source: 'supabase',
      })
      .mockResolvedValueOnce({
        allowed: false,
        remaining: 0,
        resetAt: Date.now() + 30_000,
        source: 'supabase',
      });
    expect(
      (
        await trigger.POST(request(`/api/proxy/click/agents/agent-sdr/trigger?deal_id=${TEST_DEAL_1}`, { method: 'POST' }), {
          params: Promise.resolve({ agentId: 'agent-sdr' }),
        })
      ).status,
    ).toBe(202);
    expect(
      (
        await trigger.POST(request(`/api/proxy/click/agents/agent-sdr/trigger?deal_id=${TEST_DEAL_1}`, { method: 'POST' }), {
          params: Promise.resolve({ agentId: 'agent-sdr' }),
        })
      ).status,
    ).toBe(429);
    expect(
      (
        await agent.PATCH(
          request('/api/proxy/click/agents/agent-sdr', {
            body: JSON.stringify({ paused: true }),
            headers: { 'x-user-role': 'operator' },
            method: 'PATCH',
          }),
          { params: Promise.resolve({ agentId: 'agent-sdr' }) },
        )
      ).status,
    ).toBe(403);
  });

  it('exports filtered audit as read-only CSV and isolates workspaces', async () => {
    const audit = await import('./audit/route');
    const exportRoute = await import('./audit/export/route');
    const deals = await import('./deals/route');

    const otherWorkspace = await deals.GET(request('/api/proxy/click/deals', { headers: { 'x-workspace-id': TEST_COMPANY_2 } }));
    const csv = await exportRoute.GET(request('/api/proxy/click/audit/export'));
    const filtered = await audit.GET(request(`/api/proxy/click/audit?deal_id=${TEST_DEAL_1}`));

    expect((await otherWorkspace.json()).deals).toEqual([]);
    expect(csv.headers.get('content-type')).toContain('text/csv');
    expect(await csv.text()).toContain('id,deal_id,type');
    expect((await filtered.json()).audit.every((event: { dealId: string }) => event.dealId === TEST_DEAL_1)).toBe(true);
  });
});
