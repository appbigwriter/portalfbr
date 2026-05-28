import { createHmac, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { z } from 'zod';
import {
  Partner,
  PartnerSchema,
  PartnerEvent,
  VALID_TRANSITIONS,
  PartnersQuery,
  PartnersQuerySchema,
  EspacoPublicitarioSchema,
  Receita,
  ReceitaSchema,
  AnomalySeverity,
  MediaKitCreateBodySchema,
  RateCardSchema,
  DashboardKpis,
  TransitionStageBody,
  TransitionStageBodySchema,
  DealClosedEvent,
  DealClosedEventSchema,
  DesignCreativeApprovedEvent,
  DesignCreativeApprovedEventSchema,
  PaymentReceivedForward,
  AnomalyReviewBody,
  AnomalyReviewBodySchema,
  ReconciliationResult,
  PartnerStage,
  type EspacoPublicitario,
  type RateCard,
} from './types';

export interface SalesRequestContext {
  companyId: string;
  userId: string;
  moduleSource: string;
}

export type SalesAgentStatus = 'idle' | 'running' | 'error';

export interface SalesAgentLog {
  id: string;
  agent_slot: string;
  event_type: string;
  message: string;
  duration_ms: number | null;
  success: boolean;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface SalesAgentSnapshot {
  slot: string;
  nome: string;
  funcao: string;
  trigger: string;
  schedule: string;
  status: SalesAgentStatus;
  last_event_at?: string | null;
  metrics: Record<string, number>;
}

export class SalesValidationError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 401 | 403 | 404 | 409 | 422,
    readonly issues?: unknown,
  ) {
    super(message);
  }
}

const COMPANY_ALPHA = '11111111-1111-4111-8111-111111111111';
const USER_SYSTEM = '33333333-3333-4333-8333-333333333333';
const SALES_MEDIA_KITS_BUCKET = 'media-kits';
const SALES_MEDIA_KIT_DOWNLOAD_TTL_SECONDS = 60 * 60;
const SALES_MEDIA_KIT_SHARE_TTL_SECONDS = 30 * 24 * 60 * 60;

const SALES_AGENT_DEFINITIONS = [
  {
    slot: 'maia_mendes',
    nome: 'Maia Mendes',
    funcao: 'Gerente Comercial Virtual',
    trigger: 'partner.created, anomaly.detected, manual.request',
    schedule: 'continuous',
  },
  {
    slot: 'prospector',
    nome: 'Prospector',
    funcao: 'Identifica novas redes e oportunidades',
    trigger: 'weekly.cron, fbr_click.keyword_match',
    schedule: 'weekly:sunday:02:00',
  },
  {
    slot: 'proposta_bot',
    nome: 'Proposta Bot',
    funcao: 'Gera propostas comerciais personalizadas',
    trigger: 'partner.stage.negociacao',
    schedule: 'event-driven',
  },
  {
    slot: 'onboarding_bot',
    nome: 'Onboarding Bot',
    funcao: 'Conduz onboarding tecnico do parceiro',
    trigger: 'partner.stage.onboarding',
    schedule: 'event-driven',
  },
  {
    slot: 'monitor_sla',
    nome: 'Monitor SLA',
    funcao: 'Monitora SLA de pagamento e contratos',
    trigger: 'daily.cron, sla.threshold',
    schedule: 'daily:08:00',
  },
  {
    slot: 'reconciliador',
    nome: 'Reconciliador',
    funcao: 'Reconcilia valores esperados e recebidos',
    trigger: 'daily.cron, payment.received',
    schedule: 'daily:06:00',
  },
  {
    slot: 'anomaly_detector',
    nome: 'Anomaly Detector',
    funcao: 'Detecta anomalias financeiras e operacionais',
    trigger: 'post.reconciliation, hourly.cron',
    schedule: 'hourly',
  },
  {
    slot: 'media_kit_bot',
    nome: 'Media Kit Bot',
    funcao: 'Gera e atualiza media kits',
    trigger: 'manual.request, quarterly.refresh',
    schedule: 'on-demand:quarterly',
  },
  {
    slot: 'notification_agent',
    nome: 'Notification Agent',
    funcao: 'Envia notificacoes e alertas comerciais',
    trigger: 'anomaly.detected, sla.violation, contract.expiring',
    schedule: 'event-driven',
  },
] as const;

let testPartners: Partner[] = [];
let testReceitas: Receita[] = [];
let testPartnerEvents: PartnerEvent[] = [];
let testFinanceDeliveryAttempts: SalesFinanceDeliveryAttempt[] = [];
let testDesignCreativeApprovals: SalesDesignCreativeApproval[] = [];

function useFixtureStore() {
  return process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST_WORKER_ID);
}

