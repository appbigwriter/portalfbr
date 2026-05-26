import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type FakeRow = Record<string, unknown>;

const fakeDb = vi.hoisted(() => ({
  deals: [] as FakeRow[],
  deal_events: [] as FakeRow[],
  deal_documents: [] as FakeRow[],
  messages: [] as FakeRow[],
  tasks: [] as FakeRow[],
  click_agents: [] as FakeRow[],
}));

const fakeStorage = vi.hoisted(() => ({
  storageUploads: [] as Array<{ bucket: string; path: string; contentType?: string; bytes: number }>,
  signedUrls: [] as Array<{ bucket: string; path: string; expiresIn: number }>,
}));

const consumePersistentRateLimit = vi.hoisted(() => vi.fn());

class FakeQuery {
  private filters: Array<(row: FakeRow) => boolean> = [];
  private containsFilters: Array<(row: FakeRow) => boolean> = [];
  private inserted: FakeRow[] | null = null;
  private pendingUpdate: FakeRow | null = null;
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

  update(input: FakeRow) {
    this.pendingUpdate = input;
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

    if (this.pendingUpdate) {
      for (const row of rows) {
        Object.assign(row, this.pendingUpdate);
      }
      this.inserted = rows;
      this.pendingUpdate = null;
    }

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
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, body: ArrayBuffer | ArrayBufferView, options: { contentType?: string }) => {
          const bytes = body instanceof ArrayBuffer ? body.byteLength : body.byteLength;
          fakeStorage.storageUploads.push({
            bucket,
            path,
            ...(options.contentType ? { contentType: options.contentType } : {}),
            bytes,
          });
          return { data: { path }, error: null };
        },
        createSignedUrl: async (path: string, expiresIn: number) => {
          fakeStorage.signedUrls.push({ bucket, path, expiresIn });
          return { data: { signedUrl: `https://storage.test/${bucket}/${path}?expires=${expiresIn}` }, error: null };
        },
      }),
    },
  }),
}));

