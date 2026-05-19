import { z } from 'zod';
import { createSupabaseServerClient } from '../supabase-admin';
import {
  ArtigosQuery,
  ArtigosQuerySchema,
  Artigo,
  FonteRSS,
  FonteRSSSchema,
  UGCSubmission,
  UGCSubmissionSchema,
  Alerta,
  RedacaoAgent,
  RedacaoAgentSchema,
  DashboardKpis,
  EtapaArtigo,
} from './types';

export interface RedacaoRequestContext {
  companyId: string;
  userId: string;
  moduleSource: string;
}

export class RedacaoValidationError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 | 422,
    readonly issues?: unknown,
  ) {
    super(message);
  }
}

export function contextFromHeaders(headers: Headers): RedacaoRequestContext {
  return {
    userId: headers.get('x-user-id') ?? '33333333-3333-4333-8333-333333333333',
    companyId: headers.get('x-company-id') ?? headers.get('x-workspace-id') ?? headers.get('x-empresa-id') ?? '11111111-1111-4111-8111-111111111111',
    moduleSource: headers.get('x-module-source') ?? 'redacao',
  };
}

function now() {
  return new Date().toISOString();
}

function parseJsonObject(input: unknown) {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new RedacaoValidationError('JSON object payload is required.', 400);
  }
  return input as Record<string, unknown>;
}

function normalizeZodError(error: z.ZodError) {
  const hasMissingRequired = error.issues.some((issue) => issue.code === 'invalid_type' && issue.received === 'undefined');
  return new RedacaoValidationError(hasMissingRequired ? 'Required fields are missing.' : 'Payload validation failed.', hasMissingRequired ? 400 : 422, error.issues);
}

// --- DB row -> type mappers ---

function mapArtigo(row: Record<string, unknown>): Artigo {
  return {
    id: row.id as string | undefined,
    company_id: (row.empresa_id ?? row.company_id) as string,
    titulo: (row.title ?? row.titulo ?? '') as string,
    conteudo_pt: (row.body_markdown ?? row.conteudo_pt ?? '') as string,
    conteudo_en: row.conteudo_en as string | undefined,
    cidade: (row.cidade ?? 'Geral') as string,
    tipo: (row.tipo ?? 'noticia') as Artigo['tipo'],
    fonte_url: row.fonte_url as string | undefined,
    fonte_nome: row.fonte_nome as string | undefined,
    etapa: (row.etapa ?? row.status ?? 'coletado') as Artigo['etapa'],
    agente_atual: row.agente_atual as string | undefined,
    url_publicado: row.url_publicado as string | undefined,
    imagem_url: row.imagem_url as string | undefined,
    retry_count: (row.retry_count ?? 0) as number,
    created_by: row.created_by as string | undefined,
    created_at: row.created_at as string | undefined,
    updated_at: row.updated_at as string | undefined,
    publicado_em: row.publicado_em as string | undefined,
  };
}

function mapFonte(row: Record<string, unknown>): FonteRSS {
  return {
    id: row.id as string | undefined,
    company_id: (row.empresa_id ?? row.company_id) as string,
    nome: row.nome as string,
    url: row.url as string,
    cidade: row.cidade as string,
    ativo: (row.ativo ?? true) as boolean,
    ultimo_ok: row.ultimo_ok as string | undefined,
    intervalo_minutos: (row.intervalo_minutos ?? 15) as number,
    created_at: row.created_at as string | undefined,
  };
}

function mapUGC(row: Record<string, unknown>): UGCSubmission {
  return {
    id: row.id as string | undefined,
    company_id: (row.empresa_id ?? row.company_id) as string,
    submissor: row.submissor as string | undefined,
    email: row.email as string | undefined,
    cidade: row.cidade as string | undefined,
    descricao: (row.descricao ?? '') as string,
    status: (row.status ?? 'pendente') as UGCSubmission['status'],
    artigo_id: row.artigo_id as string | undefined,
    auto_aprovavel: (row.auto_aprovavel ?? false) as boolean,
    score_confianca: (row.score_confianca ?? 0) as number,
    created_at: row.created_at as string | undefined,
    updated_at: row.updated_at as string | undefined,
  };
}