function now() {
  return new Date().toISOString();
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function getServiceSupabase() {
  const supabaseUrl = process.env.SUPABASE_URL!;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY!;
  return createClient(supabaseUrl, supabaseKey);
}

function validatePartnerStageTransition(partner: Partner, body: TransitionStageBody) {
  const parsed = TransitionStageBodySchema.parse(body);
  const currentStage = partner.estagio;
  const targetStage = parsed.para;

  const allowedTransitions = VALID_TRANSITIONS[currentStage as PartnerStage];
  if (!allowedTransitions.includes(targetStage)) {
    throw new SalesValidationError(
      `Invalid transition from '${currentStage}' to '${targetStage}'. Allowed: ${allowedTransitions.join(', ')}`,
      400
    );
  }

  if (targetStage === 'negociacao' && (!partner.contato_nome || !partner.contato_email || !parsed.metadata?.proposta_anexada)) {
    throw new SalesValidationError(
      'Cannot transition to NEGOTIATION without contact name, contact email, and attached proposal.',
      400
    );
  }

  if (targetStage === 'contract' && parsed.metadata?.proposta_status !== 'aceita') {
    throw new SalesValidationError(
      'Cannot transition to CONTRACT without accepted proposal.',
      400
    );
  }

  if (targetStage === 'contract' && (!partner.valor_estimado || partner.valor_estimado <= 0)) {
    throw new SalesValidationError(
      'Cannot transition to CONTRACT without estimated value greater than zero.',
      400
    );
  }

  if (targetStage === 'onboarding' && (!parsed.metadata?.contrato_assinado_path || !partner.data_contrato)) {
    throw new SalesValidationError(
      'Cannot transition to ONBOARDING without signed contract document and signature date.',
      400
    );
  }

  if (targetStage === 'active' && !parsed.metadata?.checklist_concluido) {
    throw new SalesValidationError(
      'Cannot transition to ACTIVE without onboarding checklist completion.',
      400
    );
  }

  if ((targetStage === 'paused' || (targetStage === 'active' && currentStage === 'paused')) && !parsed.descricao?.trim()) {
    throw new SalesValidationError(
      'A non-empty description is required for pause/reactivation transitions.',
      400
    );
  }

  if (targetStage === 'encerrado') {
    if (!parsed.descricao?.trim()) {
      throw new SalesValidationError('A closure reason is required to close a partner.', 400);
    }
    if (!parsed.metadata?.aprovado_humano) {
      throw new SalesValidationError('Human approval is required to close a partner.', 403);
    }
  }

  return { parsed, currentStage, targetStage };
}

async function resolveUuids(context: SalesRequestContext) {
  if (useFixtureStore()) {
    return { userId: context.userId || USER_SYSTEM, companyId: context.companyId || COMPANY_ALPHA };
  }

  const supabase = getServiceSupabase();
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  
  let userId = context.userId;
  let companyId = context.companyId;
  
  // 1. Resolve Company
  if (!uuidRegex.test(companyId)) {
    const { data: companies } = await supabase.from('empresas').select('id').limit(1);
    if (companies && companies[0]) {
      companyId = companies[0].id;
    } else {
      const dummyId = COMPANY_ALPHA;
      const { data: existingDummy } = await supabase.from('empresas').select('id').eq('id', dummyId).limit(1);
      if (!existingDummy || existingDummy.length === 0) {
        await supabase.from('empresas').insert({
          id: dummyId,
          nome: 'Empresa Alpha',
          slug: `empresa-alpha-${dummyId.slice(0, 8)}`,
        });
      }
      companyId = dummyId;
    }
  }
  
  // 2. Resolve User
  try {
    const { data: usersData } = await supabase.auth.admin.listUsers();
    const realUsers = usersData?.users || [];
    const exists = realUsers.some(u => u.id === userId);
    if (exists) {
      // Keep it
    } else if (realUsers[0]) {
      userId = realUsers[0].id;
    } else {
      userId = USER_SYSTEM;
    }
  } catch {
    userId = USER_SYSTEM;
  }
  
  return { userId, companyId };
}

export async function resetSalesStoreForTests() {
  if (useFixtureStore()) {
    testPartners = [];
    testReceitas = [];
    testPartnerEvents = [];
    testFinanceDeliveryAttempts = [];
    testDesignCreativeApprovals = [];
    return;
  }

  const supabase = getServiceSupabase();
  
  // Clean tables
  await supabase.from('sales_design_creative_approvals').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('sales_finance_delivery_attempts').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('sales_partner_events').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('sales_receitas').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('sales_anomalies').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('sales_partners').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('sales_rate_cards').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('sales_espacos').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('sales_media_kits').delete().neq('id', '00000000-0000-0000-0000-000000000000');

  // Insert mock spaces for performance and billing tests
  const dummyId = COMPANY_ALPHA;
  const { data: existingCompany } = await supabase.from('empresas').select('id').eq('id', dummyId).limit(1);
  if (!existingCompany || existingCompany.length === 0) {
    await supabase.from('empresas').insert({
      id: dummyId,
      nome: 'Empresa Alpha',
      slug: 'empresa-alpha-test'
    });
  }

  const espacos = [
    {
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeee101',
      company_id: COMPANY_ALPHA,
      produto_id: 'prod-001',
      produto_nome: 'Portal Facebrasil',
      nome: 'Banner Leaderboard',
      tipo: 'banner',
      posicao: 'topo',
      dimensao_largura: 728,
      dimensao_altura: 90,
      cpm_base: 15.00,
      ocupacao: 72,
      demanda: 'normal',
      ativo: true,
    },
    {
      id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeee102',
      company_id: COMPANY_ALPHA,
      produto_id: 'prod-001',
      produto_nome: 'Portal Facebrasil',
      nome: 'Banner Rectangle',
      tipo: 'banner',
      posicao: 'sidebar',
      dimensao_largura: 300,
      dimensao_altura: 250,
      cpm_base: 12.00,
      ocupacao: 45,
      demanda: 'normal',
      ativo: true,
    }
  ];

  await supabase.from('sales_espacos').insert(espacos);
}

export function getSalesTestCompanyIds() {
  return { alpha: COMPANY_ALPHA, user: USER_SYSTEM };
}

export function buildSalesClickWebhookSignature(payload: string, secret: string) {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

export function validateSalesClickWebhookSignature(payload: string, signature: string | null, secret: string) {
  if (!signature) {
    throw new SalesValidationError('Missing webhook signature.', 401);
  }

  const normalized = signature.startsWith('sha256=') ? signature.slice('sha256='.length) : signature;
  const expected = buildSalesClickWebhookSignature(payload, secret);
  const expectedBuffer = Buffer.from(expected, 'hex');
  const receivedBuffer = Buffer.from(normalized, 'hex');

  if (receivedBuffer.length !== expectedBuffer.length || !timingSafeEqual(receivedBuffer, expectedBuffer)) {
    throw new SalesValidationError('Invalid webhook signature.', 401);
  }
}

export const buildSalesDesignWebhookSignature = buildSalesClickWebhookSignature;
export const validateSalesDesignWebhookSignature = validateSalesClickWebhookSignature;

export interface SalesDesignCreativeApproval {
  id: string;
  company_id: string;
  arte_id: string;
  job_id?: string | null;
  brand_kit_id?: string | null;
  formato: string;
  status: DesignCreativeApprovedEvent['data']['status'];
  approved_at: string;
  source_event: 'criativo_aprovado';
  delivery_status: 'received';
  payload: DesignCreativeApprovedEvent;
  received_at: string;
}

export async function ingestDesignCreativeApproved(data: unknown) {
  let payload: DesignCreativeApprovedEvent;
  try {
    payload = DesignCreativeApprovedEventSchema.parse(data);
  } catch (error) {
    if (error instanceof z.ZodError) {
      const hasMissingRequired = error.issues.some(
        (issue) => issue.code === 'invalid_type' && issue.received === 'undefined'
      );
      throw new SalesValidationError(
        hasMissingRequired ? 'Required fields are missing.' : 'Payload validation failed.',
        hasMissingRequired ? 400 : 422,
        error.issues
      );
    }
    throw error;
  }

  const approval: SalesDesignCreativeApproval = {
    id: crypto.randomUUID(),
    company_id: payload.data.empresa_id,
    arte_id: payload.data.arte_id,
    job_id: payload.data.job_id ?? null,
    brand_kit_id: payload.data.brand_kit_id ?? null,
    formato: payload.data.formato,
    status: payload.data.status,
    approved_at: payload.data.approved_at,
    source_event: 'criativo_aprovado',
    delivery_status: 'received',
    payload,
    received_at: now(),
  };

  if (useFixtureStore()) {
    const existing = testDesignCreativeApprovals.find(
      (item) => item.company_id === approval.company_id && item.arte_id === approval.arte_id,
    );
    if (existing) return { created: false, approval: existing };

    testDesignCreativeApprovals.push(approval);
    return { created: true, approval };
  }

  const supabase = getServiceSupabase();
  const { data: existing, error: existingError } = await supabase
    .from('sales_design_creative_approvals')
    .select('*')
    .eq('company_id', approval.company_id)
    .eq('arte_id', approval.arte_id)
    .maybeSingle();

  if (existingError) throw new Error(existingError.message);
  if (existing) return { created: false, approval: existing };

  const { data: created, error: insertError } = await supabase
    .from('sales_design_creative_approvals')
    .insert(approval)
    .select()
    .single();

  if (insertError) throw new Error(insertError.message);

  return { created: true, approval: created };
}

export function parsePartnersQuery(url: string): PartnersQuery {
  const params = new URL(url).searchParams;
  const rawEstagio = params.getAll('estagio').flatMap((item) => item.split(',')).filter(Boolean);
  const rawTipo = params.getAll('tipo').flatMap((item) => item.split(',')).filter(Boolean);

  try {
    return PartnersQuerySchema.parse({
      busca: params.get('busca') ?? undefined,
      estagio: rawEstagio.length > 0 ? rawEstagio : undefined,
      tipo: rawTipo.length > 0 ? rawTipo : undefined,
      page: params.get('page') ?? undefined,
      page_size: params.get('page_size') ?? undefined,
      sort_by: params.get('sort_by') ?? undefined,
      sort_dir: params.get('sort_dir') ?? undefined,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      const hasMissingRequired = error.issues.some(
        (issue) => issue.code === 'invalid_type' && issue.received === 'undefined'
      );
      throw new SalesValidationError(
        hasMissingRequired ? 'Required fields are missing.' : 'Payload validation failed.',
        hasMissingRequired ? 400 : 422,
        error.issues
      );
    }
    throw error;
  }
}

export async function listPartners(context: SalesRequestContext, query: Partial<PartnersQuery> = {}) {
  if (useFixtureStore()) {
    const { companyId } = await resolveUuids(context);
    const parsed = PartnersQuerySchema.parse(query);
    const filtered = testPartners
      .filter((partner) => partner.company_id === companyId)
      .filter((partner) => !parsed.busca || partner.nome.toLowerCase().includes(parsed.busca.toLowerCase()))
      .filter((partner) => !parsed.estagio || parsed.estagio.includes(partner.estagio))
      .filter((partner) => !parsed.tipo || parsed.tipo.includes(partner.tipo));
    const direction = parsed.sort_dir === 'asc' ? 1 : -1;
    const ordered = [...filtered].sort((left, right) => String(left[parsed.sort_by] ?? '').localeCompare(String(right[parsed.sort_by] ?? '')) * direction);
    const start = (parsed.page - 1) * parsed.page_size;
    const items = ordered.slice(start, start + parsed.page_size);
    return {
      items,
      pagination: {
        page: parsed.page,
        page_size: parsed.page_size,
        total: filtered.length,
        total_pages: Math.ceil(filtered.length / parsed.page_size),
      },
    };
  }

  const supabase = getServiceSupabase();
  const { companyId } = await resolveUuids(context);
  const parsed = PartnersQuerySchema.parse(query);

  let q = supabase.from('sales_partners').select('*', { count: 'exact' }).eq('company_id', companyId);

  if (parsed.busca) {
    q = q.ilike('nome', `%${parsed.busca}%`);
  }
  if (parsed.estagio && parsed.estagio.length > 0) {
    q = q.in('estagio', parsed.estagio);
  }
  if (parsed.tipo && parsed.tipo.length > 0) {
    q = q.in('tipo', parsed.tipo);
  }

  const direction = parsed.sort_dir === 'asc';
  q = q.order(parsed.sort_by, { ascending: direction });

  const start = (parsed.page - 1) * parsed.page_size;
  q = q.range(start, start + parsed.page_size - 1);

  const { data, count, error } = await q;
  if (error) throw new Error(error.message);

  const items = data || [];
  const total = count || 0;

  return {
    items,
    pagination: {
      page: parsed.page,
      page_size: parsed.page_size,
      total,
      total_pages: Math.ceil(total / parsed.page_size),
    },
  };
}

export async function getPartner(context: SalesRequestContext, id: string) {
  if (useFixtureStore()) {
    const { companyId } = await resolveUuids(context);
    const partner = testPartners.find((item) => item.id === id && item.company_id === companyId);
    if (!partner) throw new SalesValidationError('Partner not found.', 404);
    return partner;
  }

  const supabase = getServiceSupabase();
  const { companyId } = await resolveUuids(context);

  const { data, error } = await supabase.from('sales_partners').select('*').eq('id', id).eq('company_id', companyId).single();
  if (error || !data) throw new SalesValidationError('Partner not found.', 404);
  return data;
}

export async function ingestDealClosed(context: SalesRequestContext, data: unknown) {
  if (context.moduleSource !== 'fbr-click') {
    throw new SalesValidationError('X-Module-Source must be fbr-click for deal.closed intake.', 422);
  }

  let payload: DealClosedEvent;
  try {
    payload = DealClosedEventSchema.parse(data);
  } catch (error) {
    if (error instanceof z.ZodError) {
      const hasMissingRequired = error.issues.some(
        (issue) => issue.code === 'invalid_type' && issue.received === 'undefined'
      );
      throw new SalesValidationError(
        hasMissingRequired ? 'Required fields are missing.' : 'Payload validation failed.',
        hasMissingRequired ? 400 : 422,
        error.issues
      );
    }
    throw error;
  }

  const { userId, companyId } = await resolveUuids(context);

  if (useFixtureStore()) {
    const existingFixture = testPartners.find(
      (partner) => partner.company_id === companyId && partner.nome.toLowerCase() === payload.data.empresa_nome.toLowerCase(),
    );
    if (existingFixture) return { created: false, partner: existingFixture };

    const partner = PartnerSchema.parse({
      id: crypto.randomUUID(),
      company_id: companyId,
      nome: payload.data.empresa_nome,
      tipo: 'patrocinio_direto',
      estagio: 'prospect',
      contato_nome: payload.data.contato_nome,
      contato_email: payload.data.contato_email,
      contato_telefone: payload.data.dados_cliente?.telefone,
      site: payload.data.dados_cliente?.site,
      cnpj: payload.data.dados_cliente?.cnpj,
      pais: 'Brasil',
      valor_estimado: payload.data.valor_estimado,
      sla_pagamento: 30,
      observacoes: payload.data.produto_fechado,
      owner_id: userId,
      created_by: userId,
      created_at: now(),
      updated_at: now(),
    });
    testPartners.push(partner);
    testPartnerEvents.push({
      id: crypto.randomUUID(),
      partner_id: partner.id!,
      tipo: 'transicao_estagio',
      de: undefined,
      para: 'prospect',
      actor_type: 'sistema',
      actor_id: userId,
      actor_nome: 'FBR-Click',
      descricao: `Deal fechado importado do Click para prospect: ${payload.data.produto_fechado}`,
      metadata: {
        deal_id: payload.data.deal_id,
        historico_deal: payload.data.historico_deal,
        before: null,
        after: { estagio: 'prospect', valor_estimado: payload.data.valor_estimado },
      },
      created_at: now(),
    });
    return { created: true, partner };
  }

  const supabase = getServiceSupabase();

  const { data: existing } = await supabase
    .from('sales_partners')
    .select('*')
    .eq('company_id', companyId)
    .ilike('nome', payload.data.empresa_nome)
    .limit(1);

  if (existing && existing.length > 0) {
    return { created: false, partner: existing[0] };
  }

  const partner = {
    id: crypto.randomUUID(),
    company_id: companyId,
    nome: payload.data.empresa_nome,
    tipo: 'patrocinio_direto',
    estagio: 'prospect',
    contato_nome: payload.data.contato_nome,
    contato_email: payload.data.contato_email,
    contato_telefone: payload.data.dados_cliente?.telefone,
    site: payload.data.dados_cliente?.site,
    cnpj: payload.data.dados_cliente?.cnpj,
    pais: 'Brasil',
    valor_estimado: payload.data.valor_estimado,
    sla_pagamento: 30,
    observacoes: payload.data.produto_fechado,
    owner_id: userId,
    created_by: userId,
    created_at: now(),
    updated_at: now(),
  };

  const { data: createdPartner, error: insertError } = await supabase
    .from('sales_partners')
    .insert(partner)
    .select()
    .single();

  if (insertError) throw new Error(insertError.message);

  const event = {
    id: crypto.randomUUID(),
    partner_id: createdPartner.id,
    company_id: companyId,
    tipo: 'transicao_estagio',
    de: null,
    para: 'prospect',
    actor_type: 'sistema',
    actor_id: userId,
    actor_nome: 'FBR-Click',
    descricao: `Deal fechado importado do Click para prospect: ${payload.data.produto_fechado}`,
    metadata: {
      deal_id: payload.data.deal_id,
      historico_deal: payload.data.historico_deal,
      before: null,
      after: { estagio: 'prospect', valor_estimado: payload.data.valor_estimado },
    },
    created_at: now(),
  };

  const { error: eventError } = await supabase.from('sales_partner_events').insert(event);
  if (eventError) throw new Error(eventError.message);

  return { created: true, partner: createdPartner };
}

export async function createPartner(context: SalesRequestContext, data: unknown) {
  if (typeof data !== 'object' || data === null) {
    throw new SalesValidationError('JSON object payload is required.', 400);
  }

  const { userId, companyId } = await resolveUuids(context);

  try {
    const validated = PartnerSchema.parse({
      ...data,
      company_id: companyId,
      created_by: userId,
      created_at: now(),
      updated_at: now(),
      id: crypto.randomUUID(),
    });

    if (useFixtureStore()) {
      const exists = testPartners.some((partner) => partner.company_id === companyId && partner.nome.toLowerCase() === validated.nome.toLowerCase() && partner.tipo === validated.tipo);
      if (exists) {
        throw new SalesValidationError('Partner with this name and type already exists.', 409);
      }
      testPartners.push(validated);
      testPartnerEvents.push({
        id: crypto.randomUUID(),
        partner_id: validated.id!,
        tipo: 'transicao_estagio',
        para: 'prospect',
        actor_type: 'humano',
        actor_id: userId,
        descricao: 'Parceiro criado',
        metadata: {},
        created_at: now(),
      });
      return validated;
    }

    const supabase = getServiceSupabase();
    const { data: exists } = await supabase
      .from('sales_partners')
      .select('id')
      .eq('company_id', companyId)
      .ilike('nome', validated.nome)
      .eq('tipo', validated.tipo)
      .limit(1);

    if (exists && exists.length > 0) {
      throw new SalesValidationError('Partner with this name and type already exists.', 409);
    }

    const { data: created, error: insertError } = await supabase
      .from('sales_partners')
      .insert(validated)
      .select()
      .single();

    if (insertError) throw new Error(insertError.message);

    const event = {
      id: crypto.randomUUID(),
      partner_id: created.id!,
      company_id: companyId,
      tipo: 'transicao_estagio',
      de: null,
      para: 'prospect',
      actor_type: 'humano',
      actor_id: userId,
      descricao: 'Parceiro criado',
      metadata: {},
      created_at: now(),
    };

    const { error: eventError } = await supabase.from('sales_partner_events').insert(event);
    if (eventError) throw new Error(eventError.message);

    return created;
  } catch (error) {
    if (error instanceof SalesValidationError) throw error;
    if (error instanceof z.ZodError) {
      const hasMissingRequired = error.issues.some(
        (issue) => issue.code === 'invalid_type' && issue.received === 'undefined'
      );
      throw new SalesValidationError(
        hasMissingRequired ? 'Required fields are missing.' : 'Payload validation failed.',
        hasMissingRequired ? 400 : 422,
        error.issues
      );
    }
    throw error;
  }
}

export async function updatePartner(context: SalesRequestContext, id: string, data: unknown) {
  const supabase = getServiceSupabase();
  const { companyId } = await resolveUuids(context);

  await getPartner(context, id); // validates exists and company isolation

  if (typeof data !== 'object' || data === null) {
    throw new SalesValidationError('JSON object payload is required.', 400);
  }

  try {
    const validated = PartnerSchema.partial().parse(data);
    const updatePayload = {
      ...validated,
      updated_at: now(),
    };

    const { data: updated, error: updateError } = await supabase
      .from('sales_partners')
      .update(updatePayload)
      .eq('id', id)
      .eq('company_id', companyId)
      .select()
      .single();

    if (updateError) throw new Error(updateError.message);
    return updated;
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new SalesValidationError('Payload validation failed.', 422, error.issues);
    }
    throw error;
  }
}

export async function transitionPartnerStage(
  context: SalesRequestContext,
  partnerId: string,
  body: TransitionStageBody
) {
  const { userId, companyId } = await resolveUuids(context);

  const partner = await getPartner(context, partnerId) as Partner;
  const { parsed, targetStage } = validatePartnerStageTransition(partner, body);

  const beforeSnapshot = clone(partner);
  const previousStage = partner.estagio;

  if (useFixtureStore()) {
    const partnerIndex = testPartners.findIndex((item) => item.id === partnerId && item.company_id === companyId);
    if (partnerIndex < 0) throw new SalesValidationError('Partner not found.', 404);

    const updated = {
      ...partner,
      estagio: targetStage,
      updated_at: now(),
    };
    testPartners[partnerIndex] = PartnerSchema.parse(updated);
    testPartnerEvents.push({
      id: crypto.randomUUID(),
      partner_id: partnerId,
      tipo: 'transicao_estagio',
      de: previousStage,
      para: targetStage,
      actor_type: 'humano',
      actor_id: userId,
      descricao: parsed.descricao || `Transicao de ${previousStage} para ${targetStage}`,
      metadata: {
        ...parsed.metadata,
        before: beforeSnapshot,
        after: clone(testPartners[partnerIndex]),
      },
      created_at: now(),
    });
    return testPartners[partnerIndex];
  }

  const supabase = getServiceSupabase();

  const { data: updated, error: updateError } = await supabase
    .from('sales_partners')
    .update({
      estagio: targetStage,
      updated_at: now(),
    })
    .eq('id', partnerId)
    .eq('company_id', companyId)
    .select()
    .single();

  if (updateError) throw new Error(updateError.message);

  const event = {
    id: crypto.randomUUID(),
    partner_id: partnerId,
    company_id: companyId,
    tipo: 'transicao_estagio',
    de: previousStage,
    para: targetStage,
    actor_type: 'humano',
    actor_id: userId,
    descricao: parsed.descricao || `Transicao de ${previousStage} para ${targetStage}`,
    metadata: {
      ...parsed.metadata,
      before: beforeSnapshot,
      after: clone(updated),
    },
    created_at: now(),
  };

  const { error: eventError } = await supabase.from('sales_partner_events').insert(event);
  if (eventError) throw new Error(eventError.message);

  return updated;
}

export async function listPartnerEvents(context: SalesRequestContext, partnerId: string) {
  if (useFixtureStore()) {
    await getPartner(context, partnerId);
    return testPartnerEvents
      .filter((event) => event.partner_id === partnerId)
      .sort((left, right) => String(right.created_at ?? '').localeCompare(String(left.created_at ?? '')));
  }

  const supabase = getServiceSupabase();
  await getPartner(context, partnerId); // verifies partner exists in company context

  const { data, error } = await supabase
    .from('sales_partner_events')
    .select('*')
    .eq('partner_id', partnerId)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);

  return (data || []).map((e) => ({
    id: e.id,
    partner_id: e.partner_id,
    tipo: e.tipo,
    de: e.de,
    para: e.para,
    actor_type: e.actor_type,
    actor_id: e.actor_id,
    actor_nome: e.actor_nome,
    descricao: e.descricao,
    metadata: e.metadata,
    created_at: e.created_at,
  }));
}

export function calculateCpmDinamico(cpmBase: number, ocupacao: number, demanda: string = 'normal'): number {
  let multOcupacao: number;
  if (ocupacao < 30) {
    multOcupacao = 0.8;
  } else if (ocupacao < 60) {
    multOcupacao = 1.0;
  } else if (ocupacao < 80) {
    multOcupacao = 1.2;
  } else {
    multOcupacao = 1.5;
  }

  const multDemanda: Record<string, number> = {
    baixa: 0.9,
    normal: 1.0,
    alta: 1.15,
  };

  return Math.round(cpmBase * multOcupacao * (multDemanda[demanda] || 1.0) * 100) / 100;
}

export async function listEspacos(context: SalesRequestContext, includeInactive: boolean = false) {
  const supabase = getServiceSupabase();
  const { companyId } = await resolveUuids(context);

  let q = supabase.from('sales_espacos').select('*').eq('company_id', companyId);
  if (!includeInactive) {
    q = q.eq('ativo', true);
  }

  const { data, error } = await q;
  if (error) throw new Error(error.message);

  return (data || []).map((e) => ({
    ...e,
    cpm_dinamico: calculateCpmDinamico(Number(e.cpm_base), e.ocupacao, e.demanda),
  }));
}

export async function getEspaco(context: SalesRequestContext, id: string) {
  const supabase = getServiceSupabase();
  const { companyId } = await resolveUuids(context);

  const { data, error } = await supabase
    .from('sales_espacos')
    .select('*')
    .eq('id', id)
    .eq('company_id', companyId)
    .single();

  if (error || !data) throw new SalesValidationError('Espaço not found.', 404);

  return {
    ...data,
    cpm_dinamico: calculateCpmDinamico(Number(data.cpm_base), data.ocupacao, data.demanda),
  };
}

export async function createEspaco(context: SalesRequestContext, data: unknown) {
  if (typeof data !== 'object' || data === null) {
    throw new SalesValidationError('JSON object payload is required.', 400);
  }

  const supabase = getServiceSupabase();
  const { companyId } = await resolveUuids(context);

  try {
    const validated = EspacoPublicitarioSchema.parse({
      ...data,
      company_id: companyId,
      created_at: now(),
      updated_at: now(),
      id: crypto.randomUUID(),
    });

    const { data: created, error } = await supabase
      .from('sales_espacos')
      .insert(validated)
      .select()
      .single();

    if (error) throw new Error(error.message);

    return {
      ...created,
      cpm_dinamico: calculateCpmDinamico(Number(created.cpm_base), created.ocupacao, created.demanda),
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new SalesValidationError('Payload validation failed.', 422, error.issues);
    }
    throw error;
  }
}

export async function updateEspaco(context: SalesRequestContext, id: string, data: unknown) {
  const supabase = getServiceSupabase();
  const { companyId } = await resolveUuids(context);

  await getEspaco(context, id); // validates exists and company context

  if (typeof data !== 'object' || data === null) {
    throw new SalesValidationError('JSON object payload is required.', 400);
  }

  try {
    const validated = EspacoPublicitarioSchema.partial().parse(data);
    const updatePayload = {
      ...validated,
      updated_at: now(),
    };

    const { data: updated, error } = await supabase
      .from('sales_espacos')
      .update(updatePayload)
      .eq('id', id)
      .eq('company_id', companyId)
      .select()
      .single();

    if (error) throw new Error(error.message);

    return {
      ...updated,
      cpm_dinamico: calculateCpmDinamico(Number(updated.cpm_base), updated.ocupacao, updated.demanda),
    };
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new SalesValidationError('Payload validation failed.', 422, error.issues);
    }
    throw error;
  }
}

