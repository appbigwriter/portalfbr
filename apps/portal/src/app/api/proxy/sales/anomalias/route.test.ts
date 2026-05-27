import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

type FakeRow = Record<string, unknown>;

const fakeDb = vi.hoisted(() => ({
  sales_anomalies: [] as FakeRow[],
  sales_partners: [] as FakeRow[],
  sales_partner_events: [] as FakeRow[],
}));

class FakeQuery {
  private filters: Array<(row: FakeRow) => boolean> = [];
  private inserted: FakeRow[] | null = null;
  private updateValues: FakeRow | null = null;
  private sort: { field: string; ascending: boolean } | null = null;

  constructor(private table: keyof typeof fakeDb) {}

  select() {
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

  insert(input: FakeRow | FakeRow[]) {
    const rows = (Array.isArray(input) ? input : [input]).map((row) => ({
      id: row.id ?? crypto.randomUUID(),
      created_at: row.created_at ?? new Date().toISOString(),
      ...row,
    }));
    fakeDb[this.table].push(...rows);
    this.inserted = rows;
    return this;
  }

  update(values: FakeRow) {
    this.updateValues = values;
    return this;
  }

  async single() {
    const rows = this.inserted ?? this.materializedRows();
    return { data: rows[0] ?? null, error: rows[0] ? null : { message: 'Not found' } };
  }

  then<TResult1 = unknown, TResult2 = never>(
    onfulfilled?: ((value: { data: FakeRow[] | null; error: null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ) {
    return Promise.resolve({ data: this.inserted ?? this.materializedRows(), error: null }).then(onfulfilled, onrejected);
  }

  private materializedRows() {
    let rows = fakeDb[this.table].filter((row) => this.filters.every((filter) => filter(row)));

    if (this.updateValues) {
      for (const row of rows) {
        Object.assign(row, this.updateValues);
      }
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
        listUsers: async () => ({ data: { users: [] }, error: null }),
      },
    },
    from: (table: keyof typeof fakeDb) => new FakeQuery(table),
  }),
}));

const companyId = '11111111-1111-4111-8111-111111111111';
const userId = '33333333-3333-4333-8333-333333333333';
const partnerId = '44444444-4444-4444-8444-444444444444';
const anomalyId = '55555555-5555-4555-8555-555555555555';

function request(path: string, init: RequestInit = {}) {
  return new NextRequest(new Request(`http://localhost${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      'x-company-id': companyId,
      'x-user-id': userId,
      ...init.headers,
    },
  }));
}

describe('Sales anomalias proxy routes', () => {
  beforeEach(() => {
    fakeDb.sales_anomalies = [];
    fakeDb.sales_partners = [];
    fakeDb.sales_partner_events = [];
    process.env.SUPABASE_URL = 'http://supabase.test';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role';
  });

  it('lists persisted anomalies with PRD review filters scoped by company', async () => {
    fakeDb.sales_anomalies.push(
      {
        id: anomalyId,
        company_id: companyId,
        parceiro_id: partnerId,
        tipo: 'valor_divergente',
        descricao: 'Valor recebido diverge do esperado.',
        severidade: 'alta',
        score: 3,
        status: 'pendente_revisao',
        created_at: '2026-05-27T12:00:00.000Z',
      },
      {
        id: crypto.randomUUID(),
        company_id: companyId,
        parceiro_id: partnerId,
        tipo: 'atraso_pagamento',
        descricao: 'Pagamento atrasado.',
        severidade: 'media',
        score: 1,
        status: 'rejeitada',
        created_at: '2026-05-27T11:00:00.000Z',
      },
      {
        id: crypto.randomUUID(),
        company_id: '99999999-9999-4999-8999-999999999999',
        parceiro_id: partnerId,
        tipo: 'valor_divergente',
        descricao: 'Outra empresa.',
        severidade: 'alta',
        score: 3,
        status: 'pendente_revisao',
        created_at: '2026-05-27T13:00:00.000Z',
      },
    );

    const { GET } = await import('./route');
    const response = await GET(request('/api/proxy/sales/anomalias?status=pendente_revisao&tipo=valor_divergente'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.data).toEqual([
      expect.objectContaining({
        id: anomalyId,
        company_id: companyId,
        tipo: 'valor_divergente',
        status: 'pendente_revisao',
      }),
    ]);
  });

  it('reviews a pending anomaly once and appends a human audit event', async () => {
    fakeDb.sales_partners.push({ id: partnerId, company_id: companyId, nome: 'Parceiro Auditavel' });
    fakeDb.sales_anomalies.push({
      id: anomalyId,
      company_id: companyId,
      parceiro_id: partnerId,
      tipo: 'valor_divergente',
      descricao: 'Valor recebido diverge do esperado.',
      severidade: 'alta',
      score: 3,
      status: 'pendente_revisao',
      created_at: '2026-05-27T12:00:00.000Z',
    });

    const route = await import('./[id]/route');
    const approved = await route.PATCH(
      request(`/api/proxy/sales/anomalias/${anomalyId}`, {
        method: 'PATCH',
        body: JSON.stringify({ acao: 'aprovar', observacao: 'Divergencia confirmada no extrato.' }),
      }),
      { params: Promise.resolve({ id: anomalyId }) },
    );
    const duplicate = await route.PATCH(
      request(`/api/proxy/sales/anomalias/${anomalyId}`, {
        method: 'PATCH',
        body: JSON.stringify({ acao: 'rejeitar', observacao: 'Tentativa duplicada.' }),
      }),
      { params: Promise.resolve({ id: anomalyId }) },
    );
    const approvedBody = await approved.json();
    const duplicateBody = await duplicate.json();

    expect(approved.status).toBe(200);
    expect(approvedBody.data).toEqual(expect.objectContaining({
      id: anomalyId,
      status: 'aprovada',
      revisao_observacao: 'Divergencia confirmada no extrato.',
      revisado_por: userId,
      revisado_em: expect.any(String),
    }));
    expect(fakeDb.sales_partner_events).toEqual([
      expect.objectContaining({
        partner_id: partnerId,
        company_id: companyId,
        tipo: 'anomalia_detectada',
        actor_type: 'humano',
        actor_id: userId,
        descricao: 'Anomalia valor_divergente revisada: aprovar',
        metadata: {
          anomaly_id: anomalyId,
          observacao: 'Divergencia confirmada no extrato.',
        },
      }),
    ]);
    expect(duplicate.status).toBe(409);
    expect(duplicateBody).toEqual({
      success: false,
      error: {
        code: 'CONFLICT',
        message: 'Anomaly already reviewed.',
      },
    });
  });
});