function mapAlerta(row: Record<string, unknown>): Alerta {
  return {
    id: row.id as string | undefined,
    company_id: (row.empresa_id ?? row.company_id) as string,
    tipo: row.tipo as Alerta['tipo'],
    mensagem: row.mensagem as string,
    nivel: (row.nivel ?? 'info') as Alerta['nivel'],
    resolvido: (row.resolvido ?? false) as boolean,
    artigo_id: row.artigo_id as string | undefined,
    agente: row.agente as string | undefined,
    contexto: row.contexto as Record<string, unknown> | undefined,
    resolvido_por: row.resolvido_por as string | undefined,
    resolvido_em: row.resolvido_em as string | undefined,
    created_at: row.created_at as string | undefined,
  };
}

function artigoToDb(input: Record<string, unknown>): Record<string, unknown> {
  const db: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (k === 'company_id') db.empresa_id = v;
    else if (k === 'titulo') db.title = v;
    else if (k === 'conteudo_pt') db.body_markdown = v;
    else if (k === 'conteudo_en') db.body_markdown_en = v;
    else if (k === 'id') db.id = v;
    else db[k] = v;
  }
  return db;
}

function entityToDb(input: Record<string, unknown>): Record<string, unknown> {
  const db: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (k === 'company_id') db.empresa_id = v;
    else db[k] = v;
  }
  return db;
}

// --- artigo history (internal) ---

async function appendArtigoHistory(context: RedacaoRequestContext, artigoId: string, eventType: string, metadata?: object) {
  const supabase = createSupabaseServerClient();
  await supabase.from('redacao_artigo_history').insert({
    artigo_id: artigoId,
    empresa_id: context.companyId,
    event_type: eventType,
    actor_id: context.userId,
    metadata: metadata || {},
    created_at: now(),
  });
}

// --- stage transitions ---

const allowedTransitions: Record<EtapaArtigo, EtapaArtigo[]> = {
  coletado: ['redigido', 'erro', 'reprovado'],
  redigido: ['com_midia', 'editado', 'erro', 'reprovado'],
  com_midia: ['editado', 'erro', 'reprovado'],
  editado: ['publicado', 'erro', 'reprovado'],
  publicado: [],
  erro: ['coletado', 'redigido', 'reprovado'],
  reprovado: [],
};

// --- PUBLIC FUNCTIONS ---

export function parseArtigosQuery(url: string): ArtigosQuery {
  const params = new URL(url).searchParams;
  const rawEtapa = params.getAll('etapa').flatMap((item) => item.split(',')).filter(Boolean);
  const rawTipo = params.getAll('tipo').flatMap((item) => item.split(',')).filter(Boolean);

  try {
    return ArtigosQuerySchema.parse({
      busca: params.get('busca') ?? undefined,
      etapa: rawEtapa.length > 0 ? rawEtapa : undefined,
      cidade: params.get('cidade') ?? undefined,
      tipo: rawTipo.length > 0 ? rawTipo : undefined,
      page: params.get('page') ?? undefined,
      page_size: params.get('page_size') ?? undefined,
      sort_by: params.get('sort_by') ?? undefined,
      sort_dir: params.get('sort_dir') ?? undefined,
    });
  } catch (error) {
    if (error instanceof z.ZodError) throw normalizeZodError(error);
    throw error;
  }
}