export async function getEspacoPerformance(context: SalesRequestContext, id: string) {
  const supabase = getServiceSupabase();
  const { companyId } = await resolveUuids(context);

  const espaco = await getEspaco(context, id);

  const nowDate = new Date();
  const date30 = new Date(nowDate.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
  const date60 = new Date(nowDate.getTime() - 60 * 24 * 60 * 60 * 1000).toISOString();

  const { data: receitas30 } = await supabase
    .from('sales_receitas')
    .select('valor_recebido')
    .eq('company_id', companyId)
    .gte('created_at', date30);

  const { data: receitas60 } = await supabase
    .from('sales_receitas')
    .select('valor_recebido')
    .eq('company_id', companyId)
    .gte('created_at', date60);

  const revenue30 = receitas30?.reduce((sum, r) => sum + (Number(r.valor_recebido) || 0), 0) || 0;
  const revenue60 = receitas60?.reduce((sum, r) => sum + (Number(r.valor_recebido) || 0), 0) || 0;

  return {
    espaco_id: id,
    cpm_medio: Number(espaco.cpm_base),
    fill_rate: espaco.ocupacao / 100,
    revenue_30_dias: revenue30,
    revenue_60_dias: revenue60,
    revenue_90_dias: revenue60,
  };
}

export async function listReceitas(context: SalesRequestContext, filters?: { status?: string; parceiro_id?: string; periodo?: string }) {
  if (useFixtureStore()) {
    const { companyId } = await resolveUuids(context);
    return testReceitas
      .filter((receita) => receita.company_id === companyId)
      .filter((receita) => !filters?.status || receita.status === filters.status)
      .filter((receita) => !filters?.parceiro_id || receita.parceiro_id === filters.parceiro_id)
      .filter((receita) => !filters?.periodo || receita.periodo_ref === filters.periodo)
      .sort((left, right) => String(right.created_at ?? '').localeCompare(String(left.created_at ?? '')));
  }

  const supabase = getServiceSupabase();
  const { companyId } = await resolveUuids(context);

  let q = supabase.from('sales_receitas').select('*').eq('company_id', companyId);

  if (filters?.status) {
    q = q.eq('status', filters.status);
  }
  if (filters?.parceiro_id) {
    q = q.eq('parceiro_id', filters.parceiro_id);
  }
  if (filters?.periodo) {
    q = q.eq('periodo_ref', filters.periodo);
  }

  const { data, error } = await q.order('created_at', { ascending: false });
  if (error) throw new Error(error.message);

  return data || [];
}

export async function createReceita(context: SalesRequestContext, data: unknown) {
  if (typeof data !== 'object' || data === null) {
    throw new SalesValidationError('JSON object payload is required.', 400);
  }

  const { companyId } = await resolveUuids(context);

  try {
    const validated = ReceitaSchema.parse({
      ...data,
      company_id: companyId,
      created_at: now(),
      updated_at: now(),
      id: crypto.randomUUID(),
    });

    if (useFixtureStore()) {
      await getPartner(context, validated.parceiro_id);
      testReceitas.push(validated);
      return validated;
    }

    const supabase = getServiceSupabase();
    const { data: created, error } = await supabase
      .from('sales_receitas')
      .insert(validated)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return created;
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new SalesValidationError('Payload validation failed.', 422, error.issues);
    }
    throw error;
  }
}

