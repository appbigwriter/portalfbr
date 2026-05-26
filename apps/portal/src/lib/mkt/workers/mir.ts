import { generateObject } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
import { z } from 'zod';
import { createSupabaseServerClient } from '@/lib/supabase-admin';
import type { MktProcessingJob } from '../types';
import type { MktRequestContext } from '../store-db';
import {
  getDiagnosticoByEstrategia,
  getEstrategia,
  listVersoes,
  saveAgentActionLog,
} from '../store-db';
import { emitGeracao } from '../sse';

const openai = createOpenAI({
  apiKey: process.env.ZAI_API_KEY || process.env.OPENAI_API_KEY || 'dummy',
  baseURL: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
});

const MIRSchema = z.object({
  resumo_executivo: z.string().min(1),
  fluxo_captacao: z.array(z.object({
    etapa: z.number().int().min(1),
    nome: z.string(),
    canal: z.string(),
    acao: z.string(),
    ferramenta: z.string(),
    metrica_sucesso: z.string(),
    proxima_etapa_trigger: z.string(),
  })).min(1),
  email_acoes: z.array(z.object({
    nome: z.string(),
    tipo_sequencia: z.enum(['boas_vindas', 'nurture', 'reativacao', 'promocional', 'lancamento']),
    trigger: z.string(),
    qtd_emails: z.number().int().min(1),
    assuntos_sugeridos: z.array(z.string()),
    segmento_alvo: z.string(),
    frequencia: z.string(),
    objetivo_conversao: z.string(),
    prioridade: z.enum(['alta', 'media', 'baixa']),
  })).min(1),
  facebook_leads: z.array(z.object({
    campanha_nome: z.string(),
    objetivo: z.enum(['geracao_leads', 'conversao', 'trafego', 'engajamento', 'mensagens']),
    tipo_formulario: z.enum(['instantaneo', 'redirecionamento', 'messenger']),
    audiencia: z.object({
      tipo: z.enum(['lookalike', 'interest', 'custom', 'retargeting']),
      descricao: z.string(),
      segmentos: z.array(z.string()),
    }),
    campos_formulario: z.array(z.string()),
    isca_digital: z.string(),
    budget_diario_sugerido: z.string(),
    criativos_sugeridos: z.array(z.object({
      formato: z.enum(['imagem', 'video', 'carrossel', 'stories', 'reels']),
      descricao: z.string(),
      cta: z.string(),
    })),
    meta_leads_mes: z.number().int(),
    prioridade: z.enum(['alta', 'media', 'baixa']),
  })).min(1),
  whatsapp_captacao: z.array(z.object({
    estrategia: z.string(),
    tipo_grupo: z.enum(['comunidade', 'grupo_vendas', 'grupo_conteudo', 'lista_transmissao']),
    nicho_grupo: z.string(),
    script_abertura: z.string(),
    script_apresentacao: z.string(),
    isca_digital_grupo: z.string(),
    frequencia_conteudo: z.string(),
    regras_engajamento: z.array(z.string()),
    meta_membros_mes: z.number().int(),
    integracao_crm: z.string(),
    prioridade: z.enum(['alta', 'media', 'baixa']),
  })).min(1),
  parcerias_sugestoes: z.array(z.object({
    perfil_parceiro: z.string(),
    tipo_parceria: z.enum(['indicacao', 'co_marketing', 'afiliado', 'conteudo_conjunto', 'evento']),
    proposito_valor: z.string(),
    modelo_comissionamento: z.string(),
    script_outreach: z.string(),
    canais_contato: z.array(z.string()),
    meta_parcerias_mes: z.number().int(),
    beneficio_mutuo: z.string(),
    prioridade: z.enum(['alta', 'media', 'baixa']),
  })).min(1),
  trafego_pago: z.array(z.object({
    plataforma: z.enum(['google_ads', 'meta_ads', 'linkedin_ads', 'tiktok_ads', 'youtube_ads']),
    tipo_campanha: z.string(),
    objetivo: z.string(),
    segmentacao: z.object({
      detalhamento: z.string(),
      palavras_chave: z.array(z.string()).optional(),
      interesses: z.array(z.string()).optional(),
      negative_keywords: z.array(z.string()).optional(),
    }),
    budget_diario: z.string(),
    budget_mensal: z.string(),
    criativos: z.array(z.object({
      tipo: z.enum(['texto', 'imagem', 'video', 'responsivo']),
      descricao: z.string(),
    })),
    landing_page_sugerida: z.string(),
    meta_cliques_mes: z.number().int(),
    meta_cpl: z.string(),
    prioridade: z.enum(['alta', 'media', 'baixa']),
  })).min(1),
  kpis_frio: z.object({
    meta_leads_frios_mes: z.number().int(),
    meta_cpl_frio: z.string(),
    meta_mql_rate: z.string(),
    meta_parcerias_ativas: z.number().int(),
    meta_grupos_whatsapp: z.number().int(),
    budget_total_mensal: z.string(),
  }),
});

type MirJobPayload = {
  versao?: number;
  gerado_por?: string;
};

