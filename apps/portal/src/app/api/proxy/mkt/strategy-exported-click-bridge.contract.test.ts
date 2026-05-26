import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emitStrategyExportedEvent, type StrategyExportedEvent } from '@/lib/mkt/export';

type FakeRow = Record<string, unknown>;

const fakeDb = vi.hoisted(() => ({
  deals: [] as FakeRow[],
  deal_events: [] as FakeRow[],
  mkt_processing_jobs: [] as FakeRow[],
  mkt_exports: [] as FakeRow[],
  mkt_estrategias: [] as FakeRow[],
  mkt_estrategia_versoes: [] as FakeRow[],
  mkt_diagnosticos: [] as FakeRow[],
  mkt_copywriting_variants: [] as FakeRow[],
  mkt_lead_magnets: [] as FakeRow[],
  mkt_calendar_items: [] as FakeRow[],
  mkt_roadmap_tasks: [] as FakeRow[],
  mkt_branding: [] as FakeRow[],
  uploads: [] as FakeRow[],
}));

class FakeQuery {
  private filters: Array<(row: FakeRow) => boolean> = [];
  private containsFilters: Array<(row: FakeRow) => boolean> = [];
  private inserted: FakeRow[] | null = null;
  private updated: FakeRow[] | null = null;
  private updateValues: FakeRow | null = null;
  private sort: { field: string; ascending: boolean } | null = null;
  private rowLimit: number | null = null;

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