export async function buildPaymentReceivedForward(context: SalesRequestContext, receitaId: string): Promise<PaymentReceivedForward> {
  if (useFixtureStore()) {
    const { companyId } = await resolveUuids(context);
    const receita = testReceitas.find((item) => item.id === receitaId && item.company_id === companyId);
    if (!receita) throw new SalesValidationError('Receita not found.', 404);
    const partner = testPartners.find((item) => item.id === receita.parceiro_id && item.company_id === companyId);
    if (!partner) throw new SalesValidationError('Partner not found for receita.', 404);

    return {
      event: 'payment.received',
      data: {
        parceiro_id: partner.id!,
        parceiro_nome: partner.nome,
        empresa_id: companyId,
        valor: Number(receita.valor_recebido ?? receita.valor_esperado),
        moeda: 'BRL',
        periodo_ref: receita.periodo_ref,
        data_recebimento: receita.data_recebimento ?? now(),
        tipo_parceria: partner.ad_network ?? partner.tipo,
        notas: receita.observacoes ?? undefined,
      },
    };
  }

  const supabase = getServiceSupabase();
  const { companyId } = await resolveUuids(context);

  const { data: receita, error: rError } = await supabase
    .from('sales_receitas')
    .select('*')
    .eq('id', receitaId)
    .eq('company_id', companyId)
    .single();

  if (rError || !receita) {
    throw new SalesValidationError('Receita not found.', 404);
  }

  const { data: partner, error: pError } = await supabase
    .from('sales_partners')
    .select('*')
    .eq('id', receita.parceiro_id)
    .eq('company_id', companyId)
    .single();

  if (pError || !partner) {
    throw new SalesValidationError('Partner not found for receita.', 404);
  }

  return {
    event: 'payment.received',
    data: {
      parceiro_id: partner.id!,
      parceiro_nome: partner.nome,
      empresa_id: companyId,
      valor: Number(receita.valor_recebido ?? receita.valor_esperado),
      moeda: 'BRL',
      periodo_ref: receita.periodo_ref,
      data_recebimento: receita.data_recebimento ?? now(),
      tipo_parceria: partner.ad_network ?? partner.tipo,
      notas: receita.observacoes ?? undefined,
    },
  };
}

export type FinanceForwardResult =
  | { status: 'sent'; statusCode: number; response: unknown; attempt: SalesFinanceDeliveryAttempt }
  | { status: 'skipped'; reason: 'SALES_FINANCE_INTAKE_URL_NOT_CONFIGURED'; attempt: SalesFinanceDeliveryAttempt }
  | { status: 'failed'; statusCode?: number; message: string; attempt: SalesFinanceDeliveryAttempt };

export interface SalesFinanceDeliveryAttempt {
  id: string;
  company_id: string;
  receita_id?: string | null;
  event_name: 'payment.received';
  event_payload: PaymentReceivedForward;
  status: 'sent' | 'failed' | 'skipped';
  endpoint?: string | null;
  status_code?: number | null;
  response_payload?: unknown;
  error_message?: string | null;
  retry_count: number;
  next_attempt_at?: string | null;
  created_at: string;
}

export function resolveFinanceIntakeEndpoint(
  explicitEndpoint = process.env.SALES_FINANCE_INTAKE_URL,
): string | null {
  if (explicitEndpoint && explicitEndpoint.trim().length > 0) {
    return explicitEndpoint;
  }

  return null;
}

export async function emitPaymentReceivedEvent(
  event: PaymentReceivedForward,
  context: SalesRequestContext,
  endpoint = resolveFinanceIntakeEndpoint(),
  receitaId?: string,
): Promise<FinanceForwardResult> {
  if (!endpoint) {
    const attempt = await recordSalesFinanceDeliveryAttempt(context, event, {
      receitaId,
      status: 'skipped',
      endpoint: null,
      errorMessage: 'SALES_FINANCE_INTAKE_URL_NOT_CONFIGURED',
    });
    return { status: 'skipped', reason: 'SALES_FINANCE_INTAKE_URL_NOT_CONFIGURED', attempt };
  }

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-user-id': context.userId,
        'x-company-id': context.companyId,
        'x-module-source': 'fbr-sales',
      },
      body: JSON.stringify(event),
    });

    const text = await response.text();
    const parsed = text ? JSON.parse(text) : null;

    if (!response.ok) {
      const attempt = await recordSalesFinanceDeliveryAttempt(context, event, {
        receitaId,
        status: 'failed',
        endpoint,
        statusCode: response.status,
        errorMessage: text,
      });
      return { status: 'failed', statusCode: response.status, message: text, attempt };
    }

    const attempt = await recordSalesFinanceDeliveryAttempt(context, event, {
      receitaId,
      status: 'sent',
      endpoint,
      statusCode: response.status,
      responsePayload: parsed,
    });
    return { status: 'sent', statusCode: response.status, response: parsed, attempt };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown Finance bridge error';
    const attempt = await recordSalesFinanceDeliveryAttempt(context, event, {
      receitaId,
      status: 'failed',
      endpoint,
      errorMessage: message,
    });
    return { status: 'failed', message, attempt };
  }
}

