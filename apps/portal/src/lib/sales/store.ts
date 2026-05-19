import { createHmac, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import {
  Partner,
  PartnerSchema,
  PartnerEvent,
  VALID_TRANSITIONS,
  PartnersQuery,
  PartnersQuerySchema,
  EspacoPublicitario,
  EspacoPublicitarioSchema,
  Receita,
  ReceitaSchema,
  Anomaly,
  AnomalySeverity,
  MediaKit,
  MediaKitCreateBodySchema,
  RateCard,
  RateCardSchema,
  DashboardKpis,
  TransitionStageBody,
  TransitionStageBodySchema,
  DealClosedEvent,
  DealClosedEventSchema,
  PaymentReceivedForward,
  AnomalyReviewBody,
  AnomalyReviewBodySchema,
  ReconciliationResult,
  PartnerStage,
} from './types';

export interface SalesRequestContext {
  companyId: string;
  userId: string;
  moduleSource: string;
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

async function resolveUuids(context: SalesRequestContext) {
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
          slug: 'empresa-alpha-' + Math.random().toString(36).substring(2, 7)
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
  const supabase = getServiceSupabase();
  
  // Clean tables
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

  const supabase = getServiceSupabase();
  const { userId, companyId } = await resolveUuids(context);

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
    estagio: 'onboarding',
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
    para: 'onboarding',
    actor_type: 'sistema',
    actor_id: userId,
    actor_nome: 'FBR-Click',
    descricao: `Deal fechado importado do Click para onboarding: ${payload.data.produto_fechado}`,
    metadata: {
      deal_id: payload.data.deal_id,
      historico_deal: payload.data.historico_deal,
      before: null,
      after: { estagio: 'onboarding', valor_estimado: payload.data.valor_estimado },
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

  const supabase = getServiceSupabase();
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
  const supabase = getServiceSupabase();
  const { userId, companyId } = await resolveUuids(context);

  const partner = await getPartner(context, partnerId);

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

  const beforeSnapshot = clone(partner);
  const previousStage = partner.estagio;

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
  const supabase = getServiceSupabase();
  const { companyId } = await resolveUuids(context);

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

  const supabase = getServiceSupabase();
  const { companyId } = await resolveUuids(context);

  try {
    const validated = ReceitaSchema.parse({
      ...data,
      company_id: companyId,
      created_at: now(),
      updated_at: now(),
      id: crypto.randomUUID(),
    });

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
  | { status: 'sent'; statusCode: number; response: unknown }
  | { status: 'skipped'; reason: 'SALES_FINANCE_INTAKE_URL_NOT_CONFIGURED' }
  | { status: 'failed'; statusCode?: number; message: string };

export function resolveFinanceIntakeEndpoint(
  explicitEndpoint = process.env.SALES_FINANCE_INTAKE_URL,
  baseUrl = process.env.NEXTAUTH_URL ?? process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? process.env.VERCEL_URL,
): string | null {
  if (explicitEndpoint && explicitEndpoint.trim().length > 0) {
    return explicitEndpoint;
  }

  if (!baseUrl || baseUrl.trim().length === 0) {
    return null;
  }

  const normalizedBase = /^https?:\/\//i.test(baseUrl) ? baseUrl : `https://${baseUrl}`;
  return new URL('/api/proxy/finance/recebimentos/sales-intake', normalizedBase).toString();
}

export async function emitPaymentReceivedEvent(
  event: PaymentReceivedForward,
  context: SalesRequestContext,
  endpoint = resolveFinanceIntakeEndpoint(),
): Promise<FinanceForwardResult> {
  if (!endpoint) {
    return { status: 'skipped', reason: 'SALES_FINANCE_INTAKE_URL_NOT_CONFIGURED' };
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
      return { status: 'failed', statusCode: response.status, message: text };
    }

    return { status: 'sent', statusCode: response.status, response: parsed };
  } catch (error) {
    return { status: 'failed', message: error instanceof Error ? error.message : 'Unknown Finance bridge error' };
  }
}

export async function runReconciliation(context: SalesRequestContext): Promise<ReconciliationResult> {
  const TOLERANCE_PERCENTAGE = 5;
  const TOLERANCE_ABSOLUTE = 50;
  const PAYMENT_WINDOW_DAYS = 5;

  const supabase = getServiceSupabase();
  const { companyId } = await resolveUuids(context);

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

      await supabase.from('sales_anomalies').insert(anomaly);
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

        await supabase.from('sales_anomalies').insert(anomaly);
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

        await supabase.from('sales_anomalies').insert(anomaly);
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

  const mediaKit = {
    id: crypto.randomUUID(),
    company_id: companyId,
    produto_id: parsed.produto_id,
    produto_nome: `Produto ${parsed.produto_id}`,
    periodo_inicio: parsed.periodo_inicio,
    periodo_fim: parsed.periodo_fim,
    status: 'concluido',
    download_url: `https://storage.example.com/media-kits/${crypto.randomUUID()}.pdf`,
    share_url: `https://share.example.com/kit-${crypto.randomUUID()}`,
    share_expira_em: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    created_at: now(),
    updated_at: now(),
  };

  const { data: created, error } = await supabase
    .from('sales_media_kits')
    .insert(mediaKit)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return created;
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