  or() {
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

  limit(count: number) {
    this.rowLimit = count;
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

  async maybeSingle() {
    const rows = this.materializedRows();
    return { data: rows[0] ?? null, error: null };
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
    if (!this.updateValues) return this.rows();

    const rows = this.rows();
    for (const row of rows) {
      Object.assign(row, this.updateValues);
    }
    this.updated = rows;
    return this.updated;
  }

  private rows() {
    let rows = fakeDb[this.table]
      .filter((row) => this.filters.every((filter) => filter(row)))
      .filter((row) => this.containsFilters.every((filter) => filter(row)));

    if (this.sort) {
      rows = [...rows].sort((a, b) => {
        const left = String(a[this.sort!.field] ?? '');
        const right = String(b[this.sort!.field] ?? '');
        return this.sort!.ascending ? left.localeCompare(right) : right.localeCompare(left);
      });
    }

    return this.rowLimit === null ? rows : rows.slice(0, this.rowLimit);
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
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, buffer: Buffer, options: { contentType?: string } = {}) => {
          fakeDb.uploads.push({ bucket, path, bytes: buffer.length, contentType: options.contentType });
          return { data: { path }, error: null };
        },
      }),
    },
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
    fakeDb.mkt_processing_jobs = [];
    fakeDb.mkt_exports = [];
    fakeDb.mkt_estrategias = [];
    fakeDb.mkt_estrategia_versoes = [];
    fakeDb.mkt_diagnosticos = [];
    fakeDb.mkt_copywriting_variants = [];
    fakeDb.mkt_lead_magnets = [];
    fakeDb.mkt_calendar_items = [];
    fakeDb.mkt_roadmap_tasks = [];
    fakeDb.mkt_branding = [];
    fakeDb.uploads = [];
    process.env.MKT_CLICK_BRIDGE_URL = endpoint;
    process.env.SUPABASE_URL = 'http://supabase.test';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role';
    process.env.CRON_SECRET = 'test-secret';
  });

  afterEach(() => {
    delete process.env.MKT_CLICK_BRIDGE_URL;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.CRON_SECRET;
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
    const bridgeCalls = fetchSpy.mock.calls.filter(([input]) => {
      const url = input instanceof Request ? input.url : String(input);
      return url === endpoint;
    });

    expect(bridgeCalls).toHaveLength(2);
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
        source: 'fbr_mkt',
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

  it('processes a valid configured MKT export job through the real Click route/store/audit without skipped delivery', async () => {
    seedMktExportJob();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      expect(url).toBe(endpoint);

      const { POST } = await import('@/app/api/proxy/click/events/route');
      return POST(new Request(url, init));
    });

    const worker = await import('@/app/api/proxy/mkt/worker/route');
    const response = await worker.POST(
      new Request('http://localhost/api/proxy/mkt/worker', {
        method: 'POST',
        headers: { authorization: 'Bearer test-secret' },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ processed: 1, ids: ['job-export-contract'] });
    expect(fetchSpy).toHaveBeenCalledWith(
      endpoint,
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"event":"strategy.exported"'),
      }),
    );
    expect(fakeDb.uploads).toEqual([
      expect.objectContaining({
        bucket: 'mkt',
        path: `exports/${empresaId}/${estrategiaId}/v2.pdf`,
        contentType: 'application/pdf',
      }),
    ]);
    expect(fakeDb.mkt_processing_jobs[0]).toEqual(expect.objectContaining({ status: 'done', tentativas: 1 }));
    expect(fakeDb.mkt_exports[0]).toEqual(expect.objectContaining({ status: 'done', file_size_bytes: expect.any(Number) }));
    expect(fakeDb.mkt_processing_jobs).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ categoria: 'fbr_click_delivery' })]),
    );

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
    const auditBody = await auditResponse.json();

    expect(auditBody.audit).toEqual([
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

function seedMktExportJob() {
  fakeDb.mkt_processing_jobs.push({
    id: 'job-export-contract',
    empresa_id: empresaId,
    estrategia_id: estrategiaId,
    categoria: 'export',
    status: 'pending',
    tentativas: 0,
    max_tentativas: 3,
    next_attempt_at: '2026-05-22T09:00:00.000Z',
    payload: {
      export_id: 'export-contract',
      file_path: `exports/${empresaId}/${estrategiaId}/v2.pdf`,
      formato: 'pdf',
      exportado_por: userId,
    },
    created_at: '2026-05-22T09:00:00.000Z',
    updated_at: '2026-05-22T09:00:00.000Z',
  });
  fakeDb.mkt_exports.push({
    id: 'export-contract',
    estrategia_id: estrategiaId,
    status: 'queued',
  });
  fakeDb.mkt_estrategias.push({
    id: estrategiaId,
    empresa_id: empresaId,
    user_id: userId,
    nome: 'Plano MKT',
    nicho: 'SaaS',
    status: 'ativa',
    doc_path: 'uploads/empresa/doc.pdf',
    versao: 2,
  });
  fakeDb.mkt_estrategia_versoes.push({
    id: 'version-contract',
    estrategia_id: estrategiaId,
    versao: 2,
    conteudo: {
      posicionamento: {
        brand_archetype: 'Sage',
        tom_de_voz: 'Consultivo',
        uvp: 'Crescimento previsivel',
        posicionamento_mercado: 'Plataforma consultiva para SaaS.',
      },
      mix_canais: [
        { nome: 'linkedin', percentual_alocacao: 60, justificativa: 'Canal principal.' },
        { nome: 'google_ads', percentual_alocacao: 40, justificativa: 'Captura demanda ativa.' },
      ],
      kpis: [{ canal: 'linkedin', cac: 'R$ 420', ltv: 'R$ 8.000', roi: '3.2x' }],
      campanhas: [{
        nome: 'Diagnostico Executivo',
        objetivo_smart: 'Gerar 40 SQLs em 30 dias.',
        mensagens_chave: ['Reducao de CAC'],
        budget: 'R$ 12.000',
        timeline: '30 dias',
        formatos: ['ebook'],
        audiencias_segmentadas: ['Diretores comerciais'],
        canal: 'linkedin',
        prioridade: 1,
      }],
    },
  });
  fakeDb.mkt_diagnosticos.push({
    estrategia_id: estrategiaId,
    score_viab: 82,
    uvp: 'Crescimento previsivel',
    persona: {
      nome: 'Diretor Comercial',
      idade: '35-50',
      profissao: 'Executivo',
      dores: ['Pipeline instavel'],
      desejos: ['Previsibilidade'],
      comportamento_digital: 'Pesquisa benchmarks no LinkedIn',
      canais_preferidos: ['linkedin'],
    },
  });
  fakeDb.mkt_copywriting_variants.push({
    estrategia_id: estrategiaId,
    versao: 2,
    campanha_nome: 'Diagnostico Executivo',
    tipo: 'headline',
    canal: 'linkedin',
    conteudo: 'Transforme autoridade em pipeline previsivel.',
  });
  fakeDb.mkt_calendar_items.push({
    estrategia_id: estrategiaId,
    versao: 2,
    data: '2026-05-22',
    canal: 'linkedin',
    tipo: 'organico',
    tema: 'Quick win de autoridade',
    copy_resumo: 'Post educativo',
    status: 'pendente',
    is_quick_win: true,
  });
  fakeDb.mkt_roadmap_tasks.push({
    estrategia_id: estrategiaId,
    versao: 2,
    fase: '0-30d',
    item: 'Publicar diagnostico executivo',
    responsavel: 'Marketing',
    ferramenta: 'LinkedIn',
    status: 'pendente',
  });
  fakeDb.mkt_branding.push({
    empresa_id: empresaId,
    cor_primaria: '#0EA5E9',
    cor_secundaria: '#8B5CF6',
    fonte_principal: 'Inter',
    nome_empresa: 'Facebrasil',
  });
}
