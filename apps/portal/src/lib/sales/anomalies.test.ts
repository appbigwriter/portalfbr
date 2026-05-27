import { beforeEach, describe, expect, it, vi } from 'vitest';
import { runReconciliation, type SalesRequestContext } from './store';

type FakeRow = Record<string, unknown>;

const fakeDb = vi.hoisted(() => ({
  sales_receitas: [] as FakeRow[],
  sales_partners: [] as FakeRow[],
  sales_anomalies: [] as FakeRow[],
  sales_partner_events: [] as FakeRow[],
}));

class FakeQuery {
  private filters: Array<(row: FakeRow) => boolean> = [];
  private inserted: FakeRow[] | null = null;
  private updateValues: FakeRow | null = null;

  constructor(private table: keyof typeof fakeDb) {}

  select() {
    return this;
  }

  eq(field: string, value: unknown) {
    this.filters.push((row) => row[field] === value);
    return this;
  }

  order() {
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

  async maybeSingle() {
    const rows = this.materializedRows();
    return { data: rows[0] ?? null, error: null };
  }

  then<TResult1 = unknown, TResult2 = never>(
    onfulfilled?: ((value: { data: FakeRow[] | null; error: null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ) {
    return Promise.resolve({ data: this.inserted ?? this.materializedRows(), error: null }).then(onfulfilled, onrejected);
  }

  private materializedRows() {
    const rows = fakeDb[this.table].filter((row) => this.filters.every((filter) => filter(row)));
    if (this.updateValues) {
      for (const row of rows) {
        Object.assign(row, this.updateValues);
      }
    }
    return rows;
  }
}

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: (table: keyof typeof fakeDb) => new FakeQuery(table),
  }),
}));

const companyId = '11111111-1111-4111-8111-111111111111';
const userId = '33333333-3333-4333-8333-333333333333';
const partnerId = '44444444-4444-4444-8444-444444444444';
const receitaId = '55555555-5555-4555-8555-555555555555';
const context: SalesRequestContext = { companyId, userId, moduleSource: 'fbr-portal' };

describe('Sales anomaly reconciliation', () => {
  beforeEach(() => {
    fakeDb.sales_receitas = [];
    fakeDb.sales_partners = [];
    fakeDb.sales_anomalies = [];
    fakeDb.sales_partner_events = [];
  });

  it('dedupes recurring persisted anomalies and emits one operational alert event', async () => {
    fakeDb.sales_partners.push({
      id: partnerId,
      company_id: companyId,
      nome: 'Parceiro Divergente',
    });
    fakeDb.sales_receitas.push({
      id: receitaId,
      company_id: companyId,
      parceiro_id: partnerId,
      periodo_ref: '2026-05',
      valor_esperado: 1000,
      valor_recebido: 700,
      status: 'pendente',
      data_esperada: '2026-05-10T00:00:00.000Z',
    });

    const first = await runReconciliation(context);
    fakeDb.sales_receitas[0]!.status = 'pendente';
    const second = await runReconciliation(context);

    expect(first).toMatchObject({ processadas: 1, anomalias_encontradas: 1 });
    expect(second).toMatchObject({ processadas: 1, anomalias_encontradas: 1 });
    expect(fakeDb.sales_anomalies).toHaveLength(1);
    expect(fakeDb.sales_anomalies[0]).toEqual(expect.objectContaining({
      company_id: companyId,
      receita_id: receitaId,
      parceiro_id: partnerId,
      tipo: 'valor_divergente',
      status: 'pendente_revisao',
      metadata: expect.objectContaining({
        ocorrencias: 2,
        valor_esperado: 1000,
        valor_recebido: 700,
      }),
    }));
    expect(fakeDb.sales_partner_events).toEqual([
      expect.objectContaining({
        partner_id: partnerId,
        company_id: companyId,
        tipo: 'anomalia_detectada',
        actor_type: 'sistema',
        actor_id: userId,
        metadata: expect.objectContaining({
          receita_id: receitaId,
          tipo: 'valor_divergente',
        }),
      }),
    ]);
  });
});
