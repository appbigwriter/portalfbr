import { beforeEach, describe, expect, it, vi } from 'vitest';

type FakeRow = Record<string, unknown>;

const fakeDb = vi.hoisted(() => ({
  deals: [] as FakeRow[],
  deal_events: [] as FakeRow[],
}));

class FakeQuery {
  private filters: Array<(row: FakeRow) => boolean> = [];
  private containsFilters: Array<(row: FakeRow) => boolean> = [];
  private inserted: FakeRow[] | null = null;
  private sort: { field: string; ascending: boolean } | null = null;

  constructor(private table: keyof typeof fakeDb) {}

  select() {
    return this;
  }

  eq(field: string, value: unknown) {
    this.filters.push((row) => row[field] === value);
    return this;
  }

  contains(field: string, value: Record<string, unknown>) {
    const fieldValue = (row: FakeRow) => row[field] as Record<string, unknown> | undefined;
    this.containsFilters.push((row) =>
      Object.entries(value).every(([key, expected]) => fieldValue(row)?.[key] === expected),
    );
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

  async maybeSingle() {
    const rows = this.rows();
    return { data: rows[0] ?? null, error: null };
  }

  async single() {
    const rows = this.inserted ?? this.rows();
    return { data: rows[0] ?? null, error: rows[0] ? null : { message: 'Not found' } };
  }

  then<TResult1 = unknown, TResult2 = never>(
    onfulfilled?: ((value: { data: FakeRow[] | null; error: null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ) {
    return Promise.resolve({ data: this.inserted ?? this.rows(), error: null }).then(onfulfilled, onrejected);
  }

  private rows() {
    const rows = fakeDb[this.table]
      .filter((row) => this.filters.every((filter) => filter(row)))
      .filter((row) => this.containsFilters.every((filter) => filter(row)));

    if (!this.sort) return rows;

    return [...rows].sort((a, b) => {
      const left = String(a[this.sort!.field] ?? '');
      const right = String(b[this.sort!.field] ?? '');
      return this.sort!.ascending ? left.localeCompare(right) : right.localeCompare(left);
    });
  }
}

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: (table: keyof typeof fakeDb) => new FakeQuery(table),
  }),
}));

import { listAudit, recordStrategyExportedEvent } from './store';

const context = {
  userId: '6d25339f-b3df-4984-8ba5-d4d18d61d9c3',
  workspaceId: '11111111-1111-4111-8111-111111111111',
  role: 'admin' as const,
  moduleSource: 'fbr-mkt',
};

const strategyExported = {
  event: 'strategy.exported' as const,
  data: {
    estrategia_id: '66666666-6666-4666-8666-666666666666',
    nome: 'Plano MKT',
    nicho: 'SaaS',
    documento_original: 'uploads/empresa/doc.pdf',
    score_viabilidade: 82,
    canais_sugeridos: ['linkedin', 'google_ads'],
    exportado_por: context.userId,
  },
};

describe('Click persistent strategy.exported ingestion', () => {
  beforeEach(() => {
    fakeDb.deals = [];
    fakeDb.deal_events = [];
    process.env.SUPABASE_URL = 'http://supabase.test';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role';
  });

  it('creates the audit anchor deal and stores one idempotent cross-module event', async () => {
    await recordStrategyExportedEvent(context, strategyExported);
    await recordStrategyExportedEvent(context, strategyExported);

    expect(fakeDb.deals).toHaveLength(1);
    expect(fakeDb.deals[0]).toMatchObject({
      id: strategyExported.data.estrategia_id,
      empresa_id: context.workspaceId,
      user_id: context.userId,
      titulo: 'Estrategia MKT - Plano MKT',
      score: 82,
    });

    expect(fakeDb.deal_events).toHaveLength(1);
    expect(fakeDb.deal_events[0]).toMatchObject({
      deal_id: strategyExported.data.estrategia_id,
      tipo: 'cross_module_event',
      metadata: expect.objectContaining({
        event: 'strategy.exported',
        strategyId: strategyExported.data.estrategia_id,
        moduleSource: 'fbr-mkt',
      }),
    });

    await expect(listAudit(context, strategyExported.data.estrategia_id)).resolves.toEqual([
      expect.objectContaining({
        dealId: strategyExported.data.estrategia_id,
        type: 'cross_module_event',
        metadata: expect.objectContaining({ event: 'strategy.exported' }),
      }),
    ]);
  });

  it('rejects non-UUID strategy ids before writing Click audit rows', async () => {
    await expect(
      recordStrategyExportedEvent(context, {
        ...strategyExported,
        data: { ...strategyExported.data, estrategia_id: 'strategy-without-uuid' },
      }),
    ).rejects.toThrow('estrategia_id must be a UUID');

    expect(fakeDb.deals).toHaveLength(0);
    expect(fakeDb.deal_events).toHaveLength(0);
  });
});
