import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetClickStoreForTests } from '@/lib/click/store';
import { processMirGeneration } from '@/lib/mkt/workers/mir';
import { processReportOutputs } from '@/lib/mkt/workers/report-outputs';

const estrategiaId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const empresaId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const userId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const mocks = vi.hoisted(() => ({
  jobs: [] as Array<Record<string, unknown>>,
  updates: [] as Array<{
    table: string;
    values: Record<string, unknown>;
    column: string;
    value: unknown;
    filters?: Array<{ column: string; value: unknown }>;
  }>,
  inserts: [] as Array<{ table: string; values: Record<string, unknown> }>,
  uploads: [] as Array<{ bucket: string; path: string; bytes: number; contentType?: string }>,
  selects: [] as Array<{
    table: string;
    filters: Array<{ type: 'eq' | 'or'; column?: string; value?: unknown; expression?: string }>;
  }>,
  claimSucceeds: true,
  clickAudit: [] as Array<{
    dealId: string;
    type: string;
    metadata: Record<string, unknown>;
  }>,
}));

vi.mock('@/lib/click/store', () => ({
  contextFromHeaders: (headers: Headers, fallbackModuleSource = 'click') => ({
    moduleSource: headers.get('x-module-source') ?? fallbackModuleSource,
    role: (headers.get('x-user-role') ?? 'operator') === 'admin' ? 'admin' : 'operator',
    userId: headers.get('x-user-id') ?? 'test-user',
    workspaceId: headers.get('x-workspace-id') ?? headers.get('x-company-id') ?? 'test-company',
  }),
  resetClickStoreForTests: async () => {
    mocks.clickAudit = [];
  },
  recordStrategyExportedEvent: async (
    context: { moduleSource: string },
    input: { event: 'strategy.exported'; data: { estrategia_id: string; exportado_por: string } },
  ) => {
    mocks.clickAudit.push({
      dealId: input.data.estrategia_id,
      type: 'cross_module_event',
      metadata: {
        event: input.event,
        moduleSource: context.moduleSource,
        exportadoPor: input.data.exportado_por,
      },
    });
    return input;
  },
  listAudit: async (_context: unknown, dealId?: string | null) =>
    mocks.clickAudit.filter((event) => !dealId || event.dealId === dealId),
}));

vi.mock('@/lib/supabase-admin', () => ({
  createSupabaseServerClient: () => ({
    from: (table: string) => ({
      select: () => ({
        eq: (column: string, value: unknown) => {
          const filters: Array<{ type: 'eq' | 'or'; column?: string; value?: unknown; expression?: string }> = [
            { type: 'eq', column, value },
          ];
          const query = {
            or: (expression: string) => {
              filters.push({ type: 'or', expression });
              return query;
            },
            order: () => ({
              limit: async () => {
                mocks.selects.push({ table, filters: [...filters] });
                return { data: mocks.jobs, error: null };
              },
            }),
          };
          return query;
        },
      }),
      update: (values: Record<string, unknown>) => {
        const filters: Array<{ column: string; value: unknown }> = [];
        const query = {
          eq: (column: string, value: unknown) => {
            filters.push({ column, value });
            return query;
          },
          select: () => ({
            maybeSingle: async () => {
              mocks.updates.push({
                table,
                values,
                column: filters[0]?.column ?? '',
                value: filters[0]?.value,
                filters: [...filters],
              });
              return {
                data: mocks.claimSucceeds ? { id: filters.find((filter) => filter.column === 'id')?.value } : null,
                error: null,
              };
            },
          }),
          then: (resolve: (value: { data: null; error: null }) => unknown) => {
            mocks.updates.push({
              table,
              values,
              column: filters[0]?.column ?? '',
              value: filters[0]?.value,
              filters: [...filters],
            });
            return Promise.resolve({ data: null, error: null }).then(resolve);
          },
        };
        return query;
      },
      insert: async (values: Record<string, unknown>) => {
        mocks.inserts.push({ table, values });
        return { data: values, error: null };
      },
    }),
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, buffer: Buffer, options: { contentType?: string }) => {
          mocks.uploads.push({
            bucket,
            path,
            bytes: buffer.length,
            ...(options.contentType ? { contentType: options.contentType } : {}),
          });
          return { data: { path }, error: null };
        },
      }),
    },
  }),
}));