async function recordSalesFinanceDeliveryAttempt(
  context: SalesRequestContext,
  event: PaymentReceivedForward,
  input: {
    receitaId?: string | undefined;
    status: SalesFinanceDeliveryAttempt['status'];
    endpoint?: string | null;
    statusCode?: number;
    responsePayload?: unknown;
    errorMessage?: string | null;
  },
): Promise<SalesFinanceDeliveryAttempt> {
  const createdAt = now();
  const attempt: SalesFinanceDeliveryAttempt = {
    id: crypto.randomUUID(),
    company_id: context.companyId,
    receita_id: input.receitaId ?? null,
    event_name: event.event,
    event_payload: event,
    status: input.status,
    endpoint: input.endpoint ?? null,
    status_code: input.statusCode ?? null,
    response_payload: input.responsePayload ?? null,
    error_message: input.errorMessage ?? null,
    retry_count: 0,
    next_attempt_at: input.status === 'failed' ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null,
    created_at: createdAt,
  };

  if (useFixtureStore()) {
    testFinanceDeliveryAttempts.push(attempt);
    return clone(attempt);
  }

  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from('sales_finance_delivery_attempts')
    .insert({
      id: attempt.id,
      company_id: attempt.company_id,
      receita_id: attempt.receita_id,
      event_name: attempt.event_name,
      event_payload: attempt.event_payload,
      status: attempt.status,
      endpoint: attempt.endpoint,
      status_code: attempt.status_code,
      response_payload: attempt.response_payload,
      error_message: attempt.error_message,
      retry_count: attempt.retry_count,
      next_attempt_at: attempt.next_attempt_at,
      created_at: attempt.created_at,
    })
    .select('*')
    .single();

  if (error) throw new Error(error.message);
  return data as SalesFinanceDeliveryAttempt;
}

export async function runReconciliation(context: SalesRequestContext): Promise<ReconciliationResult> {
  const TOLERANCE_PERCENTAGE = 5;
  const TOLERANCE_ABSOLUTE = 50;
  const PAYMENT_WINDOW_DAYS = 5;

  const supabase = getServiceSupabase();
  const { companyId, userId } = await resolveUuids(context);

  let processadas = 0;
  let reconciliadas = 0;
  let anomaliasEncontradas = 0;

  const { data: pendentes, error } = await supabase
    .from('sales_receitas')
    .select('*')
    .eq('company_id', companyId)
    .eq('status', 'pendente');

  if (error) throw new Error(error.message);

  for (const receita of (pendentes || [])) {
    processadas++;

    const { data: partner } = await supabase
      .from('sales_partners')
      .select('id, nome')
      .eq('id', receita.parceiro_id)
      .single();

    if (!partner) {
      const anomaly = {
        id: crypto.randomUUID(),
        company_id: companyId,
        receita_id: receita.id,
        parceiro_id: receita.parceiro_id,
        tipo: 'ausencia_dados',
        descricao: 'Parceiro não encontrado para receita',
        severidade: 'media',
        score: 1,
        status: 'pendente_revisao',
        created_at: now(),
      };

      await upsertRecurringSalesAnomaly(supabase, anomaly, userId, false);
      anomaliasEncontradas++;
      continue;
    }

    if (receita.valor_recebido !== undefined && receita.valor_recebido !== null) {
      const valorRecebido = Number(receita.valor_recebido);
      const valorEsperado = Number(receita.valor_esperado);
      const divergencia = valorRecebido - valorEsperado;
      const divergenciaPercentual = Math.abs((divergencia / valorEsperado) * 100);

      if (divergenciaPercentual > TOLERANCE_PERCENTAGE || Math.abs(divergencia) > TOLERANCE_ABSOLUTE) {
        const divPercentual = Number((divergenciaPercentual * -1).toFixed(1));

        await supabase
          .from('sales_receitas')
          .update({
            status: 'anomalia',
            divergencia_percentual: divPercentual,
            updated_at: now(),
          })
          .eq('id', receita.id);

        const score = calculateAnomalyScore(divergenciaPercentual, false, false, 0);
        const severidade = calculateAnomalySeverity(score);

        const anomaly = {
          id: crypto.randomUUID(),
          company_id: companyId,
          receita_id: receita.id,
          parceiro_id: receita.parceiro_id,
          tipo: 'valor_divergente',
          descricao: `Recebido R$ ${valorRecebido.toFixed(2)} vs esperado R$ ${valorEsperado.toFixed(2)} (${divPercentual.toFixed(1)}%)`,
          severidade,
          score,
          metadata: {
            valor_esperado: valorEsperado,
            valor_recebido: valorRecebido,
            divergencia_percentual: divPercentual,
          },
          status: 'pendente_revisao',
          created_at: now(),
        };

        await upsertRecurringSalesAnomaly(supabase, anomaly, userId);
        anomaliasEncontradas++;
      } else {
        await supabase
          .from('sales_receitas')
          .update({
            status: 'reconciliado',
            updated_at: now(),
          })
          .eq('id', receita.id);
        reconciliadas++;
      }
    } else {
      const dataEsperada = new Date(receita.data_esperada || now());
      const dataAtual = new Date();
      const diffDias = (dataAtual.getTime() - dataEsperada.getTime()) / (1000 * 60 * 60 * 24);

      if (diffDias > PAYMENT_WINDOW_DAYS) {
        await supabase
          .from('sales_receitas')
          .update({
            status: 'anomalia',
            updated_at: now(),
          })
          .eq('id', receita.id);

        const anomaly = {
          id: crypto.randomUUID(),
          company_id: companyId,
          receita_id: receita.id,
          parceiro_id: receita.parceiro_id,
          tipo: 'atraso_pagamento',
          descricao: `Pagamento atrasado ${Math.floor(diffDias)} dias`,
          severidade: 'alta',
          score: 2,
          metadata: {
            dias_atrasado: Math.floor(diffDias),
            data_esperada: receita.data_esperada,
          },
          status: 'pendente_revisao',
          created_at: now(),
        };

        await upsertRecurringSalesAnomaly(supabase, anomaly, userId);
        anomaliasEncontradas++;
      }
    }
  }

  return {
    processadas,
    reconciliadas,
    anomalias_encontradas: anomaliasEncontradas,
  };
}

async function upsertRecurringSalesAnomaly(
  supabase: ReturnType<typeof getServiceSupabase>,
  anomaly: Record<string, unknown>,
  userId: string,
  recordPartnerEvent = true,
): Promise<void> {
  const { data: existing, error: existingError } = await supabase
    .from('sales_anomalies')
    .select('id, metadata, score, severidade')
    .eq('company_id', anomaly.company_id)
    .eq('receita_id', anomaly.receita_id)
    .eq('parceiro_id', anomaly.parceiro_id)
    .eq('tipo', anomaly.tipo)
    .eq('status', 'pendente_revisao')
    .maybeSingle();

  if (existingError) throw new Error(existingError.message);

  if (existing) {
    const currentMetadata = typeof existing.metadata === 'object' && existing.metadata !== null
      ? existing.metadata as Record<string, unknown>
      : {};
    const occurrenceCount = Number(currentMetadata.ocorrencias ?? 1);
    const { error: updateError } = await supabase
      .from('sales_anomalies')
      .update({
        descricao: anomaly.descricao,
        severidade: compareAnomalySeverity(String(existing.severidade), String(anomaly.severidade)),
        score: Math.max(Number(existing.score ?? 0), Number(anomaly.score ?? 0)),
        metadata: {
          ...currentMetadata,
          ...(typeof anomaly.metadata === 'object' && anomaly.metadata !== null ? anomaly.metadata as Record<string, unknown> : {}),
          ocorrencias: occurrenceCount + 1,
          ultima_ocorrencia_em: now(),
        },
      })
      .eq('id', existing.id);

    if (updateError) throw new Error(updateError.message);
    return;
  }

  const { error: insertError } = await supabase.from('sales_anomalies').insert({
    ...anomaly,
    metadata: {
      ...(typeof anomaly.metadata === 'object' && anomaly.metadata !== null ? anomaly.metadata as Record<string, unknown> : {}),
      ocorrencias: 1,
      primeira_ocorrencia_em: anomaly.created_at,
      ultima_ocorrencia_em: anomaly.created_at,
    },
  });
  if (insertError) throw new Error(insertError.message);

  if (recordPartnerEvent && typeof anomaly.parceiro_id === 'string') {
    const { error: eventError } = await supabase.from('sales_partner_events').insert({
      id: crypto.randomUUID(),
      partner_id: anomaly.parceiro_id,
      company_id: anomaly.company_id,
      tipo: 'anomalia_detectada',
      actor_type: 'sistema',
      actor_id: userId,
      descricao: String(anomaly.descricao),
      metadata: {
        anomaly_id: anomaly.id,
        receita_id: anomaly.receita_id ?? null,
        tipo: anomaly.tipo,
        severidade: anomaly.severidade,
      },
      created_at: now(),
    });
    if (eventError) throw new Error(eventError.message);
  }
}

function compareAnomalySeverity(current: string, next: string): string {
  const rank: Record<string, number> = { baixa: 1, media: 2, alta: 3, critica: 4 };
  return (rank[next] ?? 0) > (rank[current] ?? 0) ? next : current;
}

function calculateAnomalyScore(
  divergenciaPercentual: number,
  isDuplicata: boolean,
  isMissingData: boolean,
  historicalAnomalyCount: number
): number {
  let score = 0;
  if (divergenciaPercentual > 5) score += 1;
  if (divergenciaPercentual > 10) score += 1;
  if (divergenciaPercentual > 20) score += 2;
  if (isDuplicata) score += 3;
  if (isMissingData) score += 1;
  if (historicalAnomalyCount > 3) score += 2;
  return score;
}

function calculateAnomalySeverity(score: number): AnomalySeverity {
  if (score >= 5) return 'critica';
  if (score >= 3) return 'alta';
  if (score >= 1) return 'media';
  return 'baixa';
}

export async function listAnomalies(context: SalesRequestContext, filters?: { tipo?: string; severidade?: string; status?: string }) {
  const supabase = getServiceSupabase();
  const { companyId } = await resolveUuids(context);

  let q = supabase.from('sales_anomalies').select('*').eq('company_id', companyId);

  if (filters?.tipo) {
    q = q.eq('tipo', filters.tipo);
  }
  if (filters?.severidade) {
    q = q.eq('severidade', filters.severidade);
  }
  if (filters?.status) {
    q = q.eq('status', filters.status);
  }

  const { data, error } = await q.order('created_at', { ascending: false });
  if (error) throw new Error(error.message);

  return data || [];
}

