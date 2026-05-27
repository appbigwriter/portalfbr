import { beforeEach, describe, expect, it, vi } from 'vitest';

type FakeTable =
  | 'empresas'
  | 'deals'
  | 'deal_events'
  | 'leads_domains'
  | 'leads_email_cadencias'
  | 'leads_handoff_deliveries'
  | 'leads_icps'
  | 'leads_leads'
  | 'leads_source_records'
  | 'leads_source_runs'
  | 'leads_stage_history';
type FakeRow = Record<string, unknown>;

const fakeDb = vi.hoisted(() => ({
  empresas: [] as FakeRow[],
  deals: [] as FakeRow[],
  deal_events: [] as FakeRow[],
  leads_domains: [] as FakeRow[],
  leads_email_cadencias: [] as FakeRow[],
  leads_handoff_deliveries: [] as FakeRow[],
  leads_icps: [] as FakeRow[],
  leads_leads: [] as FakeRow[],
  leads_source_records: [] as FakeRow[],
  leads_source_runs: [] as FakeRow[],
  leads_stage_history: [] as FakeRow[],
}));

class FakeQuery {
  private filters: Array<(row: FakeRow) => boolean> = [];
  private inserted: FakeRow[] | null = null;
  private pendingUpdate: FakeRow | null = null;
  private sort: { field: string; ascending: boolean } | null = null;

  constructor(private readonly table: FakeTable) {}

  select() {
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

  update(input: FakeRow) {
    this.pendingUpdate = input;
    return this;
  }

  eq(field: string, value: unknown) {
    this.filters.push((row) => row[field] === value);
    return this;
  }

  order(field: string, options: { ascending?: boolean } = {}) {
    this.sort = { field, ascending: options.ascending ?? true };
    return this;
  }

  async single() {
    const rows = this.inserted ?? this.rows();
    return { data: rows[0] ?? null, error: rows[0] ? null : { message: 'Not found' } };
  }

  async maybeSingle() {
    return { data: this.rows()[0] ?? null, error: null };
  }

  then<TResult1 = unknown, TResult2 = never>(
    onfulfilled?: ((value: { data: FakeRow[]; count: number | null; error: null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ) {
    return Promise.resolve({ data: this.inserted ?? this.rows(), count: null, error: null }).then(onfulfilled, onrejected);
  }

  private rows() {
    let rows = fakeDb[this.table].filter((row) => this.filters.every((filter) => filter(row)));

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

    return rows;
  }
}

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      admin: {
        listUsers: async () => ({
          data: { users: [{ id: '33333333-3333-4333-8333-333333333333' }] },
          error: null,
        }),
        createUser: async (input: { id?: string }) => ({
          data: { user: { id: input.id ?? '33333333-3333-4333-8333-333333333333' } },
          error: null,
        }),
      },
    },
    from: (table: FakeTable) => new FakeQuery(table),
  }),
}));

import { captureLeadsFromSourceDb } from '@/lib/leads/source-capture';
import { updateLeadStageDb, type LeadsRequestContext } from '@/lib/leads/store-db';
import { POST as postLeadHandoff } from './handoff/route';
import { POST as postLeadHandoffRetries } from './handoff/retries/route';

const COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '33333333-3333-4333-8333-333333333333';

const context: LeadsRequestContext = {
  companyId: COMPANY_ID,
  userId: USER_ID,
  moduleSource: 'leads',
};

function resetFakeDb() {
  for (const table of Object.keys(fakeDb) as FakeTable[]) {
    fakeDb[table] = [];
  }

  fakeDb.empresas.push({ id: COMPANY_ID, nome: 'Empresa Alpha', slug: 'empresa-alpha' });
  fakeDb.leads_icps.push({
    id: '22222222-2222-4222-8222-222222222222',
    empresa_id: COMPANY_ID,
    nome: 'ICP Growth BR',
    setor: ['marketing digital'],
    porte: ['medio'],
    cargo_alvo: ['diretor de marketing'],
    regiao: ['SP'],
    score_minimo: 60,
    keywords: ['hubspot', 'performance'],
    exclusoes: [],
    porte_funcionarios_min: 10,
    porte_funcionarios_max: 120,
    faturamento_minimo: 1_000_000,
    dominio_email_permitido: ['corporativo'],
    ativo: true,
  });
  fakeDb.leads_domains.push({
    id: '44444444-4444-4444-8444-444444444444',
    empresa_id: COMPANY_ID,
    dominio: 'outreach.example',
    status: 'saudavel',
    envios_hoje: 3,
    limite_diario: 40,
    blacklist: false,
  });
}

