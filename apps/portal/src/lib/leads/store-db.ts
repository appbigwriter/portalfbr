import { z } from 'zod';
import { createSupabaseServerClient } from '../supabase-admin';
import { CampaignSchema, LeadQualifiedEventSchema, LeadSchema, LeadsQuerySchema, OfficialLeadStageSchema, SYSTEM_LEAD_STAGE_IDS } from './types';
import type {
  DashboardKpis,
  Lead,
  LeadSourceRun,
  LeadSourceRecord,
  LeadCaptureFonte,
  LeadSourceRunStatus,
  LeadsQuery,
  Agent,
  AgentLog,
  Campaign,
  Domain,
  DomainStatus,
  ICP,
  EmailTemplate,
  LeadEtapa,
  LeadStageHistory,
  OfficialLeadStage,
  EmailCadencia,
  LeadQualifiedEvent,
  LeadHandoffDelivery,
  LeadHandoffDeliveryStatus,
  PipelineStage,
  Report,
  CadenciaStatus,
} from './types';
import { calculateBestLeadScore } from './scoring';

export interface LeadsRequestContext {
  companyId: string;
  userId: string;
  moduleSource: string;
}

export class LeadsDbValidationError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 | 422,
    readonly issues?: unknown,
  ) {
    super(message);
  }
}

function normalizeLeadsZodError(error: z.ZodError) {
  const hasMissingRequired = error.issues.some((issue) => issue.code === 'invalid_type' && issue.received === 'undefined');
  return new LeadsDbValidationError(
    hasMissingRequired ? 'Required fields are missing.' : 'Payload validation failed.',
    hasMissingRequired ? 400 : 422,
    error.issues,
  );
}

function parseJsonObject(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new LeadsDbValidationError('JSON object payload is required.', 400);
  }
  return input as Record<string, unknown>;
}

const COMPANY_ALPHA = '11111111-1111-4111-8111-111111111111';
const USER_SYSTEM = '33333333-3333-4333-8333-333333333333';

function now() {
  return new Date().toISOString();
}

function nullable<T>(value: T | undefined): T | null {
  return value ?? null;
}

function handoffPriority(score: number): 'alta' | 'media' | 'baixa' {
  if (score >= 80) return 'alta';
  if (score >= 60) return 'media';
  return 'baixa';
}

function toIcpModel(db: unknown): ICP | undefined {
  if (!db) return undefined;
  const row = db as ICP & { empresa_id?: string };
  return {
    ...row,
    company_id: row.company_id ?? row.empresa_id,
  } as ICP;
}

function toDomainModel(db: unknown): Domain | undefined {
  if (!db) return undefined;
  const row = db as Domain & { empresa_id?: string };
  return {
    ...row,
    company_id: row.company_id ?? row.empresa_id,
  } as Domain;
}

function toEmailCadenciaModel(db: unknown): EmailCadencia {
  const row = db as EmailCadencia & { empresa_id?: string };
  return {
    ...row,
    company_id: row.company_id ?? row.empresa_id,
  } as EmailCadencia;
}

function toEmailTemplateModel(db: unknown): EmailTemplate {
  const row = db as EmailTemplate & { empresa_id?: string };
  return {
    ...row,
    company_id: row.company_id ?? row.empresa_id,
  } as EmailTemplate;
}

function toAgentModel(db: unknown): Agent {
  return db as Agent;
}

function toAgentLogModel(db: unknown): AgentLog {
  return db as AgentLog;
}

function toReportModel(db: unknown): Report {
  return db as Report;
}

function toCampaignModel(db: unknown): Campaign {
  return db as Campaign;
}

export function evaluateDomainReadiness(domain: Domain): {
  ready: boolean;
  status: DomainStatus;
  pause_reason: string | null;
  remaining_today: number;
} {
  const remainingToday = Math.max((domain.limite_diario ?? 0) - (domain.envios_hoje ?? 0), 0);

  if (domain.blacklist) {
    return { ready: false, status: 'bloqueado', pause_reason: 'blacklist', remaining_today: remainingToday };
  }
  if ((domain.spam_complaint_rate ?? 0) > 0.1) {
    return { ready: false, status: 'bloqueado', pause_reason: 'spam_complaint_rate_gt_0_1', remaining_today: remainingToday };
  }
  if ((domain.bounce_rate ?? 0) >= 10) {
    return { ready: false, status: 'bloqueado', pause_reason: 'bounce_rate_gte_10', remaining_today: remainingToday };
  }
  if ((domain.bounce_rate ?? 0) >= 5) {
    return { ready: false, status: 'critico', pause_reason: 'bounce_rate_gte_5', remaining_today: remainingToday };
  }
  if (remainingToday <= 0) {
    return { ready: false, status: domain.status, pause_reason: 'daily_limit_reached', remaining_today: 0 };
  }
  if (domain.status === 'bloqueado' || domain.status === 'critico') {
    return { ready: false, status: domain.status, pause_reason: domain.pause_reason ?? 'domain_paused', remaining_today: remainingToday };
  }
  if ((domain.bounce_rate ?? 0) >= 2) {
    return { ready: true, status: 'atencao', pause_reason: null, remaining_today: remainingToday };
  }

  return {
    ready: true,
    status: domain.status === 'aquecendo' ? 'aquecendo' : 'saudavel',
    pause_reason: null,
    remaining_today: remainingToday,
  };
}

export function getLeadsTestCompanyIds() {
  return { alpha: COMPANY_ALPHA, user: USER_SYSTEM };
}

export function listSystemPipelineStagesDb(): PipelineStage[] {
  return SYSTEM_LEAD_STAGE_IDS.map((id, index) => ({
    id,
    nome:
      id === 'captado' ? 'Captado' :
        id === 'email_validado' ? 'Email Validado' :
          id === 'icp_matching' ? 'Aderencia ICP' :
            id === 'scoring' ? 'Scoring' :
              id === 'redacao' ? 'Redacao' :
                id === 'cadencia' ? 'Cadencia' :
                  id === 'sql_entregue' ? 'SQL Entregue' : 'Descartado',
    descricao:
      id === 'captado' ? 'Lead entrou na operacao e aguarda triagem.' :
        id === 'email_validado' ? 'Contato com email validado para prospeccao.' :
          id === 'icp_matching' ? 'Lead em aderencia comercial contra os ICPs ativos.' :
            id === 'scoring' ? 'Priorizacao operacional e score de oportunidade.' :
              id === 'redacao' ? 'Mensagens e contexto sendo personalizados.' :
                id === 'cadencia' ? 'Cadencia de outreach em execucao.' :
                  id === 'sql_entregue' ? 'Lead repassado para FBR-Click.' : 'Lead fora do fluxo ativo.',
    cor:
      id === 'captado' ? 'blue' :
        id === 'email_validado' ? 'sky' :
          id === 'icp_matching' ? 'violet' :
            id === 'scoring' ? 'amber' :
              id === 'redacao' ? 'orange' :
                id === 'cadencia' ? 'teal' :
                  id === 'sql_entregue' ? 'green' : 'slate',
    ordem: index,
    sistema: true,
  }));
}

export function contextFromHeaders(headers: Headers, fallbackModuleSource = 'leads'): LeadsRequestContext | Response {
  const userId = headers.get('x-user-id');
  const companyId = headers.get('x-company-id') ?? headers.get('x-workspace-id') ?? headers.get('x-empresa-id');
  const moduleSource = headers.get('x-module-source') ?? fallbackModuleSource;

  if (!userId || !companyId) {
    return Response.json({ code: 'UNAUTHORIZED_CONTEXT', message: 'X-User-Id and company headers are required.' }, { status: 401 });
  }

  const companyCheck = z.string().uuid().safeParse(companyId);
  if (!companyCheck.success) {
    return Response.json({ code: 'INVALID_COMPANY', message: 'Company header must be a valid UUID.' }, { status: 422 });
  }

  return { userId, companyId, moduleSource };
}

export function parseLeadsQueryDb(url: string): LeadsQuery {
  const params = new URL(url).searchParams;
  const rawEtapa = params.getAll('etapa').flatMap((item) => item.split(',')).filter(Boolean);
  const rawFonte = params.getAll('fonte').flatMap((item) => item.split(',')).filter(Boolean);
  const rawEmailValido = params.getAll('email_valido').flatMap((item) => item.split(',')).filter(Boolean);

  try {
    return LeadsQuerySchema.parse({
      busca: params.get('busca') ?? undefined,
      etapa: rawEtapa.length > 0 ? rawEtapa : undefined,
      fonte: rawFonte.length > 0 ? rawFonte : undefined,
      icp_id: params.get('icp_id') ?? undefined,
      score_min: params.get('score_min') ?? undefined,
      score_max: params.get('score_max') ?? undefined,
      email_valido: rawEmailValido.length > 0 ? rawEmailValido : undefined,
      cidade: params.get('cidade') ?? undefined,
      estado: params.get('estado') ?? undefined,
      page: params.get('page') ?? undefined,
      page_size: params.get('page_size') ?? undefined,
      sort_by: params.get('sort_by') ?? undefined,
      sort_dir: params.get('sort_dir') ?? undefined,
    });
  } catch (error) {
    if (error instanceof z.ZodError) throw normalizeLeadsZodError(error);
    throw error;
  }
}