export async function listArtigos(context: RedacaoRequestContext, query: Partial<ArtigosQuery> = {}) {
  const parsed = ArtigosQuerySchema.parse(query);
  const supabase = createSupabaseServerClient();

  const sortColumnMap: Record<string, string> = {
    titulo: 'title',
    etapa: 'etapa',
    cidade: 'cidade',
    tipo: 'tipo',
    created_at: 'created_at',
  };
  const dbSortBy = sortColumnMap[parsed.sort_by] || 'created_at';

  let dbQuery = supabase
    .from('redacao_artigos')
    .select('*', { count: 'exact' })
    .eq('empresa_id', context.companyId);

  if (parsed.busca) {
    dbQuery = dbQuery.ilike('title', `%${parsed.busca}%`);
  }
  if (parsed.etapa && parsed.etapa.length > 0) {
    dbQuery = dbQuery.in('etapa', parsed.etapa);
  }
  if (parsed.cidade) {
    dbQuery = dbQuery.eq('cidade', parsed.cidade);
  }
  if (parsed.tipo && parsed.tipo.length > 0) {
    dbQuery = dbQuery.in('tipo', parsed.tipo);
  }

  dbQuery = dbQuery.order(dbSortBy, { ascending: parsed.sort_dir === 'asc' });

  const start = (parsed.page - 1) * parsed.page_size;
  dbQuery = dbQuery.range(start, start + parsed.page_size - 1);

  const { data: resultData, count } = await dbQuery;

  const items = (resultData || []).map((row) => mapArtigo(row as Record<string, unknown>));

  const total = count ?? items.length;

  return {
    items,
    pagination: {
      page: parsed.page,
      page_size: parsed.page_size,
      total,
      total_pages: Math.ceil(total / parsed.page_size) || 1,
    },
  };
}

export async function getArtigo(context: RedacaoRequestContext, id: string) {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from('redacao_artigos')
    .select('*')
    .eq('id', id)
    .eq('empresa_id', context.companyId)
    .single();

  if (error || !data) throw new RedacaoValidationError('Artigo not found.', 404);
  return mapArtigo(data as Record<string, unknown>);
}

export async function createArtigo(context: RedacaoRequestContext, data: unknown) {
  const input = parseJsonObject(data);
  const supabase = createSupabaseServerClient();

  const now_ = now();
  const dbData = artigoToDb({
    ...input,
    empresa_id: context.companyId,
    etapa: (input.etapa as string) ?? 'coletado',
    created_by: context.userId,
    created_at: now_,
    updated_at: now_,
  });

  const { data: result, error } = await supabase
    .from('redacao_artigos')
    .insert(dbData)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return mapArtigo(result as Record<string, unknown>);
}

export async function forceArtigoEtapa(context: RedacaoRequestContext, id: string, etapa: EtapaArtigo) {
  const supabase = createSupabaseServerClient();

  const { data: artigo, error: fetchError } = await supabase
    .from('redacao_artigos')
    .select('*')
    .eq('id', id)
    .eq('empresa_id', context.companyId)
    .single();

  if (fetchError || !artigo) throw new RedacaoValidationError('Artigo not found.', 404);

  const currentEtapa = (artigo.etapa as EtapaArtigo) || 'coletado';

  if (!allowedTransitions[currentEtapa]?.includes(etapa)) {
    throw new RedacaoValidationError(`Invalid stage transition from ${currentEtapa} to ${etapa}.`, 400);
  }

  const now_ = now();
  const updateData: Record<string, unknown> = { etapa, updated_at: now_ };

  if (etapa === 'publicado') {
    updateData.agente_atual = 'redacao.publisher';
    updateData.publicado_em = now_;
  }

  const { data: updated, error } = await supabase
    .from('redacao_artigos')
    .update(updateData)
    .eq('id', id)
    .select()
    .single();

  if (error) throw new Error(error.message);

  await appendArtigoHistory(context, id, 'etapa_change', { etapa_anterior: currentEtapa, nova_etapa: etapa });

  return mapArtigo(updated as Record<string, unknown>);
}

export async function listFontes(context: RedacaoRequestContext) {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from('redacao_fontes')
    .select('*')
    .eq('empresa_id', context.companyId);

  if (error) throw new Error(error.message);
  return (data || []).map((row) => mapFonte(row as Record<string, unknown>));
}

