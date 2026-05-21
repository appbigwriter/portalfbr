import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LeadQualifiedEvent } from './types';

type Row = Record<string, unknown>;

const db = vi.hoisted(() => ({
  rows: {
    leads_leads: [] as Row[],
    leads_icps: [] as Row[],
    leads_source_runs: [] as Row[],
    leads_source_records: [] as Row[],
    leads_stage_history: [] as Row[],
    leads_email_cadencias: [] as Row[],
    leads_email_templates: [] as Row[],
    leads_domains: [] as Row[],
    leads_campaigns: [] as Row[],
    leads_handoff_deliveries: [] as Row[],
    leads_agents: [] as Row[],
    leads_agent_logs: [] as Row[],
    leads_reports: [] as Row[],
  } as Record<string, Row[]>,
}));

class QueryBuilder {
  private filters: Array<{ column: string; value: unknown }> = [];
  private insertPayload: Row | null = null;
  private updatePayload: Row | null = null;
  private deleteRequested = false;
  private sort: { column: string; ascending: boolean } | null = null;
  private maxRows: number | null = null;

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

  delete() {
    this.deleteRequested = true;
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push({ column, value });
    return this;
  }

  order(column: string, options: { ascending?: boolean } = {}) {
    this.sort = { column, ascending: options.ascending ?? true };
    return this;
  }

  limit(limit: number) {
    this.maxRows = limit;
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
    if (this.deleteRequested) {
      const rows = db.rows[this.table] ?? [];
      const deleted = this.matchingRows();
      db.rows[this.table] = rows.filter((row) => !deleted.includes(row));
      return Promise.resolve(resolve({ data: deleted, error: null, count: deleted.length }));
    }

    return Promise.resolve(resolve({ data: this.matchingRows(), error: null, count: this.matchingRows().length }));
  }

  private matchingRows() {
    const rows = db.rows[this.table] ?? [];
    const filtered = rows.filter((row) => this.filters.every((filter) => row[filter.column] === filter.value));
    const sorted = this.sort
      ? [...filtered].sort((left, right) => {
        const leftValue = String(left[this.sort!.column] ?? '');
        const rightValue = String(right[this.sort!.column] ?? '');
        return this.sort!.ascending ? leftValue.localeCompare(rightValue) : rightValue.localeCompare(leftValue);
      })
      : filtered;

    return this.maxRows === null ? sorted : sorted.slice(0, this.maxRows);
  }
}

vi.mock('../supabase-admin', () => ({
  createSupabaseServerClient: () => ({
    from: (table: string) => new QueryBuilder(table),
  }),
}));