export async function listLeadsDb(context: LeadsRequestContext, query: Partial<LeadsQuery> = {}) {
  const supabase = createSupabaseServerClient();

  let q = supabase.from('leads_leads').select('*', { count: 'exact' }).eq('empresa_id', context.companyId);

  if (query.busca) {
    const searchPattern = `%${query.busca}%`;
    q = q.or(`empresa_nome.ilike.${searchPattern},contato_nome.ilike.${searchPattern},contato_email.ilike.${searchPattern}`);
  }

  if (query.etapa && query.etapa.length > 0) {
    q = q.in('etapa', query.etapa);
  }

  if (query.fonte && query.fonte.length > 0) {
    q = q.in('fonte', query.fonte);
  }

  if (query.icp_id) {
    q = q.eq('icp_id', query.icp_id);
  }

  if (query.score_min !== undefined) {
    q = q.gte('score', query.score_min);
  }

  if (query.score_max !== undefined) {
    q = q.lte('score', query.score_max);
  }

  if (query.email_valido && query.email_valido.length > 0) {
    q = q.in('email_valido', query.email_valido);
  }

  if (query.cidade) {
    q = q.ilike('cidade', query.cidade);
  }

  if (query.estado) {
    q = q.eq('estado', query.estado);
  }

  q = q.order(query.sort_by ?? 'created_at', { ascending: query.sort_dir === 'asc' });

  const page = typeof query.page === 'number' ? query.page : (parseInt(String(query.page ?? '1')) || 1);
  const pageSize = typeof query.page_size === 'number' ? query.page_size : (parseInt(String(query.page_size ?? '20')) || 20);
  const start = (page - 1) * pageSize;
  q = q.range(start, start + pageSize - 1);

  const { data, error, count } = await q;

  if (error) throw new Error(error.message);

  return {
    items: data as Lead[],
    pagination: {
      page,
      page_size: pageSize,
      total: count || 0,
      total_pages: Math.ceil((count || 0) / pageSize),
    },
  };
}

export async function getLeadDb(context: LeadsRequestContext, id: string): Promise<Lead> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase.from('leads_leads').select('*').eq('id', id).eq('empresa_id', context.companyId).single();

  if (error || !data) {
    throw new LeadsDbValidationError('Lead não encontrado.', 404);
  }

  return data as Lead;
}

export async function createLeadDb(context: LeadsRequestContext, data: unknown): Promise<Lead> {
  const supabase = createSupabaseServerClient();
  const input = data as Record<string, unknown>;
  
  const validated = {
    empresa_id: context.companyId,
    user_id: context.userId,
    empresa_nome: input.empresa_nome as string,
    empresa_cnpj: input.empresa_cnpj as string | undefined,
    contato_nome: input.contato_nome as string | undefined,
    contato_email: input.contato_email as string | undefined,
    contato_cargo: input.contato_cargo as string | undefined,
    contato_linkedin: input.contato_linkedin as string | undefined,
    contato_telefone: input.contato_telefone as string | undefined,
    setor: input.setor as string | undefined,
    porte: input.porte as string | undefined,
    regiao: input.regiao as string | undefined,
    cidade: input.cidade as string | undefined,
    estado: input.estado as string | undefined,
    funcionarios: input.funcionarios as number | undefined,
    faturamento: input.faturamento as number | undefined,
    fonte: (input.fonte as string) || 'manual',
    fonte_url: input.fonte_url as string | undefined,
    etapa: (input.etapa as string) || 'captado',
    score: (input.score as number) || 0,
    email_valido: (input.email_valido as string) || 'nao_verificado',
    icp_id: input.icp_id as string | undefined,
    site_url: input.site_url as string | undefined,
    site_tecnologias: (input.site_tecnologias as string[]) || [],
    site_pagespeed: input.site_pagespeed as number | undefined,
    site_https: input.site_https as boolean | undefined,
    site_blog_ativo: input.site_blog_ativo as boolean | undefined,
    headline: input.headline as string | undefined,
    ultima_atividade: input.ultima_atividade as string | undefined,
    conexoes_comum: input.conexoes_comum as number | undefined,
    hash_deduplicacao: input.hash_deduplicacao as string | undefined,
    fontes_origem: (input.fontes_origem as string[]) || [],
    created_by: context.userId,
    created_at: now(),
    updated_at: now(),
  };

  const { data: lead, error } = await supabase.from('leads_leads').insert(validated).select().single();

  if (error) throw new Error(error.message);

  return lead as Lead;
}

export async function updateLeadDb(context: LeadsRequestContext, leadId: string, data: unknown): Promise<Lead> {
  const supabase = createSupabaseServerClient();
  const input = parseJsonObject(data);

  const allowedUpdateKeys = [
    'empresa_nome',
    'empresa_cnpj',
    'contato_nome',
    'contato_email',
    'contato_cargo',
    'contato_linkedin',
    'contato_telefone',
    'setor',
    'porte',
    'regiao',
    'cidade',
    'estado',
    'funcionarios',
    'faturamento',
    'fonte',
    'fonte_url',
    'email_valido',
    'motivo_descarte',
    'presenca_digital',
    'site_url',
    'site_tecnologias',
    'site_pagespeed',
    'site_https',
    'site_blog_ativo',
    'headline',
    'ultima_atividade',
    'conexoes_comum',
    'notas',
    'hash_deduplicacao',
    'fontes_origem',
  ] as const;

  const update = Object.fromEntries(
    allowedUpdateKeys
      .filter((key) => key in input)
      .map((key) => [key, input[key]]),
  );

  if (Object.keys(update).length === 0) {
    throw new LeadsDbValidationError('No editable lead fields were provided.', 400);
  }

  try {
    LeadSchema.partial().parse(update);
  } catch (error) {
    if (error instanceof z.ZodError) throw normalizeLeadsZodError(error);
    throw error;
  }

  const { data: lead, error } = await supabase
    .from('leads_leads')
    .update({ ...update, updated_at: now() })
    .eq('id', leadId)
    .eq('empresa_id', context.companyId)
    .select()
    .single();

  if (error || !lead) {
    throw new LeadsDbValidationError('Lead nao encontrado.', 404);
  }

  return lead as Lead;
}

export async function createSourceRunDb(
  context: LeadsRequestContext,
  fonte: LeadCaptureFonte,
  query: Record<string, unknown> = {},
): Promise<LeadSourceRun> {
  const supabase = createSupabaseServerClient();

  const run = {
    empresa_id: context.companyId,
    fonte,
    query: query as object,
    status: 'pending' as LeadSourceRunStatus,
    total_records: 0,
    leads_created: 0,
    duplicates: 0,
    failed_records: 0,
    created_by: context.userId,
    created_at: now(),
  };

  const { data, error } = await supabase.from('leads_source_runs').insert(run).select().single();

  if (error) throw new Error(error.message);

  return data as LeadSourceRun;
}

export async function updateSourceRunDb(
  runId: string,
  updates: {
    status?: LeadSourceRunStatus;
    total_records?: number;
    leads_created?: number;
    duplicates?: number;
    failed_records?: number;
    error?: string;
    started_at?: string;
    completed_at?: string;
  },
): Promise<LeadSourceRun> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase.from('leads_source_runs').update(updates).eq('id', runId).select().single();

  if (error) throw new Error(error.message);

  return data as LeadSourceRun;
}

export async function getSourceRunDb(context: LeadsRequestContext, runId: string): Promise<LeadSourceRun> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase.from('leads_source_runs').select('*').eq('id', runId).eq('empresa_id', context.companyId).single();

  if (error || !data) {
    throw new LeadsDbValidationError('Source run não encontrado.', 404);
  }

  return data as LeadSourceRun;
}

export async function listSourceRunsDb(context: LeadsRequestContext): Promise<LeadSourceRun[]> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase.from('leads_source_runs').select('*').eq('empresa_id', context.companyId).order('created_at', { ascending: false });

  if (error) throw new Error(error.message);

  return (data as LeadSourceRun[]) || [];
}

export async function createSourceRecordDb(
  context: LeadsRequestContext,
  sourceRunId: string,
  record: {
    fonte: LeadCaptureFonte;
    source_key: string;
    raw_payload: Record<string, unknown>;
    normalized_lead_id?: string;
    duplicate_status?: 'new' | 'duplicate';
    duplicate_of_lead_id?: string;
    error?: string;
  },
): Promise<LeadSourceRecord> {
  const supabase = createSupabaseServerClient();

  const rec = {
    empresa_id: context.companyId,
    source_run_id: sourceRunId,
    fonte: record.fonte,
    source_key: record.source_key,
    raw_payload: record.raw_payload as object,
    normalized_lead_id: record.normalized_lead_id || null,
    duplicate_status: record.duplicate_status || 'new',
    duplicate_of_lead_id: record.duplicate_of_lead_id || null,
    error: record.error || null,
    captured_at: now(),
    created_at: now(),
  };

  const { data, error } = await supabase.from('leads_source_records').insert(rec).select().single();

  if (error) throw new Error(error.message);

  return data as LeadSourceRecord;
}

export async function listSourceRecordsByRunDb(context: LeadsRequestContext, runId: string): Promise<LeadSourceRecord[]> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase.from('leads_source_records').select('*').eq('source_run_id', runId).eq('empresa_id', context.companyId);

  if (error) throw new Error(error.message);

  return (data as LeadSourceRecord[]) || [];
}

export async function findLeadByHashDb(context: LeadsRequestContext, hash: string): Promise<Lead | null> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase.from('leads_leads').select('*').eq('empresa_id', context.companyId).eq('hash_deduplicacao', hash).maybeSingle();

  if (error && error.code !== 'PGRST116') throw new Error(error.message);

  return (data as Lead) || null;
}

const OFFICIAL_STAGE_SEQUENCE = SYSTEM_LEAD_STAGE_IDS.filter((stage) => stage !== 'descartado');

function assertOfficialLeadStage(value: LeadEtapa): OfficialLeadStage {
  return OfficialLeadStageSchema.parse(value);
}