vi.mock('@/lib/mkt/queue', () => ({
  MKT_DEFAULT_JOB_CONFIG: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 5_000 },
    removeOnComplete: { age: 86400 },
    removeOnFail: { age: 604800 },
  },
  buildMktNextAttemptAt: (attemptNumber: number, now = Date.parse('2026-05-14T10:00:00.000Z')) =>
    new Date(now + 5_000 * 2 ** (Math.max(attemptNumber, 1) - 1)).toISOString(),
  isMktJobReadyForProcessing: (job: { next_attempt_at?: string | null }) =>
    !job.next_attempt_at || Date.parse(job.next_attempt_at) <= Date.parse('2026-05-14T10:00:00.000Z'),
}));

vi.mock('@/lib/mkt/workers/extrator', () => ({
  processExtraction: vi.fn(),
}));

vi.mock('@/lib/mkt/workers/estrategista', () => ({
  processEstrategia: vi.fn(),
}));

vi.mock('@/lib/mkt/workers/copy', () => ({
  processCopy: vi.fn(),
}));

vi.mock('@/lib/mkt/workers/calendario', () => ({
  processCalendario: vi.fn(),
}));

vi.mock('@/lib/mkt/workers/report-outputs', () => ({
  processReportOutputs: vi.fn(),
}));

vi.mock('@/lib/mkt/workers/mir', () => ({
  processMirGeneration: vi.fn(),
}));

vi.mock('@/lib/mkt/store-db', () => ({
  getEstrategia: async () => ({
    id: estrategiaId,
    user_id: userId,
    empresa_id: empresaId,
    nome: 'Estrategia Worker Export',
    nicho: 'SaaS B2B',
    status: 'ativa',
    doc_path: 'uploads/empresa/doc.pdf',
    versao: 2,
  }),
  listVersoes: async () => [
    {
      estrategia_id: estrategiaId,
      versao: 2,
      gerado_por: 'estrategista_bot',
      conteudo: {
        posicionamento: {
          brand_archetype: 'Sage',
          tom_de_voz: 'Consultivo',
          uvp: 'Crescimento previsivel',
          posicionamento_mercado: 'Plataforma consultiva para B2B.',
        },
        mix_canais: [{ nome: 'linkedin', percentual_alocacao: 60, justificativa: 'Canal principal.' }],
        kpis: [{ canal: 'linkedin', cac: 'R$ 420', ltv: 'R$ 8.000', roi: '3.2x' }],
        campanhas: [
          {
            nome: 'Diagnostico Executivo',
            objetivo_smart: 'Gerar 40 SQLs em 30 dias.',
            mensagens_chave: ['Reducao de CAC'],
            budget: 'R$ 12.000',
            timeline: '30 dias',
            formatos: ['ebook'],
            audiencias_segmentadas: ['Diretores comerciais'],
            canal: 'linkedin',
            prioridade: 1,
          },
        ],
      },
    },
  ],
  getDiagnosticoByEstrategia: async () => ({
    estrategia_id: estrategiaId,
    swot: {
      forcas: ['Autoridade'],
      fraquezas: ['Baixa cadencia'],
      oportunidades: ['Demanda ativa'],
      ameacas: ['Concorrencia'],
    },
    persona: {
      nome: 'Diretor Comercial',
      idade: '35-50',
      profissao: 'Executivo',
      dores: ['Pipeline instavel'],
      desejos: ['Previsibilidade'],
      comportamento_digital: 'Pesquisa benchmarks no LinkedIn',
      canais_preferidos: ['linkedin'],
    },
    uvp: 'Crescimento previsivel',
    score_viab: 82,
    justificativa: 'Mercado com demanda ativa.',
    aprovado: true,
  }),
  listCopyByEstrategia: async () => [
    {
      estrategia_id: estrategiaId,
      versao: 2,
      campanha_nome: 'Diagnostico Executivo',
      tipo: 'headline',
      canal: 'linkedin',
      conteudo: 'Transforme autoridade em pipeline previsivel.',
    },
  ],
  listLeadMagnetsByEstrategia: async () => [],
  listCalendarByEstrategia: async () => [
    {
      estrategia_id: estrategiaId,
      versao: 2,
      data: '2026-05-14',
      canal: 'linkedin',
      tipo: 'organico',
      tema: 'Quick win de autoridade',
      copy_resumo: 'Post educativo',
      status: 'pendente',
      is_quick_win: true,
    },
  ],
  listRoadmapByEstrategia: async () => [
    {
      estrategia_id: estrategiaId,
      versao: 2,
      fase: '0-30d',
      item: 'Publicar diagnostico executivo',
      responsavel: 'Marketing',
      ferramenta: 'LinkedIn',
      status: 'pendente',
    },
  ],
  getBranding: async () => ({
    empresa_id: empresaId,
    cor_primaria: '#0EA5E9',
    cor_secundaria: '#8B5CF6',
    fonte_principal: 'Inter',
    nome_empresa: 'Facebrasil',
  }),
}));