export async function reviewAnomaly(context: SalesRequestContext, anomalyId: string, body: AnomalyReviewBody) {
  const supabase = getServiceSupabase();
  const { userId, companyId } = await resolveUuids(context);

  const { data: anomaly, error: findError } = await supabase
    .from('sales_anomalies')
    .select('*')
    .eq('id', anomalyId)
    .eq('company_id', companyId)
    .single();

  if (findError || !anomaly) throw new SalesValidationError('Anomaly not found.', 404);

  if (anomaly.status !== 'pendente_revisao') {
    throw new SalesValidationError('Anomaly already reviewed.', 409);
  }

  const parsed = AnomalyReviewBodySchema.parse(body);
  let targetStatus = 'pendente_revisao';
  if (parsed.acao === 'aprovar') {
    targetStatus = 'aprovada';
  } else if (parsed.acao === 'rejeitar') {
    targetStatus = 'rejeitada';
  }

  const { data: updatedAnomaly, error: updateError } = await supabase
    .from('sales_anomalies')
    .update({
      status: targetStatus,
      revisao_observacao: parsed.observacao,
      revisado_por: userId,
      revisado_em: now(),
    })
    .eq('id', anomalyId)
    .eq('company_id', companyId)
    .select()
    .single();

  if (updateError) throw new Error(updateError.message);

  const { data: partner } = await supabase
    .from('sales_partners')
    .select('id')
    .eq('id', anomaly.parceiro_id)
    .single();

  if (partner) {
    const event = {
      id: crypto.randomUUID(),
      partner_id: partner.id,
      company_id: companyId,
      tipo: 'anomalia_detectada',
      actor_type: 'humano',
      actor_id: userId,
      descricao: `Anomalia ${anomaly.tipo} revisada: ${parsed.acao}`,
      metadata: { anomaly_id: anomalyId, observacao: parsed.observacao },
      created_at: now(),
    };
    await supabase.from('sales_partner_events').insert(event);
  }

  return updatedAnomaly;
}

export async function listMediaKits(context: SalesRequestContext) {
  const supabase = getServiceSupabase();
  const { companyId } = await resolveUuids(context);

  const { data, error } = await supabase
    .from('sales_media_kits')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });

  if (error) throw new Error(error.message);
  return data || [];
}

export async function getMediaKit(context: SalesRequestContext, id: string) {
  const supabase = getServiceSupabase();
  const { companyId } = await resolveUuids(context);

  const { data, error } = await supabase
    .from('sales_media_kits')
    .select('*')
    .eq('id', id)
    .eq('company_id', companyId)
    .single();

  if (error || !data) throw new SalesValidationError('Media Kit not found.', 404);
  return data;
}

export async function createMediaKit(context: SalesRequestContext, body: unknown) {
  const parsed = MediaKitCreateBodySchema.parse(body);

  const periodoInicio = new Date(parsed.periodo_inicio);
  const periodoFim = new Date(parsed.periodo_fim);
  const diffDias = (periodoFim.getTime() - periodoInicio.getTime()) / (1000 * 60 * 60 * 24);

  if (diffDias < 30) {
    throw new SalesValidationError('Período mínimo de 30 dias necessário para gerar media kit.', 400);
  }

  const supabase = getServiceSupabase();
  const { companyId } = await resolveUuids(context);

  const { data: existing } = await supabase
    .from('sales_media_kits')
    .select('*')
    .eq('company_id', companyId)
    .eq('produto_id', parsed.produto_id)
    .eq('periodo_inicio', parsed.periodo_inicio)
    .eq('periodo_fim', parsed.periodo_fim)
    .eq('status', 'concluido')
    .limit(1);

  if (existing && existing.length > 0) {
    return existing[0];
  }

  const mediaKitId = crypto.randomUUID();
  const storagePath = buildSalesMediaKitStoragePath(companyId, mediaKitId);
  const createdAt = now();
  const mediaKitJob = {
    id: mediaKitId,
    company_id: companyId,
    produto_id: parsed.produto_id,
    produto_nome: `Produto ${parsed.produto_id}`,
    periodo_inicio: parsed.periodo_inicio,
    periodo_fim: parsed.periodo_fim,
    formatos: parsed.formatos ?? [],
    status: 'gerando',
    storage_path: storagePath,
    download_url: null,
    share_url: null,
    share_expira_em: null,
    erro: null,
    created_at: createdAt,
    updated_at: createdAt,
  };

  const { data: createdJob, error: jobError } = await supabase
    .from('sales_media_kits')
    .insert(mediaKitJob)
    .select()
    .single();

  if (jobError) throw new Error(jobError.message);

  try {
    const content = await loadSalesMediaKitContent(supabase, companyId, parsed.produto_id);
    const pdf = await buildSalesMediaKitPdfBuffer({
      kitId: mediaKitId,
      produtoId: parsed.produto_id,
      periodoInicio: parsed.periodo_inicio,
      periodoFim: parsed.periodo_fim,
      formatos: parsed.formatos ?? [],
      inventario: content.inventario,
      rateCards: content.rateCards,
    });

    const { error: uploadError } = await supabase.storage
      .from(SALES_MEDIA_KITS_BUCKET)
      .upload(storagePath, pdf, {
        contentType: 'application/pdf',
        upsert: true,
      });
    if (uploadError) throw new Error(uploadError.message);

    const { data: downloadData, error: downloadError } = await supabase.storage
      .from(SALES_MEDIA_KITS_BUCKET)
      .createSignedUrl(storagePath, SALES_MEDIA_KIT_DOWNLOAD_TTL_SECONDS);
    if (downloadError) throw new Error(downloadError.message);

    const { data: shareData, error: shareError } = await supabase.storage
      .from(SALES_MEDIA_KITS_BUCKET)
      .createSignedUrl(storagePath, SALES_MEDIA_KIT_SHARE_TTL_SECONDS);
    if (shareError) throw new Error(shareError.message);

    const { data: completed, error: completeError } = await supabase
      .from('sales_media_kits')
      .update({
        status: 'concluido',
        download_url: downloadData.signedUrl,
        share_url: shareData.signedUrl,
        share_expira_em: new Date(Date.now() + SALES_MEDIA_KIT_SHARE_TTL_SECONDS * 1000).toISOString(),
        file_size_bytes: pdf.byteLength,
        erro: null,
        updated_at: now(),
      })
      .eq('id', mediaKitId)
      .eq('company_id', companyId)
      .select()
      .single();

    if (completeError) throw new Error(completeError.message);
    return completed;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown media kit generation error.';
    await supabase
      .from('sales_media_kits')
      .update({
        status: 'erro',
        erro: message,
        updated_at: now(),
      })
      .eq('id', mediaKitId)
      .eq('company_id', companyId);

    if (createdJob) {
      return {
        ...createdJob,
        status: 'erro',
        erro: message,
        updated_at: now(),
      };
    }
    throw error;
  }
}

export function buildSalesMediaKitStoragePath(companyId: string, mediaKitId: string): string {
  return `${companyId}/${mediaKitId}.pdf`;
}

export interface SalesMediaKitPdfInput {
  kitId: string;
  produtoId: string;
  periodoInicio: string;
  periodoFim: string;
  formatos?: string[];
  inventario?: EspacoPublicitario[];
  rateCards?: RateCard[];
}

export function buildSalesMediaKitSections(input: SalesMediaKitPdfInput) {
  const inventario = input.inventario ?? [];
  const rateCards = input.rateCards ?? [];
  const ocupacaoMedia = inventario.length === 0
    ? 0
    : Math.round((inventario.reduce((sum, item) => sum + Number(item.ocupacao ?? 0), 0) / inventario.length) * 10) / 10;
  const cpmMedio = rateCards.length === 0
    ? 0
    : Math.round((rateCards.reduce((sum, item) => sum + Number(item.cpm ?? 0), 0) / rateCards.length) * 100) / 100;

  return [
    {
      title: 'Resumo comercial',
      lines: [
        `Kit: ${input.kitId}`,
        `Produto: ${input.produtoId}`,
        `Periodo: ${input.periodoInicio} a ${input.periodoFim}`,
        `Formatos solicitados: ${input.formatos?.length ? input.formatos.join(', ') : 'padrao'}`,
      ],
    },
    {
      title: 'Inventario publicitario',
      lines: inventario.length > 0
        ? inventario.slice(0, 12).map((item) => [
          item.nome,
          item.tipo,
          item.posicao ?? 'sem posicao',
          item.dimensao_largura && item.dimensao_altura ? `${item.dimensao_largura}x${item.dimensao_altura}` : 'dimensao nao informada',
          `CPM base R$ ${Number(item.cpm_base ?? 0).toFixed(2)}`,
          `ocupacao ${Number(item.ocupacao ?? 0).toFixed(1)}%`,
          `demanda ${item.demanda}`,
        ].join(' | '))
        : ['Nenhum espaco ativo persistido para o produto no periodo solicitado.'],
    },
    {
      title: 'Rate cards ativos',
      lines: rateCards.length > 0
        ? rateCards.slice(0, 12).map((item) => [
          item.nome,
          item.modelo.toUpperCase(),
          `R$ ${Number(item.cpm).toFixed(2)}`,
          item.validade_inicio && item.validade_fim ? `${item.validade_inicio} a ${item.validade_fim}` : 'validade aberta',
        ].join(' | '))
        : ['Nenhum rate card ativo persistido para os espacos do produto.'],
    },
    {
      title: 'Indicadores para proposta',
      lines: [
        `Espacos ativos: ${inventario.length}`,
        `Ocupacao media: ${ocupacaoMedia.toFixed(1)}%`,
        `CPM medio ativo: R$ ${cpmMedio.toFixed(2)}`,
      ],
    },
  ];
}

export async function buildSalesMediaKitPdfBuffer(input: {
  kitId: string;
  produtoId: string;
  periodoInicio: string;
  periodoFim: string;
  formatos?: string[];
  inventario?: EspacoPublicitario[];
  rateCards?: RateCard[];
}): Promise<Buffer> {
  const pdf = await PDFDocument.create();
  let page = pdf.addPage([612, 792]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const sections = buildSalesMediaKitSections(input);
  let y = 680;

  page.drawText('FBR-Sales Media Kit', {
    x: 72,
    y: 720,
    size: 18,
    font: bold,
    color: rgb(0.08, 0.1, 0.14),
  });

  for (const section of sections) {
    if (y < 110) {
      page = pdf.addPage([612, 792]);
      y = 720;
    }
    page.drawText(section.title, {
      x: 72,
      y,
      size: 13,
      font: bold,
      color: rgb(0.08, 0.1, 0.14),
    });
    y -= 20;

    for (const line of section.lines.flatMap((item) => wrapSalesMediaKitLine(item))) {
      if (y < 72) {
        page = pdf.addPage([612, 792]);
        y = 720;
      }
      page.drawText(line, {
        x: 72,
        y,
        size: 10,
        font: regular,
        color: rgb(0.08, 0.1, 0.14),
      });
      y -= 15;
    }
    y -= 10;
  }

  return Buffer.from(await pdf.save());
}

function wrapSalesMediaKitLine(text: string, maxLength = 92): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > maxLength && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }

  if (current) lines.push(current);
  return lines.length > 0 ? lines : ['-'];
}