function validateLeadStageTransition(previousStage: OfficialLeadStage, nextStage: OfficialLeadStage, reason?: string) {
  if (previousStage === nextStage) {
    throw new LeadsDbValidationError('Lead já está nesta etapa.', 409);
  }

  if (previousStage === 'descartado') {
    throw new LeadsDbValidationError('Lead descartado não pode avançar.', 422);
  }

  if (previousStage === 'sql_entregue') {
    throw new LeadsDbValidationError('Lead já entregue como SQL não pode avançar.', 422);
  }

  if (nextStage === 'descartado') {
    if (!reason?.trim()) {
      throw new LeadsDbValidationError('Motivo de descarte é obrigatório.', 422);
    }
    return;
  }

  const previousIndex = OFFICIAL_STAGE_SEQUENCE.indexOf(previousStage);
  const nextIndex = OFFICIAL_STAGE_SEQUENCE.indexOf(nextStage);
  if (previousIndex < 0 || nextIndex !== previousIndex + 1) {
    throw new LeadsDbValidationError(`Transição inválida de ${previousStage} para ${nextStage}.`, 422);
  }
}

export async function updateLeadStageDb(
  context: LeadsRequestContext,
  leadId: string,
  etapa: LeadEtapa,
  options: { reason?: string; actorUserId?: string } = {},
): Promise<Lead> {
  const supabase = createSupabaseServerClient();
  const lead = await getLeadDb(context, leadId);
  const previousStage = assertOfficialLeadStage(lead.etapa);
  const nextStage = assertOfficialLeadStage(etapa);
  const reason = options.reason?.trim() || (nextStage === 'descartado' ? '' : 'manual_stage_transition');
  validateLeadStageTransition(previousStage, nextStage, reason);

  const update: Record<string, unknown> = { etapa: nextStage, updated_at: now() };
  if (nextStage === 'descartado') update.motivo_descarte = reason;

  const { data, error } = await supabase.from('leads_leads').update(update).eq('id', leadId).eq('empresa_id', context.companyId).select().single();

  if (error || !data) {
    throw new LeadsDbValidationError('Lead não encontrado.', 404);
  }

  const { error: historyError } = await supabase.from('leads_stage_history')
    .insert({
      empresa_id: context.companyId,
      lead_id: leadId,
      actor_user_id: options.actorUserId ?? context.userId,
      previous_stage: previousStage,
      next_stage: nextStage,
      reason,
      created_at: now(),
    })
    .select()
    .single();

  if (historyError) throw new Error(historyError.message);

  return data as Lead;
}

export async function listLeadStageHistoryDb(context: LeadsRequestContext, leadId: string): Promise<LeadStageHistory[]> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase.from('leads_stage_history')
    .select('*')
    .eq('lead_id', leadId)
    .eq('empresa_id', context.companyId)
    .order('created_at', { ascending: true });

  if (error) throw new Error(error.message);

  return (data as LeadStageHistory[]) || [];
}

export async function updateLeadScoreDb(
  context: LeadsRequestContext,
  leadId: string,
  score: number,
  scoreDetalhado?: object,
  icpId?: string | null,
): Promise<Lead> {
  const supabase = createSupabaseServerClient();
  const update = { score, updated_at: now() };
  if (scoreDetalhado) {
    (update as Record<string, unknown>)['score_detalhado'] = scoreDetalhado;
  }
  if (icpId !== undefined) {
    (update as Record<string, unknown>)['icp_id'] = icpId;
  }

  const { data, error } = await supabase.from('leads_leads').update(update).eq('id', leadId).eq('empresa_id', context.companyId).select().single();

  if (error || !data) {
    throw new LeadsDbValidationError('Lead não encontrado.', 404);
  }

  return data as Lead;
}

export async function scoreLeadAgainstActiveIcpsDb(
  context: LeadsRequestContext,
  leadId: string,
  options: { cadencias?: EmailCadencia[]; referenceDate?: Date } = {},
): Promise<Lead> {
  const lead = await getLeadDb(context, leadId);
  const icps = await listICPsDb(context);
  const best = calculateBestLeadScore(lead, icps, options);

  if (!best) {
    return updateLeadScoreDb(context, leadId, 0, {
      rules: [],
      bonus: [],
      penalties: [],
      icp_match: {
        icp_id: null,
        icp_nome: null,
        confidence: 0,
        matched: false,
        excluded: false,
        explanation: 'Nenhum ICP ativo encontrado para a empresa.',
      },
    }, null);
  }

  return updateLeadScoreDb(context, leadId, best.result.score, {
    ...best.result.score_detalhado,
    rules: best.result.rules,
    bonus: best.result.bonus,
    penalties: best.result.penalties,
    icp_match: best.result.icp_match,
    qualifies: best.result.qualifies,
  }, best.result.icp_match.icp_id);
}

export async function handoffToClickDb(context: LeadsRequestContext, leadId: string): Promise<LeadQualifiedEvent> {
  const supabase = createSupabaseServerClient();
  const lead = await getLeadDb(context, leadId);

  const { data: cadenciaData, error: cadenciaError } = await supabase
    .from('leads_email_cadencias')
    .select('*')
    .eq('lead_id', leadId)
    .eq('empresa_id', context.companyId);
  if (cadenciaError) throw new Error(cadenciaError.message);

  const cadenciaItems = ((cadenciaData as unknown[]) || [])
    .map(toEmailCadenciaModel)
    .sort((left, right) => (left.created_at ?? '').localeCompare(right.created_at ?? ''));
  const respostas = cadenciaItems.filter((item) => item.status === 'respondido').length;
  const aberturas = cadenciaItems.filter((item) => item.status === 'aberto' || Boolean(item.aberto_em)).length;
  const cliques = cadenciaItems.filter((item) => item.status === 'clicou').length;
  const positiveReply = cadenciaItems.some((item) => item.status === 'respondido' && item.resposta_tipo === 'positiva');
  const firstCadencia = cadenciaItems[0];
  const lastCadencia = cadenciaItems[cadenciaItems.length - 1];

  let icp: ICP | undefined;
  if (lead.icp_id) {
    const { data: icpData } = await supabase
      .from('leads_icps')
      .select('*')
      .eq('id', lead.icp_id)
      .eq('empresa_id', context.companyId)
      .maybeSingle();
    icp = toIcpModel(icpData);
  }

  let dominio: Domain | undefined;
  if (lastCadencia?.dominio_id) {
    const { data: domainData } = await supabase
      .from('leads_domains')
      .select('*')
      .eq('id', lastCadencia.dominio_id)
      .eq('empresa_id', context.companyId)
      .maybeSingle();
    dominio = toDomainModel(domainData);
  }

  assertLeadReadyForClickHandoff(lead, cadenciaItems, positiveReply, dominio);

  const priority = handoffPriority(lead.score);
  const { data: allLeads } = await supabase
    .from('leads_leads')
    .select('id, contato_email')
    .eq('empresa_id', context.companyId);
  const dupCount = ((allLeads as Array<Pick<Lead, 'id' | 'contato_email'>>) || []).filter((item) =>
    item.id !== lead.id &&
    Boolean(lead.contato_email) &&
    item.contato_email?.toLowerCase() === lead.contato_email?.toLowerCase()
  ).length;

  const payload: LeadQualifiedEvent = {
    event: 'lead.qualified',
    timestamp: now(),
    module_source: 'fbr-leads',
    data: {
      lead_id: lead.id!,
      empresa_id: context.companyId,
      empresa_nome: lead.empresa_nome,
      empresa_cnpj: nullable(lead.empresa_cnpj),
      contato_nome: nullable(lead.contato_nome),
      contato_email: nullable(lead.contato_email),
      contato_cargo: nullable(lead.contato_cargo),
      contato_linkedin: nullable(lead.contato_linkedin),
      contato_telefone: nullable(lead.contato_telefone),
      score: lead.score,
      icp_id: nullable(lead.icp_id),
      icp_nome: nullable(icp?.nome),
      ...(icp?.nome ? { icp_origem: icp.nome } : {}),
      etapa_final: 'sql_entregue',
      historico_interacoes: cadenciaItems.map((item) => ({
        agente: item.agente ?? 'sistema',
        conteudo: item.resposta_conteudo ?? item.body ?? item.subject ?? '',
        data: item.created_at ?? now(),
        tipo:
          item.status === 'respondido'
            ? 'email_respondido'
            : item.status === 'aberto'
              ? 'email_aberto'
              : item.status === 'bounce'
                ? 'email_bounce'
                : item.status === 'clicou'
                  ? 'email_clicou'
                  : 'email_enviado',
        metadata: {
          toque_numero: item.toque,
          subject: item.subject ?? '',
          ...(item.body ? { body_preview: item.body.slice(0, 500) } : {}),
        },
      })),
      dados_enriquecimento: {
        cnpj: nullable(lead.empresa_cnpj),
        setor: nullable(lead.setor),
        porte: nullable(lead.porte),
        funcionarios: nullable(lead.funcionarios),
        faturamento_estimado: nullable(lead.faturamento),
        regiao: nullable(lead.regiao),
        site: nullable(lead.site_url),
        presenca_digital: nullable(lead.presenca_digital),
        tecnologias: lead.site_tecnologias || [],
      },
      cadencia: {
        total_toques: 4,
        toques_enviados: cadenciaItems.length,
        cadencia_completa: cadenciaItems.length >= 4,
        primeiro_envio: nullable(firstCadencia?.enviado_em ?? firstCadencia?.created_at),
        ultimo_envio: nullable(lastCadencia?.enviado_em ?? lastCadencia?.created_at),
        total_emails: cadenciaItems.length,
        total_aberturas: aberturas,
        total_cliques: cliques,
        dominio_utilizado: nullable(dominio?.dominio),
      },
      deduplicacao: {
        fontes_origem: lead.fontes_origem || [],
        hash_principal: nullable(lead.hash_deduplicacao ?? lead.contato_email?.toLowerCase()),
        duplicatas_encontradas: dupCount,
      },
      cadencia_completa: cadenciaItems.length >= 4,
      total_respostas: respostas,
      prioridade: priority,
      motivo_prioridade: positiveReply
        ? `Respondeu positivamente com score ${lead.score}.`
        : `Score ${lead.score} classificado como prioridade ${priority}.`,
      sugestao_acao: positiveReply
        ? 'Agendar conversa comercial com contexto completo do lead.'
        : 'Revisar contexto de cadencia antes do contato comercial.',
    },
  };

  LeadQualifiedEventSchema.parse(payload);

  await updateLeadStageDb(context, leadId, 'sql_entregue', {
    reason: positiveReply ? 'positive_reply_qualified_handoff' : 'cadence_complete_qualified_handoff',
    actorUserId: context.userId,
  });

  return payload;
}