describe('MKT worker export bridge contract', () => {
  beforeEach(() => {
    resetClickStoreForTests();
    mocks.jobs = [
      {
        id: 'job-export-1',
        empresa_id: empresaId,
        estrategia_id: estrategiaId,
        categoria: 'export',
        status: 'pending',
        tentativas: 0,
        max_tentativas: 3,
        next_attempt_at: '2026-05-14T09:59:55.000Z',
        payload: {
          export_id: 'export-1',
          file_path: `exports/${empresaId}/${estrategiaId}/v2.pdf`,
          formato: 'pdf',
          exportado_por: userId,
        },
      },
    ];
    mocks.updates = [];
    mocks.inserts = [];
    mocks.uploads = [];
    mocks.selects = [];
    mocks.claimSucceeds = true;
    mocks.clickAudit = [];
    vi.mocked(processMirGeneration).mockClear();
    vi.mocked(processReportOutputs).mockClear();
    delete process.env.MKT_CLICK_BRIDGE_URL;
    process.env.CRON_SECRET = 'test-secret';
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    delete process.env.CRON_SECRET;
    delete process.env.MKT_CLICK_BRIDGE_URL;
    vi.restoreAllMocks();
  });

  it('fails closed without CRON_SECRET outside development before selecting jobs', async () => {
    delete process.env.CRON_SECRET;
    vi.stubEnv('NODE_ENV', 'production');

    const worker = await import('./route');
    const response = await worker.POST(
      new Request('http://localhost/api/proxy/mkt/worker', {
        method: 'POST',
        headers: { authorization: 'Bearer dev-secret' },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(body).toEqual({
      code: 'MKT_WORKER_SECRET_NOT_CONFIGURED',
      message: 'CRON_SECRET is required to run the MKT worker outside development.',
    });
    expect(mocks.selects).toEqual([]);
    expect(mocks.updates).toEqual([]);
    expect(mocks.uploads).toEqual([]);
  });

  it('processes a real export job and emits strategy.exported to Click instead of skipping the bridge', async () => {
    const expectedEndpoint = 'http://localhost/api/proxy/click/events';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url !== expectedEndpoint) {
        throw new Error(`Unexpected bridge endpoint: ${url}`);
      }

      const { POST } = await import('@/app/api/proxy/click/events/route');
      return POST(new Request(url, init));
    });

    const worker = await import('./route');
    const response = await worker.POST(
      new Request('http://localhost/api/proxy/mkt/worker', {
        method: 'POST',
        headers: { authorization: 'Bearer test-secret' },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ processed: 1, ids: ['job-export-1'] });
    expect(fetchSpy).toHaveBeenCalledWith(
      expectedEndpoint,
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"event":"strategy.exported"'),
      }),
    );
    expect(mocks.uploads).toEqual([
      expect.objectContaining({
        bucket: 'mkt',
        path: `exports/${empresaId}/${estrategiaId}/v2.pdf`,
        contentType: 'application/pdf',
      }),
    ]);
    expect(mocks.updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: 'mkt_processing_jobs',
          values: expect.objectContaining({ status: 'processing', tentativas: 1 }),
          filters: expect.arrayContaining([
            { column: 'id', value: 'job-export-1' },
            { column: 'status', value: 'pending' },
          ]),
        }),
        expect.objectContaining({
          table: 'mkt_processing_jobs',
          values: expect.objectContaining({ status: 'done', updated_at: expect.any(String) }),
        }),
        expect.objectContaining({ table: 'mkt_exports', values: expect.objectContaining({ status: 'done' }) }),
      ]),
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

    expect(auditBody.audit).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          dealId: estrategiaId,
          type: 'cross_module_event',
          metadata: expect.objectContaining({
            event: 'strategy.exported',
            moduleSource: 'fbr-mkt',
            exportadoPor: userId,
          }),
        }),
      ]),
    );
  });

  it('honors configured MKT_CLICK_BRIDGE_URL while preserving the strategy.exported Click contract', async () => {
    const configuredEndpoint = 'http://click.internal/api/proxy/click/events';
    process.env.MKT_CLICK_BRIDGE_URL = configuredEndpoint;

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url !== configuredEndpoint) {
        throw new Error(`Unexpected bridge endpoint: ${url}`);
      }

      const { POST } = await import('@/app/api/proxy/click/events/route');
      return POST(new Request(url, init));
    });

    const worker = await import('./route');
    const response = await worker.POST(
      new Request('http://localhost/api/proxy/mkt/worker', {
        method: 'POST',
        headers: { authorization: 'Bearer test-secret' },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ processed: 1, ids: ['job-export-1'] });
    expect(fetchSpy).toHaveBeenCalledWith(
      configuredEndpoint,
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"event":"strategy.exported"'),
      }),
    );
    expect(mocks.inserts).toEqual([]);
    expect(mocks.clickAudit).toEqual([
      expect.objectContaining({
        dealId: estrategiaId,
        type: 'cross_module_event',
        metadata: expect.objectContaining({
          event: 'strategy.exported',
          moduleSource: 'fbr-mkt',
          exportadoPor: userId,
        }),
      }),
    ]);
  });

  it('keeps a completed export observable and enqueues Click delivery retry when the bridge is unavailable', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('click unavailable', { status: 503 }));

    const worker = await import('./route');
    const response = await worker.POST(
      new Request('http://localhost/api/proxy/mkt/worker', {
        method: 'POST',
        headers: { authorization: 'Bearer test-secret' },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ processed: 1, ids: ['job-export-1'] });
    expect(mocks.updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: 'mkt_processing_jobs',
          values: expect.objectContaining({ status: 'done', updated_at: expect.any(String) }),
        }),
        expect.objectContaining({ table: 'mkt_exports', values: expect.objectContaining({ status: 'done' }) }),
      ]),
    );
    expect(mocks.inserts).toEqual([
      expect.objectContaining({
        table: 'mkt_processing_jobs',
        values: expect.objectContaining({
          categoria: 'fbr_click_delivery',
          status: 'pending',
          max_tentativas: 3,
          next_attempt_at: '2026-05-14T10:00:05.000Z',
          payload: expect.objectContaining({
            export_id: 'export-1',
            previous_error: 'click unavailable',
            event: expect.objectContaining({ event: 'strategy.exported' }),
          }),
        }),
      }),
    ]);
  });

  it('processes a configured retry delivery job through the Click event contract', async () => {
    mocks.jobs[0] = {
      id: 'job-click-retry-1',
      empresa_id: empresaId,
      estrategia_id: estrategiaId,
      categoria: 'fbr_click_delivery',
      status: 'pending',
      tentativas: 1,
      max_tentativas: 3,
      next_attempt_at: '2026-05-14T09:59:55.000Z',
      payload: {
        export_id: 'export-1',
        exportado_por: userId,
        previous_error: 'click unavailable',
        event: {
          event: 'strategy.exported',
          data: {
            estrategia_id: estrategiaId,
            nome: 'Estrategia Worker Export',
            nicho: 'SaaS B2B',
            documento_original: 'uploads/empresa/doc.pdf',
            score_viabilidade: 82,
            canais_sugeridos: ['linkedin'],
            exportado_por: userId,
          },
        },
      },
    };

    const expectedEndpoint = 'http://localhost/api/proxy/click/events';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url !== expectedEndpoint) {
        throw new Error(`Unexpected bridge endpoint: ${url}`);
      }

      const { POST } = await import('@/app/api/proxy/click/events/route');
      return POST(new Request(url, init));
    });

    const worker = await import('./route');
    const response = await worker.POST(
      new Request('http://localhost/api/proxy/mkt/worker', {
        method: 'POST',
        headers: { authorization: 'Bearer test-secret' },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ processed: 1, ids: ['job-click-retry-1'] });
    expect(fetchSpy).toHaveBeenCalledWith(
      expectedEndpoint,
      expect.objectContaining({
        method: 'POST',
        body: expect.stringContaining('"event":"strategy.exported"'),
      }),
    );
    expect(mocks.updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: 'mkt_processing_jobs',
          values: expect.objectContaining({ status: 'processing', tentativas: 2 }),
          filters: expect.arrayContaining([
            { column: 'id', value: 'job-click-retry-1' },
            { column: 'status', value: 'pending' },
          ]),
        }),
        expect.objectContaining({
          table: 'mkt_processing_jobs',
          values: expect.objectContaining({ status: 'done', updated_at: expect.any(String) }),
        }),
      ]),
    );
    expect(mocks.clickAudit).toEqual([
      expect.objectContaining({
        dealId: estrategiaId,
        type: 'cross_module_event',
        metadata: expect.objectContaining({
          event: 'strategy.exported',
          moduleSource: 'fbr-mkt',
          exportadoPor: userId,
        }),
      }),
    ]);
  });

  it('processes report output jobs through the worker instead of request-time generation', async () => {
    mocks.jobs[0] = {
      id: 'job-report-outputs-1',
      empresa_id: empresaId,
      estrategia_id: estrategiaId,
      categoria: 'report_outputs',
      status: 'pending',
      tentativas: 0,
      max_tentativas: 3,
      next_attempt_at: '2026-05-14T09:59:55.000Z',
      payload: {
        project_id: 'project-1',
        versao: 2,
      },
    };

    const worker = await import('./route');
    const response = await worker.POST(
      new Request('http://localhost/api/proxy/mkt/worker', {
        method: 'POST',
        headers: { authorization: 'Bearer test-secret' },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ processed: 1, ids: ['job-report-outputs-1'] });
    expect(processReportOutputs).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'job-report-outputs-1',
        categoria: 'report_outputs',
        payload: expect.objectContaining({ project_id: 'project-1', versao: 2 }),
      }),
      { companyId: empresaId, userId: 'worker', moduleSource: 'worker' },
    );
    expect(mocks.updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: 'mkt_processing_jobs',
          values: expect.objectContaining({ status: 'processing', tentativas: 1 }),
        }),
        expect.objectContaining({
          table: 'mkt_processing_jobs',
          values: expect.objectContaining({ status: 'done', updated_at: expect.any(String) }),
        }),
      ]),
    );
  });

  it('processes MIR generation jobs through the persisted worker path', async () => {
    mocks.jobs[0] = {
      id: 'job-mir-1',
      empresa_id: empresaId,
      estrategia_id: estrategiaId,
      categoria: 'mir_generation',
      status: 'pending',
      tentativas: 0,
      max_tentativas: 3,
      next_attempt_at: '2026-05-14T09:59:55.000Z',
      payload: {
        versao: 2,
        gerado_por: userId,
      },
    };

    const worker = await import('./route');
    const response = await worker.POST(
      new Request('http://localhost/api/proxy/mkt/worker', {
        method: 'POST',
        headers: { authorization: 'Bearer test-secret' },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ processed: 1, ids: ['job-mir-1'] });
    expect(processMirGeneration).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'job-mir-1',
        categoria: 'mir_generation',
        payload: expect.objectContaining({ versao: 2, gerado_por: userId }),
      }),
      { companyId: empresaId, userId: 'worker', moduleSource: 'worker' },
    );
    expect(mocks.updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: 'mkt_processing_jobs',
          values: expect.objectContaining({ status: 'processing', tentativas: 1 }),
        }),
        expect.objectContaining({
          table: 'mkt_processing_jobs',
          values: expect.objectContaining({ status: 'done', updated_at: expect.any(String) }),
        }),
      ]),
    );
  });

  it('does not mark unknown persisted job categories as done', async () => {
    mocks.jobs[0] = {
      id: 'job-unknown-1',
      empresa_id: empresaId,
      estrategia_id: estrategiaId,
      categoria: 'categoria_desconhecida',
      status: 'pending',
      tentativas: 0,
      max_tentativas: 3,
      next_attempt_at: '2026-05-14T09:59:55.000Z',
      payload: {},
    };
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const worker = await import('./route');
    const response = await worker.POST(
      new Request('http://localhost/api/proxy/mkt/worker', {
        method: 'POST',
        headers: { authorization: 'Bearer test-secret' },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ processed: 0, ids: [] });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(mocks.uploads).toEqual([]);
    expect(mocks.inserts).toEqual([]);
    expect(mocks.updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: 'mkt_processing_jobs',
          values: expect.objectContaining({ status: 'processing', tentativas: 1 }),
          filters: expect.arrayContaining([
            { column: 'id', value: 'job-unknown-1' },
            { column: 'status', value: 'pending' },
          ]),
        }),
        expect.objectContaining({
          table: 'mkt_processing_jobs',
          values: expect.objectContaining({
            status: 'pending',
            erro_mensagem: 'Unhandled MKT worker category: categoria_desconhecida',
            next_attempt_at: '2026-05-14T10:00:05.000Z',
          }),
          filters: expect.arrayContaining([{ column: 'id', value: 'job-unknown-1' }]),
        }),
      ]),
    );
    expect(mocks.updates).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: 'mkt_processing_jobs',
          values: expect.objectContaining({ status: 'done' }),
        }),
      ]),
    );
  });

  it('skips a pending row when the persistent processing claim was already taken', async () => {
    mocks.claimSucceeds = false;
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const worker = await import('./route');
    const response = await worker.POST(
      new Request('http://localhost/api/proxy/mkt/worker', {
        method: 'POST',
        headers: { authorization: 'Bearer test-secret' },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ processed: 0, ids: [] });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(mocks.uploads).toEqual([]);
    expect(mocks.updates).toEqual([
      expect.objectContaining({
        table: 'mkt_processing_jobs',
        values: expect.objectContaining({ status: 'processing', tentativas: 1 }),
        filters: expect.arrayContaining([
          { column: 'id', value: 'job-export-1' },
          { column: 'status', value: 'pending' },
        ]),
      }),
    ]);
  });

  it('does not claim pending jobs before their persisted backoff window opens', async () => {
    mocks.jobs[0] = {
      ...mocks.jobs[0],
      next_attempt_at: '2026-05-14T10:00:05.000Z',
    };
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const worker = await import('./route');
    const response = await worker.POST(
      new Request('http://localhost/api/proxy/mkt/worker', {
        method: 'POST',
        headers: { authorization: 'Bearer test-secret' },
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ processed: 0, ids: [] });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(mocks.uploads).toEqual([]);
    expect(mocks.updates).toEqual([]);
    expect(mocks.selects).toEqual([
      expect.objectContaining({
        table: 'mkt_processing_jobs',
        filters: expect.arrayContaining([
          { type: 'eq', column: 'status', value: 'pending' },
          expect.objectContaining({
            type: 'or',
            expression: expect.stringMatching(/^next_attempt_at\.is\.null,next_attempt_at\.lte\./),
          }),
        ]),
      }),
    ]);
  });
});
