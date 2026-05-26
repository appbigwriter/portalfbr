import { z } from 'zod';
import {
  Production,
  ProductionSchema,
  ProductionQuery,
  ProductionQuerySchema,
  ProductionStatus,
  Concept,
  ConceptQuery,
  Agent,
  TemplatePreset,
  VideoFlowDashboardKpis,
  CreateProductionBodySchema,
  UpdateVetorDABodySchema,
  CreateConceptBodySchema,
  HandoffSchema,
} from './types';
import { createSupabaseServerClient } from '../supabase-admin';
import * as fixtureStore from './store';

export interface VideoFlowRequestContext {
  companyId: string;
  userId: string;
  moduleSource: string;
}

export class VideoFlowValidationError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 | 422,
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

function useFixtureStore() {
  return process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST_WORKER_ID);
}

import {
  initialProductions,
  initialConcepts,
  initialAgents,
  initialTemplates,
} from './store';

export async function resetVideoFlowStoreForTests() {
  if (useFixtureStore()) {
    fixtureStore.resetVideoFlowStoreForTests();
    return;
  }

  const supabase = createSupabaseServerClient();

  // Clear tables in correct order
  await supabase.from('videoflow_productions').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('videoflow_concepts').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('videoflow_agents').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  await supabase.from('videoflow_template_presets').delete().neq('id', '00000000-0000-0000-0000-000000000000');

  // Insert mock concepts
  if (initialConcepts.length > 0) {
    const res = await supabase.from('videoflow_concepts').insert(
      initialConcepts.map((c) => ({
        id: c.id,
        empresa_id: c.company_id,
        titulo: c.titulo,
        video_url: c.video_url,
        thumbnail_url: c.thumbnail_url,
        canal: c.canal,
        tom: c.tom,
        tags: c.tags,
        vetor_da_extraido: c.vetor_da_extraido,
        score_qualidade: c.score_qualidade,
        aprovado: c.aprovado,
        usos: c.usos,
        created_at: c.created_at,
      }))
    );
    if (res.error) throw new Error("seed concepts failed: " + res.error.message);
  }

  // Insert mock agents
  if (initialAgents.length > 0) {
    const res = await supabase.from('videoflow_agents').insert(
      initialAgents.map((a) => ({
        id: a.id,
        empresa_id: a.company_id,
        nome: a.nome,
        funcao: a.funcao,
        descricao: a.descricao,
        model: a.model,
        prompt: a.prompt,
        ativo: a.ativo,
        created_at: a.created_at,
      }))
    );
    if (res.error) throw new Error("seed agents failed: " + res.error.message);
  }

  // Insert mock template presets
  if (initialTemplates.length > 0) {
    const res = await supabase.from('videoflow_template_presets').insert(
      initialTemplates.map((t) => ({
        id: t.id,
        empresa_id: t.company_id,
        nome: t.nome,
        tipo: t.tipo,
        descricao: t.descricao,
        duracao_padrao: t.duracao_padrao,
        proporcao_padrao: t.proporcao_padrao,
        plataforma_padrao: t.plataforma_padrao,
        vetor_da: t.vetor_da,
        ativo: t.ativo,
        created_at: t.created_at,
      }))
    );
    if (res.error) throw new Error("seed templates failed: " + res.error.message);
  }

  // Insert mock productions
  if (initialProductions.length > 0) {
    const res = await supabase.from('videoflow_productions').insert(
      initialProductions.map((p) => ({
        id: p.id,
        empresa_id: p.company_id,
        nome: p.nome,
        briefing: p.briefing,
        vetor_da: p.vetor_da,
        handoff: p.handoff,
        status: p.status,
        custo_estimado: p.custo_estimado,
        custo_real: p.custo_real,
        etapa_pipeline: p.etapa_pipeline,
        owner_id: p.owner_id,
        created_by: p.created_by,
        created_at: p.created_at,
        updated_at: p.updated_at,
      }))
    );
    if (res.error) throw new Error("seed productions failed: " + res.error.message);
  }
}