import {
  createLeadDb,
  createCampaignDb,
  deleteCampaignDb,
  createEmailCadenciaDb,
  createEmailTemplateDb,
  createSourceRecordDb,
  createSourceRunDb,
  evaluateDomainReadiness,
  findLeadByHashDb,
  getDashboardKpisDb,
  handoffToClickDb,
  ingestLeadMailProviderEventDb,
  listCampaignsDb,
  listEmailCadenciasDb,
  listEmailTemplatesDb,
  listAgentLogsDb,
  listAgentsDb,
  listReportsDb,
  listLeadStageHistoryDb,
  listSystemPipelineStagesDb,
  listSourceRecordsByRunDb,
  listSourceRunsDb,
  processLeadCadenceBatchDb,
  recordLeadHandoffDeliveryDb,
  scoreLeadAgainstActiveIcpsDb,
  toggleAgentPauseDb,
  updateCampaignDb,
  updateLeadStageDb,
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
    db.rows.leads_icps = [];
    db.rows.leads_source_runs = [];
    db.rows.leads_source_records = [];
    db.rows.leads_stage_history = [];
    db.rows.leads_email_cadencias = [];
    db.rows.leads_email_templates = [];
    db.rows.leads_domains = [];
    db.rows.leads_campaigns = [];
    db.rows.leads_handoff_deliveries = [];
    db.rows.leads_agents = [];
    db.rows.leads_agent_logs = [];
    db.rows.leads_reports = [];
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

  it('persists score breakdown and ICP match from active ICP definitions', async () => {
    const icpRows = db.rows.leads_icps;
    if (!icpRows) throw new Error('leads_icps fake table is not configured');

    icpRows.push({
      id: '22222222-2222-4222-8222-222222222222',
      empresa_id: context.companyId,
      nome: 'ICP Persistido',
      setor: ['marketing digital'],
      porte: ['medio'],
      cargo_alvo: ['diretor de marketing'],
      regiao: ['SP'],
      score_minimo: 60,
      keywords: ['growth', 'performance'],
      exclusoes: [],
      porte_funcionarios_min: 10,
      porte_funcionarios_max: 100,
      dominio_email_permitido: ['corporativo'],
      ativo: true,
    });

    const lead = await createLeadDb(context, {
      empresa_nome: 'Lead Scored',
      contato_nome: 'Ana Score',
      contato_email: 'ana@score.example',
      contato_cargo: 'Diretor de Marketing',
      setor: 'marketing digital',
      porte: 'medio',
      estado: 'SP',
      funcionarios: 42,
      faturamento: 1_500_000,
      fonte: 'site',
      email_valido: 'safe',
      site_url: 'https://score.example',
      site_tecnologias: ['HubSpot'],
      site_pagespeed: 82,
      site_https: true,
      site_blog_ativo: true,
      headline: 'Growth performance',
      ultima_atividade: '2026-05-01',
      conexoes_comum: 700,
      hash_deduplicacao: 'email:ana@score.example',
      fontes_origem: ['site'],
    });

    const scored = await scoreLeadAgainstActiveIcpsDb(context, lead.id as string, {
      referenceDate: new Date('2026-05-20T12:00:00.000Z'),
    });

    expect(scored).toMatchObject({
      id: lead.id,
      score: expect.any(Number),
      icp_id: '22222222-2222-4222-8222-222222222222',
      score_detalhado: expect.objectContaining({
        aderencia_setor: 15,
        rules: expect.arrayContaining([
          expect.objectContaining({ id: 'aderencia_setor', points: 15 }),
        ]),
        icp_match: expect.objectContaining({
          icp_id: '22222222-2222-4222-8222-222222222222',
          matched: true,
        }),
        qualifies: true,
      }),
    });
  });

  it('enforces official lead stage transitions and persists append-only history', async () => {
    const lead = await createLeadDb(context, {
      empresa_nome: 'Pipeline Lead',
      contato_nome: 'Paula Pipeline',
      contato_email: 'paula@pipeline.example',
      fonte: 'site',
    });

    const emailValidated = await updateLeadStageDb(context, lead.id as string, 'email_validado', {
      reason: 'email safe from validation provider',
    });

    expect(emailValidated).toMatchObject({ id: lead.id, etapa: 'email_validado' });
    await expect(updateLeadStageDb(context, lead.id as string, 'cadencia', { reason: 'skip ahead' }))
      .rejects.toMatchObject({ status: 422, message: 'Transição inválida de email_validado para cadencia.' });
    await expect(updateLeadStageDb(context, lead.id as string, 'descartado'))
      .rejects.toMatchObject({ status: 422, message: 'Motivo de descarte é obrigatório.' });

    const discarded = await updateLeadStageDb(context, lead.id as string, 'descartado', {
      reason: 'opt-out informado pelo contato',
    });

    expect(discarded).toMatchObject({
      id: lead.id,
      etapa: 'descartado',
      motivo_descarte: 'opt-out informado pelo contato',
    });
    await expect(updateLeadStageDb(context, lead.id as string, 'icp_matching', { reason: 'reactivate' }))
      .rejects.toMatchObject({ status: 422, message: 'Lead descartado não pode avançar.' });
    await expect(listLeadStageHistoryDb(context, lead.id as string)).resolves.toEqual([
      expect.objectContaining({
        empresa_id: context.companyId,
        lead_id: lead.id,
        actor_user_id: context.userId,
        previous_stage: 'captado',
        next_stage: 'email_validado',
        reason: 'email safe from validation provider',
      }),
      expect.objectContaining({
        previous_stage: 'email_validado',
        next_stage: 'descartado',
        reason: 'opt-out informado pelo contato',
      }),
    ]);
  });

  it('builds lead.qualified only from persisted qualified leads and records SQL handoff history', async () => {
    const icps = db.rows.leads_icps!;
    const domains = db.rows.leads_domains!;
    const cadencias = db.rows.leads_email_cadencias!;
    const leads = db.rows.leads_leads!;
    const stageHistory = db.rows.leads_stage_history!;

    icps.push({
      id: '22222222-2222-4222-8222-222222222222',
      empresa_id: context.companyId,
      nome: 'ICP Persistido',
      setor: ['marketing digital'],
      porte: ['medio'],
      cargo_alvo: ['diretor de marketing'],
      regiao: ['SP'],
      score_minimo: 60,
      keywords: ['growth'],
      exclusoes: [],
      dominio_email_permitido: ['corporativo'],
      ativo: true,
    });
    domains.push({
      id: '44444444-4444-4444-8444-444444444444',
      empresa_id: context.companyId,
      dominio: 'outreach.example',
      status: 'saudavel',
      envios_hoje: 4,
      limite_diario: 20,
      blacklist: false,
    });
    const lead = await createLeadDb(context, {
      empresa_nome: 'Qualified Lead',
      contato_nome: 'Ana SQL',
      contato_email: 'ana.sql@qualified.example',
      contato_cargo: 'Diretor de Marketing',
      fonte: 'site',
      etapa: 'cadencia',
      score: 82,
      icp_id: '22222222-2222-4222-8222-222222222222',
      email_valido: 'safe',
      site_url: 'https://qualified.example',
      fontes_origem: ['site'],
      hash_deduplicacao: 'email:ana.sql@qualified.example',
    });
    cadencias.push(
      {
        id: crypto.randomUUID(),
        empresa_id: context.companyId,
        lead_id: lead.id,
        toque: 1,
        dominio_id: '44444444-4444-4444-8444-444444444444',
        status: 'enviado',
        subject: 'Primeiro toque',
        body: 'Mensagem inicial',
        agente: 'redator-principal',
        created_at: '2026-05-20T10:00:00.000Z',
      },
      {
        id: crypto.randomUUID(),
        empresa_id: context.companyId,
        lead_id: lead.id,
        toque: 2,
        dominio_id: '44444444-4444-4444-8444-444444444444',
        status: 'respondido',
        resposta_tipo: 'positiva',
        resposta_conteudo: 'Vamos conversar.',
        subject: 'Segundo toque',
        agente: 'redator-principal',
        created_at: '2026-05-20T11:00:00.000Z',
      },
    );

    const event = await handoffToClickDb(context, lead.id as string);

    expect(event).toMatchObject({
      event: 'lead.qualified',
      module_source: 'fbr-leads',
      data: {
        lead_id: lead.id,
        score: 82,
        icp_id: '22222222-2222-4222-8222-222222222222',
        icp_nome: 'ICP Persistido',
        prioridade: 'alta',
        cadencia: expect.objectContaining({
          total_toques: 4,
          toques_enviados: 2,
          cadencia_completa: false,
          dominio_utilizado: 'outreach.example',
        }),
        total_respostas: 1,
      },
    });
    expect(leads[0]).toMatchObject({ etapa: 'sql_entregue' });
    expect(stageHistory).toEqual([
      expect.objectContaining({
        previous_stage: 'cadencia',
        next_stage: 'sql_entregue',
        reason: 'positive_reply_qualified_handoff',
      }),
    ]);
  });

  it('persists Click handoff delivery result and retry metadata append-only', async () => {
    const event: LeadQualifiedEvent = {
      event: 'lead.qualified',
      timestamp: '2026-05-20T12:00:00.000Z',
      module_source: 'fbr-leads',
      data: {
        lead_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        empresa_id: context.companyId,
        empresa_nome: 'Qualified Lead',
        empresa_cnpj: null,
        contato_nome: 'Ana SQL',
        contato_email: 'ana.sql@qualified.example',
        contato_cargo: 'Diretor de Marketing',
        contato_linkedin: null,
        contato_telefone: null,
        score: 82,
        icp_id: '22222222-2222-4222-8222-222222222222',
        icp_nome: 'ICP Persistido',
        etapa_final: 'sql_entregue',
        historico_interacoes: [],
        dados_enriquecimento: {
          cnpj: null,
          setor: null,
          porte: null,
          funcionarios: null,
          faturamento_estimado: null,
          regiao: null,
          site: 'https://qualified.example',
          presenca_digital: null,
          tecnologias: [],
        },
        cadencia: {
          total_toques: 4,
          toques_enviados: 4,
          cadencia_completa: true,
          primeiro_envio: '2026-05-20T10:00:00.000Z',
          ultimo_envio: '2026-05-20T11:00:00.000Z',
          total_emails: 4,
          total_aberturas: 1,
          total_cliques: 0,
          dominio_utilizado: 'outreach.example',
        },
        deduplicacao: {
          fontes_origem: ['site'],
          hash_principal: 'email:ana.sql@qualified.example',
          duplicatas_encontradas: 0,
        },
        cadencia_completa: true,
        total_respostas: 0,
        prioridade: 'alta',
        motivo_prioridade: 'Score 82 classificado como prioridade alta.',
        sugestao_acao: 'Revisar contexto de cadencia antes do contato comercial.',
      },
    };

    const sent = await recordLeadHandoffDeliveryDb(context, {
      leadId: event.data.lead_id,
      eventPayload: event,
      status: 'sent',
      clickDealId: 'deal-qualified',
      httpStatus: 201,
      responseBody: { deal: { id: 'deal-qualified' }, created: true },
    });
    const retry = await recordLeadHandoffDeliveryDb(context, {
      leadId: event.data.lead_id,
      eventPayload: event,
      status: 'retry_pending',
      httpStatus: 503,
      responseBody: { code: 'CLICK_UNAVAILABLE' },
      errorMessage: 'Click unavailable.',
      attempt: 2,
      nextAttemptAt: '2026-05-20T12:05:00.000Z',
    });

    expect(db.rows.leads_handoff_deliveries).toEqual([
      expect.objectContaining({
        id: sent.id,
        empresa_id: context.companyId,
        lead_id: event.data.lead_id,
        event: 'lead.qualified',
        status: 'sent',
        click_deal_id: 'deal-qualified',
        http_status: 201,
        event_payload: event,
      }),
      expect.objectContaining({
        id: retry.id,
        status: 'retry_pending',
        attempt: 2,
        http_status: 503,
        error_message: 'Click unavailable.',
        next_attempt_at: '2026-05-20T12:05:00.000Z',
      }),
    ]);
  });

  it('derives dashboard KPIs and full funnel from persisted Leads runtime tables', async () => {
    const referenceNow = '2026-05-20T15:00:00.000Z';
    const todayLeadId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0001';
    const sqlLeadId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0002';
    const icpId = '22222222-2222-4222-8222-222222222222';
    const domainId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

    db.rows.leads_icps!.push({
      id: icpId,
      empresa_id: context.companyId,
      nome: 'SaaS B2B',
      ativo: true,
      created_at: '2026-05-01T00:00:00.000Z',
    });
    db.rows.leads_leads!.push(
      {
        id: todayLeadId,
        empresa_id: context.companyId,
        empresa_nome: 'Today Lead',
        contato_nome: 'Ana Hoje',
        contato_email: 'ana@example.com',
        etapa: 'cadencia',
        score: 80,
        icp_id: icpId,
        email_valido: 'safe',
        fonte: 'linkedin',
        created_at: '2026-05-20T09:00:00.000Z',
        updated_at: '2026-05-20T09:00:00.000Z',
      },
      {
        id: sqlLeadId,
        empresa_id: context.companyId,
        empresa_nome: 'SQL Lead',
        contato_nome: 'Bruno SQL',
        contato_email: 'bruno@example.com',
        etapa: 'sql_entregue',
        score: 70,
        icp_id: icpId,
        email_valido: 'catch_all',
        fonte: 'site',
        created_at: '2026-05-18T09:00:00.000Z',
        updated_at: '2026-05-20T12:00:00.000Z',
      },
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0003',
        empresa_id: '99999999-9999-4999-8999-999999999999',
        empresa_nome: 'Other Company',
        contato_nome: 'Outro',
        etapa: 'sql_entregue',
        score: 100,
        email_valido: 'safe',
        fonte: 'manual',
        created_at: '2026-05-20T09:00:00.000Z',
      },
    );
    db.rows.leads_email_cadencias!.push(
      {
        id: crypto.randomUUID(),
        empresa_id: context.companyId,
        lead_id: todayLeadId,
        toque: 1,
        status: 'enviado',
        enviado_em: '2026-05-20T10:00:00.000Z',
      },
      {
        id: crypto.randomUUID(),
        empresa_id: context.companyId,
        lead_id: sqlLeadId,
        toque: 2,
        status: 'bounce',
        enviado_em: '2026-05-19T10:00:00.000Z',
      },
    );
    db.rows.leads_domains!.push({
      id: domainId,
      empresa_id: context.companyId,
      dominio: 'outreach.example',
      status: 'atencao',
      bounce_rate: 3.5,
      envios_hoje: 25,
      limite_diario: 50,
      created_at: '2026-05-01T00:00:00.000Z',
    });

    const kpis = await getDashboardKpisDb(context, { nowIso: referenceNow });

    expect(kpis).toMatchObject({
      leads_captados_hoje: 1,
      leads_semana: 2,
      taxa_validacao: 50,
      emails_enviados_hoje: 1,
      bounce_rate: 50,
      sqls_entregues: 1,
      score_medio: 75,
      total_leads: 2,
    });
    expect(kpis.leads_por_etapa).toEqual([
      { etapa: 'captado', count: 0 },
      { etapa: 'email_validado', count: 0 },
      { etapa: 'icp_matching', count: 0 },
      { etapa: 'scoring', count: 0 },
      { etapa: 'redacao', count: 0 },
      { etapa: 'cadencia', count: 1 },
      { etapa: 'sql_entregue', count: 1 },
      { etapa: 'descartado', count: 0 },
    ]);
    expect(kpis.leads_por_fonte).toEqual([
      { fonte: 'linkedin', count: 1 },
      { fonte: 'site', count: 1 },
    ]);
    expect(kpis.leads_por_icp).toEqual([{ icp: 'SaaS B2B', count: 2 }]);
    expect(kpis.saude_dominios).toEqual([
      expect.objectContaining({
        id: domainId,
        dominio: 'outreach.example',
        percentual_utilizado: 50,
      }),
    ]);
    expect(kpis.ultimos_sqls).toEqual([
      expect.objectContaining({
        lead_id: sqlLeadId,
        contato_nome: 'Bruno SQL',
        icp_nome: 'SaaS B2B',
        entregue_em: '2026-05-20T12:00:00.000Z',
      }),
    ]);
    expect(listSystemPipelineStagesDb().map((stage) => stage.id)).toEqual([
      'captado',
      'email_validado',
      'icp_matching',
      'scoring',
      'redacao',
      'cadencia',
      'sql_entregue',
      'descartado',
    ]);
  });

  it('persists cadence touches and blocks sends when domain readiness violates PRD limits', async () => {
    const domainId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const lead = await createLeadDb(context, {
      empresa_nome: 'Cadencia Lead',
      contato_nome: 'Caio SDR',
      contato_email: 'caio@cadencia.example',
      fonte: 'site',
      etapa: 'cadencia',
      score: 77,
      email_valido: 'safe',
    });

    db.rows.leads_domains!.push({
      id: domainId,
      empresa_id: context.companyId,
      dominio: 'outreach.example',
      status: 'saudavel',
      bounce_rate: 1,
      envios_hoje: 4,
      limite_diario: 5,
      blacklist: false,
      spam_complaint_rate: 0,
      created_at: '2026-05-20T08:00:00.000Z',
    });

    const touch = await createEmailCadenciaDb(context, {
      lead_id: lead.id,
      toque: 1,
      dominio_id: domainId,
      subject: 'Primeiro toque',
      body: 'Mensagem personalizada',
    });

    expect(touch).toMatchObject({
      lead_id: lead.id,
      toque: 1,
      status: 'enviado',
      agente: 'cadenciador-01',
    });
    expect(db.rows.leads_domains![0]).toMatchObject({ envios_hoje: 5 });
    await expect(createEmailCadenciaDb(context, {
      lead_id: lead.id,
      toque: 2,
      dominio_id: domainId,
      subject: 'Segundo toque',
    })).rejects.toMatchObject({
      status: 422,
      message: 'Dominio de envio sem readiness para cadencia: daily_limit_reached.',
    });

    expect(await listEmailCadenciasDb(context, lead.id as string)).toHaveLength(1);
    expect(evaluateDomainReadiness({
      id: domainId,
      company_id: context.companyId,
      dominio: 'risk.example',
      status: 'saudavel',
      bounce_rate: 6,
      envios_hoje: 1,
      limite_diario: 10,
      open_rate: 0,
      spam_complaint_rate: 0,
      blacklist: false,
      provider_status: 'not_configured',
      spf_ok: true,
      dkim_ok: true,
      dmarc_ok: true,
      warming_phase: 'fase1',
      warming_dia: 1,
      total_envios_7d: 0,
      total_bounces_7d: 0,
    })).toMatchObject({ ready: false, status: 'critico', pause_reason: 'bounce_rate_gte_5' });
  });

  it('processes due cadence touches through templates, domain rotation, and agent logs', async () => {
    const blockedDomainId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const readyDomainId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const icpId = '22222222-2222-4222-8222-222222222222';
    const lead = await createLeadDb(context, {
      empresa_nome: 'Cadence Worker Lead',
      contato_nome: 'Carla Worker',
      contato_email: 'carla@worker.example',
      contato_cargo: 'CMO',
      setor: 'SaaS',
      fonte: 'site',
      etapa: 'cadencia',
      score: 78,
      icp_id: icpId,
      email_valido: 'safe',
    });

    db.rows.leads_domains!.push(
      {
        id: blockedDomainId,
        empresa_id: context.companyId,
        dominio: 'blocked.example',
        status: 'saudavel',
        bounce_rate: 0,
        envios_hoje: 5,
        limite_diario: 5,
        blacklist: false,
        spam_complaint_rate: 0,
      },
      {
        id: readyDomainId,
        empresa_id: context.companyId,
        dominio: 'ready.example',
        status: 'saudavel',
        bounce_rate: 0,
        envios_hoje: 1,
        limite_diario: 5,
        blacklist: false,
        spam_complaint_rate: 0,
      },
    );
    db.rows.leads_email_templates!.push({
      id: '99999999-9999-4999-8999-999999999999',
      empresa_id: context.companyId,
      icp_id: icpId,
      nome: 'Toque 1 ICP',
      toque: 1,
      subject_template: 'Oi {{contato_nome}}, ideia para {{empresa_nome}}',
      body_template: 'Ola {contato}, vi o contexto de {setor} da {empresa}.',
      ativo: true,
    });

    const result = await processLeadCadenceBatchDb(context, {
      limit: 3,
      nowIso: '2026-05-21T10:00:00.000Z',
    });

    expect(result).toMatchObject({
      processed: 1,
      sent: [
        {
          lead_id: lead.id,
          toque: 1,
          dominio_id: readyDomainId,
          due_at: '2026-05-21T09:00:00.000Z',
        },
      ],
      skipped: [],
    });
    expect(db.rows.leads_email_cadencias![0]).toMatchObject({
      lead_id: lead.id,
      dominio_id: readyDomainId,
      toque: 1,
      status: 'enviado',
      subject: 'Oi Carla Worker, ideia para Cadence Worker Lead',
      body: 'Ola Carla Worker, vi o contexto de SaaS da Cadence Worker Lead.',
      enviado_em: '2026-05-21T10:00:00.000Z',
    });
    expect(db.rows.leads_domains![1]).toMatchObject({ envios_hoje: 2 });
    expect(db.rows.leads_agent_logs).toEqual([
      expect.objectContaining({
        agent_nome: 'Cadenciador',
        tipo: 'agent_complete',
        lead_id: lead.id,
        mensagem: 'Toque 1 enviado para Cadence Worker Lead.',
      }),
    ]);
  });

  it('keeps cadence scheduler idempotent for not-due leads and positive replies', async () => {
    const notDueLead = await createLeadDb(context, {
      empresa_nome: 'Not Due Lead',
      contato_nome: 'Nina Due',
      contato_email: 'nina@due.example',
      fonte: 'site',
      etapa: 'cadencia',
      score: 75,
      icp_id: '22222222-2222-4222-8222-222222222222',
      email_valido: 'safe',
    });
    const repliedLead = await createLeadDb(context, {
      empresa_nome: 'Positive Reply Lead',
      contato_nome: 'Paulo Reply',
      contato_email: 'paulo@reply.example',
      fonte: 'site',
      etapa: 'cadencia',
      score: 82,
      icp_id: '22222222-2222-4222-8222-222222222222',
      email_valido: 'safe',
    });

    db.rows.leads_email_cadencias!.push(
      {
        id: crypto.randomUUID(),
        empresa_id: context.companyId,
        lead_id: notDueLead.id,
        toque: 1,
        status: 'enviado',
        enviado_em: '2026-05-20T10:00:00.000Z',
        created_at: '2026-05-20T10:00:00.000Z',
      },
      {
        id: crypto.randomUUID(),
        empresa_id: context.companyId,
        lead_id: repliedLead.id,
        toque: 1,
        status: 'respondido',
        resposta_tipo: 'positiva',
        enviado_em: '2026-05-20T10:00:00.000Z',
        created_at: '2026-05-20T10:00:00.000Z',
      },
    );
    db.rows.leads_domains!.push({
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      empresa_id: context.companyId,
      dominio: 'ready.example',
      status: 'saudavel',
      bounce_rate: 0,
      envios_hoje: 0,
      limite_diario: 10,
      blacklist: false,
      spam_complaint_rate: 0,
    });
    db.rows.leads_email_templates!.push({
      id: crypto.randomUUID(),
      empresa_id: context.companyId,
      nome: 'Toque 2',
      toque: 2,
      subject_template: 'Segundo toque',
      body_template: 'Corpo',
      ativo: true,
    });

    const result = await processLeadCadenceBatchDb(context, {
      nowIso: '2026-05-21T10:00:00.000Z',
    });

    expect(result.sent).toEqual([]);
    expect(result.skipped).toEqual([
      expect.objectContaining({
        lead_id: notDueLead.id,
        reason: 'not_due',
        toque: 2,
        due_at: '2026-05-25T14:00:00.000Z',
      }),
      expect.objectContaining({
        lead_id: repliedLead.id,
        reason: 'positive_reply_handoff_ready',
      }),
    ]);
    expect(db.rows.leads_email_cadencias).toHaveLength(2);
  });

  it('ingests provider positive replies into persisted cadence state without completing a handoff inline', async () => {
    const lead = await createLeadDb(context, {
      empresa_nome: 'Reply Lead',
      contato_nome: 'Rita Resposta',
      contato_email: 'rita@reply.example',
      fonte: 'site',
      etapa: 'cadencia',
      score: 81,
      email_valido: 'safe',
    });
    const sent = await createEmailCadenciaDb(context, {
      lead_id: lead.id,
      toque: 1,
      subject: 'Vamos conversar?',
      body: 'Mensagem inicial',
    });

    const result = await ingestLeadMailProviderEventDb(context, {
      from: 'Rita Resposta <rita@reply.example>',
      subject: 'Re: Vamos conversar?',
      body: 'Tenho interesse, podemos agendar uma reuniao na proxima semana.',
      timestamp: '2026-05-21T10:00:00.000Z',
    });

    expect(result).toMatchObject({
      lead_id: lead.id,
      handoff_ready: true,
      classification: { status: 'respondido', resposta_tipo: 'positiva', reason: 'positive_reply' },
    });
    expect(db.rows.leads_email_cadencias).toEqual([
      expect.objectContaining({
        id: sent.id,
        status: 'respondido',
        resposta_tipo: 'positiva',
        respondido_em: '2026-05-21T10:00:00.000Z',
      }),
    ]);
    expect(db.rows.leads_leads![0]).toMatchObject({
      etapa: 'cadencia',
      ultima_atividade: '2026-05-21T10:00:00.000Z',
    });
  });

  it('ingests provider bounces as cadence pause, invalid email, discarded lead, and domain health update', async () => {
    const domainId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
    const lead = await createLeadDb(context, {
      empresa_nome: 'Bounce Lead',
      contato_nome: 'Bia Bounce',
      contato_email: 'bia@bounce.example',
      fonte: 'site',
      etapa: 'cadencia',
      score: 70,
      email_valido: 'safe',
    });
    db.rows.leads_domains!.push({
      id: domainId,
      empresa_id: context.companyId,
      dominio: 'outreach.example',
      status: 'saudavel',
      bounce_rate: 0,
      envios_hoje: 1,
      limite_diario: 10,
      total_envios_7d: 10,
      total_bounces_7d: 0,
      blacklist: false,
      spam_complaint_rate: 0,
      created_at: '2026-05-21T08:00:00.000Z',
    });
    await createEmailCadenciaDb(context, {
      lead_id: lead.id,
      dominio_id: domainId,
      toque: 1,
      subject: 'Primeiro toque',
      body: 'Mensagem inicial',
    });

    const result = await ingestLeadMailProviderEventDb(context, {
      lead_id: lead.id,
      event: 'bounce',
      subject: 'Delivery failed',
      body: 'Message bounced',
      timestamp: '2026-05-21T11:00:00.000Z',
    });

    expect(result).toMatchObject({
      lead_id: lead.id,
      handoff_ready: false,
      classification: { status: 'bounce', reason: 'bounce' },
    });
    expect(db.rows.leads_email_cadencias![0]).toMatchObject({ status: 'bounce' });
    expect(db.rows.leads_leads![0]).toMatchObject({
      etapa: 'descartado',
      email_valido: 'invalido',
      motivo_descarte: 'email_bounce',
    });
    expect(db.rows.leads_stage_history![0]).toMatchObject({
      previous_stage: 'cadencia',
      next_stage: 'descartado',
      reason: 'email_bounce',
    });
    expect(db.rows.leads_domains![0]).toMatchObject({
      status: 'bloqueado',
      pause_reason: 'bounce_rate_gte_10',
      total_bounces_7d: 1,
      bounce_rate: 10,
    });
  });

  it('serves persisted email templates with ICP filtering', async () => {
    const icpId = '22222222-2222-4222-8222-222222222222';
    const otherIcpId = '55555555-5555-4555-8555-555555555555';

    await createEmailTemplateDb(context, {
      icp_id: icpId,
      nome: 'Toque 1 SaaS',
      toque: 1,
      subject_template: 'Sobre {{empresa_nome}}',
      body_template: 'Ola {{contato_nome}}',
      variaveis: ['empresa_nome', 'contato_nome'],
    });
    await createEmailTemplateDb(context, {
      icp_id: otherIcpId,
      nome: 'Toque 1 Outro',
      toque: 1,
      subject_template: 'Outro',
      body_template: 'Outro',
    });

    const filtered = await listEmailTemplatesDb(context, icpId);

    expect(filtered).toHaveLength(1);
    expect(filtered[0]).toMatchObject({
      icp_id: icpId,
      nome: 'Toque 1 SaaS',
      ativo: true,
    });
  });

  it('serves agent operations and reports from company-scoped persistent rows', async () => {
    db.rows.leads_agents!.push(
      {
        id: crypto.randomUUID(),
        company_id: context.companyId,
        nome: 'Scorer',
        time_numero: 2,
        time_nome: 'Qualificacao',
        role: 'Calcula score e ICP',
        status: 'online',
        paused: false,
      },
      {
        id: crypto.randomUUID(),
        company_id: '22222222-2222-4222-8222-222222222222',
        nome: 'Outro Tenant',
        time_numero: 1,
        time_nome: 'Outro',
        role: 'Fora do tenant',
        status: 'online',
        paused: false,
      },
    );
    db.rows.leads_agent_logs!.push(
      {
        id: crypto.randomUUID(),
        company_id: context.companyId,
        agent_nome: 'Scorer',
        tipo: 'agent_complete',
        mensagem: 'Score recalculado a partir de dados persistidos.',
        timestamp: '2026-05-20T10:00:00.000Z',
      },
      {
        id: crypto.randomUUID(),
        company_id: '22222222-2222-4222-8222-222222222222',
        agent_nome: 'Outro Tenant',
        tipo: 'agent_complete',
        mensagem: 'Nao deve aparecer.',
        timestamp: '2026-05-20T11:00:00.000Z',
      },
    );
    db.rows.leads_leads!.push(
      {
        id: crypto.randomUUID(),
        empresa_id: context.companyId,
        empresa_nome: 'Lead SQL',
        contato_nome: 'Ana SQL',
        fonte: 'site',
        etapa: 'sql_entregue',
        score: 82,
        email_valido: 'safe',
        created_at: '2026-05-20T09:00:00.000Z',
        updated_at: '2026-05-20T10:00:00.000Z',
      },
      {
        id: crypto.randomUUID(),
        empresa_id: context.companyId,
        empresa_nome: 'Lead Cadencia',
        fonte: 'linkedin',
        etapa: 'cadencia',
        score: 72,
        email_valido: 'safe',
        created_at: '2026-05-19T09:00:00.000Z',
      },
    );
    db.rows.leads_email_cadencias!.push({
      id: crypto.randomUUID(),
      empresa_id: context.companyId,
      lead_id: db.rows.leads_leads![0]!.id,
      toque: 1,
      status: 'enviado',
      created_at: '2026-05-20T09:30:00.000Z',
    });

    await expect(listAgentsDb(context)).resolves.toEqual([
      expect.objectContaining({ nome: 'Scorer', company_id: context.companyId }),
    ]);
    await expect(listAgentLogsDb(context, 10)).resolves.toEqual([
      expect.objectContaining({ agent_nome: 'Scorer' }),
    ]);

    const paused = await toggleAgentPauseDb(context, 'Scorer');
    expect(paused).toMatchObject({ nome: 'Scorer', paused: true });

    const reports = await listReportsDb(context);
    expect(reports[0]).toMatchObject({
      company_id: context.companyId,
      periodo: 'operacional_atual',
      leads_captados: 2,
      leads_qualificados: 2,
      sqls_entregues: 1,
      score_medio: 77,
      gerado_por: 'time6_inteligencia',
    });
  });

  it('serves campaigns from the persistent store with MKT linkage and company scope', async () => {
    const icpId = '22222222-2222-4222-8222-222222222222';
    const domainId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

    const created = await createCampaignDb(context, {
      nome: 'Campanha SaaS',
      descricao: 'Cadencia para ICP SaaS',
      icp_id: icpId,
      dominio_id: domainId,
      status: 'ativa',
      mkt_campaign_id: 'mkt-campaign-01',
      mkt_campaign_nome: 'Captacao Leads B2B',
      mkt_responsavel: 'Time MKT',
      mkt_canal: 'linkedin',
      cadencia_config: [{ toque: 1, dia: 0, horario_inicio: '09:00', horario_fim: '11:00' }],
    });
    db.rows.leads_campaigns!.push({
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      company_id: '99999999-9999-4999-8999-999999999999',
      nome: 'Outro tenant',
      status: 'ativa',
      cadencia_config: [],
      created_at: '2026-05-20T10:00:00.000Z',
    });

    expect(created).toMatchObject({
      company_id: context.companyId,
      nome: 'Campanha SaaS',
      status: 'ativa',
      mkt_campaign_nome: 'Captacao Leads B2B',
    });

    const updated = await updateCampaignDb(context, created.id as string, {
      status: 'pausada',
      taxa_resposta: 12,
    });

    expect(updated).toMatchObject({ id: created.id, status: 'pausada', taxa_resposta: 12 });
    await expect(listCampaignsDb(context)).resolves.toEqual([
      expect.objectContaining({ id: created.id, company_id: context.companyId }),
    ]);

    const deleted = await deleteCampaignDb(context, created.id as string);
    expect(deleted).toMatchObject({ id: created.id, nome: 'Campanha SaaS' });
    await expect(listCampaignsDb(context)).resolves.toEqual([]);
  });

  it('blocks lead.qualified when persisted score, ICP, cadence, or domain readiness does not qualify', async () => {
    const leads = db.rows.leads_leads!;
    const cadencias = db.rows.leads_email_cadencias!;
    const domains = db.rows.leads_domains!;

    const lead = await createLeadDb(context, {
      empresa_nome: 'Unready Lead',
      contato_nome: 'Bia SDR',
      contato_email: 'bia@unready.example',
      fonte: 'site',
      etapa: 'cadencia',
      score: 59,
      email_valido: 'safe',
    });

    await expect(handoffToClickDb(context, lead.id as string))
      .rejects.toMatchObject({ status: 422, message: 'Lead nao atingiu score minimo para handoff.' });

    leads[0]!.score = 70;
    await expect(handoffToClickDb(context, lead.id as string))
      .rejects.toMatchObject({ status: 422, message: 'Lead precisa ter ICP persistido antes do handoff.' });

    leads[0]!.icp_id = '22222222-2222-4222-8222-222222222222';
    await expect(handoffToClickDb(context, lead.id as string))
      .rejects.toMatchObject({ status: 422, message: 'Cadencia ainda nao completou os 4 toques nem recebeu resposta positiva.' });

    cadencias.push(
      ...Array.from({ length: 4 }, (_, index) => ({
        id: crypto.randomUUID(),
        empresa_id: context.companyId,
        lead_id: lead.id,
        toque: index + 1,
        dominio_id: '44444444-4444-4444-8444-444444444444',
        status: 'enviado',
        subject: `Toque ${index + 1}`,
        created_at: `2026-05-20T1${index}:00:00.000Z`,
      })),
    );
    domains.push({
      id: '44444444-4444-4444-8444-444444444444',
      empresa_id: context.companyId,
      dominio: 'blocked.example',
      status: 'bloqueado',
      envios_hoje: 20,
      limite_diario: 20,
      blacklist: false,
    });

    await expect(handoffToClickDb(context, lead.id as string))
      .rejects.toMatchObject({ status: 422, message: 'Dominio de envio sem readiness para handoff.' });
  });
});
