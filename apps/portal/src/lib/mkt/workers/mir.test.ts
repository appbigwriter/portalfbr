import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MktDiagnostico, MktEstrategia, MktEstrategiaVersao, MktProcessingJob } from '../types';

const mockState = vi.hoisted(() => ({
  updates: [] as Array<{
    table: string;
    values: Record<string, unknown>;
    filters: Array<{ field: string; value: unknown }>;
  }>,
  logs: [] as Array<Record<string, unknown>>,
  events: [] as Array<{ estrategiaId: string; progress: number; message: string }>,
  generatedObject: {
    resumo_executivo: 'Plano MIR para captacao fria.',
    fluxo_captacao: [{
      etapa: 1,
      nome: 'Atracao fria',
      canal: 'linkedin',
      acao: 'Publicar diagnostico executivo',
      ferramenta: 'LinkedIn',
      metrica_sucesso: '40 leads frios',
      proxima_etapa_trigger: 'Lead baixou isca',
    }],
    email_acoes: [{
      nome: 'Nurture diagnostico',
      tipo_sequencia: 'nurture',
      trigger: 'Download da isca',
      qtd_emails: 3,
      assuntos_sugeridos: ['Diagnostico do pipeline'],
      segmento_alvo: 'Diretores comerciais',
      frequencia: 'A cada 2 dias',
      objetivo_conversao: 'Agendar reuniao',
      prioridade: 'alta',
    }],
    facebook_leads: [{
      campanha_nome: 'Lead Ads Diagnostico',
      objetivo: 'geracao_leads',
      tipo_formulario: 'instantaneo',
      audiencia: {
        tipo: 'interest',
        descricao: 'Executivos B2B',
        segmentos: ['SaaS', 'Vendas'],
      },
      campos_formulario: ['nome', 'email', 'empresa'],
      isca_digital: 'Checklist de Pipeline',
      budget_diario_sugerido: 'R$ 120',
      criativos_sugeridos: [{ formato: 'imagem', descricao: 'Card checklist', cta: 'Baixar' }],
      meta_leads_mes: 120,
      prioridade: 'alta',
    }],
    whatsapp_captacao: [{
      estrategia: 'Comunidade de benchmarks',
      tipo_grupo: 'comunidade',
      nicho_grupo: 'SaaS B2B',
      script_abertura: 'Bem-vindo ao grupo.',
      script_apresentacao: 'Compartilhe seu desafio.',
      isca_digital_grupo: 'Checklist de Pipeline',
      frequencia_conteudo: '2x por semana',
      regras_engajamento: ['Sem spam'],
      meta_membros_mes: 80,
      integracao_crm: 'Enviar interessados ao Click',
      prioridade: 'media',
    }],
    parcerias_sugestoes: [{
      perfil_parceiro: 'Consultoria de vendas',
      tipo_parceria: 'indicacao',
      proposito_valor: 'Troca de leads qualificados',
      modelo_comissionamento: '10% por contrato',
      script_outreach: 'Vamos co-gerar oportunidades?',
      canais_contato: ['linkedin', 'email'],
      meta_parcerias_mes: 3,
      beneficio_mutuo: 'Pipeline compartilhado',
      prioridade: 'media',
    }],
    trafego_pago: [{
      plataforma: 'linkedin_ads',
      tipo_campanha: 'Lead gen',
      objetivo: 'Captar decisores',
      segmentacao: {
        detalhamento: 'Diretores comerciais SaaS',
        palavras_chave: ['crm'],
      },
      budget_diario: 'R$ 180',
      budget_mensal: 'R$ 5.400',
      criativos: [{ tipo: 'texto', descricao: 'Headline direta' }],
      landing_page_sugerida: 'Checklist de Pipeline',
      meta_cliques_mes: 500,
      meta_cpl: 'R$ 45',
      prioridade: 'alta',
    }],
    kpis_frio: {
      meta_leads_frios_mes: 120,
      meta_cpl_frio: 'R$ 45',
      meta_mql_rate: '18%',
      meta_parcerias_ativas: 3,
      meta_grupos_whatsapp: 1,
      budget_total_mensal: 'R$ 8.000',
    },
  },
}));

class FakeUpdateQuery {
  private filters: Array<{ field: string; value: unknown }> = [];

  constructor(
    private readonly table: string,
    private readonly values: Record<string, unknown>,
  ) {}

  eq(field: string, value: unknown) {
    this.filters.push({ field, value });
    return this;
  }