export async function recordLeadHandoffDeliveryDb(
  context: LeadsRequestContext,
  input: {
    leadId: string;
    eventPayload: LeadQualifiedEvent;
    status: LeadHandoffDeliveryStatus;
    clickDealId?: string | null;
    httpStatus?: number | null;
    responseBody?: Record<string, unknown> | null;
    errorMessage?: string | null;
    attempt?: number;
    nextAttemptAt?: string | null;
  },
): Promise<LeadHandoffDelivery> {
  const supabase = createSupabaseServerClient();
  const row = {
    empresa_id: context.companyId,
    lead_id: input.leadId,
    event: input.eventPayload.event,
    status: input.status,
    click_deal_id: input.clickDealId ?? null,
    http_status: input.httpStatus ?? null,
    response_body: input.responseBody ?? null,
    error_message: input.errorMessage ?? null,
    attempt: input.attempt ?? 1,
    next_attempt_at: input.nextAttemptAt ?? null,
    event_payload: input.eventPayload,
    created_at: now(),
  };

  const { data, error } = await supabase.from('leads_handoff_deliveries').insert(row).select().single();
  if (error) throw new Error(error.message);

  return data as LeadHandoffDelivery;
}

export async function listDueLeadHandoffRetriesDb(
  context: LeadsRequestContext,
  options: { nowIso?: string; limit?: number } = {},
): Promise<LeadHandoffDelivery[]> {
  const supabase = createSupabaseServerClient();
  const referenceTime = Date.parse(options.nowIso ?? now());
  const maxRows = Math.max(1, options.limit ?? 5);
  const { data, error } = await supabase
    .from('leads_handoff_deliveries')
    .select('*')
    .eq('empresa_id', context.companyId)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);

  const rows = ((data as LeadHandoffDelivery[]) || []).filter((row) => row.event === 'lead.qualified');
  const latestByLead = new Map<string, LeadHandoffDelivery>();
  for (const row of rows) {
    if (!latestByLead.has(row.lead_id)) {
      latestByLead.set(row.lead_id, row);
    }
  }

  return rows
    .filter((row) => latestByLead.get(row.lead_id)?.id === row.id)
    .filter((row) => row.status === 'retry_pending')
    .filter((row) => {
      if (!row.next_attempt_at) return true;
      const nextAttempt = Date.parse(row.next_attempt_at);
      return Number.isNaN(nextAttempt) || nextAttempt <= referenceTime;
    })
    .slice(0, maxRows);
}

export async function getDashboardKpisDb(context: LeadsRequestContext, options: { nowIso?: string } = {}): Promise<DashboardKpis> {
  const supabase = createSupabaseServerClient();
  const nowIso = options.nowIso ?? now();
  const todayStr = nowIso.slice(0, 10);
  const weekAgo = new Date(nowIso);
  weekAgo.setDate(weekAgo.getDate() - 7);
  const weekAgoIso = weekAgo.toISOString();

  const [
    leadsResult,
    cadenciasResult,
    domainsResult,
    icpsResult,
  ] = await Promise.all([
    supabase.from('leads_leads').select('*').eq('empresa_id', context.companyId),
    supabase.from('leads_email_cadencias').select('*').eq('empresa_id', context.companyId),
    supabase.from('leads_domains').select('*').eq('empresa_id', context.companyId),
    supabase.from('leads_icps').select('*').eq('empresa_id', context.companyId),
  ]);

  if (leadsResult.error) throw new Error(leadsResult.error.message);
  if (cadenciasResult.error) throw new Error(cadenciasResult.error.message);
  if (domainsResult.error) throw new Error(domainsResult.error.message);
  if (icpsResult.error) throw new Error(icpsResult.error.message);

  const leads = ((leadsResult.data as Lead[]) || []).filter((lead) => lead.company_id === context.companyId || (lead as unknown as { empresa_id?: string }).empresa_id === context.companyId);
  const cadencias = ((cadenciasResult.data as EmailCadencia[]) || []).map(toEmailCadenciaModel);
  const domains = ((domainsResult.data as Domain[]) || []).map(toDomainModel).filter(Boolean) as Domain[];
  const icps = ((icpsResult.data as ICP[]) || []).map(toIcpModel).filter(Boolean) as ICP[];

  const leadsCaptadosHoje = leads.filter((lead) => (lead.created_at ?? '').startsWith(todayStr)).length;
  const leadsSemana = leads.filter((lead) => (lead.created_at ?? '') >= weekAgoIso).length;
  const emailChecked = leads.filter((lead) => lead.email_valido !== 'nao_verificado').length;
  const validEmails = leads.filter((lead) => lead.email_valido === 'safe').length;
  const taxaValidacao = emailChecked > 0 ? Number(((validEmails / emailChecked) * 100).toFixed(1)) : 0;

  const emailsEnviadosHoje = cadencias.filter((cadencia) => (cadencia.enviado_em ?? cadencia.created_at ?? '').startsWith(todayStr)).length;
  const bounceCount = cadencias.filter((cadencia) => cadencia.status === 'bounce').length;
  const bounceRate = cadencias.length > 0 ? Number(((bounceCount / cadencias.length) * 100).toFixed(1)) : 0;
  const sqlsEntregues = leads.filter((lead) => lead.etapa === 'sql_entregue').length;
  const scoreMedio = leads.length > 0
    ? Number((leads.reduce((sum, lead) => sum + (lead.score || 0), 0) / leads.length).toFixed(0))
    : 0;

  const stageCounts = new Map<string, number>();
  for (const stage of SYSTEM_LEAD_STAGE_IDS) stageCounts.set(stage, 0);
  for (const lead of leads) stageCounts.set(lead.etapa, (stageCounts.get(lead.etapa) ?? 0) + 1);

  const sourceCounts = new Map<string, number>();
  for (const lead of leads) sourceCounts.set(lead.fonte, (sourceCounts.get(lead.fonte) ?? 0) + 1);

  const icpCounts = new Map<string, number>();
  for (const lead of leads) {
    const icpName = icps.find((icp) => icp.id === lead.icp_id)?.nome ?? 'Sem ICP';
    icpCounts.set(icpName, (icpCounts.get(icpName) ?? 0) + 1);
  }

  const latestSqls = leads
    .filter((lead) => lead.etapa === 'sql_entregue')
    .sort((left, right) => (right.updated_at ?? right.created_at ?? '').localeCompare(left.updated_at ?? left.created_at ?? ''))
    .slice(0, 5)
    .map((lead) => ({
      lead_id: lead.id!,
      contato_nome: lead.contato_nome || lead.empresa_nome,
      empresa_nome: lead.empresa_nome,
      score: lead.score,
      icp_nome: icps.find((icp) => icp.id === lead.icp_id)?.nome,
      entregue_em: lead.updated_at ?? lead.created_at ?? '',
    }));

  return {
    leads_captados_hoje: leadsCaptadosHoje,
    leads_semana: leadsSemana,
    taxa_validacao: taxaValidacao,
    emails_enviados_hoje: emailsEnviadosHoje,
    bounce_rate: bounceRate,
    sqls_entregues: sqlsEntregues,
    score_medio: scoreMedio,
    total_leads: leads.length,
    leads_por_etapa: [...stageCounts.entries()].map(([etapa, count]) => ({ etapa, count })),
    leads_por_fonte: [...sourceCounts.entries()].map(([fonte, count]) => ({ fonte, count })),
    leads_por_icp: [...icpCounts.entries()].map(([icp, count]) => ({ icp, count })),
    saude_dominios: domains.map((domain) => ({
      id: domain.id!,
      dominio: domain.dominio,
      status: domain.status,
      bounce_rate: domain.bounce_rate,
      envios_hoje: domain.envios_hoje,
      limite_diario: domain.limite_diario,
      percentual_utilizado: domain.limite_diario > 0 ? Number(((domain.envios_hoje / domain.limite_diario) * 100).toFixed(0)) : 0,
    })),
    ultimos_sqls: latestSqls,
  };
}

function assertLeadReadyForClickHandoff(
  lead: Lead,
  cadenciaItems: EmailCadencia[],
  positiveReply: boolean,
  dominio?: Domain,
) {
  if (lead.etapa !== 'cadencia') {
    throw new LeadsDbValidationError('Lead precisa estar em cadencia antes do handoff para Click.', 422);
  }
  if (lead.score < 60) {
    throw new LeadsDbValidationError('Lead nao atingiu score minimo para handoff.', 422);
  }
  if (!lead.icp_id) {
    throw new LeadsDbValidationError('Lead precisa ter ICP persistido antes do handoff.', 422);
  }
  if (lead.email_valido === 'invalido' || lead.email_valido === 'disposable') {
    throw new LeadsDbValidationError('Lead possui email invalido para handoff.', 422);
  }
  if (cadenciaItems.some((item) => item.status === 'bounce' || item.resposta_tipo === 'stop')) {
    throw new LeadsDbValidationError('Cadencia pausada por bounce ou opt-out; handoff bloqueado.', 422);
  }
  if (!positiveReply && cadenciaItems.length < 4) {
    throw new LeadsDbValidationError('Cadencia ainda nao completou os 4 toques nem recebeu resposta positiva.', 422);
  }
  if (dominio && (
    dominio.status === 'critico' ||
    dominio.status === 'bloqueado' ||
    dominio.blacklist ||
    dominio.envios_hoje >= dominio.limite_diario
  )) {
    throw new LeadsDbValidationError('Dominio de envio sem readiness para handoff.', 422);
  }
}

