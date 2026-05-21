import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emitStrategyExportedEvent, type StrategyExportedEvent } from '@/lib/mkt/export';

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

  in(field: string, values: unknown[]) {
    this.filters.push((row) => values.includes(row[field]));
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
    auth: {
      admin: {
        listUsers: async () => ({
          data: { users: [{ id: userId }] },
          error: null,
        }),
      },
    },
    from: (table: keyof typeof fakeDb) => new FakeQuery(table),
  }),
}));

const estrategiaId = '66666666-6666-4666-8666-666666666666';
const empresaId = '11111111-1111-4111-8111-111111111111';
const userId = '6d25339f-b3df-4984-8ba5-d4d18d61d9c3';
const endpoint = 'http://localhost/api/proxy/click/events';

describe('MKT strategy.exported to Click contract', () => {
  beforeEach(() => {
    fakeDb.deals = [];
    fakeDb.deal_events = [];
    process.env.MKT_CLICK_BRIDGE_URL = endpoint;
    process.env.SUPABASE_URL = 'http://supabase.test';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role';
  });

  afterEach(() => {
    delete process.env.MKT_CLICK_BRIDGE_URL;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    vi.restoreAllMocks();
  });

  it('round-trips the configured bridge through real Click route/store/audit without skipped or duplicate events', async () => {
    const event: StrategyExportedEvent = {
      event: 'strategy.exported',
      data: {
        estrategia_id: estrategiaId,
        nome: 'Plano MKT',
        nicho: 'SaaS',
        documento_original: 'uploads/empresa/doc.pdf',
        score_viabilidade: 82,
        canais_sugeridos: ['linkedin', 'google_ads'],
        exportado_por: userId,
      },
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      expect(url).toBe(endpoint);

      const { POST } = await import('@/app/api/proxy/click/events/route');
      return POST(new Request(url, init));
    });

    const first = await emitStrategyExportedEvent(event, { userId, companyId: empresaId, moduleSource: 'fbr-mkt' });
    const second = await emitStrategyExportedEvent(event, { userId, companyId: empresaId, moduleSource: 'fbr-mkt' });

    expect(first).toEqual({ status: 'sent', statusCode: 202 });
    expect(second).toEqual({ status: 'sent', statusCode: 202 });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy).toHaveBeenCalledWith(
      endpoint,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(event),
      }),
    );
    expect(fakeDb.deals).toEqual([
      expect.objectContaining({
        id: estrategiaId,
        empresa_id: empresaId,
        titulo: 'Estrategia MKT - Plano MKT',
        source: 'manual',
      }),
    ]);
    expect(fakeDb.deal_events).toHaveLength(1);

    const audit = await import('@/app/api/proxy/click/audit/route');
    const auditResponse = await audit.GET(
      new Request(`http://localhost/api/proxy/click/audit?deal_id=${estrategiaId}`, {
        headers: {
          'x-user-id': userId,
          'x-user-role': 'admin',
          'x-workspace-id': empresaId,
        },
      }),
    );
    const body = await auditResponse.json();

    expect(body.audit).toEqual([
      expect.objectContaining({
        dealId: estrategiaId,
        type: 'cross_module_event',
        metadata: expect.objectContaining({
          event: 'strategy.exported',
          strategyId: estrategiaId,
          moduleSource: 'fbr-mkt',
          exportadoPor: userId,
          canaisSugeridos: ['linkedin', 'google_ads'],
        }),
      }),
    ]);
  });
});