  then<TResult1 = unknown, TResult2 = never>(
    onfulfilled?: ((value: { error: null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ) {
    mockState.updates.push({ table: this.table, values: this.values, filters: this.filters });
    return Promise.resolve({ error: null }).then(onfulfilled, onrejected);
  }
}

vi.mock('@ai-sdk/openai', () => ({
  createOpenAI: vi.fn(() => vi.fn((model: string) => ({ model }))),
}));

vi.mock('ai', () => ({
  generateObject: vi.fn(async () => ({ object: mockState.generatedObject })),
}));

vi.mock('@/lib/supabase-admin', () => ({
  createSupabaseServerClient: () => ({
    from: (table: string) => ({
      update: (values: Record<string, unknown>) => new FakeUpdateQuery(table, values),
    }),
  }),
}));

vi.mock('../sse', () => ({
  emitGeracao: vi.fn((estrategiaId: string, progress: number, message: string) => {
    mockState.events.push({ estrategiaId, progress, message });
  }),
}));

const estrategiaId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const empresaId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const userId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const estrategia: MktEstrategia = {
  id: estrategiaId,
  empresa_id: empresaId,
  user_id: userId,
  nome: 'Estrategia MIR',
  nicho: 'SaaS B2B',
  status: 'ativa',
  versao: 2,
};

const diagnostico: MktDiagnostico = {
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
};

const versao: MktEstrategiaVersao = {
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
    mix_canais: [{ nome: 'linkedin', percentual_alocacao: 60, justificativa: 'Persona ativa.' }],
    captacao: {
      fontes_trafego: ['linkedin'],
      iscas_digitais: ['Checklist de Pipeline'],
      metrica_principal: 'leads frios',
    },
    parcerias: {
      perfis_parceiros: ['Consultorias de vendas'],
      modelo_comissionamento: '10% por contrato',
      acoes_co_marketing: ['webinar'],
    },
    kpis: [{ canal: 'linkedin', cac: 'R$ 420', roi: '3.2x' }],
    campanhas: [{
      nome: 'Diagnostico Executivo',
      objetivo_smart: 'Gerar 40 SQLs em 30 dias.',
      mensagens_chave: ['Reduzir CAC'],
      budget: 'R$ 12.000',
      timeline: '30 dias',
      formatos: ['ebook'],
      audiencias_segmentadas: ['Diretores comerciais'],
      canal: 'linkedin',
      prioridade: 1,
    }],
  },
};

vi.mock('../store-db', () => ({
  getEstrategia: vi.fn(async () => estrategia),
  getDiagnosticoByEstrategia: vi.fn(async () => diagnostico),
  listVersoes: vi.fn(async () => [versao]),
  saveAgentActionLog: vi.fn(async (input: Record<string, unknown>) => {
    mockState.logs.push(input);
    return input;
  }),
}));

import { generateObject } from 'ai';
import { processMirGeneration } from './mir';

describe('processMirGeneration', () => {
  beforeEach(() => {
    mockState.updates.length = 0;
    mockState.logs.length = 0;
    mockState.events.length = 0;
    vi.mocked(generateObject).mockClear();
  });

  it('generates MIR content, persists it in the active strategy version, and logs the agent action', async () => {
    const job: MktProcessingJob = {
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      empresa_id: empresaId,
      estrategia_id: estrategiaId,
      categoria: 'mir_generation',
      status: 'pending',
      tentativas: 0,
      max_tentativas: 3,
      payload: { versao: 2, gerado_por: userId },
    };

    await processMirGeneration(job, { companyId: empresaId, userId: 'worker', moduleSource: 'worker' });

    expect(generateObject).toHaveBeenCalledWith(expect.objectContaining({
      schema: expect.any(Object),
      prompt: expect.stringContaining('Marketing Ingest Report'),
    }));
    expect(mockState.updates).toEqual([
      expect.objectContaining({
        table: 'mkt_estrategia_versoes',
        filters: [
          { field: 'estrategia_id', value: estrategiaId },
          { field: 'versao', value: 2 },
        ],
        values: expect.objectContaining({
          conteudo: expect.objectContaining({
            posicionamento: versao.conteudo.posicionamento,
            mir_report: expect.objectContaining({
              estrategia_id: estrategiaId,
              versao: 2,
              resumo_executivo: 'Plano MIR para captacao fria.',
              kpis_frio: expect.objectContaining({ meta_leads_frios_mes: 120 }),
            }),
            mir_generated_at: expect.any(String),
          }),
        }),
      }),
    ]);
    expect(mockState.logs).toEqual([
      expect.objectContaining({
        empresa_id: empresaId,
        slot: 'estrategista',
        acao: 'mir_generated',
        entidade_tipo: 'estrategia',
        entidade_id: estrategiaId,
        detalhes: { versao: 2 },
        executado_por: userId,
      }),
    ]);
    expect(mockState.events).toEqual([
      { estrategiaId, progress: 10, message: 'Iniciando geracao do MIR' },
      { estrategiaId, progress: 30, message: 'Gerando MIR com IA' },
      { estrategiaId, progress: 80, message: 'Salvando MIR no banco de dados' },
      { estrategiaId, progress: 100, message: 'MIR gerado com sucesso' },
    ]);
  });
});
