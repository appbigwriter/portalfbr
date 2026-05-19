import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;

const db = vi.hoisted(() => ({
  rows: {
    leads_leads: [] as Row[],
    leads_source_runs: [] as Row[],
    leads_source_records: [] as Row[],
  } as Record<string, Row[]>,
}));

class QueryBuilder {
  private filters: Array<{ column: string; value: unknown }> = [];
  private insertPayload: Row | null = null;
  private updatePayload: Row | null = null;

  constructor(private readonly table: string) {}

  select() {
    return this;
  }

  insert(payload: Row) {
    this.insertPayload = payload;
    return this;
  }

  update(payload: Row) {
    this.updatePayload = payload;
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push({ column, value });
    return this;
  }

  order() {
    return this;
  }

  async single() {
    if (this.insertPayload) {
      const row = {
        id: crypto.randomUUID(),
        ...this.insertPayload,
      };
      db.rows[this.table]?.push(row);
      return { data: row, error: null };
    }

    if (this.updatePayload) {
      const row = this.matchingRows()[0];
      if (!row) return { data: null, error: { message: 'No rows updated.' } };
      Object.assign(row, this.updatePayload);
      return { data: row, error: null };
    }

    const row = this.matchingRows()[0] ?? null;
    return row ? { data: row, error: null } : { data: null, error: { message: 'No rows found.' } };
  }

  async maybeSingle() {
    return { data: this.matchingRows()[0] ?? null, error: null };
  }

  then(resolve: (value: { data: Row[]; error: null; count: number }) => unknown) {
    return Promise.resolve(resolve({ data: this.matchingRows(), error: null, count: this.matchingRows().length }));
  }

  private matchingRows() {
    const rows = db.rows[this.table] ?? [];
    return rows.filter((row) => this.filters.every((filter) => row[filter.column] === filter.value));
  }
}

vi.mock('../supabase-admin', () => ({
  createSupabaseServerClient: () => ({
    from: (table: string) => new QueryBuilder(table),
  }),
}));

import {
  createLeadDb,
  createSourceRecordDb,
  createSourceRunDb,
  findLeadByHashDb,
  listSourceRecordsByRunDb,
  listSourceRunsDb,
  updateSourceRunDb,
  type LeadsRequestContext,
} from './store-db';

const context: LeadsRequestContext = {
  companyId: '11111111-1111-4111-8111-111111111111',
  userId: '33333333-3333-4333-8333-333333333333',
  moduleSource: 'leads',
};

describe('Leads Supabase store contracts', () => {
  beforeEach(() => {
    db.rows.leads_leads = [];
    db.rows.leads_source_runs = [];
    db.rows.leads_source_records = [];
  });

  it('persists created leads with company scope and dedupe metadata', async () => {
    const lead = await createLeadDb(context, {
      empresa_nome: 'Supabase Lead',
      contato_nome: 'Ana Lead',
      contato_email: 'ana@suplead.example',
      fonte: 'site',
      hash_deduplicacao: 'email:ana@suplead.example',
      fontes_origem: ['site'],
    });

    expect(lead).toMatchObject({
      empresa_id: context.companyId,
      user_id: context.userId,
      created_by: context.userId,
      hash_deduplicacao: 'email:ana@suplead.example',
      fontes_origem: ['site'],
    });
    await expect(findLeadByHashDb(context, 'email:ana@suplead.example')).resolves.toMatchObject({
      id: lead.id,
      empresa_nome: 'Supabase Lead',
    });
    await expect(findLeadByHashDb({ ...context, companyId: '22222222-2222-4222-8222-222222222222' }, 'email:ana@suplead.example')).resolves.toBeNull();
  });

  it('persists source runs and records with company-scoped reads and terminal counters', async () => {
    const run = await createSourceRunDb(context, 'cnpj_biz', { cnae: '6201-5/01' });
    const updatedRun = await updateSourceRunDb(run.id!, {
      status: 'done',
      total_records: 1,
      leads_created: 1,
      duplicates: 0,
      failed_records: 0,
      completed_at: '2026-05-19T10:00:00.000Z',
    });
    const record = await createSourceRecordDb(context, run.id!, {
      fonte: 'cnpj_biz',
      source_key: 'cnpj_biz:33333333000133',
      raw_payload: { cnpj: '33.333.333/0001-33' },
      normalized_lead_id: crypto.randomUUID(),
      duplicate_status: 'new',
    });

    await expect(listSourceRunsDb(context)).resolves.toEqual([updatedRun]);
    await expect(listSourceRecordsByRunDb(context, run.id!)).resolves.toEqual([record]);
    await expect(listSourceRunsDb({ ...context, companyId: '22222222-2222-4222-8222-222222222222' })).resolves.toEqual([]);
  });
});