export async function listDomainsDb(context: LeadsRequestContext): Promise<Domain[]> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase.from('leads_domains').select('*').eq('empresa_id', context.companyId).order('created_at', { ascending: false });

  if (error) throw new Error(error.message);

  return (data as Domain[]) || [];
}

export async function createDomainDb(context: LeadsRequestContext, data: unknown): Promise<Domain> {
  const supabase = createSupabaseServerClient();
  const input = data as Record<string, unknown>;

  const domain = {
    empresa_id: context.companyId,
    dominio: input.dominio as string,
    status: (input.status as string) || 'aquecendo',
    warming_phase: (input.warming_phase as string) || 'fase1',
    warming_dia: (input.warming_dia as number) || 0,
    bounce_rate: (input.bounce_rate as number) || 0,
    envios_hoje: (input.envios_hoje as number) || 0,
    limite_diario: (input.limite_diario as number) || 5,
    open_rate: (input.open_rate as number) || 0,
    spam_complaint_rate: (input.spam_complaint_rate as number) || 0,
    blacklist: (input.blacklist as boolean) || false,
    pause_reason: input.pause_reason as string | undefined,
    provider_status: (input.provider_status as string) || 'not_configured',
    spf_ok: (input.spf_ok as boolean) || false,
    dkim_ok: (input.dkim_ok as boolean) || false,
    dmarc_ok: (input.dmarc_ok as boolean) || false,
    total_envios_7d: (input.total_envios_7d as number) || 0,
    total_bounces_7d: (input.total_bounces_7d as number) || 0,
    created_at: now(),
    updated_at: now(),
  };
  const readiness = evaluateDomainReadiness({
    ...domain,
    company_id: context.companyId,
  } as unknown as Domain);
  domain.status = readiness.status;
  domain.pause_reason = readiness.pause_reason ?? undefined;

  const { data: created, error } = await supabase.from('leads_domains').insert(domain).select().single();

  if (error) throw new Error(error.message);

  return created as Domain;
}

export async function updateDomainDb(context: LeadsRequestContext, domainId: string, data: unknown): Promise<Domain> {
  const supabase = createSupabaseServerClient();
  const input = data as Record<string, unknown>;

  const update: Record<string, unknown> = { updated_at: now() };
  if (input.status !== undefined) update.status = input.status;
  if (input.warming_phase !== undefined) update.warming_phase = input.warming_phase;
  if (input.warming_dia !== undefined) update.warming_dia = input.warming_dia;
  if (input.bounce_rate !== undefined) update.bounce_rate = input.bounce_rate;
  if (input.envios_hoje !== undefined) update.envios_hoje = input.envios_hoje;
  if (input.limite_diario !== undefined) update.limite_diario = input.limite_diario;
  if (input.open_rate !== undefined) update.open_rate = input.open_rate;
  if (input.spam_complaint_rate !== undefined) update.spam_complaint_rate = input.spam_complaint_rate;
  if (input.blacklist !== undefined) update.blacklist = input.blacklist;
  if (input.pause_reason !== undefined) update.pause_reason = input.pause_reason;
  if (input.provider_status !== undefined) update.provider_status = input.provider_status;
  if (input.spf_ok !== undefined) update.spf_ok = input.spf_ok;
  if (input.dkim_ok !== undefined) update.dkim_ok = input.dkim_ok;
  if (input.dmarc_ok !== undefined) update.dmarc_ok = input.dmarc_ok;

  const { data: current, error: currentError } = await supabase
    .from('leads_domains')
    .select('*')
    .eq('id', domainId)
    .eq('empresa_id', context.companyId)
    .maybeSingle();

  if (currentError) throw new Error(currentError.message);
  if (!current) {
    throw new LeadsDbValidationError('DomÃ­nio nÃ£o encontrado.', 404);
  }

  const currentDomain = toDomainModel(current);
  if (!currentDomain) {
    throw new LeadsDbValidationError('DomÃ­nio nÃ£o encontrado.', 404);
  }
  const readiness = evaluateDomainReadiness({
    ...currentDomain,
    ...update,
    company_id: context.companyId,
  } as Domain);
  update.status = readiness.status;
  update.pause_reason = readiness.pause_reason;

  const { data: updated, error } = await supabase.from('leads_domains').update(update).eq('id', domainId).eq('empresa_id', context.companyId).select().single();

  if (error || !updated) {
    throw new LeadsDbValidationError('Domínio não encontrado.', 404);
  }

  return updated as Domain;
}

export async function deleteDomainDb(context: LeadsRequestContext, domainId: string): Promise<void> {
  const supabase = createSupabaseServerClient();
  const { error } = await supabase.from('leads_domains').delete().eq('id', domainId).eq('empresa_id', context.companyId);

  if (error) throw new Error(error.message);
}

export async function listCampaignsDb(context: LeadsRequestContext): Promise<Campaign[]> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from('leads_campaigns')
    .select('*')
    .eq('company_id', context.companyId)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);

  return ((data as unknown[]) || []).map(toCampaignModel);
}

export async function createCampaignDb(context: LeadsRequestContext, data: unknown): Promise<Campaign> {
  const supabase = createSupabaseServerClient();
  const input = parseJsonObject(data);

  try {
    const campaign = CampaignSchema.parse({
      ...input,
      company_id: context.companyId,
      created_at: now(),
    });

    const { data: created, error } = await supabase.from('leads_campaigns').insert(campaign).select().single();
    if (error) throw new Error(error.message);

    return toCampaignModel(created);
  } catch (error) {
    if (error instanceof z.ZodError) throw normalizeLeadsZodError(error);
    throw error;
  }
}

export async function updateCampaignDb(context: LeadsRequestContext, campaignId: string, data: unknown): Promise<Campaign> {
  const supabase = createSupabaseServerClient();
  const input = parseJsonObject(data);

  const { data: existing, error: existingError } = await supabase
    .from('leads_campaigns')
    .select('*')
    .eq('id', campaignId)
    .eq('company_id', context.companyId)
    .maybeSingle();

  if (existingError) throw new Error(existingError.message);
  if (!existing) {
    throw new LeadsDbValidationError('Campanha nao encontrada.', 404);
  }

  const allowedUpdateKeys = [
    'nome',
    'descricao',
    'icp_id',
    'status',
    'total_leads',
    'leads_qualificados',
    'taxa_abertura',
    'taxa_clique',
    'taxa_resposta',
    'bounce_rate',
    'dominio_id',
    'mkt_campaign_id',
    'mkt_campaign_nome',
    'mkt_responsavel',
    'mkt_canal',
    'cadencia_config',
  ] as const;
  const update = Object.fromEntries(
    allowedUpdateKeys
      .filter((key) => key in input)
      .map((key) => [key, input[key]]),
  );

  if (Object.keys(update).length === 0) {
    throw new LeadsDbValidationError('No editable campaign fields were provided.', 400);
  }

  try {
    CampaignSchema.omit({ company_id: true, id: true, created_at: true }).partial().parse(update);
  } catch (error) {
    if (error instanceof z.ZodError) throw normalizeLeadsZodError(error);
    throw error;
  }

  const { data: updated, error } = await supabase
    .from('leads_campaigns')
    .update(update)
    .eq('id', campaignId)
    .eq('company_id', context.companyId)
    .select()
    .single();

  if (error || !updated) {
    throw new LeadsDbValidationError('Campanha nao encontrada.', 404);
  }

  return toCampaignModel(updated);
}

export async function deleteCampaignDb(context: LeadsRequestContext, campaignId: string): Promise<Campaign> {
  const supabase = createSupabaseServerClient();
  const { data: existing, error: existingError } = await supabase
    .from('leads_campaigns')
    .select('*')
    .eq('id', campaignId)
    .eq('company_id', context.companyId)
    .maybeSingle();

  if (existingError) throw new Error(existingError.message);
  if (!existing) {
    throw new LeadsDbValidationError('Campanha nao encontrada.', 404);
  }

  const { error } = await supabase
    .from('leads_campaigns')
    .delete()
    .eq('id', campaignId)
    .eq('company_id', context.companyId);

  if (error) throw new Error(error.message);

  return toCampaignModel(existing);
}

export async function listEmailCadenciasDb(context: LeadsRequestContext, leadId?: string): Promise<EmailCadencia[]> {
  const supabase = createSupabaseServerClient();
  let query = supabase.from('leads_email_cadencias').select('*').eq('empresa_id', context.companyId);
  if (leadId) {
    query = query.eq('lead_id', leadId);
  }

  const { data, error } = await query.order('created_at', { ascending: true });
  if (error) throw new Error(error.message);

  return ((data as unknown[]) || []).map(toEmailCadenciaModel);
}

export interface LeadCadenceBatchResult {
  processed: number;
  sent: Array<{
    lead_id: string;
    cadencia_id?: string;
    toque: number;
    dominio_id?: string;
    due_at: string;
  }>;
  skipped: Array<{
    lead_id: string;
    reason: string;
    toque?: number;
    due_at?: string;
  }>;
  reference_time: string;
}