vi.mock('@/lib/persistent-rate-limit', () => ({
  consumePersistentRateLimit,
}));

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  createMessage,
  buildDealClosedRetryNextAttemptAt,
  emitDealClosedEvent,
  extractClickMessageMentions,
  getKpis,
  getDealClosedRetryDelayMs,
  listDealDocuments,
  listAgents,
  listAudit,
  listMessages,
  listTasks,
  listWorkspaceTasks,
  moveDealStage,
  processDueDealClosedRetries,
  recordStrategyExportedEvent,
  resolveSalesDealClosedEndpoint,
  setAgentPaused,
  triggerAgent,
  updateDealDisposition,
  uploadDealDocument,
  upsertTask,
} from './store';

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
    fakeDb.deal_documents = [];
    fakeDb.messages = [];
    fakeDb.tasks = [];
    fakeDb.click_agents = [];
    fakeStorage.storageUploads = [];
    fakeStorage.signedUrls = [];
    consumePersistentRateLimit.mockReset();
    consumePersistentRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 0,
      resetAt: Date.now() + 30_000,
      source: 'supabase',
    });
    process.env.SUPABASE_URL = 'http://supabase.test';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role';
  });

  afterEach(() => {
    vi.restoreAllMocks();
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
      source: 'fbr_mkt',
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

  it('persists documented stage transition metadata with reason and correlation id', async () => {
    fakeDb.deals.push({
      id: '44444444-4444-4444-8444-444444444444',
      empresa_id: context.workspaceId,
      user_id: context.userId,
      titulo: 'Deal Pipeline',
      empresa_nome: 'Cliente Pipeline',
      estagio: 'contato_inicial',
      score: 70,
      source: 'manual',
      created_at: '2026-05-19T10:00:00.000Z',
      updated_at: '2026-05-19T10:00:00.000Z',
    });

    const updated = await moveDealStage(context, '44444444-4444-4444-8444-444444444444', {
      stage: 'descoberta',
      motivo: 'SQL qualificado para discovery.',
      correlationId: 'click-stage-001',
    });

    expect(updated).toMatchObject({ stage: 'descoberta', workspaceId: context.workspaceId });
    expect(fakeDb.deal_events).toEqual([
      expect.objectContaining({
        deal_id: '44444444-4444-4444-8444-444444444444',
        tipo: 'stage_changed',
        metadata: expect.objectContaining({
          estagio_anterior: 'contato_inicial',
          estagio_novo: 'descoberta',
          motivo: 'SQL qualificado para discovery.',
          correlationId: 'click-stage-001',
        }),
      }),
    ]);
  });

  it('keeps messages, tasks, and audit scoped to the context workspace', async () => {
    const ownDealId = '44444444-4444-4444-8444-444444444444';
    const otherDealId = '55555555-5555-4555-8555-555555555555';
    fakeDb.deals.push(
      {
        id: ownDealId,
        empresa_id: context.workspaceId,
        user_id: context.userId,
        titulo: 'Deal proprio',
        empresa_nome: 'Cliente Alpha',
        estagio: 'contato_inicial',
        score: 70,
        source: 'manual',
        created_at: '2026-05-19T10:00:00.000Z',
        updated_at: '2026-05-19T10:00:00.000Z',
      },
      {
        id: otherDealId,
        empresa_id: '22222222-2222-4222-8222-222222222222',
        user_id: context.userId,
        titulo: 'Deal externo',
        empresa_nome: 'Cliente Beta',
        estagio: 'contato_inicial',
        score: 70,
        source: 'manual',
        created_at: '2026-05-19T10:00:00.000Z',
        updated_at: '2026-05-19T10:00:00.000Z',
      },
    );
    fakeDb.messages.push(
      { id: 'msg-1', deal_id: ownDealId, sender_id: context.userId, conteudo: 'Mensagem Alpha', created_at: '2026-05-19T10:01:00.000Z' },
      { id: 'msg-2', deal_id: otherDealId, sender_id: context.userId, conteudo: 'Mensagem Beta', created_at: '2026-05-19T10:02:00.000Z' },
    );
    fakeDb.tasks.push(
      { id: 'task-1', deal_id: ownDealId, assignee_id: context.userId, titulo: 'Ligar Alpha', status: 'pendente', created_at: '2026-05-19T10:01:00.000Z' },
      { id: 'task-2', deal_id: otherDealId, assignee_id: context.userId, titulo: 'Ligar Beta', status: 'pendente', created_at: '2026-05-19T10:02:00.000Z' },
    );
    fakeDb.deal_events.push(
      { id: 'event-1', deal_id: ownDealId, actor_id: context.userId, actor_type: 'human', tipo: 'created', descricao: 'Own', metadata: {}, created_at: '2026-05-19T10:01:00.000Z' },
      { id: 'event-2', deal_id: otherDealId, actor_id: context.userId, actor_type: 'human', tipo: 'created', descricao: 'Other', metadata: {}, created_at: '2026-05-19T10:02:00.000Z' },
    );

    await expect(listMessages(context, ownDealId)).resolves.toEqual([
      expect.objectContaining({ dealId: ownDealId, body: 'Mensagem Alpha', workspaceId: context.workspaceId }),
    ]);
    await expect(listTasks(context, ownDealId)).resolves.toEqual([
      expect.objectContaining({ dealId: ownDealId, title: 'Ligar Alpha', workspaceId: context.workspaceId }),
    ]);
    await expect(listMessages(context, otherDealId)).resolves.toBeNull();
    await expect(listTasks(context, otherDealId)).resolves.toBeNull();
    await expect(createMessage(context, otherDealId, { body: 'Nao deve gravar' })).resolves.toBeNull();
    await expect(upsertTask(context, otherDealId, { title: 'Nao deve gravar' })).resolves.toBeNull();
    await expect(listAudit(context)).resolves.toEqual([expect.objectContaining({ dealId: ownDealId })]);
    await expect(listAudit(context, otherDealId)).resolves.toEqual([]);
  });

  it('records message mentions as human-authored notifications instead of allowing agent spoofing', async () => {
    const dealId = '44444444-4444-4444-8444-444444444444';
    fakeDb.deals.push({
      id: dealId,
      empresa_id: context.workspaceId,
      user_id: context.userId,
      titulo: 'Deal message hub',
      empresa_nome: 'Cliente Hub',
      estagio: 'contato_inicial',
      score: 70,
      source: 'manual',
      created_at: '2026-05-19T10:00:00.000Z',
      updated_at: '2026-05-19T10:00:00.000Z',
    });

    const message = await createMessage(context, dealId, {
      actorType: 'agent',
      body: '@sdr revisar proposta com @Qualificador',
    });

    expect(extractClickMessageMentions('contato@cliente.com @SDR @sdr (@closer)')).toEqual(['@sdr', '@closer']);
    expect(message).toEqual(expect.objectContaining({
      actorType: 'human',
      mentions: ['@sdr', '@qualificador'],
    }));
    expect(fakeDb.deal_events).toEqual([
      expect.objectContaining({
        deal_id: dealId,
        actor_type: 'human',
        tipo: 'message_sent',
        metadata: expect.objectContaining({
          actorType: 'human',
          mentions: ['@sdr', '@qualificador'],
          notification: {
            status: 'queued',
            channel: 'push',
            recipients: ['@sdr', '@qualificador'],
          },
        }),
      }),
    ]);
  });

  it('persists full task lifecycle fields and filters the personal task dashboard', async () => {
    const dealId = '44444444-4444-4444-8444-444444444444';
    fakeDb.deals.push({
      id: dealId,
      empresa_id: context.workspaceId,
      user_id: context.userId,
      titulo: 'Deal tarefas',
      empresa_nome: 'Cliente Tasks',
      estagio: 'descoberta',
      score: 70,
      source: 'manual',
      value_cents: 150000,
      prioridade: 'alta',
      created_at: '2026-05-19T10:00:00.000Z',
      updated_at: '2026-05-19T10:00:00.000Z',
    });

    const created = await upsertTask(context, dealId, {
      title: 'Enviar proposta revisada',
      description: 'Confirmar decisor e deadline.',
      priority: 'urgente',
      dueAt: '2026-05-21T12:00:00.000Z',
      status: 'open',
    });
    const updated = await upsertTask(context, dealId, {
      id: created?.id,
      title: 'Enviar proposta revisada',
      description: 'Confirmar decisor e deadline.',
      priority: 'urgente',
      dueAt: '2026-05-21T12:00:00.000Z',
      status: 'done',
    });
    const personal = await listWorkspaceTasks(context, {
      assigneeId: context.userId,
      dueBefore: '2026-05-22T00:00:00.000Z',
      status: 'done',
    });

    expect(updated).toMatchObject({
      dealId,
      title: 'Enviar proposta revisada',
      description: 'Confirmar decisor e deadline.',
      priority: 'urgente',
      status: 'done',
      assigneeId: context.userId,
      dueAt: '2026-05-21T12:00:00.000Z',
    });
    expect(await listTasks(context, dealId)).toEqual([expect.objectContaining({ id: created?.id, status: 'done' })]);
    expect(personal).toEqual([expect.objectContaining({ id: created?.id, status: 'done' })]);
    expect(fakeDb.deal_events).toEqual([
      expect.objectContaining({
        tipo: 'task_updated',
        metadata: expect.objectContaining({ priority: 'urgente', status: 'open', dueAt: '2026-05-21T12:00:00.000Z' }),
      }),
      expect.objectContaining({
        tipo: 'task_updated',
        metadata: expect.objectContaining({ priority: 'urgente', status: 'done', dueAt: '2026-05-21T12:00:00.000Z' }),
      }),
    ]);
  });

  it('derives Click KPIs from workspace deals and stage events without hardcoded score or forecast values', async () => {
    fakeDb.deals.push(
      {
        id: '44444444-4444-4444-8444-444444444444',
        empresa_id: context.workspaceId,
        user_id: context.userId,
        titulo: 'Deal SQL',
        empresa_nome: 'Cliente SQL',
        estagio: 'negociacao',
        score: 80,
        source: 'fbr_leads',
        value_cents: 1200000,
        prioridade: 'alta',
        created_at: '2026-05-19T10:00:00.000Z',
        updated_at: '2026-05-19T10:00:00.000Z',
      },
      {
        id: '55555555-5555-4555-8555-555555555555',
        empresa_id: context.workspaceId,
        user_id: context.userId,
        titulo: 'Deal Fechado',
        empresa_nome: 'Cliente Fechado',
        estagio: 'fechamento',
        score: 95,
        source: 'manual',
        value_cents: 300000,
        prioridade: 'media',
        created_at: '2026-05-19T10:00:00.000Z',
        updated_at: '2026-05-19T10:00:00.000Z',
      },
      {
        id: '66666666-6666-4666-8666-666666666666',
        empresa_id: '22222222-2222-4222-8222-222222222222',
        user_id: context.userId,
        titulo: 'Deal Outro Workspace',
        empresa_nome: 'Cliente Outro',
        estagio: 'negociacao',
        score: 20,
        source: 'fbr_leads',
        value_cents: 9999999,
        prioridade: 'alta',
        created_at: '2026-05-19T10:00:00.000Z',
        updated_at: '2026-05-19T10:00:00.000Z',
      },
    );
    fakeDb.deal_events.push(
      {
        id: 'event-1',
        deal_id: '44444444-4444-4444-8444-444444444444',
        actor_id: context.userId,
        actor_type: 'human',
        tipo: 'stage_changed',
        descricao: 'Stage 1',
        metadata: {},
        created_at: '2026-05-19T10:00:00.000Z',
      },
      {
        id: 'event-2',
        deal_id: '44444444-4444-4444-8444-444444444444',
        actor_id: context.userId,
        actor_type: 'human',
        tipo: 'stage_changed',
        descricao: 'Stage 2',
        metadata: {},
        created_at: '2026-05-20T10:00:00.000Z',
      },
    );

    await expect(getKpis(context)).resolves.toEqual([
      expect.objectContaining({ id: 'kpi-sqls-recebidos', value: 1 }),
      expect.objectContaining({ id: 'kpi-taxa-conversao', value: 50 }),
      expect.objectContaining({ id: 'kpi-tempo-medio', value: 1 }),
      expect.objectContaining({ id: 'kpi-receita-negociacao', value: 1200000 }),
    ]);
  });

  it('persists deal documents in storage, returns signed URLs, and records append-only audit', async () => {
    const dealId = '44444444-4444-4444-8444-444444444444';
    fakeDb.deals.push({
      id: dealId,
      empresa_id: context.workspaceId,
      user_id: context.userId,
      titulo: 'Deal documentos',
      empresa_nome: 'Cliente Docs',
      estagio: 'proposta',
      score: 76,
      source: 'manual',
      created_at: '2026-05-19T10:00:00.000Z',
      updated_at: '2026-05-19T10:00:00.000Z',
    });

    const document = await uploadDealDocument(context, dealId, {
      name: 'proposta final.pdf',
      mimeType: 'application/pdf',
      size: 4,
      data: new Uint8Array([1, 2, 3, 4]),
    });
    const documents = await listDealDocuments(context, dealId);

    expect(document).toMatchObject({
      dealId,
      name: 'proposta-final.pdf',
      mimeType: 'application/pdf',
      size: 4,
      storagePath: `${dealId}/proposta-final.pdf`,
      signedUrl: `https://storage.test/click-documents/${dealId}/proposta-final.pdf?expires=3600`,
    });
    expect(documents).toEqual([
      expect.objectContaining({
        dealId,
        name: 'proposta-final.pdf',
        signedUrl: `https://storage.test/click-documents/${dealId}/proposta-final.pdf?expires=3600`,
      }),
    ]);
    expect(fakeStorage.storageUploads).toEqual([
      { bucket: 'click-documents', path: `${dealId}/proposta-final.pdf`, contentType: 'application/pdf', bytes: 4 },
    ]);
    expect(fakeDb.deal_documents).toEqual([
      expect.objectContaining({
        deal_id: dealId,
        nome: 'proposta-final.pdf',
        tipo_mime: 'application/pdf',
        tamanho: 4,
        storage_path: `${dealId}/proposta-final.pdf`,
        uploaded_by: context.userId,
      }),
    ]);
    expect(fakeDb.deal_events).toEqual([
      expect.objectContaining({
        deal_id: dealId,
        tipo: 'document_uploaded',
        metadata: expect.objectContaining({
          name: 'proposta-final.pdf',
          mimeType: 'application/pdf',
          storagePath: `${dealId}/proposta-final.pdf`,
        }),
      }),
    ]);
  });

  it('requires a disposition reason and persists archive/discard audit metadata', async () => {
    const dealId = '44444444-4444-4444-8444-444444444444';
    fakeDb.deals.push({
      id: dealId,
      empresa_id: context.workspaceId,
      user_id: context.userId,
      titulo: 'Deal descarte',
      empresa_nome: 'Cliente Descarte',
      estagio: 'descoberta',
      score: 42,
      source: 'manual',
      created_at: '2026-05-19T10:00:00.000Z',
      updated_at: '2026-05-19T10:00:00.000Z',
    });

    await expect(updateDealDisposition(context, dealId, { status: 'discarded', reason: '' })).rejects.toThrow();

    const deal = await updateDealDisposition(context, dealId, {
      status: 'discarded',
      reason: 'Sem fit com ICP aprovado.',
    });

    expect(deal).toMatchObject({
      id: dealId,
      dispositionStatus: 'discarded',
      dispositionReason: 'Sem fit com ICP aprovado.',
      disposedBy: context.userId,
    });
    expect(fakeDb.deals[0]).toMatchObject({
      disposition_status: 'discarded',
      disposition_reason: 'Sem fit com ICP aprovado.',
      disposed_by: context.userId,
    });
    expect(fakeDb.deal_events).toEqual([
      expect.objectContaining({
        deal_id: dealId,
        tipo: 'deal_disposition_changed',
        metadata: expect.objectContaining({
          status: 'discarded',
          reason: 'Sem fit com ICP aprovado.',
          previousStage: 'descoberta',
        }),
      }),
    ]);
  });

  it('emits deal.closed with HMAC and records observable Sales delivery status', async () => {
    const dealId = '44444444-4444-4444-8444-444444444444';
    fakeDb.deals.push({
      id: dealId,
      empresa_id: context.workspaceId,
      user_id: context.userId,
      titulo: 'Patrocinio Revista Online',
      empresa_nome: 'Cliente Sales',
      contato_nome: 'Marina Cliente',
      contato_email: 'marina@cliente.example',
      estagio: 'fechamento',
      score: 92,
      source: 'manual',
      created_at: '2026-05-19T10:00:00.000Z',
      updated_at: '2026-05-19T10:05:00.000Z',
    });
    fakeDb.deal_events.push({
      id: 'event-stage',
      deal_id: dealId,
      actor_id: context.userId,
      actor_type: 'human',
      tipo: 'stage_changed',
      descricao: 'Estagio alterado de negociacao para fechamento.',
      metadata: { estagio_anterior: 'negociacao', estagio_novo: 'fechamento' },
      created_at: '2026-05-19T10:04:00.000Z',
    });

    const endpoint = 'http://localhost/api/proxy/sales/webhooks/fbr-click/deal-closed';
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 201 }));

    const result = await emitDealClosedEvent(context, dealId, endpoint, 'sales-secret');

    expect(result).toEqual({ status: 'sent', statusCode: 201 });
    expect(fetchSpy).toHaveBeenCalledWith(
      endpoint,
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'x-module-source': 'fbr-click',
          'x-webhook-signature': expect.any(String),
        }),
        body: expect.stringContaining('"event":"deal.closed"'),
      }),
    );
    const requestInit = fetchSpy.mock.calls[0]?.[1] as RequestInit;
    expect(String(requestInit.body)).toContain('"historico_deal":[{"estagio":"fechamento"');
    expect(String(requestInit.body)).toContain('"dados_cliente":{}');
    expect(fakeDb.deal_events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          deal_id: dealId,
          tipo: 'cross_module_event',
          metadata: expect.objectContaining({
            event: 'deal.closed',
            delivery: { status: 'sent', statusCode: 201 },
            retryable: false,
          }),
        }),
      ]),
    );
  });

  it('records deal.closed delivery failures and schedules observable retries', async () => {
    const dealId = '44444444-4444-4444-8444-444444444444';
    fakeDb.deals.push({
      id: dealId,
      empresa_id: context.workspaceId,
      user_id: context.userId,
      titulo: 'Patrocinio Revista Online',
      empresa_nome: 'Cliente Sales',
      contato_nome: 'Marina Cliente',
      contato_email: 'marina@cliente.example',
      estagio: 'fechamento',
      score: 92,
      source: 'manual',
      created_at: '2026-05-19T10:00:00.000Z',
      updated_at: '2026-05-19T10:05:00.000Z',
    });
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('Sales unavailable', { status: 503 }));

    const result = await emitDealClosedEvent(context, dealId, 'http://localhost/sales', 'sales-secret');

    expect(result).toEqual({ status: 'failed', statusCode: 503, message: 'Sales unavailable', retryable: true });
    expect(fakeDb.deal_events).toEqual([
      expect.objectContaining({
        tipo: 'cross_module_event',
        metadata: expect.objectContaining({
          event: 'deal.closed',
          delivery: expect.objectContaining({ status: 'failed', statusCode: 503, retryable: true }),
          retryable: true,
        }),
      }),
      expect.objectContaining({
        tipo: 'cross_module_event',
        metadata: expect.objectContaining({
          event: 'deal.closed',
          delivery: { status: 'scheduled' },
          retryable: true,
          retry: expect.objectContaining({
            status: 'pending',
            attempt: 1,
            reason: 'Sales unavailable',
            statusCode: 503,
            nextAttemptAt: expect.any(String),
          }),
        }),
      }),
    ]);
  });

  it('models exponential deal.closed retry scheduling for the Handoff Bot handoff', () => {
    const now = Date.parse('2026-05-19T12:00:00.000Z');

    expect(getDealClosedRetryDelayMs(1)).toBe(300000);
    expect(getDealClosedRetryDelayMs(2)).toBe(600000);
    expect(buildDealClosedRetryNextAttemptAt(1, now)).toBe('2026-05-19T12:05:00.000Z');
    expect(buildDealClosedRetryNextAttemptAt(2, now)).toBe('2026-05-19T12:10:00.000Z');
  });

  it('executes due deal.closed retries once and records an append-only completion marker', async () => {
    const dealId = '44444444-4444-4444-8444-444444444444';
    fakeDb.deals.push({
      id: dealId,
      empresa_id: context.workspaceId,
      user_id: context.userId,
      titulo: 'Patrocinio Revista Online',
      empresa_nome: 'Cliente Sales',
      contato_nome: 'Marina Cliente',
      contato_email: 'marina@cliente.example',
      estagio: 'fechamento',
      score: 92,
      source: 'manual',
      created_at: '2026-05-19T10:00:00.000Z',
      updated_at: '2026-05-19T10:05:00.000Z',
    });
    fakeDb.deal_events.push({
      id: 'retry-event-1',
      deal_id: dealId,
      actor_id: context.userId,
      actor_type: 'human',
      tipo: 'cross_module_event',
      descricao: 'deal.closed retry scheduled for FBR-Sales.',
      metadata: {
        event: 'deal.closed',
        dealId,
        delivery: { status: 'scheduled' },
        retryable: true,
        retry: {
          status: 'pending',
          attempt: 1,
          nextAttemptAt: '2026-05-19T11:59:00.000Z',
          reason: 'Sales unavailable',
          statusCode: 503,
        },
      },
      created_at: '2026-05-19T10:06:00.000Z',
    });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({ success: true }), { status: 201 }));

    const firstRun = await processDueDealClosedRetries(context, {
      now: Date.parse('2026-05-19T12:00:00.000Z'),
      endpoint: 'http://localhost/sales',
      secret: 'sales-secret',
    });
    const secondRun = await processDueDealClosedRetries(context, {
      now: Date.parse('2026-05-19T12:01:00.000Z'),
      endpoint: 'http://localhost/sales',
      secret: 'sales-secret',
    });

    expect(firstRun).toEqual({
      processed: 1,
      retries: [
        {
          sourceEventId: 'retry-event-1',
          dealId,
          attempt: 1,
          result: { status: 'sent', statusCode: 201 },
        },
      ],
    });
    expect(secondRun).toEqual({ processed: 0, retries: [] });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fakeDb.deal_events).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          deal_id: dealId,
          tipo: 'cross_module_event',
          metadata: expect.objectContaining({
            event: 'deal.closed',
            delivery: { status: 'sent', statusCode: 201 },
            retry: expect.objectContaining({
              status: 'sent',
              attempt: 1,
              sourceEventId: 'retry-event-1',
            }),
          }),
        }),
      ]),
    );
  });

  it('keeps deal.closed readiness observable when Sales endpoint or secret is missing', async () => {
    const dealId = '44444444-4444-4444-8444-444444444444';
    fakeDb.deals.push({
      id: dealId,
      empresa_id: context.workspaceId,
      user_id: context.userId,
      titulo: 'Patrocinio Revista Online',
      empresa_nome: 'Cliente Sales',
      contato_nome: 'Marina Cliente',
      contato_email: 'marina@cliente.example',
      estagio: 'fechamento',
      score: 92,
      source: 'manual',
      created_at: '2026-05-19T10:00:00.000Z',
      updated_at: '2026-05-19T10:05:00.000Z',
    });

    await expect(emitDealClosedEvent(context, dealId, null, 'sales-secret')).resolves.toEqual({
      status: 'skipped',
      reason: 'CLICK_SALES_ENDPOINT_NOT_CONFIGURED',
    });
    await expect(emitDealClosedEvent(context, dealId, 'http://localhost/sales', undefined)).resolves.toEqual({
      status: 'skipped',
      reason: 'SALES_FBR_CLICK_WEBHOOK_SECRET_NOT_CONFIGURED',
    });

    expect(fakeDb.deal_events.map((event) => event.metadata)).toEqual([
      expect.objectContaining({
        event: 'deal.closed',
        delivery: { status: 'skipped', reason: 'CLICK_SALES_ENDPOINT_NOT_CONFIGURED' },
      }),
      expect.objectContaining({
        event: 'deal.closed',
        delivery: { status: 'skipped', reason: 'SALES_FBR_CLICK_WEBHOOK_SECRET_NOT_CONFIGURED' },
      }),
    ]);
  });

  it('derives the Sales deal.closed endpoint from app base URL', () => {
    expect(resolveSalesDealClosedEndpoint(undefined, 'http://localhost:3000')).toBe(
      'http://localhost:3000/api/proxy/sales/webhooks/fbr-click/deal-closed',
    );
    expect(resolveSalesDealClosedEndpoint(undefined, 'portal.facebrasil.com')).toBe(
      'https://portal.facebrasil.com/api/proxy/sales/webhooks/fbr-click/deal-closed',
    );
  });
});

