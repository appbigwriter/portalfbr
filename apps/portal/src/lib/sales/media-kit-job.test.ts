import { beforeEach, describe, expect, it, vi } from 'vitest';

type FakeRow = Record<string, unknown>;

const fakeDb = vi.hoisted(() => ({
  sales_media_kits: [] as FakeRow[],
  sales_espacos: [] as FakeRow[],
  sales_rate_cards: [] as FakeRow[],
  uploads: [] as FakeRow[],
  failUpload: false,
}));

class FakeQuery {
  private filters: Array<(row: FakeRow) => boolean> = [];
  private inserted: FakeRow[] | null = null;
  private updateValues: FakeRow | null = null;
  private rowLimit: number | null = null;

  constructor(private table: keyof Pick<typeof fakeDb, 'sales_media_kits' | 'sales_espacos' | 'sales_rate_cards'>) {}

  select() {
    return this;
  }

  eq(field: string, value: unknown) {
    this.filters.push((row) => row[field] === value);
    return this;
  }

  limit(count: number) {
    this.rowLimit = count;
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

  update(values: FakeRow) {
    this.updateValues = values;
    return this;
  }

  async single() {
    const rows = this.materializedRows();
    return { data: rows[0] ?? null, error: rows[0] ? null : { message: 'Not found' } };
  }

  then<TResult1 = unknown, TResult2 = never>(
    onfulfilled?: ((value: { data: FakeRow[] | null; error: null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ) {
    return Promise.resolve({ data: this.materializedRows(), error: null }).then(onfulfilled, onrejected);
  }

  private materializedRows() {
    if (this.inserted) return this.inserted;

    const rows = this.rows();
    if (this.updateValues) {
      for (const row of rows) {
        Object.assign(row, this.updateValues);
      }
    }
    return rows;
  }

  private rows() {
    const rows = fakeDb[this.table].filter((row) => this.filters.every((filter) => filter(row)));
    return this.rowLimit === null ? rows : rows.slice(0, this.rowLimit);
  }
}

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: (table: keyof Pick<typeof fakeDb, 'sales_media_kits' | 'sales_espacos' | 'sales_rate_cards'>) => new FakeQuery(table),
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, buffer: Buffer, options: { contentType?: string } = {}) => {
          if (fakeDb.failUpload) {
            return { data: null, error: { message: 'storage unavailable' } };
          }
          fakeDb.uploads.push({ bucket, path, bytes: buffer.byteLength, contentType: options.contentType });
          return { data: { path }, error: null };
        },
        createSignedUrl: async (path: string, ttl: number) => ({
          data: { signedUrl: `https://storage.test/${bucket}/${path}?ttl=${ttl}` },
          error: null,
        }),
      }),
    },
  }),
}));

import { createMediaKit, getSalesTestCompanyIds, resetSalesStoreForTests } from './store';

describe('Sales media kit persisted job workflow', () => {
  beforeEach(async () => {
    fakeDb.sales_media_kits = [];
    fakeDb.sales_espacos = [];
    fakeDb.sales_rate_cards = [];
    fakeDb.uploads = [];
    fakeDb.failUpload = false;
    await resetSalesStoreForTests();
  });

  it('persists a gerando job before uploading and completes it with artifact metadata', async () => {
    const { alpha, user } = getSalesTestCompanyIds();
    const produtoId = '22222222-2222-4222-8222-222222222222';
    const espacoId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeee101';
    fakeDb.sales_espacos.push({
      id: espacoId,
      company_id: alpha,
      produto_id: produtoId,
      nome: 'Banner Leaderboard',
      tipo: 'banner',
      posicao: 'topo',
      dimensao_largura: 728,
      dimensao_altura: 90,
      cpm_base: 15,
      ocupacao: 72,
      demanda: 'normal',
      ativo: true,
    });
    fakeDb.sales_rate_cards.push({
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeee201',
      company_id: alpha,
      espaco_id: espacoId,
      nome: 'Rate Card Premium',
      cpm: 22,
      modelo: 'cpm',
      ativo: true,
    });

    const kit = await createMediaKit(
      { companyId: alpha, userId: user, moduleSource: 'fbr-portal' },
      {
        produto_id: produtoId,
        periodo_inicio: '2026-05-01',
        periodo_fim: '2026-06-15',
        formatos: ['pdf', 'rate-card'],
      },
    );

    expect(fakeDb.sales_media_kits).toHaveLength(1);
    expect(fakeDb.uploads).toEqual([
      expect.objectContaining({
        bucket: 'media-kits',
        path: `${alpha}/${kit.id}.pdf`,
        contentType: 'application/pdf',
      }),
    ]);
    expect(kit).toEqual(expect.objectContaining({
      company_id: alpha,
      status: 'concluido',
      storage_path: `${alpha}/${kit.id}.pdf`,
      formatos: ['pdf', 'rate-card'],
      file_size_bytes: expect.any(Number),
      download_url: expect.stringContaining('ttl=3600'),
      share_url: expect.stringContaining('ttl=2592000'),
      erro: null,
    }));
    expect(fakeDb.sales_media_kits[0]).toEqual(kit);
  });

  it('marks the persisted media kit job as erro when artifact upload fails', async () => {
    const { alpha, user } = getSalesTestCompanyIds();
    fakeDb.failUpload = true;

    const kit = await createMediaKit(
      { companyId: alpha, userId: user, moduleSource: 'fbr-portal' },
      {
        produto_id: '22222222-2222-4222-8222-222222222222',
        periodo_inicio: '2026-05-01',
        periodo_fim: '2026-06-15',
      },
    );

    expect(kit).toEqual(expect.objectContaining({
      status: 'erro',
      erro: 'storage unavailable',
      storage_path: `${alpha}/${kit.id}.pdf`,
    }));
    expect(fakeDb.sales_media_kits[0]).toEqual(expect.objectContaining({
      status: 'erro',
      erro: 'storage unavailable',
    }));
  });
});