const CADENCE_BUSINESS_DAY_OFFSETS: Record<number, number> = {
  1: 0,
  2: 3,
  3: 5,
  4: 7,
};

const CADENCE_WINDOW_START_HOUR: Record<number, number> = {
  1: 9,
  2: 14,
  3: 10,
  4: 9,
};

export async function processLeadCadenceBatchDb(
  context: LeadsRequestContext,
  options: { limit?: number; nowIso?: string } = {},
): Promise<LeadCadenceBatchResult> {
  const supabase = createSupabaseServerClient();
  const referenceIso = options.nowIso ?? now();
  const referenceDate = new Date(referenceIso);
  const maxSends = Math.max(1, options.limit ?? 10);

  const [leadsResult, cadenciasResult, domainsResult, templatesResult] = await Promise.all([
    supabase.from('leads_leads').select('*').eq('empresa_id', context.companyId).eq('etapa', 'cadencia').order('updated_at', { ascending: true }),
    supabase.from('leads_email_cadencias').select('*').eq('empresa_id', context.companyId).order('created_at', { ascending: true }),
    supabase.from('leads_domains').select('*').eq('empresa_id', context.companyId).order('envios_hoje', { ascending: true }),
    supabase.from('leads_email_templates').select('*').eq('empresa_id', context.companyId),
  ]);

  if (leadsResult.error) throw new Error(leadsResult.error.message);
  if (cadenciasResult.error) throw new Error(cadenciasResult.error.message);
  if (domainsResult.error) throw new Error(domainsResult.error.message);
  if (templatesResult.error) throw new Error(templatesResult.error.message);

  const leads = ((leadsResult.data as Lead[]) || []).filter((lead) => {
    const row = lead as Lead & { empresa_id?: string };
    return row.empresa_id === context.companyId || row.company_id === context.companyId;
  });
  const cadencias = ((cadenciasResult.data as EmailCadencia[]) || []).map(toEmailCadenciaModel);
  const domains = ((domainsResult.data as Domain[]) || []).map(toDomainModel).filter(Boolean) as Domain[];
  const templates = ((templatesResult.data as EmailTemplate[]) || []).map(toEmailTemplateModel).filter((template) => template.ativo !== false);
  const sent: LeadCadenceBatchResult['sent'] = [];
  const skipped: LeadCadenceBatchResult['skipped'] = [];
  let processed = 0;

  for (const lead of leads) {
    if (sent.length >= maxSends) break;
    if (!lead.id) continue;

    processed += 1;
    const leadCadencias = cadencias
      .filter((item) => item.lead_id === lead.id)
      .sort((left, right) => (left.created_at ?? left.enviado_em ?? '').localeCompare(right.created_at ?? right.enviado_em ?? ''));
    const nextTouch = Math.max(0, ...leadCadencias.map((item) => item.toque ?? 0)) + 1;
    const dueAt = calculateCadenceDueAt(leadCadencias, nextTouch, referenceDate);
    const pauseReason = getCadencePauseReason(lead, leadCadencias);

    if (pauseReason) {
      skipped.push({
        lead_id: lead.id,
        reason: pauseReason,
        ...(nextTouch <= 4 ? { toque: nextTouch } : {}),
        due_at: dueAt,
      });
      await insertLeadAgentLogDb(context, 'agent_progress', `Cadencia pausada para ${lead.empresa_nome}: ${pauseReason}.`, lead.id);
      continue;
    }

    if (nextTouch > 4) {
      skipped.push({ lead_id: lead.id, reason: 'cadence_complete', due_at: dueAt });
      continue;
    }

    if (Date.parse(dueAt) > referenceDate.getTime()) {
      skipped.push({ lead_id: lead.id, reason: 'not_due', toque: nextTouch, due_at: dueAt });
      continue;
    }

    const domain = selectReadyCadenceDomain(domains);
    if (!domain?.id) {
      skipped.push({ lead_id: lead.id, reason: 'domain_unavailable', toque: nextTouch, due_at: dueAt });
      await insertLeadAgentLogDb(context, 'agent_failure', `Cadencia sem dominio pronto para ${lead.empresa_nome}.`, lead.id);
      continue;
    }

    const template = selectCadenceTemplate(templates, lead, nextTouch);
    if (!template) {
      skipped.push({ lead_id: lead.id, reason: 'template_missing', toque: nextTouch, due_at: dueAt });
      await insertLeadAgentLogDb(context, 'agent_failure', `Cadencia sem template ativo para toque ${nextTouch} de ${lead.empresa_nome}.`, lead.id);
      continue;
    }

    const cadencia = await createEmailCadenciaDb(context, {
      lead_id: lead.id,
      toque: nextTouch,
      dominio_id: domain.id,
      subject: renderCadenceTemplate(template.subject_template, lead),
      body: renderCadenceTemplate(template.body_template, lead),
      agente: 'cadenciador-01',
      enviado_em: referenceIso,
    });

    domain.envios_hoje = (domain.envios_hoje ?? 0) + 1;
    cadencias.push(cadencia);
    sent.push({
      lead_id: lead.id,
      ...(cadencia.id ? { cadencia_id: cadencia.id } : {}),
      toque: nextTouch,
      dominio_id: domain.id,
      due_at: dueAt,
    });
    await insertLeadAgentLogDb(context, 'agent_complete', `Toque ${nextTouch} enviado para ${lead.empresa_nome}.`, lead.id);
  }

  return { processed, sent, skipped, reference_time: referenceIso };
}

function getCadencePauseReason(lead: Lead, cadencias: EmailCadencia[]) {
  if (lead.email_valido === 'invalido' || lead.email_valido === 'disposable') return 'invalid_email';
  if (lead.etapa === 'descartado') return 'lead_discarded';
  if (cadencias.some((item) => item.status === 'bounce')) return 'email_bounce';
  if (cadencias.some((item) => item.status === 'respondido' && item.resposta_tipo === 'stop')) return 'opt_out';
  if (cadencias.some((item) => item.status === 'respondido' && item.resposta_tipo === 'positiva')) return 'positive_reply_handoff_ready';
  return null;
}

function calculateCadenceDueAt(cadencias: EmailCadencia[], nextTouch: number, referenceDate: Date) {
  const anchor = cadencias[cadencias.length - 1]?.enviado_em ?? cadencias[cadencias.length - 1]?.created_at;
  const due = anchor ? new Date(anchor) : new Date(referenceDate);
  const offset = CADENCE_BUSINESS_DAY_OFFSETS[nextTouch] ?? 0;
  const next = addBusinessDays(due, offset);
  next.setUTCHours(CADENCE_WINDOW_START_HOUR[nextTouch] ?? 9, 0, 0, 0);
  return next.toISOString();
}

function addBusinessDays(input: Date, days: number) {
  const date = new Date(input);
  let remaining = days;
  while (remaining > 0) {
    date.setDate(date.getDate() + 1);
    const day = date.getDay();
    if (day !== 0 && day !== 6) remaining -= 1;
  }
  return date;
}

function selectReadyCadenceDomain(domains: Domain[]) {
  return domains
    .map((domain) => ({ domain, readiness: evaluateDomainReadiness(domain) }))
    .filter(({ readiness }) => readiness.ready)
    .sort((left, right) => left.readiness.remaining_today - right.readiness.remaining_today)
    .at(-1)?.domain;
}

function selectCadenceTemplate(templates: EmailTemplate[], lead: Lead, touch: number) {
  const touchTemplates = templates.filter((template) => template.toque === touch);
  return touchTemplates.find((template) => template.icp_id && template.icp_id === lead.icp_id)
    ?? touchTemplates.find((template) => !template.icp_id)
    ?? touchTemplates[0];
}

function renderCadenceTemplate(template: string, lead: Lead) {
  const values: Record<string, string> = {
    empresa: lead.empresa_nome,
    empresa_nome: lead.empresa_nome,
    contato: lead.contato_nome,
    contato_nome: lead.contato_nome,
    cargo: lead.contato_cargo ?? '',
    contato_cargo: lead.contato_cargo ?? '',
    setor: lead.setor ?? '',
    cidade: lead.cidade ?? '',
    estado: lead.estado ?? '',
  };

  return template.replace(/\{\{?\s*([a-zA-Z0-9_]+)\s*\}?\}/g, (match, key: string) => values[key] ?? match);
}

async function insertLeadAgentLogDb(
  context: LeadsRequestContext,
  tipo: AgentLog['tipo'],
  mensagem: string,
  leadId?: string,
) {
  const supabase = createSupabaseServerClient();
  const { error } = await supabase.from('leads_agent_logs').insert({
    company_id: context.companyId,
    agent_nome: 'Cadenciador',
    tipo,
    mensagem,
    lead_id: leadId,
    timestamp: now(),
  }).select().single();

  if (error) throw new Error(error.message);
}