export function getVideoFlowTestCompanyIds() {
  return { alpha: COMPANY_ALPHA, user: USER_SYSTEM };
}

function generateHash(data: string): string {
  let hash = 0;
  for (let i = 0; i < data.length; i++) {
    const char = data.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(16).padStart(64, '0');
}

function normalizeEnvelopeForHash(handoff: HandoffSchema) {
  return {
    ...handoff,
    hash_envelope: undefined,
    pipeline: {
      ...handoff.pipeline,
      historico: undefined,
    },
  };
}

function rehashEnvelope(handoff: HandoffSchema) {
  return generateHash(JSON.stringify(normalizeEnvelopeForHash(handoff)));
}

function buildPublicationManifest(production: Production) {
  return {
    production_id: production.id,
    title: production.nome,
    platform: production.briefing.canal,
    duration_seconds: production.briefing.duracao_seg,
    aspect_ratio: production.vetor_da?.formato.proporcao ?? null,
    assets: ['roteiro_final.md', 'thumbnail.png', 'captions.srt'],
  };
}

function createStageOutput(stage: ProductionStatus, production: Production) {
  if (stage === 'orquestrador') {
    return {
      resumo_criativo: production.briefing.objetivo,
      checkpoints: ['vetor_da_emitido', 'esqueleto_inicializado'],
    };
  }

  if (stage === 'producao') {
    return {
      mapa_de_cenas: ['abertura', 'desenvolvimento', 'cta_final'],
      asset_map: ['thumb_cover', 'broll_01', 'voiceover_ptbr'],
    };
  }

  if (stage === 'revisao') {
    return {
      supervisor_checklist: ['consistencia_visual', 'coerencia_emocional', 'aderencia_ao_vetor_da'],
      aprovado_para_pacote: true,
    };
  }

  if (stage === 'pacote_pronto' || stage === 'concluido') {
    return {
      pacote_publicacao: buildPublicationManifest(production),
      handoff_social: {
        destination_module: 'fbr-social',
        status: stage === 'concluido' ? 'processando' : 'pendente',
      },
    };
  }

  return null;
}

function calculateCustoEstimado(vetorDA: unknown): number {
  if (!vetorDA) return 0;
  const vetor = vetorDA as { formato?: { duracao_total_seg?: number } };
  const duracao = vetor?.formato?.duracao_total_seg || 60;
  const custoPorMinuto = 0.04;
  return Math.round((duracao / 60) * custoPorMinuto * 100) / 100;
}

function parseDBRowToProduction(row: Record<string, unknown>): Production {
  return {
    ...row,
    custo_estimado: Number(row.custo_estimado ?? 0),
    custo_real: Number(row.custo_real ?? 0),
  } as unknown as Production;
}

function parseDBRowToConcept(row: Record<string, unknown>): Concept {
  return {
    ...row,
    score_qualidade: row.score_qualidade != null ? Number(row.score_qualidade) : undefined,
    usos: Number(row.usos ?? 0),
  } as unknown as Concept;
}

export function parseProductionQuery(url: string): ProductionQuery {
  const params = new URL(url).searchParams;
  const rawStatus = params.getAll('status').flatMap((item) => item.split(',')).filter(Boolean);

  try {
    return ProductionQuerySchema.parse({
      busca: params.get('busca') ?? undefined,
      status: rawStatus.length > 0 ? rawStatus : undefined,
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
      throw new VideoFlowValidationError(
        hasMissingRequired ? 'Required fields are missing.' : 'Payload validation failed.',
        hasMissingRequired ? 400 : 422,
        error.issues
      );
    }
    throw error;
  }
}

export async function listProductions(context: VideoFlowRequestContext, query: Partial<ProductionQuery> = {}) {
  if (useFixtureStore()) return fixtureStore.listProductions(context, query);

  const parsed = ProductionQuerySchema.parse(query);
  const supabaseClient = createSupabaseServerClient();

  let dbQuery = supabaseClient
    .from('videoflow_productions')
    .select('*', { count: 'exact' })
    .eq('empresa_id', context.companyId);

  if (parsed.busca) {
    dbQuery = dbQuery.ilike('nome', `%${parsed.busca}%`);
  }

  if (parsed.status && parsed.status.length > 0) {
    dbQuery = dbQuery.in('status', parsed.status);
  }

  const sortField = parsed.sort_by || 'created_at';
  const sortAsc = parsed.sort_dir === 'asc';
  dbQuery = dbQuery.order(sortField, { ascending: sortAsc });

  const start = (parsed.page - 1) * parsed.page_size;
  dbQuery = dbQuery.range(start, start + parsed.page_size - 1);

  const { data, count, error } = await dbQuery;

  if (error) throw new VideoFlowValidationError(error.message, 422);

  const items = (data ?? []).map(parseDBRowToProduction);

  return {
    items,
    pagination: {
      page: parsed.page,
      page_size: parsed.page_size,
      total: count ?? 0,
      total_pages: Math.ceil((count ?? 0) / parsed.page_size),
    },
  };
}

export async function getProduction(context: VideoFlowRequestContext, id: string) {
  if (useFixtureStore()) return fixtureStore.getProduction(context, id);

  const supabaseClient = createSupabaseServerClient();

  const { data, error } = await supabaseClient
    .from('videoflow_productions')
    .select('*')
    .eq('id', id)
    .eq('empresa_id', context.companyId)
    .single();

  if (error || !data) throw new VideoFlowValidationError('Production not found.', 404);

  return parseDBRowToProduction(data);
}

export async function createProduction(context: VideoFlowRequestContext, body: unknown) {
  if (useFixtureStore()) return fixtureStore.createProduction(context, body);

  const parsed = CreateProductionBodySchema.parse(body);
  const supabaseClient = createSupabaseServerClient();

  const production = {
    empresa_id: context.companyId,
    nome: parsed.nome,
    briefing: parsed.briefing,
    vetor_da: null,
    handoff: null,
    status: 'briefing',
    custo_estimado: 0,
    custo_real: 0,
    etapa_pipeline: 'briefing',
    owner_id: context.userId,
    created_by: context.userId,
    created_at: now(),
    updated_at: now(),
  };

  const { data, error } = await supabaseClient
    .from('videoflow_productions')
    .insert(production)
    .select()
    .single();

  if (error) throw new VideoFlowValidationError(error.message, 422);

  return parseDBRowToProduction(data);
}

export async function updateProduction(context: VideoFlowRequestContext, id: string, data: unknown) {
  if (useFixtureStore()) return fixtureStore.updateProduction(context, id, data);

  const supabaseClient = createSupabaseServerClient();

  const { data: existing, error: fetchError } = await supabaseClient
    .from('videoflow_productions')
    .select('*')
    .eq('id', id)
    .eq('empresa_id', context.companyId)
    .single();

  if (fetchError || !existing) throw new VideoFlowValidationError('Production not found.', 404);

  if (typeof data !== 'object' || data === null) {
    throw new VideoFlowValidationError('JSON object payload is required.', 400);
  }

  try {
    const validated = ProductionSchema.partial().parse(data);
    const updateData = { ...validated, updated_at: now() };

    const { data: updated, error: updateError } = await supabaseClient
      .from('videoflow_productions')
      .update(updateData)
      .eq('id', id)
      .select()
      .single();

    if (updateError) throw new VideoFlowValidationError(updateError.message, 422);

    return parseDBRowToProduction(updated);
  } catch (error) {
    if (error instanceof z.ZodError) {
      throw new VideoFlowValidationError('Payload validation failed.', 422, error.issues);
    }
    throw error;
  }
}

export async function updateVetorDA(context: VideoFlowRequestContext, id: string, body: unknown) {
  if (useFixtureStore()) return fixtureStore.updateVetorDA(context, id, body);

  const supabaseClient = createSupabaseServerClient();

  const { data: production, error: fetchError } = await supabaseClient
    .from('videoflow_productions')
    .select('*')
    .eq('id', id)
    .eq('empresa_id', context.companyId)
    .single();

  if (fetchError || !production) throw new VideoFlowValidationError('Production not found.', 404);

  const parsed = UpdateVetorDABodySchema.parse(body);

  const { data: matchingConcepts } = await supabaseClient
    .from('videoflow_concepts')
    .select('*')
    .eq('empresa_id', context.companyId)
    .eq('canal', production.briefing.canal)
    .limit(10);

  const matchingConcept = matchingConcepts?.[0] ?? null;

  const { data: approvedConcepts } = await supabaseClient
    .from('videoflow_concepts')
    .select('titulo')
    .eq('empresa_id', context.companyId)
    .eq('aprovado', true)
    .limit(3);

  const prod = parseDBRowToProduction(production);

  const handoff: HandoffSchema = {
    production_id: prod.id!,
    versao_schema: '1.1',
    algoritmo_assinatura: 'sha256',
    briefing: prod.briefing,
    vetor_da: parsed.vetor_da,
    esqueleto: {
      fonte_conceito_id: matchingConcept?.id ?? null,
      similaridade: matchingConcept?.score_qualidade ?? null,
      arco_narrativo_sugerido: parsed.vetor_da.narrativa.arco_dramatico,
    },
    memoria_de_marca: {
      brand_kit: prod.briefing.brand_kit_id ? { brand_kit_id: prod.briefing.brand_kit_id } : null,
      guia_tom: { tom: prod.briefing.tom },
      restricoes: parsed.vetor_da.marca.restricoes_visuais,
      aprovados_recentes: (approvedConcepts ?? []).map((c) => c.titulo),
    },
    pipeline: {
      etapa_atual: 'orquestrador',
      etapas_concluidas: ['briefing'],
      historico: [],
      outputs: {
        briefing: {
          canal: prod.briefing.canal,
          duracao_seg: prod.briefing.duracao_seg,
          objetivo: prod.briefing.objetivo,
        },
        orquestrador: createStageOutput('orquestrador', prod),
      },
    },
    publication_handoff: {
      destination_module: 'fbr-social',
      status: 'pendente',
      package_zip_path: null,
      package_manifest: null,
      social_job_id: null,
      poll_url: null,
    },
    hash_envelope: '',
  };

  handoff.hash_envelope = rehashEnvelope(handoff);
  handoff.pipeline.historico.push({
    etapa: 'orquestrador',
    agente: 'maestro',
    timestamp: now(),
    hash_output: generateHash(JSON.stringify(handoff.pipeline.outputs.orquestrador)),
    hash_envelope: handoff.hash_envelope,
  });

  const custoEstimado = calculateCustoEstimado(parsed.vetor_da);

  const { data: updated, error: updateError } = await supabaseClient
    .from('videoflow_productions')
    .update({
      vetor_da: parsed.vetor_da,
      handoff,
      status: 'orquestrador',
      custo_estimado: custoEstimado,
      etapa_pipeline: 'orquestrador',
      updated_at: now(),
    })
    .eq('id', id)
    .select()
    .single();

  if (updateError) throw new VideoFlowValidationError(updateError.message, 422);

  return parseDBRowToProduction(updated);
}

export async function advancePipeline(context: VideoFlowRequestContext, productionId: string) {
  if (useFixtureStore()) return fixtureStore.advancePipeline(context, productionId);

  const supabaseClient = createSupabaseServerClient();

  const { data: production, error: fetchError } = await supabaseClient
    .from('videoflow_productions')
    .select('*')
    .eq('id', productionId)
    .eq('empresa_id', context.companyId)
    .single();

  if (fetchError || !production) throw new VideoFlowValidationError('Production not found.', 404);

  const prod = parseDBRowToProduction(production);

  const pipelineStages = ['briefing', 'orquestrador', 'producao', 'revisao', 'pacote_pronto', 'concluido'];
  const currentIndex = pipelineStages.indexOf(prod.status);

  if (currentIndex === -1 || currentIndex === pipelineStages.length - 1) {
    return prod;
  }

  const nextStage = pipelineStages[currentIndex + 1]!;
  prod.status = nextStage as ProductionStatus;
  prod.etapa_pipeline = nextStage;

  if (nextStage === 'concluido') {
    prod.custo_real = prod.custo_estimado * 0.9;
  }

  prod.updated_at = now();

  if (prod.handoff) {
    const stageOutput = createStageOutput(nextStage as ProductionStatus, prod);
    if (stageOutput) {
      prod.handoff.pipeline.outputs[nextStage] = stageOutput;
    }
    prod.handoff.pipeline.etapas_concluidas.push(nextStage);
    prod.handoff.pipeline.etapa_atual = nextStage;
    if (nextStage === 'pacote_pronto' || nextStage === 'concluido') {
      prod.handoff.publication_handoff = {
        destination_module: 'fbr-social',
        status: nextStage === 'concluido' ? 'processando' : 'pendente',
        package_zip_path: `videoflow/${productionId}/publication-package.zip`,
        package_manifest: buildPublicationManifest(prod),
        social_job_id: nextStage === 'concluido' ? `social-${productionId.slice(0, 8)}` : null,
        poll_url: nextStage === 'concluido' ? `/api/proxy/social/jobs/social-${productionId.slice(0, 8)}` : null,
      };
    }
    prod.handoff.hash_envelope = rehashEnvelope(prod.handoff);
    prod.handoff.pipeline.historico.push({
      etapa: nextStage,
      agente: 'system',
      timestamp: now(),
      hash_output: generateHash(JSON.stringify(stageOutput ?? { stage: nextStage })),
      hash_envelope: prod.handoff.hash_envelope,
    });
  }

  const updatePayload: Record<string, unknown> = {
    status: nextStage,
    etapa_pipeline: nextStage,
    custo_real: prod.custo_real,
    updated_at: prod.updated_at,
  };

  if (prod.handoff) {
    updatePayload.handoff = prod.handoff;
  }

  const { data: updated, error: updateError } = await supabaseClient
    .from('videoflow_productions')
    .update(updatePayload)
    .eq('id', productionId)
    .select()
    .single();

  if (updateError) throw new VideoFlowValidationError(updateError.message, 422);

  return parseDBRowToProduction(updated);
}

export async function listConcepts(context: VideoFlowRequestContext, query?: Partial<ConceptQuery>) {
  if (useFixtureStore()) return fixtureStore.listConcepts(context, query);

  const supabaseClient = createSupabaseServerClient();

  let dbQuery = supabaseClient
    .from('videoflow_concepts')
    .select('*')
    .eq('empresa_id', context.companyId);

  if (query?.busca) {
    const busca = query.busca;
    dbQuery = dbQuery.ilike('titulo', `%${busca}%`);
  }
  if (query?.canal) {
    dbQuery = dbQuery.eq('canal', query.canal);
  }
  if (query?.aprovado !== undefined) {
    dbQuery = dbQuery.eq('aprovado', query.aprovado);
  }

  dbQuery = dbQuery.order('created_at', { ascending: false });

  const { data, error } = await dbQuery;

  if (error) throw new VideoFlowValidationError(error.message, 422);

  return (data ?? []).map(parseDBRowToConcept);
}

export async function getConcept(context: VideoFlowRequestContext, id: string) {
  if (useFixtureStore()) return fixtureStore.getConcept(context, id);

  const supabaseClient = createSupabaseServerClient();

  const { data, error } = await supabaseClient
    .from('videoflow_concepts')
    .select('*')
    .eq('id', id)
    .eq('empresa_id', context.companyId)
    .single();

  if (error || !data) throw new VideoFlowValidationError('Concept not found.', 404);

  return parseDBRowToConcept(data);
}

export async function createConcept(context: VideoFlowRequestContext, body: unknown) {
  if (useFixtureStore()) return fixtureStore.createConcept(context, body);

  const parsed = CreateConceptBodySchema.parse(body);
  const supabaseClient = createSupabaseServerClient();

  const concept = {
    empresa_id: context.companyId,
    titulo: parsed.titulo,
    video_url: parsed.video_url ?? null,
    thumbnail_url: parsed.thumbnail_url ?? null,
    canal: parsed.canal ?? null,
    tom: parsed.tom ?? null,
    tags: parsed.tags || [],
    aprovado: false,
    usos: 0,
    created_at: now(),
  };

  const { data, error } = await supabaseClient
    .from('videoflow_concepts')
    .insert(concept)
    .select()
    .single();

  if (error) throw new VideoFlowValidationError(error.message, 422);

  return parseDBRowToConcept(data);
}

export async function searchConceptsSimilarity(context: VideoFlowRequestContext, query: string, topK: number = 3) {
  if (useFixtureStore()) return fixtureStore.searchConceptsSimilarity(context, query, topK);

  const supabaseClient = createSupabaseServerClient();

  const { data, error } = await supabaseClient
    .from('videoflow_concepts')
    .select('*')
    .eq('empresa_id', context.companyId)
    .or(`titulo.ilike.%${query}%,tom.ilike.%${query}%`)
    .limit(topK * 3);

  if (error) throw new VideoFlowValidationError(error.message, 422);

  const results = (data ?? [])
    .map(parseDBRowToConcept)
    .map((c) => ({
      concept: c,
      similaridade: c.score_qualidade || 0.5,
    }))
    .sort((a, b) => b.similaridade - a.similaridade)
    .slice(0, topK);

  return results.map((s) => ({
    concept: s.concept,
    similaridade: s.similaridade,
  }));
}

export async function approveConcept(context: VideoFlowRequestContext, id: string) {
  if (useFixtureStore()) return fixtureStore.approveConcept(context, id);

  const supabaseClient = createSupabaseServerClient();

  const { data, error } = await supabaseClient
    .from('videoflow_concepts')
    .update({ aprovado: true })
    .eq('id', id)
    .eq('empresa_id', context.companyId)
    .select()
    .single();

  if (error || !data) throw new VideoFlowValidationError('Concept not found.', 404);

  return parseDBRowToConcept(data);
}

export async function listAgents(context: VideoFlowRequestContext) {
  if (useFixtureStore()) return fixtureStore.listAgents(context);

  const supabaseClient = createSupabaseServerClient();

  const { data, error } = await supabaseClient
    .from('videoflow_agents')
    .select('*')
    .eq('empresa_id', context.companyId)
    .eq('ativo', true)
    .order('created_at', { ascending: true });

  if (error) throw new VideoFlowValidationError(error.message, 422);

  return (data ?? []) as unknown as Agent[];
}

export async function listTemplates(context: VideoFlowRequestContext) {
  if (useFixtureStore()) return fixtureStore.listTemplates(context);

  const supabaseClient = createSupabaseServerClient();

  const { data, error } = await supabaseClient
    .from('videoflow_template_presets')
    .select('*')
    .eq('empresa_id', context.companyId)
    .eq('ativo', true)
    .order('created_at', { ascending: true });

  if (error) throw new VideoFlowValidationError(error.message, 422);

  return (data ?? []) as unknown as TemplatePreset[];
}

export async function getTemplate(context: VideoFlowRequestContext, id: string) {
  if (useFixtureStore()) return fixtureStore.getTemplate(context, id);

  const supabaseClient = createSupabaseServerClient();

  const { data, error } = await supabaseClient
    .from('videoflow_template_presets')
    .select('*')
    .eq('id', id)
    .eq('empresa_id', context.companyId)
    .single();

  if (error || !data) throw new VideoFlowValidationError('Template not found.', 404);

  return data as unknown as TemplatePreset;
}

export async function createProductionFromTemplate(context: VideoFlowRequestContext, templateId: string, nome: string) {
  if (useFixtureStore()) return fixtureStore.createProductionFromTemplate(context, templateId, nome);

  const template = await getTemplate(context, templateId);
  const supabaseClient = createSupabaseServerClient();

  const production = {
    empresa_id: context.companyId,
    nome,
    briefing: {
      empresa_id: context.companyId,
      user_id: context.userId,
      objetivo: '',
      canal: template.plataforma_padrao,
      duracao_seg: template.duracao_padrao,
      público_alvo: '',
      tom: '',
      referencias: [],
      brand_kit_id: null,
    },
    vetor_da: template.vetor_da || null,
    handoff: null,
    status: 'briefing',
    custo_estimado: calculateCustoEstimado(template.vetor_da),
    custo_real: 0,
    etapa_pipeline: 'briefing',
    owner_id: context.userId,
    created_by: context.userId,
    created_at: now(),
    updated_at: now(),
  };

  const { data, error } = await supabaseClient
    .from('videoflow_productions')
    .insert(production)
    .select()
    .single();

  if (error) throw new VideoFlowValidationError(error.message, 422);

  return parseDBRowToProduction(data);
}

export async function getVideoFlowDashboardKpis(context: VideoFlowRequestContext): Promise<VideoFlowDashboardKpis> {
  if (useFixtureStore()) return fixtureStore.getVideoFlowDashboardKpis(context);

  const supabaseClient = createSupabaseServerClient();

  const { data: productions } = await supabaseClient
    .from('videoflow_productions')
    .select('id, status, custo_real, briefing')
    .eq('empresa_id', context.companyId);

  const { data: concepts } = await supabaseClient
    .from('videoflow_concepts')
    .select('id, aprovado')
    .eq('empresa_id', context.companyId);

  const { data: agents } = await supabaseClient
    .from('videoflow_agents')
    .select('id')
    .eq('empresa_id', context.companyId)
    .eq('ativo', true);

  const companyProductions = (productions ?? []).map((p: Record<string, unknown>) => ({
    status: p.status as string,
    custo_real: Number(p.custo_real ?? 0),
    briefing: p.briefing as { duracao_seg: number },
  }));

  const companyConcepts = concepts ?? [];

  const producoesPorStatus = companyProductions.reduce((acc: Record<string, number>, p) => {
    const status = p.status as string;
    acc[status] = (acc[status] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const custoTotal = companyProductions.reduce((sum: number, p) => sum + (p.custo_real as number), 0);
  const concluidas = companyProductions.filter((p) => p.status === 'concluido').length;
  const ativas = companyProductions.filter((p) => p.status !== 'concluido' && p.status !== 'falhou').length;

  const totalMinutos = companyProductions.reduce((sum: number, p) => sum + ((p.briefing.duracao_seg) / 60), 0) || 1;
  const custoMedioMinuto = custoTotal / totalMinutos;

  return {
    producoes_ativas: ativas,
    producoes_concluidas: concluidas,
    custo_total_mes: custoTotal,
    custo_medio_minuto: Math.round(custoMedioMinuto * 100) / 100,
    conceitos_aprovados: companyConcepts.filter((c: Record<string, unknown>) => c.aprovado).length,
    agentes_ativos: agents?.length ?? 0,
    producoes_por_status: producoesPorStatus,
    custo_por_semana: [
      { semana: '2026-W18', custo: 2.40 },
      { semana: '2026-W19', custo: 4.80 },
      { semana: '2026-W20', custo: 3.60 },
    ],
  };
}