export async function createFonte(context: RedacaoRequestContext, data: unknown) {
  const input = parseJsonObject(data);
  const supabase = createSupabaseServerClient();

  try {
    const validated = FonteRSSSchema.parse({
      ...input,
      company_id: context.companyId,
      id: crypto.randomUUID(),
      created_at: now(),
    });

    const dbData = entityToDb(validated as unknown as Record<string, unknown>);

    const { data: created, error } = await supabase
      .from('redacao_fontes')
      .insert(dbData)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return mapFonte(created as Record<string, unknown>);
  } catch (error) {
    if (error instanceof z.ZodError) throw normalizeZodError(error);
    throw error;
  }
}

export async function updateFonte(context: RedacaoRequestContext, id: string, data: unknown) {
  const input = parseJsonObject(data);
  const supabase = createSupabaseServerClient();

  try {
    const validated = FonteRSSSchema.partial().parse(input) as Record<string, unknown>;
    delete validated.id;

    const dbData = entityToDb(validated);
    dbData.updated_at = now();

    const { data: updated, error } = await supabase
      .from('redacao_fontes')
      .update(dbData)
      .eq('id', id)
      .eq('empresa_id', context.companyId)
      .select()
      .single();

    if (error || !updated) throw new RedacaoValidationError('Fonte not found.', 404);
    return mapFonte(updated as Record<string, unknown>);
  } catch (error) {
    if (error instanceof z.ZodError) throw normalizeZodError(error);
    throw error;
  }
}

export async function removeFonte(context: RedacaoRequestContext, id: string) {
  const supabase = createSupabaseServerClient();

  const { data: deleted, error } = await supabase
    .from('redacao_fontes')
    .delete()
    .eq('id', id)
    .eq('empresa_id', context.companyId)
    .select()
    .single();

  if (error || !deleted) throw new RedacaoValidationError('Fonte not found.', 404);
  return mapFonte(deleted as Record<string, unknown>);
}

export async function listUGC(context: RedacaoRequestContext, status?: string) {
  const supabase = createSupabaseServerClient();

  let query = supabase
    .from('redacao_ugc')
    .select('*')
    .eq('empresa_id', context.companyId)
    .order('created_at', { ascending: false });

  if (status) {
    query = query.eq('status', status);
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data || []).map((row) => mapUGC(row as Record<string, unknown>));
}

export async function createUGC(context: RedacaoRequestContext, data: unknown) {
  const input = parseJsonObject(data);
  const supabase = createSupabaseServerClient();

  try {
    const validated = UGCSubmissionSchema.parse({
      ...input,
      company_id: context.companyId,
      id: crypto.randomUUID(),
      created_at: now(),
      updated_at: now(),
    });

    const dbData = entityToDb(validated as unknown as Record<string, unknown>);

    const { data: created, error } = await supabase
      .from('redacao_ugc')
      .insert(dbData)
      .select()
      .single();

    if (error) throw new Error(error.message);
    return mapUGC(created as Record<string, unknown>);
  } catch (error) {
    if (error instanceof z.ZodError) throw normalizeZodError(error);
    throw error;
  }
}

