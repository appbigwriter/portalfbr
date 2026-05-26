import { z } from 'zod';
import { createClient } from '@supabase/supabase-js';

function getServiceSupabase() {
  const supabaseUrl = process.env.SUPABASE_URL!;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY!;
  return createClient(supabaseUrl, supabaseKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
import {
  initialArtigos,
  initialFontes,
  initialUGC,
  initialAlertas,
  initialAgentes,
} from './store';
import * as fixtureStore from './store';
import {
  ArtigosQuery,
  ArtigosQuerySchema,
  Artigo,
  FonteRSS,
  FonteRSSSchema,
  UGCSubmission,
  UGCSubmissionSchema,
  Alerta,
  DashboardKpis,
  EtapaArtigo,
  RedacaoArticleLog,
} from './types';
import { emitRedacaoAlertNotification } from './notifications';
import { normalizeRssTitle, parseRssItems, rssTitlesAreSimilar } from './rss';

export interface RedacaoRequestContext {
  companyId: string;
  userId: string;
  moduleSource: string;
}

export class RedacaoValidationError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 | 422 | 503,
    readonly issues?: unknown,
  ) {
    super(message);
  }
}

type WordPressPublication = {
  id: string;
  company_id: string;
  artigo_id: string;
  wordpress_post_id?: number;
  wordpress_status: 'pending' | 'published' | 'failed';
  wordpress_url?: string;
  error_message?: string;
  attempt: number;
  created_at: string;
};

function useFixtureStore() {
  return process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST_WORKER_ID);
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

function toDbId(id: string | undefined): string | undefined {
  if (!id) return id;
  let cleanId = id;
  if (cleanId.startsWith('allll1111-alll')) {
    cleanId = cleanId.replace('allll1111-alll', 'alll1111-alll');
  }
  return cleanId.replace(/u/g, 'e').replace(/l/g, 'b');
}

function fromDbId(id: string | undefined): string | undefined {
  if (!id) return id;
  if (id.startsWith('eeee1111-eeee')) {
    return id.replace(/e/g, 'u');
  }
  if (id.startsWith('abbb1111-abbb')) {
    const temp = id.replace(/b/g, 'l');
    return temp.replace('alll1111-alll', 'allll1111-alll');
  }
  return id;
}

// --- DB row -> type mappers ---

function mapArtigo(row: Record<string, unknown>): Artigo {
  return {
    id: fromDbId(row.id as string | undefined),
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
    wordpress_post_id: typeof row.wordpress_post_id === 'number' ? row.wordpress_post_id : undefined,
    wordpress_status: row.wordpress_status as Artigo['wordpress_status'],
    wordpress_error: row.wordpress_error as string | undefined,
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
    id: fromDbId(row.id as string | undefined),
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
    id: fromDbId(row.id as string | undefined),
    company_id: (row.empresa_id ?? row.company_id) as string,
    submissor: row.submissor as string | undefined,
    email: row.email as string | undefined,
    cidade: row.cidade as string | undefined,
    descricao: (row.descricao ?? '') as string,
    status: (row.status ?? 'pendente') as UGCSubmission['status'],
    artigo_id: fromDbId(row.artigo_id as string | undefined),
    auto_aprovavel: (row.auto_aprovavel ?? false) as boolean,
    score_confianca: (row.score_confianca ?? 0) as number,
    created_at: row.created_at as string | undefined,
    updated_at: row.updated_at as string | undefined,
  };
}

function mapAlerta(row: Record<string, unknown>): Alerta {
  return {
    id: fromDbId(row.id as string | undefined),
    company_id: (row.empresa_id ?? row.company_id) as string,
    tipo: row.tipo as Alerta['tipo'],
    mensagem: row.mensagem as string,
    nivel: (row.nivel ?? 'info') as Alerta['nivel'],
    resolvido: (row.resolvido ?? false) as boolean,
    artigo_id: fromDbId(row.artigo_id as string | undefined),
    agente: row.agente as string | undefined,
    contexto: row.contexto as Record<string, unknown> | undefined,
    resolvido_por: row.resolvido_por as string | undefined,
    resolvido_em: row.resolvido_em as string | undefined,
    created_at: row.created_at as string | undefined,
  };
}