async function loadSalesMediaKitContent(
  supabase: ReturnType<typeof getServiceSupabase>,
  companyId: string,
  produtoId: string,
): Promise<{ inventario: EspacoPublicitario[]; rateCards: RateCard[] }> {
  const { data: inventario, error: inventarioError } = await supabase
    .from('sales_espacos')
    .select('*')
    .eq('company_id', companyId)
    .eq('produto_id', produtoId)
    .eq('ativo', true);
  if (inventarioError) throw new Error(inventarioError.message);

  const espacoIds = new Set((inventario ?? []).map((item) => String(item.id)));
  const { data: rateCards, error: rateCardsError } = await supabase
    .from('sales_rate_cards')
    .select('*')
    .eq('company_id', companyId)
    .eq('ativo', true);
  if (rateCardsError) throw new Error(rateCardsError.message);

  return {
    inventario: (inventario ?? []) as EspacoPublicitario[],
    rateCards: ((rateCards ?? []) as RateCard[]).filter((item) => espacoIds.has(String(item.espaco_id))),
  };
}

function asRows(data: unknown): Array<Record<string, unknown>> {
  return Array.isArray(data) ? data as Array<Record<string, unknown>> : [];
}

function rowDate(row: Record<string, unknown>): string | null {
  const value = row.created_at ?? row.updated_at ?? row.received_at;
  return typeof value === 'string' ? value : null;
}

function salesAgentSlotForPartnerEvent(eventType: string, targetStage?: unknown) {
  if (eventType === 'anomalia_detectada' || eventType === 'sla_violado') return 'anomaly_detector';
  if (eventType === 'pagamento_recebido') return 'reconciliador';
  if (eventType === 'criativo_aprovado') return 'notification_agent';
  if (eventType === 'onboarding_iniciado' || eventType === 'onboarding_concluido' || targetStage === 'onboarding') return 'onboarding_bot';
  if (eventType === 'proposta_enviada' || eventType === 'proposta_aceita' || eventType === 'proposta_rejeitada' || targetStage === 'negociacao' || targetStage === 'contract') return 'proposta_bot';
  if (eventType === 'transicao_estagio') return 'maia_mendes';
  return 'maia_mendes';
}

function latestDate(values: Array<string | null | undefined>) {
  const timestamps = values
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
    .map((value) => new Date(value).getTime())
    .filter(Number.isFinite);

  if (timestamps.length === 0) return null;
  return new Date(Math.max(...timestamps)).toISOString();
}