export async function aceitarUGC(context: RedacaoRequestContext, id: string) {
  const supabase = createSupabaseServerClient();

  const { data: ugcRow, error: fetchError } = await supabase
    .from('redacao_ugc')
    .select('*')
    .eq('id', id)
    .eq('empresa_id', context.companyId)
    .single();

  if (fetchError || !ugcRow) throw new RedacaoValidationError('UGC submission not found.', 404);
  if (ugcRow.status !== 'pendente') throw new RedacaoValidationError('Only pending submissions can be accepted.', 422);

  const artigoId = crypto.randomUUID();
  const now_ = now();
  const ugc = ugcRow as Record<string, unknown>;

  const titulo = `UGC: ${(ugc.cidade as string) ?? 'Sem cidade'} - ${((ugc.descricao as string) || '').slice(0, 60)}`;

  const { data: artigo, error: artigoError } = await supabase
    .from('redacao_artigos')
    .insert({
      id: artigoId,
      empresa_id: context.companyId,
      title: titulo,
      body_markdown: (ugc.descricao as string) || '',
      etapa: 'coletado',
      agente_atual: 'redacao.monitor',
      created_by: context.userId,
      created_at: now_,
      updated_at: now_,
    })
    .select()
    .single();

  if (artigoError) throw new Error(artigoError.message);

  const { data: updatedUgc, error: ugcError } = await supabase
    .from('redacao_ugc')
    .update({
      status: 'aceito',
      artigo_id: artigoId,
      updated_at: now_,
    })
    .eq('id', id)
    .select()
    .single();

  if (ugcError) throw new Error(ugcError.message);

  return { ugc: mapUGC(updatedUgc as Record<string, unknown>), artigo: mapArtigo(artigo as Record<string, unknown>) };
}

export async function rejeitarUGC(context: RedacaoRequestContext, id: string, motivo: string) {
  if (!motivo || motivo.trim().length === 0) throw new RedacaoValidationError('Rejection reason is required.', 400);

  const supabase = createSupabaseServerClient();

  const { data: ugcRow, error: fetchError } = await supabase
    .from('redacao_ugc')
    .select('*')
    .eq('id', id)
    .eq('empresa_id', context.companyId)
    .single();

  if (fetchError || !ugcRow) throw new RedacaoValidationError('UGC submission not found.', 404);
  if (ugcRow.status !== 'pendente') throw new RedacaoValidationError('Only pending submissions can be rejected.', 422);

  const { data: updated, error } = await supabase
    .from('redacao_ugc')
    .update({
      status: 'rejeitado',
      updated_at: now(),
    })
    .eq('id', id)
    .select()
    .single();

  if (error) throw new Error(error.message);
  return mapUGC(updated as Record<string, unknown>);
}

export async function listAlertas(
  context: RedacaoRequestContext,
  filters?: { nivel?: string; tipo?: string; resolvido?: boolean },
) {
  const supabase = createSupabaseServerClient();

  let query = supabase
    .from('redacao_alertas')
    .select('*')
    .eq('empresa_id', context.companyId);

  if (filters?.nivel) query = query.eq('nivel', filters.nivel);
  if (filters?.tipo) query = query.eq('tipo', filters.tipo);
  if (filters?.resolvido !== undefined) query = query.eq('resolvido', filters.resolvido);

  query = query.order('created_at', { ascending: false });

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data || []).map((row) => mapAlerta(row as Record<string, unknown>));
}

export async function resolveAlerta(context: RedacaoRequestContext, id: string) {
  const supabase = createSupabaseServerClient();

  const { data: updated, error } = await supabase
    .from('redacao_alertas')
    .update({
      resolvido: true,
      resolvido_por: context.userId,
      resolvido_em: now(),
    })
    .eq('id', id)
    .eq('empresa_id', context.companyId)
    .select()
    .single();

  if (error || !updated) throw new RedacaoValidationError('Alerta not found.', 404);
  return mapAlerta(updated as Record<string, unknown>);
}

export async function resolveAllAlertas(context: RedacaoRequestContext) {
  const supabase = createSupabaseServerClient();

  const { data: unresolved, error: fetchError } = await supabase
    .from('redacao_alertas')
    .select('id')
    .eq('empresa_id', context.companyId)
    .eq('resolvido', false);

  if (fetchError) throw new Error(fetchError.message);

  if (!unresolved || unresolved.length === 0) return 0;

  const now_ = now();
  const { error } = await supabase
    .from('redacao_alertas')
    .update({
      resolvido: true,
      resolvido_por: context.userId,
      resolvido_em: now_,
    })
    .eq('empresa_id', context.companyId)
    .eq('resolvido', false);

  if (error) throw new Error(error.message);
  return unresolved.length;
}