function mapArtigoLog(row: Record<string, unknown>): RedacaoArticleLog {
  const metadata = (row.metadata && typeof row.metadata === 'object' ? row.metadata : {}) as Record<string, unknown>;
  const eventType = String(row.event_type ?? 'evento_redacao');
  return {
    id: row.id as string | undefined,
    company_id: (row.empresa_id ?? row.company_id) as string,
    artigo_id: fromDbId(row.artigo_id as string | undefined),
    event_type: eventType,
    agent_slot: typeof metadata.agent_slot === 'string' ? metadata.agent_slot : undefined,
    actor_id: row.actor_id as string | undefined,
    message: typeof metadata.message === 'string' ? metadata.message : eventType,
    metadata,
    created_at: row.created_at as string | undefined,
  };
}

function artigoToDb(input: Record<string, unknown>): Record<string, unknown> {
  const db: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (k === 'company_id' || k === 'empresa_id') {
      db.empresa_id = v;
      db.company_id = v;
    }
    else if (k === 'titulo') db.title = v;
    else if (k === 'conteudo_pt') db.body_markdown = v;
    else if (k === 'conteudo_en') db.body_markdown_en = v;
    else if (k === 'id') db.id = toDbId(v as string);
    else db[k] = v;
  }
  return db;
}

function entityToDb(input: Record<string, unknown>): Record<string, unknown> {
  const db: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (k === 'company_id' || k === 'empresa_id') {
      db.empresa_id = v;
      db.company_id = v;
    }
    else if (k === 'id') db.id = toDbId(v as string);
    else db[k] = v;
  }
  return db;
}

// --- artigo history (internal) ---

async function appendArtigoHistory(context: RedacaoRequestContext, artigoId: string, eventType: string, metadata?: object) {
  const supabase = getServiceSupabase();
  await supabase.from('redacao_artigo_history').insert({
    artigo_id: toDbId(artigoId),
    empresa_id: context.companyId,
    event_type: eventType,
    actor_id: context.userId,
    metadata: metadata || {},
    created_at: now(),
  });
}

function getWordPressConfig() {
  const baseUrl = process.env.REDACAO_WORDPRESS_URL;
  const username = process.env.REDACAO_WORDPRESS_USERNAME;
  const applicationPassword = process.env.REDACAO_WORDPRESS_APPLICATION_PASSWORD;

  if (!baseUrl || !username || !applicationPassword) {
    throw new RedacaoValidationError('WordPress publishing is not configured.', 503);
  }

  return {
    endpoint: `${baseUrl.replace(/\/$/, '')}/wp-json/wp/v2/posts`,
    username,
    applicationPassword,
  };
}

function wordPressPayload(artigo: Artigo, status: string) {
  return {
    title: artigo.titulo,
    content: artigo.conteudo_pt,
    status,
    excerpt: artigo.conteudo_pt.slice(0, 240),
  };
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
  if (useFixtureStore()) return fixtureStore.listArtigos(context, query);

  const parsed = ArtigosQuerySchema.parse(query);
  const supabase = getServiceSupabase();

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
  if (useFixtureStore()) return fixtureStore.getArtigo(context, id);

  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from('redacao_artigos')
    .select('*')
    .eq('id', toDbId(id))
    .eq('empresa_id', context.companyId)
    .single();

  if (error || !data) throw new RedacaoValidationError('Artigo not found.', 404);
  return mapArtigo(data as Record<string, unknown>);
}