function buildSalesAgentLogs(input: {
  partnerEvents: Array<Record<string, unknown>>;
  anomalies: Array<Record<string, unknown>>;
  mediaKits: Array<Record<string, unknown>>;
  financeAttempts: Array<Record<string, unknown>>;
  designApprovals: Array<Record<string, unknown>>;
}): SalesAgentLog[] {
  const eventLogs = input.partnerEvents.map((event) => ({
    id: String(event.id ?? crypto.randomUUID()),
    agent_slot: salesAgentSlotForPartnerEvent(String(event.tipo ?? 'partner_event'), event.para),
    event_type: String(event.tipo ?? 'partner_event'),
    message: String(event.descricao ?? 'Evento comercial registrado.'),
    duration_ms: typeof event.duration_ms === 'number' ? event.duration_ms : null,
    success: true,
    metadata: {
      partner_id: event.partner_id ?? null,
      de: event.de ?? null,
      para: event.para ?? null,
      actor_type: event.actor_type ?? null,
    },
    created_at: rowDate(event) ?? now(),
  }));

  const anomalyLogs = input.anomalies.map((anomaly) => ({
    id: String(anomaly.id ?? crypto.randomUUID()),
    agent_slot: String(anomaly.severidade) === 'critica' ? 'notification_agent' : 'anomaly_detector',
    event_type: 'anomaly.' + String(anomaly.status ?? 'recorded'),
    message: String(anomaly.descricao ?? 'Anomalia comercial registrada.'),
    duration_ms: typeof anomaly.duration_ms === 'number' ? anomaly.duration_ms : null,
    success: String(anomaly.status ?? '') !== 'pendente_revisao' || String(anomaly.severidade ?? '') !== 'critica',
    metadata: {
      anomaly_id: anomaly.id ?? null,
      tipo: anomaly.tipo ?? null,
      severidade: anomaly.severidade ?? null,
      status: anomaly.status ?? null,
    },
    created_at: rowDate(anomaly) ?? now(),
  }));

  const mediaKitLogs = input.mediaKits.map((kit) => ({
    id: String(kit.id ?? crypto.randomUUID()),
    agent_slot: 'media_kit_bot',
    event_type: 'media_kit.' + String(kit.status ?? 'unknown'),
    message: `Media kit ${String(kit.status ?? 'registrado')} para ${String(kit.produto_nome ?? kit.produto_id ?? 'produto')}.`,
    duration_ms: typeof kit.duration_ms === 'number' ? kit.duration_ms : null,
    success: String(kit.status ?? '') !== 'erro',
    metadata: {
      media_kit_id: kit.id ?? null,
      produto_id: kit.produto_id ?? null,
      storage_path: kit.storage_path ?? null,
    },
    created_at: rowDate(kit) ?? now(),
  }));

  const financeLogs = input.financeAttempts.map((attempt) => ({
    id: String(attempt.id ?? crypto.randomUUID()),
    agent_slot: String(attempt.status ?? '') === 'failed' ? 'notification_agent' : 'reconciliador',
    event_type: 'finance_delivery.' + String(attempt.status ?? 'unknown'),
    message: String(attempt.status ?? '') === 'sent'
      ? 'Evento payment.received entregue ao FBR-Finance.'
      : String(attempt.error_message ?? 'Tentativa de entrega Finance registrada.'),
    duration_ms: typeof attempt.duration_ms === 'number' ? attempt.duration_ms : null,
    success: String(attempt.status ?? '') === 'sent',
    metadata: {
      receita_id: attempt.receita_id ?? null,
      endpoint: attempt.endpoint ?? null,
      retry_count: attempt.retry_count ?? 0,
    },
    created_at: rowDate(attempt) ?? now(),
  }));

  const designLogs = input.designApprovals.map((approval) => ({
    id: String(approval.id ?? crypto.randomUUID()),
    agent_slot: 'notification_agent',
    event_type: 'design.creative_approved',
    message: `Criativo ${String(approval.status ?? 'aprovado')} recebido do FBR-Design.`,
    duration_ms: typeof approval.duration_ms === 'number' ? approval.duration_ms : null,
    success: true,
    metadata: {
      arte_id: approval.arte_id ?? null,
      job_id: approval.job_id ?? null,
      formato: approval.formato ?? null,
    },
    created_at: rowDate(approval) ?? now(),
  }));

  return [...eventLogs, ...anomalyLogs, ...mediaKitLogs, ...financeLogs, ...designLogs]
    .sort((left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime())
    .slice(0, 100);
}

function buildSalesAgentSnapshots(input: {
  partners: Array<Record<string, unknown>>;
  receitas: Array<Record<string, unknown>>;
  anomalies: Array<Record<string, unknown>>;
  mediaKits: Array<Record<string, unknown>>;
  financeAttempts: Array<Record<string, unknown>>;
  logs: SalesAgentLog[];
}): SalesAgentSnapshot[] {
  const stalledPartners = input.partners.filter((partner) => {
    if (partner.estagio === 'active' || partner.estagio === 'encerrado') return false;
    const updatedAt = typeof partner.updated_at === 'string' ? partner.updated_at : typeof partner.created_at === 'string' ? partner.created_at : now();
    const ageDays = (Date.now() - new Date(updatedAt).getTime()) / (1000 * 60 * 60 * 24);
    return ageDays > 14;
  });
  const pendingReceitas = input.receitas.filter((receita) => receita.status === 'pendente');
  const pendingAnomalies = input.anomalies.filter((anomaly) => anomaly.status === 'pendente_revisao');
  const criticalAnomalies = pendingAnomalies.filter((anomaly) => anomaly.severidade === 'critica');
  const failedFinanceAttempts = input.financeAttempts.filter((attempt) => attempt.status === 'failed');
  const skippedFinanceAttempts = input.financeAttempts.filter((attempt) => attempt.status === 'skipped');
  const mediaKitsGenerating = input.mediaKits.filter((kit) => kit.status === 'gerando');
  const mediaKitsFailed = input.mediaKits.filter((kit) => kit.status === 'erro');

  return SALES_AGENT_DEFINITIONS.map((definition) => {
    const agentLogs = input.logs.filter((log) => log.agent_slot === definition.slot);
    let status: SalesAgentStatus = 'idle';
    const metrics: Record<string, number> = { events: agentLogs.length };

    if (definition.slot === 'maia_mendes') {
      metrics.open_partners = input.partners.filter((partner) => partner.estagio !== 'encerrado').length;
      status = agentLogs.length > 0 || metrics.open_partners > 0 ? 'running' : 'idle';
    } else if (definition.slot === 'prospector') {
      metrics.prospects = input.partners.filter((partner) => partner.estagio === 'prospect').length;
      status = metrics.prospects > 0 ? 'running' : 'idle';
    } else if (definition.slot === 'proposta_bot') {
      metrics.negotiations = input.partners.filter((partner) => partner.estagio === 'negociacao' || partner.estagio === 'contract').length;
      status = metrics.negotiations > 0 ? 'running' : 'idle';
    } else if (definition.slot === 'onboarding_bot') {
      metrics.onboarding = input.partners.filter((partner) => partner.estagio === 'onboarding').length;
      status = metrics.onboarding > 0 ? 'running' : 'idle';
    } else if (definition.slot === 'monitor_sla') {
      metrics.stalled_partners = stalledPartners.length;
      status = metrics.stalled_partners > 0 ? 'error' : 'idle';
    } else if (definition.slot === 'reconciliador') {
      metrics.pending_revenues = pendingReceitas.length;
      metrics.skipped_finance_attempts = skippedFinanceAttempts.length;
      status = metrics.pending_revenues > 0 || skippedFinanceAttempts.length > 0 ? 'running' : 'idle';
    } else if (definition.slot === 'anomaly_detector') {
      metrics.pending_anomalies = pendingAnomalies.length;
      status = pendingAnomalies.length > 0 ? 'running' : 'idle';
    } else if (definition.slot === 'media_kit_bot') {
      metrics.generating_media_kits = mediaKitsGenerating.length;
      metrics.failed_media_kits = mediaKitsFailed.length;
      status = mediaKitsFailed.length > 0 ? 'error' : mediaKitsGenerating.length > 0 ? 'running' : 'idle';
    } else if (definition.slot === 'notification_agent') {
      metrics.critical_anomalies = criticalAnomalies.length;
      metrics.failed_finance_attempts = failedFinanceAttempts.length;
      status = criticalAnomalies.length > 0 || failedFinanceAttempts.length > 0 ? 'error' : agentLogs.length > 0 ? 'running' : 'idle';
    }

    return {
      ...definition,
      status,
      last_event_at: latestDate(agentLogs.map((log) => log.created_at)),
      metrics,
    };
  });
}

export async function listSalesAgents(context: SalesRequestContext) {
  const { companyId } = await resolveUuids(context);

  if (useFixtureStore()) {
    const partnerIds = new Set(testPartners.filter((partner) => partner.company_id === companyId).map((partner) => partner.id));
    const partnerEvents = testPartnerEvents.filter((event) => partnerIds.has(event.partner_id));
    const financeAttempts = testFinanceDeliveryAttempts.filter((attempt) => attempt.company_id === companyId);
    const designApprovals = testDesignCreativeApprovals.filter((approval) => approval.company_id === companyId);
    const partners = testPartners.filter((partner) => partner.company_id === companyId) as Array<Record<string, unknown>>;
    const receitas = testReceitas.filter((receita) => receita.company_id === companyId) as Array<Record<string, unknown>>;
    const logs = buildSalesAgentLogs({
      partnerEvents: partnerEvents as Array<Record<string, unknown>>,
      anomalies: [],
      mediaKits: [],
      financeAttempts: financeAttempts as unknown as Array<Record<string, unknown>>,
      designApprovals: designApprovals as unknown as Array<Record<string, unknown>>,
    });

    return {
      source: 'fixture-sales-runtime',
      agents: buildSalesAgentSnapshots({ partners, receitas, anomalies: [], mediaKits: [], financeAttempts: financeAttempts as unknown as Array<Record<string, unknown>>, logs }),
      logs,
    };
  }

  const supabase = getServiceSupabase();
  const [
    partnersResult,
    receitasResult,
    anomaliesResult,
    mediaKitsResult,
    financeAttemptsResult,
    designApprovalsResult,
    partnerEventsResult,
  ] = await Promise.all([
    supabase.from('sales_partners').select('*').eq('company_id', companyId),
    supabase.from('sales_receitas').select('*').eq('company_id', companyId),
    supabase.from('sales_anomalies').select('*').eq('company_id', companyId),
    supabase.from('sales_media_kits').select('*').eq('company_id', companyId),
    supabase.from('sales_finance_delivery_attempts').select('*').eq('company_id', companyId).order('created_at', { ascending: false }).limit(50),
    supabase.from('sales_design_creative_approvals').select('*').eq('company_id', companyId).order('received_at', { ascending: false }).limit(50),
    supabase.from('sales_partner_events').select('*').eq('company_id', companyId).order('created_at', { ascending: false }).limit(100),
  ]);

  const firstError = [
    partnersResult.error,
    receitasResult.error,
    anomaliesResult.error,
    mediaKitsResult.error,
    financeAttemptsResult.error,
    designApprovalsResult.error,
    partnerEventsResult.error,
  ].find(Boolean);
  if (firstError) throw new Error(firstError.message);

  const partners = asRows(partnersResult.data);
  const receitas = asRows(receitasResult.data);
  const anomalies = asRows(anomaliesResult.data);
  const mediaKits = asRows(mediaKitsResult.data);
  const financeAttempts = asRows(financeAttemptsResult.data);
  const logs = buildSalesAgentLogs({
    partnerEvents: asRows(partnerEventsResult.data),
    anomalies,
    mediaKits,
    financeAttempts,
    designApprovals: asRows(designApprovalsResult.data),
  });

  return {
    source: 'persisted-sales-runtime',
    agents: buildSalesAgentSnapshots({ partners, receitas, anomalies, mediaKits, financeAttempts, logs }),
    logs,
  };
}

function normalizeSalesAgentIdentifier(value: string) {
  return value.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

export async function listSalesAgentLogs(
  context: SalesRequestContext,
  agentName: string,
  options: { limit?: number; before?: string | null } = {},
) {
  const snapshot = await listSalesAgents(context);
  const normalizedAgentName = normalizeSalesAgentIdentifier(agentName);
  const agent = snapshot.agents.find((item) =>
    item.slot === normalizedAgentName || normalizeSalesAgentIdentifier(item.nome) === normalizedAgentName
  );

  if (!agent) {
    throw new SalesValidationError('Sales agent not found.', 404, {
      available_agents: snapshot.agents.map((item) => item.slot),
    });
  }

  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  const beforeTime = options.before ? Date.parse(options.before) : Number.NaN;
  const scopedLogs = snapshot.logs
    .filter((log) => log.agent_slot === agent.slot)
    .filter((log) => !Number.isFinite(beforeTime) || Date.parse(log.created_at) < beforeTime)
    .sort((left, right) => Date.parse(right.created_at) - Date.parse(left.created_at));
  const page = scopedLogs.slice(0, limit + 1);
  const hasMore = page.length > limit;
  const logs = hasMore ? page.slice(0, limit) : page;

  return {
    source: snapshot.source,
    agent,
    logs,
    pagination: {
      limit,
      returned: logs.length,
      before: options.before ?? null,
      nextBefore: hasMore ? logs.at(-1)?.created_at ?? null : null,
      hasMore,
    },
  };
}

export async function getDashboardKpis(context: SalesRequestContext): Promise<DashboardKpis> {
  const supabase = getServiceSupabase();
  const { companyId } = await resolveUuids(context);

  const { data: partnersData } = await supabase
    .from('sales_partners')
    .select('*')
    .eq('company_id', companyId);

  const { data: receitasData } = await supabase
    .from('sales_receitas')
    .select('*')
    .eq('company_id', companyId);

  const { data: anomaliesData } = await supabase
    .from('sales_anomalies')
    .select('*')
    .eq('company_id', companyId);

  const { data: espacosData } = await supabase
    .from('sales_espacos')
    .select('*')
    .eq('company_id', companyId);

  const companyPartners = partnersData || [];
  const companyReceitas = receitasData || [];
  const companyAnomalies = anomaliesData || [];
  const companyEspacos = espacosData || [];

  const nowDate = new Date();
  const currentMonth = nowDate.toISOString().substring(0, 7);
  const lastMonthDate = new Date(nowDate.getFullYear(), nowDate.getMonth() - 1, 1);
  const lastMonth = lastMonthDate.toISOString().substring(0, 7);

  const revenueMes = companyReceitas
    .filter((r) => r.periodo_ref === currentMonth && r.status === 'reconciliado')
    .reduce((sum, r) => sum + (Number(r.valor_recebido) || 0), 0);

  const revenueMesAnterior = companyReceitas
    .filter((r) => r.periodo_ref === lastMonth && r.status === 'reconciliado')
    .reduce((sum, r) => sum + (Number(r.valor_recebido) || 0), 0);

  const variacao = revenueMesAnterior > 0 ? ((revenueMes - revenueMesAnterior) / revenueMesAnterior) * 100 : 0;

  const parceriasPorEstagio = companyPartners.reduce((acc, p) => {
    acc[p.estagio] = (acc[p.estagio] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const anomaliasPendentes = companyAnomalies.filter((a) => a.status === 'pendente_revisao');
  const anomaliasPorSeveridade = anomaliasPendentes.reduce(
    (acc, a) => {
      acc[a.severidade] = (acc[a.severidade] || 0) + 1;
      return acc;
    },
    { critica: 0, alta: 0, media: 0 } as Record<string, number>
  );

  const forecast = revenueMes * 1.08;

  const ocupacaoMedia =
    companyEspacos.length > 0
      ? companyEspacos.reduce((sum, e) => sum + e.ocupacao, 0) / companyEspacos.length
      : 0;

  return {
    revenue_total_mes: revenueMes,
    revenue_total_mes_anterior: revenueMesAnterior,
    revenue_variacao_percentual: Number(variacao.toFixed(1)),
    parcerias_por_estagio: parceriasPorEstagio,
    anomalias_pendentes: {
      total: anomaliasPendentes.length,
      critica: anomaliasPorSeveridade.critica || 0,
      alta: anomaliasPorSeveridade.alta || 0,
      media: anomaliasPorSeveridade.media || 0,
    },
    receita_forecast_proximo_mes: Number(forecast.toFixed(2)),
    parceiros_ativos: companyPartners.filter((p) => p.estagio === 'active').length,
    parceiros_em_negociacao: companyPartners.filter((p) => p.estagio === 'negociacao').length,
    tickets_pendentes: companyPartners.filter((p) => {
      const updated = new Date(p.updated_at || p.created_at || now());
      const diffDias = (nowDate.getTime() - updated.getTime()) / (1000 * 60 * 60 * 24);
      return diffDias > 14 && p.estagio !== 'active' && p.estagio !== 'encerrado';
    }).length,
    ocupacao_media: Number(ocupacaoMedia.toFixed(1)),
  };
}

export async function listRateCards(context: SalesRequestContext) {
  const supabase = getServiceSupabase();
  const { companyId } = await resolveUuids(context);

  const { data, error } = await supabase
    .from('sales_rate_cards')
    .select('*')
    .eq('company_id', companyId)
    .eq('ativo', true);

  if (error) throw new Error(error.message);
  return data || [];
}

export async function createRateCard(context: SalesRequestContext, data: unknown) {
  if (typeof data !== 'object' || data === null) {
    throw new SalesValidationError('JSON object payload is required.', 400);
  }

  const supabase = getServiceSupabase();
  const { companyId } = await resolveUuids(context);

  try {
    const validated = RateCardSchema.parse({
      ...data,
      company_id: companyId,
      created_at: now(),
      updated_at: now(),
      id: crypto.randomUUID(),
    });

    const { data: created, error } = await supabase
      .from('sales_rate_cards')
      .insert(validated)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return created;
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new SalesValidationError('Payload validation failed.', 422, error.issues);
    }
    throw error;
  }
}