export async function listAgentes() {
  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from('redacao_agents')
    .select('*')
    .order('nome', { ascending: true });

  if (error) throw new Error(error.message);
  return (data || []).map((row) => row as RedacaoAgent);
}

export async function getDashboardKpis(context: RedacaoRequestContext): Promise<DashboardKpis> {
  const supabase = createSupabaseServerClient();

  const [
    { data: artigosData, error: artigosError },
    { data: alertasData, error: alertasError },
    { data: fontesData, error: fontesError },
    { data: ugcData, error: ugcError },
    { data: agentesData, error: agentesError },
  ] = await Promise.all([
    supabase.from('redacao_artigos').select('*').eq('empresa_id', context.companyId),
    supabase.from('redacao_alertas').select('*').eq('empresa_id', context.companyId),
    supabase.from('redacao_fontes').select('*').eq('empresa_id', context.companyId),
    supabase.from('redacao_ugc').select('*').eq('empresa_id', context.companyId),
    supabase.from('redacao_agents').select('*'),
  ]);

  if (artigosError) throw new Error(artigosError.message);
  if (alertasError) throw new Error(alertasError.message);
  if (fontesError) throw new Error(fontesError.message);
  if (ugcError) throw new Error(ugcError.message);
  if (agentesError) throw new Error(agentesError.message);

  const artigos = (artigosData || []).map((row) => mapArtigo(row as Record<string, unknown>));
  const alertas = (alertasData || []).map((row) => mapAlerta(row as Record<string, unknown>));
  const fontes = (fontesData || []).map((row) => mapFonte(row as Record<string, unknown>));
  const ugcList = (ugcData || []).map((row) => mapUGC(row as Record<string, unknown>));
  const agentes = (agentesData || []) as RedacaoAgent[];

  const hojeStr = new Date().toISOString().slice(0, 10);

  const publicadosHoje = artigos.filter(
    (a) => a.etapa === 'publicado' && a.publicado_em?.startsWith(hojeStr),
  ).length;

  const emProducao = artigos.filter(
    (a) => a.etapa !== 'publicado' && a.etapa !== 'erro' && a.etapa !== 'reprovado',
  ).length;

  const artigosPorEtapa = Object.entries(
    artigos.reduce((acc, a) => {
      const key = a.etapa || 'coletado';
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    }, {} as Record<string, number>),
  ).map(([etapa, count]) => ({ etapa, count }));

  const artigosPorCidade = Object.entries(
    artigos.reduce((acc, a) => {
      const cidade = a.cidade || 'Geral';
      acc[cidade] = (acc[cidade] ?? 0) + 1;
      return acc;
    }, {} as Record<string, number>),
  ).map(([cidade, count]) => ({ cidade, count }));

  const artigosPorTipo = Object.entries(
    artigos.reduce((acc, a) => {
      const tipo = a.tipo || 'noticia';
      acc[tipo] = (acc[tipo] ?? 0) + 1;
      return acc;
    }, {} as Record<string, number>),
  ).map(([tipo, count]) => ({ tipo, count }));

  const alertasPorNivel = Object.entries(
    alertas.reduce((acc, a) => {
      const nivel = a.nivel ?? 'info';
      acc[nivel] = (acc[nivel] ?? 0) + 1;
      return acc;
    }, {} as Record<string, number>),
  ).map(([nivel, count]) => ({ nivel, count }));

  return {
    total_artigos: artigos.length,
    publicados_hoje: publicadosHoje,
    em_producao: emProducao,
    ugc_pendentes: ugcList.filter((u) => u.status === 'pendente').length,
    alertas_ativos: alertas.filter((a) => !a.resolvido).length,
    fontes_ativas: fontes.filter((f) => f.ativo).length,
    artigos_por_etapa: artigosPorEtapa,
    artigos_por_cidade: artigosPorCidade,
    artigos_por_tipo: artigosPorTipo,
    agentes,
    alertas_por_nivel: alertasPorNivel,
  };
}