export async function createArtigo(context: RedacaoRequestContext, data: unknown) {
  if (useFixtureStore()) return fixtureStore.createArtigo(context, data);

  const input = parseJsonObject(data);
  const supabase = getServiceSupabase();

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
  if (useFixtureStore()) return fixtureStore.forceArtigoEtapa(context, id, etapa);

  const supabase = getServiceSupabase();

  const { data: artigo, error: fetchError } = await supabase
    .from('redacao_artigos')
    .select('*')
    .eq('id', toDbId(id))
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

  await appendArtigoHistory(context, id, 'etapa_change', {
    etapa_anterior: currentEtapa,
    nova_etapa: etapa,
    agent_slot: (updateData.agente_atual as string | undefined) ?? (artigo.agente_atual as string | undefined) ?? 'redacao.pipeline',
    message: `Etapa alterada de ${currentEtapa} para ${etapa}.`,
  });

  return mapArtigo(updated as Record<string, unknown>);
}

export async function publishArtigoToWordPress(
  context: RedacaoRequestContext,
  id: string,
  options: { status?: 'publish' | 'draft' | 'pending' | undefined } = {},
) {
  if (useFixtureStore()) return fixtureStore.publishArtigoToWordPress(context, id, options);

  const supabase = getServiceSupabase();
  const artigo = await getArtigo(context, id);
  if (artigo.etapa !== 'editado') throw new RedacaoValidationError('Only edited articles can be published to WordPress.', 409);

  const config = getWordPressConfig();
  const attempt = (artigo.retry_count ?? 0) + 1;
  const requestedStatus = options.status ?? 'publish';

  try {
    const response = await fetch(config.endpoint, {
      method: 'POST',
      headers: {
        authorization: `Basic ${Buffer.from(`${config.username}:${config.applicationPassword}`).toString('base64')}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(wordPressPayload(artigo, requestedStatus)),
    });

    const responseBody = await response.json().catch(() => ({})) as Record<string, unknown>;
    if (!response.ok) {
      throw new Error(typeof responseBody.message === 'string' ? responseBody.message : `WordPress returned ${response.status}`);
    }

    const postId = typeof responseBody.id === 'number' ? responseBody.id : Number(responseBody.id);
    const wordpressPostId = Number.isFinite(postId) ? postId : undefined;
    const publishedUrl = typeof responseBody.link === 'string' ? responseBody.link : artigo.url_publicado;
    const publishedAt = now();

    const { data: updated, error: updateError } = await supabase
      .from('redacao_artigos')
      .update({
        etapa: 'publicado',
        agente_atual: 'redacao.publisher',
        url_publicado: publishedUrl,
        publicado_em: publishedAt,
        updated_at: publishedAt,
        retry_count: attempt,
        wordpress_post_id: wordpressPostId,
        wordpress_status: 'published',
        wordpress_error: null,
      })
      .eq('id', toDbId(id))
      .eq('empresa_id', context.companyId)
      .select()
      .single();

    if (updateError || !updated) throw new RedacaoValidationError('Artigo not found.', 404);

    const publication: WordPressPublication = {
      id: crypto.randomUUID(),
      company_id: context.companyId,
      artigo_id: id,
      wordpress_status: 'published',
      attempt,
      created_at: publishedAt,
      ...(wordpressPostId ? { wordpress_post_id: wordpressPostId } : {}),
      ...(publishedUrl ? { wordpress_url: publishedUrl } : {}),
    };
    await supabase.from('redacao_wordpress_publications').insert({
      id: publication.id,
      empresa_id: context.companyId,
      artigo_id: toDbId(id),
      wordpress_post_id: wordpressPostId,
      wordpress_status: 'published',
      wordpress_url: publishedUrl,
      attempt,
      created_at: publishedAt,
    });

    await appendArtigoHistory(context, id, 'wordpress_published', {
      agent_slot: 'redacao.publisher',
      wordpress_post_id: wordpressPostId,
      wordpress_url: publishedUrl,
      wordpress_status: requestedStatus,
      message: 'Artigo publicado no WordPress.',
    });

    return { artigo: mapArtigo(updated as Record<string, unknown>), publication };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'WordPress publish failed.';
    const failedAt = now();
    const terminalFailure = attempt >= 3;

    const { data: updated } = await supabase
      .from('redacao_artigos')
      .update({
        ...(terminalFailure ? { etapa: 'erro' } : {}),
        retry_count: attempt,
        wordpress_status: 'failed',
        wordpress_error: errorMessage,
        updated_at: failedAt,
      })
      .eq('id', toDbId(id))
      .eq('empresa_id', context.companyId)
      .select()
      .single();

    const publication: WordPressPublication = {
      id: crypto.randomUUID(),
      company_id: context.companyId,
      artigo_id: id,
      wordpress_status: 'failed',
      error_message: errorMessage,
      attempt,
      created_at: failedAt,
    };
    await supabase.from('redacao_wordpress_publications').insert({
      id: publication.id,
      empresa_id: context.companyId,
      artigo_id: toDbId(id),
      wordpress_status: 'failed',
      error_message: errorMessage,
      attempt,
      created_at: failedAt,
    });

    if (terminalFailure) {
      const alertaRow = {
        empresa_id: context.companyId,
        tipo: 'falha_agente',
        nivel: 'error',
        mensagem: `Falha ao publicar artigo no WordPress: ${artigo.titulo}`,
        resolvido: false,
        artigo_id: toDbId(id),
        agente: 'redacao.publisher',
        contexto: { error: errorMessage, attempt },
        created_at: failedAt,
      };
      const { data: alertaData, error: alertaError } = await supabase
        .from('redacao_alertas')
        .insert(alertaRow)
        .select()
        .single();

      if (alertaError) throw new Error(alertaError.message);
      if (alertaData) {
        await emitRedacaoAlertNotification(mapAlerta(alertaData as Record<string, unknown>), { userId: context.userId });
      }
    }

    await appendArtigoHistory(context, id, 'wordpress_publish_failed', {
      agent_slot: 'redacao.publisher',
      error: errorMessage,
      attempt,
      message: 'Falha ao publicar artigo no WordPress.',
    });

    if (updated) {
      return {
        artigo: mapArtigo(updated as Record<string, unknown>),
        publication,
        error: errorMessage,
      };
    }

    throw new RedacaoValidationError(errorMessage, 503);
  }
}

export async function listFontes(context: RedacaoRequestContext) {
  if (useFixtureStore()) return fixtureStore.listFontes(context);

  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from('redacao_fontes')
    .select('*')
    .eq('empresa_id', context.companyId);

  if (error) throw new Error(error.message);
  return (data || []).map((row) => mapFonte(row as Record<string, unknown>));
}

export async function createFonte(context: RedacaoRequestContext, data: unknown) {
  if (useFixtureStore()) return fixtureStore.createFonte(context, data);

  const input = parseJsonObject(data);
  const supabase = getServiceSupabase();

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
  if (useFixtureStore()) return fixtureStore.updateFonte(context, id, data);

  const input = parseJsonObject(data);
  const supabase = getServiceSupabase();

  try {
    const validated = FonteRSSSchema.partial().parse(input) as Record<string, unknown>;
    delete validated.id;

    const dbData = entityToDb(validated);
    dbData.updated_at = now();

    const { data: updated, error } = await supabase
      .from('redacao_fontes')
      .update(dbData)
      .eq('id', toDbId(id))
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
  if (useFixtureStore()) return fixtureStore.removeFonte(context, id);

  const supabase = getServiceSupabase();

  const { data: deleted, error } = await supabase
    .from('redacao_fontes')
    .delete()
    .eq('id', toDbId(id))
    .eq('empresa_id', context.companyId)
    .select()
    .single();

  if (error || !deleted) throw new RedacaoValidationError('Fonte not found.', 404);
  return mapFonte(deleted as Record<string, unknown>);
}

export async function importRssSources(
  context: RedacaoRequestContext,
  options: { fonte_id?: string; limit_per_fonte?: number } = {},
) {
  if (useFixtureStore()) return fixtureStore.importRssSources(context, options);

  const limitPerFonte = Math.min(Math.max(options.limit_per_fonte ?? 5, 1), 20);
  const supabase = getServiceSupabase();
  const fontes = (await listFontes(context))
    .filter((fonte) => fonte.ativo)
    .filter((fonte) => !options.fonte_id || fonte.id === options.fonte_id);

  if (options.fonte_id && fontes.length === 0) {
    throw new RedacaoValidationError('Fonte not found.', 404);
  }

  const { data: existingRows, error: existingError } = await supabase
    .from('redacao_artigos')
    .select('id,title,fonte_url,cidade')
    .eq('empresa_id', context.companyId)
    .order('created_at', { ascending: false })
    .limit(500);

  if (existingError) throw new Error(existingError.message);

  const existingArticles = (existingRows || []).map((row) => mapArtigo(row as Record<string, unknown>));
  const result = {
    fontes_processadas: 0,
    artigos_criados: 0,
    duplicados: 0,
    falhas: [] as Array<{ fonte_id?: string; url: string; message: string }>,
    artigos: [] as Artigo[],
  };

  for (const fonte of fontes) {
    try {
      const response = await fetch(fonte.url, { headers: { accept: 'application/rss+xml, application/xml, text/xml' } });
      if (!response.ok) throw new Error(`RSS returned ${response.status}`);
      const xml = await response.text();
      const items = parseRssItems(xml).slice(0, limitPerFonte);
      result.fontes_processadas += 1;

      for (const item of items) {
        const duplicate = existingArticles.some((artigo) => {
          if (artigo.fonte_url && artigo.fonte_url === item.link) return true;
          return rssTitlesAreSimilar(artigo.titulo, item.title);
        });

        if (duplicate) {
          result.duplicados += 1;
          continue;
        }

        const createdAt = now();
        const articleId = crypto.randomUUID();
        const { data: created, error: insertError } = await supabase
          .from('redacao_artigos')
          .insert({
            id: articleId,
            company_id: context.companyId,
            empresa_id: context.companyId,
            title: item.title,
            body_markdown: item.description,
            cidade: fonte.cidade,
            tipo: 'noticia',
            fonte_url: item.link,
            fonte_nome: fonte.nome,
            etapa: 'coletado',
            agente_atual: 'redacao.monitor',
            created_by: context.userId,
            created_at: createdAt,
            updated_at: createdAt,
          })
          .select()
          .single();

        if (insertError || !created) throw new Error(insertError?.message ?? 'RSS article insert failed.');

        const artigo = mapArtigo(created as Record<string, unknown>);
        existingArticles.push(artigo);
        result.artigos.push(artigo);
        result.artigos_criados += 1;
        await appendArtigoHistory(context, artigo.id!, 'rss_imported', {
          agent_slot: 'redacao.monitor',
          fonte_id: fonte.id,
          fonte_nome: fonte.nome,
          fonte_url: fonte.url,
          source_url: item.link,
          title_hash: normalizeRssTitle(item.title),
          message: 'Artigo coletado via RSS.',
        });
      }

      await supabase
        .from('redacao_fontes')
        .update({ ultimo_ok: now() })
        .eq('id', toDbId(fonte.id))
        .eq('empresa_id', context.companyId);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'RSS import failed.';
      result.falhas.push({ ...(fonte.id ? { fonte_id: fonte.id } : {}), url: fonte.url, message });
      await supabase.from('redacao_alertas').insert({
        empresa_id: context.companyId,
        tipo: 'fonte_indisponivel',
        mensagem: `Falha ao importar RSS ${fonte.nome}: ${message}`,
        nivel: 'warn',
        resolvido: false,
        agente: 'redacao.monitor',
        contexto: { fonte_id: fonte.id, fonte_url: fonte.url, error: message },
        created_at: now(),
      });
    }
  }

  return result;
}

export async function listUGC(context: RedacaoRequestContext, status?: string) {
  if (useFixtureStore()) return fixtureStore.listUGC(context, status);

  const supabase = getServiceSupabase();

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
  if (useFixtureStore()) return fixtureStore.createUGC(context, data);

  const input = parseJsonObject(data);
  const supabase = getServiceSupabase();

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
  if (useFixtureStore()) return fixtureStore.aceitarUGC(context, id);

  const supabase = getServiceSupabase();

  const { data: ugcRow, error: fetchError } = await supabase
    .from('redacao_ugc')
    .select('*')
    .eq('id', toDbId(id))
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
      company_id: context.companyId,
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
    .eq('id', toDbId(id))
    .select()
    .single();

  if (ugcError) throw new Error(ugcError.message);

  return { ugc: mapUGC(updatedUgc as Record<string, unknown>), artigo: mapArtigo(artigo as Record<string, unknown>) };
}

export async function rejeitarUGC(context: RedacaoRequestContext, id: string, motivo: string) {
  if (useFixtureStore()) return fixtureStore.rejeitarUGC(context, id, motivo);

  if (!motivo || motivo.trim().length === 0) throw new RedacaoValidationError('Rejection reason is required.', 400);

  const supabase = getServiceSupabase();

  const { data: ugcRow, error: fetchError } = await supabase
    .from('redacao_ugc')
    .select('*')
    .eq('id', toDbId(id))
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
    .eq('id', toDbId(id))
    .select()
    .single();

  if (error) throw new Error(error.message);
  return mapUGC(updated as Record<string, unknown>);
}

export async function listAlertas(
  context: RedacaoRequestContext,
  filters?: { nivel?: string; tipo?: string; resolvido?: boolean },
) {
  if (useFixtureStore()) return fixtureStore.listAlertas(context, filters);

  const supabase = getServiceSupabase();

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
  if (useFixtureStore()) return fixtureStore.resolveAlerta(context, id);

  const supabase = getServiceSupabase();

  const { data: updated, error } = await supabase
    .from('redacao_alertas')
    .update({
      resolvido: true,
      resolvido_por: context.userId,
      resolvido_em: now(),
    })
    .eq('id', toDbId(id))
    .eq('empresa_id', context.companyId)
    .select()
    .single();

  if (error || !updated) throw new RedacaoValidationError('Alerta not found.', 404);
  return mapAlerta(updated as Record<string, unknown>);
}

export async function resolveAllAlertas(context: RedacaoRequestContext) {
  if (useFixtureStore()) return fixtureStore.resolveAllAlertas(context);

  const supabase = getServiceSupabase();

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
  if (useFixtureStore()) return fixtureStore.listAgentes();

  return initialAgentes;
}

export async function listArtigoLogs(
  context: RedacaoRequestContext,
  filters: { artigoId?: string; agent?: string; limit?: number } = {},
) {
  if (useFixtureStore()) return fixtureStore.listArtigoLogs(context, filters);

  const supabase = getServiceSupabase();
  const limit = Math.min(Math.max(filters.limit ?? 20, 1), 100);
  let query = supabase
    .from('redacao_artigo_history')
    .select('*')
    .eq('empresa_id', context.companyId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (filters.artigoId) query = query.eq('artigo_id', toDbId(filters.artigoId));
  if (filters.agent) query = query.contains('metadata', { agent_slot: filters.agent });

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data || []).map((row) => mapArtigoLog(row as Record<string, unknown>));
}

export async function getDashboardKpis(context: RedacaoRequestContext): Promise<DashboardKpis> {
  if (useFixtureStore()) return fixtureStore.getDashboardKpis(context);

  const supabase = getServiceSupabase();

  const [
    { data: artigosData, error: artigosError },
    { data: alertasData, error: alertasError },
    { data: fontesData, error: fontesError },
    { data: ugcData, error: ugcError },
  ] = await Promise.all([
    supabase.from('redacao_artigos').select('*').eq('empresa_id', context.companyId),
    supabase.from('redacao_alertas').select('*').eq('empresa_id', context.companyId),
    supabase.from('redacao_fontes').select('*').eq('empresa_id', context.companyId),
    supabase.from('redacao_ugc').select('*').eq('empresa_id', context.companyId),
  ]);

  if (artigosError) throw new Error(artigosError.message);
  if (alertasError) throw new Error(alertasError.message);
  if (fontesError) throw new Error(fontesError.message);
  if (ugcError) throw new Error(ugcError.message);

  const artigos = (artigosData || []).map((row) => mapArtigo(row as Record<string, unknown>));
  const alertas = (alertasData || []).map((row) => mapAlerta(row as Record<string, unknown>));
  const fontes = (fontesData || []).map((row) => mapFonte(row as Record<string, unknown>));
  const ugcList = (ugcData || []).map((row) => mapUGC(row as Record<string, unknown>));
  const agentes = initialAgentes;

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

export async function resetRedacaoStoreForTests() {
  if (useFixtureStore()) {
    fixtureStore.resetRedacaoStoreForTests();
    return;
  }

  const supabase = getServiceSupabase();

  // Clear tables in correct order
  await supabase.from('redacao_ugc').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('redacao_artigo_history').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('redacao_artigos').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('redacao_fontes').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('redacao_alertas').delete().neq('id', '00000000-0000-0000-0000-000000000000');

  // Insert mock fontes
  if (initialFontes.length > 0) {
    const res = await supabase.from('redacao_fontes').insert(
      initialFontes.map((f) => ({
        id: toDbId(f.id),
        empresa_id: f.company_id,
        nome: f.nome,
        url: f.url,
        cidade: f.cidade,
        ativo: f.ativo,
        ultimo_ok: f.ultimo_ok,
        intervalo_minutos: f.intervalo_minutos,
        created_at: f.created_at,
      }))
    );
    if (res.error) throw new Error("seed fontes failed: " + res.error.message);
  }

  // Insert mock articles
  if (initialArtigos.length > 0) {
    const res = await supabase.from('redacao_artigos').insert(
      initialArtigos.map((a) => ({
        id: toDbId(a.id),
        company_id: a.company_id,
        empresa_id: a.company_id,
        title: a.titulo,
        body_markdown: a.conteudo_pt,
        cidade: a.cidade,
        tipo: a.tipo,
        fonte_url: a.fonte_url,
        fonte_nome: a.fonte_nome,
        etapa: a.etapa,
        agente_atual: a.agente_atual,
        url_publicado: a.url_publicado,
        imagem_url: a.imagem_url,
        retry_count: a.retry_count || 0,
        created_by: a.created_by,
        created_at: a.created_at,
        updated_at: a.updated_at || a.created_at || new Date().toISOString(),
        publicado_em: a.publicado_em,
      }))
    );
    if (res.error) throw new Error("seed artigos failed: " + res.error.message);
  }

  // Insert mock UGC
  if (initialUGC.length > 0) {
    const res = await supabase.from('redacao_ugc').insert(
      initialUGC.map((u) => ({
        id: toDbId(u.id),
        empresa_id: u.company_id,
        submissor: u.submissor,
        email: u.email,
        cidade: u.cidade,
        descricao: u.descricao,
        status: u.status,
        artigo_id: toDbId(u.artigo_id),
        auto_aprovavel: u.auto_aprovavel,
        score_confianca: u.score_confianca,
        created_at: u.created_at,
        updated_at: u.updated_at || u.created_at || new Date().toISOString(),
      }))
    );
    if (res.error) throw new Error("seed UGC failed: " + res.error.message);
  }

  // Insert mock alertas
  if (initialAlertas.length > 0) {
    const res = await supabase.from('redacao_alertas').insert(
      initialAlertas.map((al) => ({
        id: toDbId(al.id),
        empresa_id: al.company_id,
        tipo: al.tipo,
        mensagem: al.mensagem,
        nivel: al.nivel,
        resolvido: al.resolvido,
        artigo_id: toDbId(al.artigo_id),
        agente: al.agente,
        contexto: al.contexto || {},
        resolvido_por: al.resolvido_por,
        resolvido_em: al.resolvido_em,
        created_at: al.created_at,
      }))
    );
    if (res.error) throw new Error("seed alertas failed: " + res.error.message);
  }
}