export async function createEmailCadenciaDb(context: LeadsRequestContext, data: unknown): Promise<EmailCadencia> {
  const supabase = createSupabaseServerClient();
  const input = data as Partial<EmailCadencia>;
  if (!input.lead_id) {
    throw new LeadsDbValidationError('lead_id is required.', 400);
  }
  if (!input.toque) {
    throw new LeadsDbValidationError('toque is required.', 400);
  }

  const lead = await getLeadDb(context, input.lead_id);
  if (lead.email_valido === 'invalido' || lead.email_valido === 'disposable') {
    throw new LeadsDbValidationError('Lead possui email invalido para cadencia.', 422);
  }

  const { data: existingTouches, error: existingError } = await supabase
    .from('leads_email_cadencias')
    .select('*')
    .eq('empresa_id', context.companyId)
    .eq('lead_id', input.lead_id)
    .eq('toque', input.toque);
  if (existingError) throw new Error(existingError.message);
  if (((existingTouches as unknown[]) || []).length > 0) {
    throw new LeadsDbValidationError('Toque de cadencia ja registrado para este lead.', 409);
  }

  let domain: Domain | undefined;
  if (input.dominio_id) {
    const { data: domainData, error: domainError } = await supabase
      .from('leads_domains')
      .select('*')
      .eq('id', input.dominio_id)
      .eq('empresa_id', context.companyId)
      .maybeSingle();
    if (domainError) throw new Error(domainError.message);
    domain = toDomainModel(domainData);
    if (!domain) {
      throw new LeadsDbValidationError('Dominio de envio nao encontrado.', 404);
    }

    const readiness = evaluateDomainReadiness(domain);
    if ((input.status ?? 'enviado') !== 'bounce' && !readiness.ready) {
      throw new LeadsDbValidationError(`Dominio de envio sem readiness para cadencia: ${readiness.pause_reason}.`, 422);
    }
  }

  const status = input.status ?? 'enviado';
  const row = {
    empresa_id: context.companyId,
    lead_id: input.lead_id,
    dominio_id: input.dominio_id,
    toque: input.toque,
    status,
    subject: input.subject,
    body: input.body,
    agente: input.agente ?? 'cadenciador-01',
    enviado_em: input.enviado_em ?? (status === 'enviado' ? now() : undefined),
    aberto_em: input.aberto_em,
    respondido_em: input.respondido_em ?? (status === 'respondido' ? now() : undefined),
    resposta_tipo: input.resposta_tipo,
    resposta_conteudo: input.resposta_conteudo,
    created_at: now(),
  };

  const { data: created, error } = await supabase.from('leads_email_cadencias').insert(row).select().single();
  if (error) throw new Error(error.message);

  if (input.dominio_id && status !== 'bounce') {
    await supabase
      .from('leads_domains')
      .update({ envios_hoje: (domain?.envios_hoje ?? 0) + 1, updated_at: now() })
      .eq('id', input.dominio_id)
      .eq('empresa_id', context.companyId)
      .select()
      .single();
  }

  if (status === 'bounce') {
    await supabase
      .from('leads_leads')
      .update({ email_valido: 'invalido', motivo_descarte: 'email_bounce', updated_at: now() })
      .eq('id', input.lead_id)
      .eq('empresa_id', context.companyId)
      .select()
      .single();

    if (input.dominio_id) {
      await supabase
        .from('leads_domains')
        .update({ status: 'critico', pause_reason: 'bounce_reported', updated_at: now() })
        .eq('id', input.dominio_id)
        .eq('empresa_id', context.companyId)
        .select()
        .single();
    }
  }

  return toEmailCadenciaModel(created);
}

export async function ingestLeadMailProviderEventDb(context: LeadsRequestContext, data: unknown) {
  const supabase = createSupabaseServerClient();
  const input = parseJsonObject(data);
  const leadId = typeof input.lead_id === 'string' ? input.lead_id : undefined;
  const fromEmail = extractEmailAddress(input.from);
  const timestamp = typeof input.timestamp === 'string' && input.timestamp.trim() ? input.timestamp : now();

  if (!leadId && !fromEmail) {
    throw new LeadsDbValidationError('lead_id or from email is required.', 400);
  }

  const lead = leadId ? await getLeadDb(context, leadId) : await findLeadByEmailDb(context, fromEmail!);
  if (!lead) {
    throw new LeadsDbValidationError('Lead nao encontrado para webhook de email.', 404);
  }

  const classification = classifyMailProviderEvent(input);
  const touch = typeof input.toque === 'number' ? input.toque : undefined;
  let existingQuery = supabase
    .from('leads_email_cadencias')
    .select('*')
    .eq('empresa_id', context.companyId)
    .eq('lead_id', lead.id);

  if (touch) {
    existingQuery = existingQuery.eq('toque', touch);
  }

  const { data: existingCadenciaData, error: existingCadenciaError } = await existingQuery
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (existingCadenciaError) throw new Error(existingCadenciaError.message);

  const existingCadencia = toEmailCadenciaModel(existingCadenciaData);
  const cadencePatch = {
    status: classification.status,
    aberto_em: classification.status === 'aberto' || classification.status === 'clicou' ? timestamp : existingCadencia?.aberto_em,
    respondido_em: classification.status === 'respondido' ? timestamp : existingCadencia?.respondido_em,
    resposta_tipo: classification.resposta_tipo,
    resposta_conteudo: typeof input.body === 'string' ? input.body : undefined,
  };

  const cadencia = existingCadencia?.id
    ? await updateEmailCadenciaWebhookState(context, existingCadencia.id, cadencePatch)
    : await insertEmailCadenciaWebhookState(context, {
      lead_id: lead.id!,
      dominio_id: typeof input.dominio_id === 'string' ? input.dominio_id : undefined,
      toque: touch ?? 1,
      subject: typeof input.subject === 'string' ? input.subject : undefined,
      body: typeof input.body === 'string' ? input.body : undefined,
      agente: 'mail-provider-webhook',
      created_at: timestamp,
      ...cadencePatch,
    });

  const domainId = cadencia.dominio_id;
  if (classification.status === 'bounce') {
    await markLeadEmailAsBounced(context, lead.id!);
    await discardLeadFromWebhook(context, lead, 'email_bounce');
    if (domainId) await markDomainBounceFromWebhook(context, domainId);
  } else if (classification.resposta_tipo === 'stop') {
    await updateLeadDb(context, lead.id!, { motivo_descarte: 'email_opt_out', ultima_atividade: timestamp });
    await discardLeadFromWebhook(context, lead, 'email_opt_out');
  } else if (classification.status === 'respondido') {
    await updateLeadDb(context, lead.id!, { ultima_atividade: timestamp });
  }

  return {
    lead_id: lead.id,
    cadencia,
    classification,
    handoff_ready: classification.resposta_tipo === 'positiva',
  };
}

async function findLeadByEmailDb(context: LeadsRequestContext, email: string): Promise<Lead | null> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from('leads_leads')
    .select('*')
    .eq('empresa_id', context.companyId)
    .eq('contato_email', email)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return data as Lead | null;
}

function extractEmailAddress(value: unknown) {
  if (typeof value !== 'string') return null;
  const match = value.toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/);
  return match?.[0] ?? null;
}