function handoffRequest(leadId: string) {
  return new Request('http://localhost/api/proxy/leads/handoff', {
    body: JSON.stringify({ lead_id: leadId }),
    headers: {
      'content-type': 'application/json',
      'x-company-id': COMPANY_ID,
      'x-module-source': 'leads',
      'x-user-id': USER_ID,
    },
    method: 'POST',
  });
}

function retryRequest(limit = 1) {
  return new Request('http://localhost/api/proxy/leads/handoff/retries', {
    body: JSON.stringify({ limit }),
    headers: {
      'content-type': 'application/json',
      'x-company-id': COMPANY_ID,
      'x-module-source': 'leads',
      'x-user-id': USER_ID,
    },
    method: 'POST',
  });
}

describe('Leads -> Click persisted handoff contract', () => {
  beforeEach(() => {
    process.env.SUPABASE_URL = 'http://supabase.test';
    process.env.SUPABASE_ANON_KEY = 'anon';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role';
    resetFakeDb();
  });

  it('runs captacao -> scoring -> ICP -> cadencia -> lead.qualified -> Click without in-memory stores', async () => {
    const capture = await captureLeadsFromSourceDb(context, {
      fonte: 'linkedin',
      query: { cargo: 'diretor de marketing', setor: 'marketing digital' },
      records: [
        {
          empresa_nome: 'Lead E2E Growth',
          contato_nome: 'Ana E2E',
          email: 'ana.e2e@leadgrowth.example',
          cargo: 'Diretor de Marketing',
          setor: 'marketing digital',
          porte: 'medio',
          uf: 'SP',
          funcionarios: 42,
          faturamento: 1_800_000,
          linkedin_url: 'https://linkedin.com/in/ana-e2e',
          url_site: 'https://leadgrowth.example',
          tecnologias: ['HubSpot', 'Performance'],
        },
      ],
    });

    const lead = capture.leads[0];
    if (!lead?.id) throw new Error('Expected capture to persist a scored lead.');

    const persistedLead = fakeDb.leads_leads.find((row) => row.id === lead.id);
    if (!persistedLead) throw new Error('Expected persisted lead row.');
    Object.assign(persistedLead, { email_valido: 'safe' });

    for (const stage of ['email_validado', 'icp_matching', 'scoring', 'redacao', 'cadencia'] as const) {
      await updateLeadStageDb(context, lead.id, stage, { reason: `e2e_${stage}` });
    }

    fakeDb.leads_email_cadencias.push(
      ...[1, 2, 3, 4].map((toque) => ({
        id: crypto.randomUUID(),
        empresa_id: COMPANY_ID,
        lead_id: lead.id,
        toque,
        dominio_id: '44444444-4444-4444-8444-444444444444',
        status: toque === 4 ? 'respondido' : 'enviado',
        resposta_tipo: toque === 4 ? 'positiva' : undefined,
        resposta_conteudo: toque === 4 ? 'Podemos conversar nesta semana.' : undefined,
        subject: `Toque ${toque}`,
        body: `Mensagem ${toque}`,
        agente: 'redator-principal',
        enviado_em: `2026-05-20T1${toque}:00:00.000Z`,
        created_at: `2026-05-20T1${toque}:00:00.000Z`,
      })),
    );

    const response = await postLeadHandoff(handoffRequest(lead.id));
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body).toMatchObject({
      created: true,
      click: {
        leadId: lead.id,
        source: 'fbr_leads',
        stage: 'contato_inicial',
        score: expect.any(Number),
      },
      delivery: {
        status: 'sent',
        event: 'lead.qualified',
        http_status: 201,
      },
      handoff: {
        event: 'lead.qualified',
        module_source: 'fbr-leads',
        data: {
          lead_id: lead.id,
          icp_id: '22222222-2222-4222-8222-222222222222',
          icp_nome: 'ICP Growth BR',
          cadencia_completa: true,
          total_respostas: 1,
        },
      },
    });
    expect(body.handoff.data.score).toBeGreaterThanOrEqual(60);

    expect(fakeDb.deals).toEqual([
      expect.objectContaining({
        empresa_id: COMPANY_ID,
        lead_id: lead.id,
        source: 'fbr_leads',
        estagio: 'contato_inicial',
      }),
    ]);
    expect(fakeDb.deal_events).toEqual([
      expect.objectContaining({ tipo: 'created', metadata: expect.objectContaining({ moduleSource: 'leads', leadId: lead.id }) }),
      expect.objectContaining({
        tipo: 'lead_received',
        metadata: expect.objectContaining({
          moduleSource: 'leads',
          payload: expect.objectContaining({ event: 'lead.qualified' }),
        }),
      }),
    ]);
    expect(fakeDb.leads_stage_history.map((row) => row.next_stage)).toEqual([
      'email_validado',
      'icp_matching',
      'scoring',
      'redacao',
      'cadencia',
      'sql_entregue',
    ]);
    expect(fakeDb.leads_handoff_deliveries).toEqual([
      expect.objectContaining({
        lead_id: lead.id,
        status: 'sent',
        click_deal_id: body.click.id,
        event_payload: expect.objectContaining({ event: 'lead.qualified' }),
      }),
    ]);
  });

  it('replays audited retry_pending lead.qualified payloads through the real Click route without duplicate deals', async () => {
    const capture = await captureLeadsFromSourceDb(context, {
      fonte: 'site',
      query: { origem: 'retry-e2e' },
      records: [
        {
          empresa_nome: 'Lead Retry Growth',
          contato_nome: 'Bruno Retry',
          email: 'bruno.retry@leadgrowth.example',
          cargo: 'Diretor de Marketing',
          setor: 'marketing digital',
          porte: 'medio',
          uf: 'SP',
          funcionarios: 55,
          faturamento: 2_100_000,
          url_site: 'https://retry-growth.example',
          tecnologias: ['HubSpot', 'Performance'],
        },
      ],
    });

    const lead = capture.leads[0];
    if (!lead?.id) throw new Error('Expected capture to persist a scored lead.');

    const persistedLead = fakeDb.leads_leads.find((row) => row.id === lead.id);
    if (!persistedLead) throw new Error('Expected persisted lead row.');
    Object.assign(persistedLead, { email_valido: 'safe' });

    for (const stage of ['email_validado', 'icp_matching', 'scoring', 'redacao', 'cadencia'] as const) {
      await updateLeadStageDb(context, lead.id, stage, { reason: `retry_e2e_${stage}` });
    }

    fakeDb.leads_email_cadencias.push(
      ...[1, 2, 3, 4].map((toque) => ({
        id: crypto.randomUUID(),
        empresa_id: COMPANY_ID,
        lead_id: lead.id,
        toque,
        dominio_id: '44444444-4444-4444-8444-444444444444',
        status: toque === 4 ? 'respondido' : 'enviado',
        resposta_tipo: toque === 4 ? 'positiva' : undefined,
        resposta_conteudo: toque === 4 ? 'Tenho interesse, pode enviar proposta.' : undefined,
        subject: `Retry toque ${toque}`,
        body: `Retry mensagem ${toque}`,
        agente: 'cadenciador-principal',
        enviado_em: `2026-05-20T1${toque}:30:00.000Z`,
        created_at: `2026-05-20T1${toque}:30:00.000Z`,
      })),
    );

    const initialResponse = await postLeadHandoff(handoffRequest(lead.id));
    const initialBody = await initialResponse.json();
    expect(initialResponse.status).toBe(201);

    fakeDb.leads_handoff_deliveries.push({
      id: 'retry-delivery-real-click',
      empresa_id: COMPANY_ID,
      lead_id: lead.id,
      event: 'lead.qualified',
      status: 'retry_pending',
      attempt: 1,
      next_attempt_at: '2026-05-20T12:00:00.000Z',
      event_payload: initialBody.handoff,
      error_message: 'previous Click outage',
      created_at: new Date(Date.now() + 1000).toISOString(),
    });

    const retryResponse = await postLeadHandoffRetries(retryRequest());
    const retryBody = await retryResponse.json();

    expect(retryResponse.status).toBe(200);
    expect(retryBody).toEqual({
      processed: 1,
      results: [
        expect.objectContaining({
          lead_id: lead.id,
          previous_delivery_id: 'retry-delivery-real-click',
          status: 'sent',
          attempt: 2,
        }),
      ],
    });
    expect(fakeDb.deals).toHaveLength(1);
    expect(fakeDb.deals[0]).toEqual(expect.objectContaining({
      id: initialBody.click.id,
      lead_id: lead.id,
      source: 'fbr_leads',
      estagio: 'contato_inicial',
    }));
    expect(fakeDb.deal_events).toHaveLength(2);
    expect(fakeDb.leads_handoff_deliveries.at(-1)).toEqual(expect.objectContaining({
      lead_id: lead.id,
      status: 'sent',
      click_deal_id: initialBody.click.id,
      http_status: 200,
      attempt: 2,
      event_payload: initialBody.handoff,
      response_body: expect.objectContaining({ created: false }),
    }));
  });
});