describe('Click persistent agent runtime', () => {
  beforeEach(() => {
    fakeDb.deals = [];
    fakeDb.deal_events = [];
    fakeDb.deal_documents = [];
    fakeDb.messages = [];
    fakeDb.tasks = [];
    fakeDb.click_agents = [];
    fakeStorage.storageUploads = [];
    fakeStorage.signedUrls = [];
    consumePersistentRateLimit.mockReset();
    consumePersistentRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 0,
      resetAt: Date.now() + 30_000,
      source: 'supabase',
    });
    process.env.SUPABASE_URL = 'http://supabase.test';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role';
  });

  it('seeds native Click agents into the persistent table before returning status', async () => {
    const agents = await listAgents(context);

    expect(agents).toHaveLength(6);
    expect(fakeDb.click_agents).toHaveLength(6);
    expect(agents.map((agent) => agent.slot)).toEqual(['sdr', 'qualificador', 'proposta', 'negociador', 'closer', 'sucesso']);
    expect(agents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: 'agent-sdr',
          workspaceId: context.workspaceId,
          name: 'Comercial Bot',
          status: 'online',
          paused: false,
        }),
      ]),
    );
  });

  it('backfills missing native slots without replacing existing persisted agent state', async () => {
    fakeDb.click_agents.push({
      id: 'agent-sdr',
      empresa_id: context.workspaceId,
      slot: 'sdr',
      arva_agent_id: 'arva-1',
      nome: 'Comercial Bot Custom',
      status: 'offline',
      paused: true,
      heartbeat_at: null,
    });

    const agents = await listAgents(context);

    expect(agents).toHaveLength(6);
    expect(fakeDb.click_agents).toHaveLength(6);
    expect(agents.map((agent) => agent.slot)).toEqual(['sdr', 'qualificador', 'proposta', 'negociador', 'closer', 'sucesso']);
    expect(agents[0]).toMatchObject({
      id: 'agent-sdr',
      name: 'Comercial Bot Custom',
      status: 'offline',
      paused: true,
    });
  });

  it('persists admin pause changes instead of mutating fixture state', async () => {
    await listAgents(context);

    const paused = await setAgentPaused(context, 'agent-sdr', true);
    const agents = await listAgents(context);

    expect(paused).toMatchObject({
      status: 200,
      body: {
        agent: expect.objectContaining({
          id: 'agent-sdr',
          paused: true,
          status: 'offline',
        }),
      },
    });
    expect(agents.find((agent) => agent.id === 'agent-sdr')).toMatchObject({
      paused: true,
      status: 'offline',
    });
    expect(fakeDb.click_agents.find((agent) => agent.id === 'agent-sdr')).toMatchObject({
      paused: true,
      status: 'offline',
    });
  });

  it('triggers only persisted online agents and records an append-only audit event', async () => {
    const dealId = '44444444-4444-4444-8444-444444444444';
    fakeDb.deals.push({
      id: dealId,
      empresa_id: context.workspaceId,
      user_id: context.userId,
      titulo: 'Deal com agente',
      empresa_nome: 'Cliente Agente',
      estagio: 'contato_inicial',
      score: 70,
      source: 'manual',
      created_at: '2026-05-19T10:00:00.000Z',
      updated_at: '2026-05-19T10:00:00.000Z',
    });

    const result = await triggerAgent(context, dealId, 'agent-sdr');

    expect(result).toMatchObject({
      status: 202,
      body: { accepted: true, agent: expect.objectContaining({ id: 'agent-sdr' }) },
    });
    expect(consumePersistentRateLimit).toHaveBeenCalledWith(
      `click:agent-trigger:${context.workspaceId}:${dealId}:agent-sdr`,
      { windowMs: 30_000, maxRequests: 1 },
    );
    expect(fakeDb.deal_events).toEqual([
      expect.objectContaining({
        deal_id: dealId,
        tipo: 'agent_triggered',
        metadata: expect.objectContaining({ agentId: 'agent-sdr', slot: 'sdr' }),
      }),
    ]);
  });

  it('fails closed when the Click agent trigger persistent limiter is unavailable', async () => {
    const dealId = '44444444-4444-4444-8444-444444444444';
    fakeDb.deals.push({
      id: dealId,
      empresa_id: context.workspaceId,
      user_id: context.userId,
      titulo: 'Deal com agente',
      empresa_nome: 'Cliente Agente',
      estagio: 'contato_inicial',
      score: 70,
      source: 'manual',
      created_at: '2026-05-19T10:00:00.000Z',
      updated_at: '2026-05-19T10:00:00.000Z',
    });
    consumePersistentRateLimit.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      resetAt: Date.now() + 30_000,
      source: 'supabase',
      unavailable: true,
    });

    const result = await triggerAgent(context, dealId, 'agent-sdr');

    expect(result).toMatchObject({
      status: 503,
      body: { code: 'RATE_LIMIT_UNAVAILABLE' },
    });
    expect(fakeDb.deal_events).toEqual([]);
  });

  it('keeps production Click store free from fixture imports', () => {
    const source = readFileSync(join(process.cwd(), 'src/lib/click/store.ts'), 'utf8');

    expect(source).not.toContain('./fixtures');
    expect(source).not.toContain('import { clickAgents');
  });
});