function classifyMailProviderEvent(input: Record<string, unknown>): {
  status: CadenciaStatus;
  resposta_tipo?: 'positiva' | 'neutra' | 'negativa' | 'stop';
  reason: string;
} {
  const event = `${input.event ?? ''} ${input.status ?? ''} ${input.subject ?? ''}`.toLowerCase();
  const body = String(input.body ?? '').toLowerCase();
  const combined = `${event} ${body}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (/\b(bounce|bounced|failed|rejected|email_bounce)\b/.test(combined)) {
    return { status: 'bounce', reason: 'bounce' };
  }
  if (/\b(stop|unsubscribe|descadastrar|remover|opt[- ]?out|nao contat|nao quero|pare|parar)\b/.test(combined)) {
    return { status: 'respondido', resposta_tipo: 'stop', reason: 'opt_out' };
  }
  if (/\b(out of office|automatic reply|auto[- ]?reply|fora do escritorio|ausente|ferias)\b/.test(combined)) {
    return { status: 'respondido', resposta_tipo: 'neutra', reason: 'auto_reply' };
  }
  if (/\b(interesse|interessado|agenda|agendar|reuniao|call|proposta|quero|vamos conversar|sim[, ]|pode me ligar)\b/.test(combined)) {
    return { status: 'respondido', resposta_tipo: 'positiva', reason: 'positive_reply' };
  }
  if (/\b(open|opened|aberto)\b/.test(combined)) {
    return { status: 'aberto', reason: 'open' };
  }
  if (/\b(click|clicked|clicou)\b/.test(combined)) {
    return { status: 'clicou', reason: 'click' };
  }

  return { status: 'respondido', resposta_tipo: 'neutra', reason: 'neutral_reply' };
}

async function updateEmailCadenciaWebhookState(
  context: LeadsRequestContext,
  cadenciaId: string,
  patch: Partial<EmailCadencia>,
): Promise<EmailCadencia> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from('leads_email_cadencias')
    .update(patch)
    .eq('id', cadenciaId)
    .eq('empresa_id', context.companyId)
    .select()
    .single();

  if (error || !data) throw new LeadsDbValidationError('Cadencia nao encontrada para webhook.', 404);
  return toEmailCadenciaModel(data);
}

async function insertEmailCadenciaWebhookState(
  context: LeadsRequestContext,
  data: Partial<EmailCadencia>,
): Promise<EmailCadencia> {
  const supabase = createSupabaseServerClient();
  const row = {
    empresa_id: context.companyId,
    lead_id: data.lead_id,
    dominio_id: data.dominio_id,
    toque: data.toque,
    status: data.status,
    subject: data.subject,
    body: data.body,
    agente: data.agente,
    aberto_em: data.aberto_em,
    respondido_em: data.respondido_em,
    resposta_tipo: data.resposta_tipo,
    resposta_conteudo: data.resposta_conteudo,
    created_at: data.created_at ?? now(),
  };
  const { data: created, error } = await supabase.from('leads_email_cadencias').insert(row).select().single();

  if (error) throw new Error(error.message);
  return toEmailCadenciaModel(created);
}

async function markLeadEmailAsBounced(context: LeadsRequestContext, leadId: string) {
  const supabase = createSupabaseServerClient();
  const { error } = await supabase
    .from('leads_leads')
    .update({ email_valido: 'invalido', motivo_descarte: 'email_bounce', updated_at: now() })
    .eq('id', leadId)
    .eq('empresa_id', context.companyId)
    .select()
    .single();

  if (error) throw new Error(error.message);
}

async function discardLeadFromWebhook(context: LeadsRequestContext, lead: Lead, reason: string) {
  if (lead.etapa === 'descartado' || lead.etapa === 'sql_entregue') return;
  await updateLeadStageDb(context, lead.id!, 'descartado', { reason, actorUserId: context.userId });
}

async function markDomainBounceFromWebhook(context: LeadsRequestContext, domainId: string) {
  const supabase = createSupabaseServerClient();
  const { data: current, error: currentError } = await supabase
    .from('leads_domains')
    .select('*')
    .eq('id', domainId)
    .eq('empresa_id', context.companyId)
    .maybeSingle();
  if (currentError) throw new Error(currentError.message);

  const domain = toDomainModel(current);
  if (!domain) return;

  const totalEnvios7d = Math.max(domain.total_envios_7d ?? 0, 1);
  const totalBounces7d = (domain.total_bounces_7d ?? 0) + 1;
  const bounceRate = Number(((totalBounces7d / totalEnvios7d) * 100).toFixed(2));
  const readiness = evaluateDomainReadiness({
    ...domain,
    total_bounces_7d: totalBounces7d,
    total_envios_7d: totalEnvios7d,
    bounce_rate: bounceRate,
  });

  const { error } = await supabase
    .from('leads_domains')
    .update({
      total_bounces_7d: totalBounces7d,
      total_envios_7d: totalEnvios7d,
      bounce_rate: bounceRate,
      status: readiness.status,
      pause_reason: readiness.pause_reason ?? 'bounce_reported',
      updated_at: now(),
    })
    .eq('id', domainId)
    .eq('empresa_id', context.companyId)
    .select()
    .single();

  if (error) throw new Error(error.message);
}

export async function listICPsDb(context: LeadsRequestContext): Promise<ICP[]> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase.from('leads_icps').select('*').eq('empresa_id', context.companyId).order('created_at', { ascending: false });

  if (error) throw new Error(error.message);

  return (data as ICP[]) || [];
}

export async function createICPDb(context: LeadsRequestContext, data: unknown): Promise<ICP> {
  const supabase = createSupabaseServerClient();
  const input = data as Record<string, unknown>;

  const icp = {
    empresa_id: context.companyId,
    nome: input.nome as string,
    descricao: input.descricao as string | undefined,
    setor: (input.setor as string[]) || [],
    porte: (input.porte as string[]) || [],
    cargo_alvo: (input.cargo_alvo as string[]) || [],
    regiao: (input.regiao as string[]) || [],
    score_minimo: (input.score_minimo as number) || 60,
    keywords: (input.keywords as string[]) || [],
    exclusoes: (input.exclusoes as string[]) || [],
    porte_funcionarios_min: input.porte_funcionarios_min as number | undefined,
    porte_funcionarios_max: input.porte_funcionarios_max as number | undefined,
    faturamento_minimo: input.faturamento_minimo as number | undefined,
    dominio_email_permitido: (input.dominio_email_permitido as string[]) || ['todos'],
    ativo: input.ativo !== false,
    created_at: now(),
    updated_at: now(),
  };

  const { data: created, error } = await supabase.from('leads_icps').insert(icp).select().single();

  if (error) throw new Error(error.message);

  return created as ICP;
}

export async function updateICPDb(context: LeadsRequestContext, icpId: string, data: unknown): Promise<ICP> {
  const supabase = createSupabaseServerClient();
  const input = data as Record<string, unknown>;

  const update: Record<string, unknown> = { updated_at: now() };
  if (input.nome !== undefined) update.nome = input.nome;
  if (input.descricao !== undefined) update.descricao = input.descricao;
  if (input.setor !== undefined) update.setor = input.setor;
  if (input.porte !== undefined) update.porte = input.porte;
  if (input.cargo_alvo !== undefined) update.cargo_alvo = input.cargo_alvo;
  if (input.regiao !== undefined) update.regiao = input.regiao;
  if (input.score_minimo !== undefined) update.score_minimo = input.score_minimo;
  if (input.keywords !== undefined) update.keywords = input.keywords;
  if (input.exclusoes !== undefined) update.exclusoes = input.exclusoes;
  if (input.ativo !== undefined) update.ativo = input.ativo;

  const { data: updated, error } = await supabase.from('leads_icps').update(update).eq('id', icpId).eq('empresa_id', context.companyId).select().single();

  if (error || !updated) {
    throw new LeadsDbValidationError('ICP não encontrado.', 404);
  }

  return updated as ICP;
}

export async function deleteICPDb(context: LeadsRequestContext, icpId: string): Promise<void> {
  const supabase = createSupabaseServerClient();
  const { error } = await supabase.from('leads_icps').delete().eq('id', icpId).eq('empresa_id', context.companyId);

  if (error) throw new Error(error.message);
}

export async function listEmailTemplatesDb(context: LeadsRequestContext, icpId?: string): Promise<EmailTemplate[]> {
  const supabase = createSupabaseServerClient();
  let query = supabase.from('leads_email_templates').select('*').eq('empresa_id', context.companyId);
  if (icpId) {
    query = query.eq('icp_id', icpId);
  }

  const { data, error } = await query.order('created_at', { ascending: false });

  if (error) throw new Error(error.message);

  return (data as EmailTemplate[]) || [];
}

export async function createEmailTemplateDb(context: LeadsRequestContext, data: unknown): Promise<EmailTemplate> {
  const supabase = createSupabaseServerClient();
  const input = data as Record<string, unknown>;

  const template = {
    empresa_id: context.companyId,
    icp_id: input.icp_id as string | undefined,
    nome: input.nome as string,
    toque: input.toque as number,
    subject_template: input.subject_template as string,
    body_template: input.body_template as string,
    variaveis: (input.variaveis as string[]) || [],
    ativo: input.ativo !== false,
    created_at: now(),
  };

  const { data: created, error } = await supabase.from('leads_email_templates').insert(template).select().single();

  if (error) throw new Error(error.message);

  return created as EmailTemplate;
}

export async function listAgentsDb(context: LeadsRequestContext): Promise<Agent[]> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from('leads_agents')
    .select('*')
    .eq('company_id', context.companyId)
    .order('time_numero', { ascending: true });

  if (error) throw new Error(error.message);

  return ((data as unknown[]) || []).map(toAgentModel);
}

export async function toggleAgentPauseDb(context: LeadsRequestContext, agentNome: string): Promise<Agent> {
  const supabase = createSupabaseServerClient();
  const { data: existing, error: getErr } = await supabase
    .from('leads_agents')
    .select('*')
    .eq('nome', agentNome)
    .eq('company_id', context.companyId)
    .maybeSingle();

  if (getErr) throw new Error(getErr.message);
  if (!existing) {
    throw new LeadsDbValidationError('Agente nao encontrado.', 404);
  }

  const { data: updated, error } = await supabase
    .from('leads_agents')
    .update({ paused: !((existing as Agent).paused ?? false) })
    .eq('nome', agentNome)
    .eq('company_id', context.companyId)
    .select()
    .single();

  if (error || !updated) {
    throw new LeadsDbValidationError('Agente nao encontrado.', 404);
  }

  return toAgentModel(updated);
}

export async function listAgentLogsDb(context: LeadsRequestContext, limit = 50): Promise<AgentLog[]> {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from('leads_agent_logs')
    .select('*')
    .eq('company_id', context.companyId)
    .order('timestamp', { ascending: false })
    .limit(limit);

  if (error) throw new Error(error.message);

  return ((data as unknown[]) || []).map(toAgentLogModel);
}

export async function listReportsDb(context: LeadsRequestContext): Promise<Report[]> {
  const supabase = createSupabaseServerClient();
  const [storedResult, dashboard] = await Promise.all([
    supabase
      .from('leads_reports')
      .select('*')
      .eq('company_id', context.companyId)
      .order('created_at', { ascending: false }),
    getDashboardKpisDb(context),
  ]);

  if (storedResult.error) throw new Error(storedResult.error.message);

  const storedReports = ((storedResult.data as unknown[]) || []).map(toReportModel);
  const generatedReport = buildOperationalReportFromDashboard(context, dashboard);

  return [generatedReport, ...storedReports];
}

function buildOperationalReportFromDashboard(context: LeadsRequestContext, dashboard: DashboardKpis): Report {
  const qualifiedStages = new Set(['cadencia', 'sql_entregue']);
  const leadsQualificados = dashboard.leads_por_etapa
    .filter((item) => qualifiedStages.has(item.etapa))
    .reduce((sum, item) => sum + item.count, 0);

  return {
    company_id: context.companyId,
    periodo: 'operacional_atual',
    tipo: 'custom',
    leads_captados: dashboard.leads_semana,
    leads_qualificados: leadsQualificados,
    sqls_entregues: dashboard.sqls_entregues,
    taxa_resposta: 0,
    bounce_rate: dashboard.bounce_rate,
    score_medio: dashboard.score_medio,
    icp_perfomance: dashboard.leads_por_icp.map((item) => ({
      icp_id: '00000000-0000-0000-0000-000000000000',
      icp_nome: item.icp,
      leads: item.count,
      sqls: 0,
      taxa_conversao: 0,
    })),
    sugestoes: [
      dashboard.saude_dominios.some((domain) => domain.status === 'critico' || domain.status === 'bloqueado')
        ? 'Pausar cadencias em dominios com saude critica antes de novos envios.'
        : 'Manter cadencia operacional monitorando limites diarios e respostas.',
      dashboard.sqls_entregues === 0
        ? 'Revisar score, ICP e cadencia antes de esperar handoff para Click.'
        : 'Auditar SQLs entregues no Click para retroalimentar ICP e copy.',
    ],
    gerado_por: 'time6_inteligencia',
    created_at: now(),
  };
}