export async function processMirGeneration(job: MktProcessingJob, context: MktRequestContext): Promise<void> {
  const payload = job.payload as MirJobPayload | undefined;
  const versaoNum = payload?.versao ?? 1;

  emitGeracao(job.estrategia_id, 10, 'Iniciando geracao do MIR');

  const estrategia = await getEstrategia(job.estrategia_id, context);
  const diagnostico = await getDiagnosticoByEstrategia(job.estrategia_id, context);
  if (!diagnostico) throw new Error('Diagnostico nao encontrado para geracao do MIR.');

  const versoes = await listVersoes(job.estrategia_id, context);
  const versao = versoes.find((v) => v.versao === versaoNum) ?? versoes[0];
  if (!versao) throw new Error('Versao da estrategia nao encontrada.');

  const conteudo = versao.conteudo;
  const persona = diagnostico.persona;
  const swot = diagnostico.swot;

  emitGeracao(job.estrategia_id, 30, 'Gerando MIR com IA');

  const canaisResumo = conteudo.mix_canais.map((c) => `${c.nome} (${c.percentual_alocacao}%)`).join(', ');
  const campanhasResumo = conteudo.campanhas.map((c) =>
    `${c.nome}: ${c.objetivo_smart} [${c.canal}] budget=${c.budget}`
  ).join('\n');
  const kpisResumo = conteudo.kpis.map((k) =>
    `${k.canal}: CAC=${k.cac ?? '-'}, LTV=${k.ltv ?? '-'}, Conv=${k.taxa_conversao ?? '-'}, ROI=${k.roi ?? '-'}`
  ).join('\n');

  const captacaoCtx = conteudo.captacao
    ? `\nCaptacao existente: fontes=${conteudo.captacao.fontes_trafego.join(', ')}, iscas=${conteudo.captacao.iscas_digitais.join(', ')}, metrica=${conteudo.captacao.metrica_principal}`
    : '';
  const parceriasCtx = conteudo.parcerias
    ? `\nParcerias existentes: perfis=${conteudo.parcerias.perfis_parceiros.join(', ')}, modelo=${conteudo.parcerias.modelo_comissionamento}`
    : '';

  const { object } = await generateObject({
    model: openai(process.env.LLM_MODEL || 'gpt-4o'),
    schema: MIRSchema,
    prompt: `Você é um estrategista de captação de leads sênior. Gere um Marketing Ingest Report (MIR) completo com ações concretas para alimentar o CRM com leads frios.

DADOS DA ESTRATÉGIA:
- Nome: ${estrategia.nome}
- Nicho: ${estrategia.nicho ?? 'Nao definido'}
- UVP: ${diagnostico.uvp}
- Score Viabilidade: ${diagnostico.score_viab}/100

PERSONA:
${JSON.stringify(persona, null, 2)}

SWOT:
Forças: ${swot.forcas.join(', ')}
Fraquezas: ${swot.fraquezas.join(', ')}
Oportunidades: ${swot.oportunidades.join(', ')}
Ameaças: ${swot.ameacas.join(', ')}

POSICIONAMENTO:
- Archetype: ${conteudo.posicionamento.brand_archetype}
- Tom de voz: ${conteudo.posicionamento.tom_de_voz}
- UVP: ${conteudo.posicionamento.uvp}
- Posicionamento: ${conteudo.posicionamento.posicionamento_mercado}

MIX DE CANAIS: ${canaisResumo}

CAMPANHAS:
${campanhasResumo}

KPIs:
${kpisResumo}
${captacaoCtx}${parceriasCtx}

REGRAS:
1. RESUMO EXECUTIVO: Síntese em 1 parágrafo de todas as direções de captação para o CRM.
2. FLUXO DE CAPTAÇÃO: 5-8 etapas sequenciais de captação de leads frios (de atração até entrada no CRM). Cada etapa com: nome, canal, ação específica, ferramenta sugerida, métrica de sucesso, e trigger para próxima etapa.
3. EMAIL AÇÕES: 3-5 sequências de email diferentes. Cada uma com trigger claro, segmento alvo, assuntos sugeridos, cadência e objetivo de conversão.
4. FACEBOOK LEADS: 2-4 campanhas de Facebook Lead Ads com audiências detalhadas, tipos de formulário, iscas digitais, budgets e criativos sugeridos.
5. WHATSAPP CAPTAÇÃO: 2-3 estratégias de captação via WhatsApp (grupos, comunidades, broadcast). Cada uma com scripts prontos de abertura e apresentação, regras de engajamento e integração com CRM.
6. PARCERIAS SUGESTÕES: 3-5 sugestões de parcerias com perfis específicos, scripts de outreach prontos, modelo de comissionamento e benefício mútuo.
7. TRÁFEGO PAGO: 2-4 campanhas de tráfego pago (Google Ads, Meta Ads, etc.) com segmentação detalhada, palavras-chave, budgets, criativos e landing pages sugeridas.
8. KPIs DE LEADS FRIOS: Metas mensais realistas para leads frios, CPL, MQL rate, parcerias ativas, grupos WhatsApp e budget total.

Todas as ações devem ser ESPECÍFICAS e EXECUTÁVEIS — nada genérico. Scripts de outreach e mensagens devem estar prontos para uso. Produza em português brasileiro.`,
  });

  emitGeracao(job.estrategia_id, 80, 'Salvando MIR no banco de dados');

  const supabase = createSupabaseServerClient();
  const currentContent = (versao.conteudo ?? {}) as Record<string, unknown>;

  const mirReport = {
    ...object,
    id: crypto.randomUUID(),
    estrategia_id: job.estrategia_id,
    versao: versaoNum,
    generated_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
  };

  const { error: saveError } = await supabase
    .from('mkt_estrategia_versoes')
    .update({
      conteudo: {
        ...currentContent,
        mir_report: mirReport,
        mir_generated_at: new Date().toISOString(),
      },
    })
    .eq('estrategia_id', job.estrategia_id)
    .eq('versao', versaoNum);

  if (saveError) throw new Error(saveError.message);

  await saveAgentActionLog({
    empresa_id: context.companyId,
    slot: 'estrategista',
    acao: 'mir_generated',
    entidade_tipo: 'estrategia',
    entidade_id: job.estrategia_id,
    detalhes: { versao: versaoNum },
    executado_por: payload?.gerado_por ?? context.userId,
  });

  emitGeracao(job.estrategia_id, 100, 'MIR gerado com sucesso');
}
