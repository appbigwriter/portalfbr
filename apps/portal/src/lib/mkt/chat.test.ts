import { describe, expect, it } from 'vitest';
import {
  buildMktChatHistoryTurnSummaries,
  buildMktChatProactiveSuggestions,
  buildMktChatFallbackResponse,
  buildMktChatContextManifest,
  buildMktChatOperationalDigest,
  buildMktChatSystemPrompt,
  createMktChatTextDeltaStream,
  createMktChatSseStream,
  detectMktChatInconsistencyFlags,
  detectMktChatPreferredTone,
  detectMktChatRefinementIntents,
  normalizeMktChatHistory,
  selectChatContextWindow,
  shouldQueueMktChatStrategyRefinement,
  type MktChatContext,
} from './chat';

const estrategiaId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const empresaId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const userId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

function context(): MktChatContext {
  return {
    estrategia: {
      id: estrategiaId,
      user_id: userId,
      empresa_id: empresaId,
      nome: 'Estrategia Contextual',
      nicho: 'SaaS B2B',
      status: 'ativa',
      doc_path: 'uploads/empresa/viabilidade.pdf',
      versao: 2,
    },
    diagnostico: {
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
      nicho: 'SaaS B2B',
      budget_estimado: 'R$ 12.000',
      timeline_estimado: '30 dias',
      aprovado: true,
    },
    versao: {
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
        mix_canais: [{ nome: 'linkedin', percentual_alocacao: 50, justificativa: 'Persona ativa.' }],
        kpis: [{ canal: 'linkedin', cac: 'R$ 420', roi: '3.2x' }],
        campanhas: [
          {
            nome: 'Diagnostico Executivo',
            objetivo_smart: 'Gerar 40 SQLs em 30 dias.',
            mensagens_chave: ['Reduzir CAC'],
            budget: 'R$ 12.000',
            timeline: '30 dias',
            formatos: ['ebook'],
            audiencias_segmentadas: ['Diretores comerciais'],
            canal: 'linkedin',
            prioridade: 1,
          },
        ],
      },
    },
    copy: [
      {
        estrategia_id: estrategiaId,
        versao: 2,
        campanha_nome: 'Diagnostico Executivo',
        tipo: 'headline',
        canal: 'linkedin',
        conteudo: 'Transforme autoridade em pipeline.',
      },
    ],
    leadMagnets: [
      {
        estrategia_id: estrategiaId,
        versao: 2,
        nome: 'Checklist de Pipeline',
        persona_alvo: 'Diretor Comercial',
        funil_estagio: 'topo',
        landing_page: {
          hero: 'Diagnostique seu pipeline',
          beneficios: ['Clareza'],
          social_proof: 'Usado por B2B.',
          cta: 'Baixar checklist',
        },
        nurture_emails: [
          { assunto: 'Diagnostico', corpo: 'Passo um.', dia_envio: 1 },
          { assunto: 'Prioridades', corpo: 'Passo dois.', dia_envio: 3 },
          { assunto: 'Execucao', corpo: 'Passo tres.', dia_envio: 5 },
          { assunto: 'Metricas', corpo: 'Passo quatro.', dia_envio: 7 },
          { assunto: 'Proposta', corpo: 'Passo cinco.', dia_envio: 10 },
        ],
      },
    ],
    calendario: [
      {
        estrategia_id: estrategiaId,
        versao: 2,
        data: '2026-05-14',
        canal: 'linkedin',
        tipo: 'organico',
        tema: 'Quick win de autoridade',
        copy_resumo: 'Post educativo',
        status: 'pendente',
        is_quick_win: true,
      },
    ],
    roadmap: [
      {
        estrategia_id: estrategiaId,
        versao: 2,
        fase: '0-30d',
        item: 'Publicar diagnostico executivo',
        responsavel: 'Marketing',
        ferramenta: 'LinkedIn',
        status: 'pendente',
        alerta_prazo: '2026-05-20',
      },
    ],
    history: [],
  };
}

describe('MKT chat context', () => {
  it('assembles the PRD-required diagnostic, strategy, copy, calendar, and roadmap context', () => {
    const prompt = buildMktChatSystemPrompt(context());

    expect(prompt).toContain('Diagnostico:');
    expect(prompt).toContain('Estrategia:');
    expect(prompt).toContain('Copy e captacao:');
    expect(prompt).toContain('Calendario:');
    expect(prompt).toContain('Roadmap:');
    expect(prompt).toContain('Manifesto do contexto PRD:');
    expect(prompt).toContain('Resumo operacional:');
    expect(prompt).toContain('Historico recente:');
    expect(prompt).toContain('Sinais de inconsistencia:');
    expect(prompt).toContain('Sugestoes proativas:');
    expect(prompt).toContain('Operacoes de refinamento suportadas:');
    expect(prompt).toContain('refinamento versionado');
    expect(prompt).toContain('"budget_estimado":"R$ 12.000"');
    expect(prompt).toContain('"timeline_estimado":"30 dias"');
    expect(prompt).toContain('"status":"aprovado"');
    expect(prompt).toContain('"total_variantes":1');
    expect(prompt).toContain('"total_tarefas":1');
    expect(prompt).toContain('Quick win de autoridade');
    expect(prompt).toContain('Publicar diagnostico executivo');
    expect(prompt).toContain('"landing_hero":"Diagnostique seu pipeline"');
    expect(prompt).toContain('"nurture_emails":[{"dia_envio":1,"assunto":"Diagnostico"}');
  });

  it('includes recent chat history and proactive inconsistency flags in the model prompt', () => {
    const ctx = context();
    ctx.history = [
      {
        id: crypto.randomUUID(),
        estrategia_id: estrategiaId,
        role: 'user',
        conteudo: 'E se reduzirmos o budget pela metade e deixarmos o tom mais irreverente?',
        created_at: '2026-05-13T10:00:00.000Z',
      },
      {
        id: crypto.randomUUID(),
        estrategia_id: estrategiaId,
        role: 'assistant',
        conteudo: 'Redistribua verba para LinkedIn e proteja o quick win.',
        created_at: '2026-05-13T10:00:10.000Z',
      },
    ];
    ctx.versao!.conteudo.mix_canais.push({ nome: 'google_ads', percentual_alocacao: 30, justificativa: 'Captura demanda ativa.' });

    const prompt = buildMktChatSystemPrompt(ctx);

    expect(prompt).toContain('E se reduzirmos o budget pela metade');
    expect(prompt).toContain('Redistribua verba para LinkedIn');
    expect(prompt).toContain('canais da estrategia sem calendario: google_ads');
    expect(prompt).toContain('revisar objetivo e budget da campanha');
    expect(prompt).toContain('Tom de voz preferido:');
    expect(prompt).toContain('"valor":"irreverente"');
    expect(prompt).toContain('"origem":"historico_usuario"');
  });

  it('uses only the latest 20 messages for the model context window', () => {
    const messages = Array.from({ length: 25 }, (_, index) => ({
      id: crypto.randomUUID(),
      estrategia_id: estrategiaId,
      role: index % 2 === 0 ? ('user' as const) : ('assistant' as const),
      conteudo: `Mensagem ${index + 1}`,
      created_at: new Date().toISOString(),
    }));

    const window = selectChatContextWindow(messages);

    expect(window).toHaveLength(20);
    expect(window.at(0)?.conteudo).toBe('Mensagem 6');
    expect(window.at(-1)?.conteudo).toBe('Mensagem 25');
  });

  it('normalizes persisted chat history into chronological conversation order', () => {
    const messages = [
      {
        id: crypto.randomUUID(),
        estrategia_id: estrategiaId,
        role: 'assistant' as const,
        conteudo: 'Resposta mais nova',
        created_at: '2026-05-13T10:00:30.000Z',
      },
      {
        id: crypto.randomUUID(),
        estrategia_id: estrategiaId,
        role: 'user' as const,
        conteudo: 'Pergunta mais antiga',
        created_at: '2026-05-13T10:00:00.000Z',
      },
    ];

    expect(normalizeMktChatHistory(messages).map((message) => message.conteudo)).toEqual([
      'Pergunta mais antiga',
      'Resposta mais nova',
    ]);
  });

  it('builds automatic summaries every 10 chat turns for long context windows', () => {
    const messages = Array.from({ length: 25 }, (_, index) => ({
      id: crypto.randomUUID(),
      estrategia_id: estrategiaId,
      role: index % 2 === 0 ? ('user' as const) : ('assistant' as const),
      conteudo: `Turno ${index + 1}`,
      created_at: new Date().toISOString(),
    }));

    const summaries = buildMktChatHistoryTurnSummaries(messages);

    expect(summaries).toHaveLength(2);
    expect(summaries[0]).toMatchObject({ intervalo: '1-10' });
    expect(summaries[1]).toMatchObject({ intervalo: '11-20' });
    expect(summaries[1]?.resumo).toContain('Turno 20');
    expect(buildMktChatSystemPrompt({ ...context(), history: messages })).toContain('resumos_a_cada_10_turnos');
  });

  it('serializes assistant text as character-level SSE events for the sidebar stream reader', async () => {
    async function* textChunks() {
      yield 'Primeiro ';
      yield 'trecho';
    }

    const reader = createMktChatSseStream(textChunks()).getReader();
    const decoder = new TextDecoder();
    let output = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      output += decoder.decode(value, { stream: true });
    }

    const deltaPayloads = output
      .split('\n\n')
      .map((event) => {
        const eventType = event.split('\n').find((line) => line.startsWith('event: '))?.slice(7);
        const dataLine = event.split('\n').find((line) => line.startsWith('data: '));
        if (eventType !== 'delta' || !dataLine) return '';
        return (JSON.parse(dataLine.slice(6)) as { delta?: string }).delta ?? '';
      })
      .filter(Boolean);

    expect(deltaPayloads.join('')).toBe('Primeiro trecho');
    expect(deltaPayloads.slice(0, 9)).toEqual(['P', 'r', 'i', 'm', 'e', 'i', 'r', 'o', ' ']);
    expect(deltaPayloads.every((delta) => delta.length === 1)).toBe(true);
    expect(output.startsWith('retry: 5000\n\n')).toBe(true);
    expect(output).toContain('id: chat-1-delta');
    expect(output).toContain('id: chat-16-done');
    expect(output).toContain('event: done');
  });

  it('terminates failed assistant streams with an error event followed by done', async () => {
    async function* brokenChunks() {
      yield 'Parcial';
      throw new Error('LLM interrompido');
    }

    const reader = createMktChatSseStream(brokenChunks()).getReader();
    const decoder = new TextDecoder();
    let output = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      output += decoder.decode(value, { stream: true });
    }

    expect(output).toContain('event: delta');
    expect(output).toContain('event: error');
    expect(output).toContain('"message":"LLM interrompido"');
    expect(output.startsWith('retry: 5000\n\n')).toBe(true);
    expect(output).toContain('id: chat-8-error');
    expect(output).toContain('id: chat-9-done');
    expect(output.trim().endsWith('event: done\ndata: {}')).toBe(true);
  });

  it('streams local fallback responses as small deltas for consistent sidebar rendering', async () => {
    const deltas: string[] = [];

    for await (const delta of createMktChatTextDeltaStream('abc')) {
      deltas.push(delta);
    }

    expect(deltas).toEqual(['a', 'b', 'c']);
  });

  it('exposes contextual suggestions and inconsistency flags for the chat sidebar contract', () => {
    const ctx = context();
    ctx.versao!.conteudo.mix_canais.push({ nome: 'google_ads', percentual_alocacao: 30, justificativa: 'Captura demanda ativa.' });

    expect(buildMktChatProactiveSuggestions(ctx)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Diagnostico Executivo'),
        expect.stringContaining('Quick win de autoridade'),
      ]),
    );
    expect(detectMktChatInconsistencyFlags(ctx)).toEqual(
      expect.arrayContaining(['canais da estrategia sem calendario: google_ads']),
    );
  });

  it('builds a deterministic fallback answer when no LLM key is configured', () => {
    const response = buildMktChatFallbackResponse({
      context: context(),
      message: 'Reduza o budget pela metade, ajuste o tom e antecipe o calendario.',
    });

    expect(response).toContain('Resposta contextual provisoria');
    expect(response).toContain('Reduza o budget pela metade');
    expect(response).toContain('Historico considerado: sem historico recente');
    expect(response).toContain('Manifesto PRD: diagnostico=aprovado, estrategia=versao_ativa, copy=1 variantes, captacao=1 lead magnets, calendario=1 itens, roadmap=1 tarefas, historico=0 turnos.');
    expect(response).toContain('Contexto operacional considerado: diagnostico aprovado, score 82');
    expect(response).toContain('Fonte do briefing: uploads/empresa/viabilidade.pdf; nicho SaaS B2B; budget diagnostico R$ 12.000; timeline diagnostico 30 dias.');
    expect(response).toContain('1 variantes; primeira headline/linkedin para Diagnostico Executivo');
    expect(response).toContain('Landing principal: Diagnostique seu pipeline; CTA Baixar checklist; nutricao 5 emails.');
    expect(response).toContain('1 itens; primeiro 2026-05-14 linkedin/organico');
    expect(response).toContain('1 tarefas; primeira 0-30d');
    expect(response).toContain('Sugestoes proativas:');
    expect(response).toContain('Sinais de inconsistencia: nenhum sinal critico');
    expect(response).toContain('Refinamentos detectados: tone_adjustment, budget_redistribution, date_refinement');
    expect(response).toContain('Regra de versao');
    expect(response).toContain('Quick win de autoridade');
    expect(response).toContain('Publicar diagnostico executivo');
    expect(response).toContain('modo de contingencia local');
  });

  it('classifies scenario and refinement requests without mutating historic strategy versions', () => {
    expect(detectMktChatRefinementIntents(
      'Torne a copy mais formal, redistribua verba para Google Ads e ajuste o KPI da campanha.',
    )).toEqual([
      'tone_adjustment',
      'budget_redistribution',
      'strategy_parameter_tuning',
      'copy_variant_generation',
    ]);
  });

  it('derives the PRD preferred voice tone from recent user chat history before falling back to the active strategy', () => {
    expect(detectMktChatPreferredTone(context())).toEqual({
      valor: 'Consultivo',
      origem: 'estrategia_atual',
      estrategia_tom_atual: 'Consultivo',
    });

    const ctx = context();
    ctx.history = [
      {
        id: crypto.randomUUID(),
        estrategia_id: estrategiaId,
        role: 'user',
        conteudo: 'Pode deixar a proxima resposta com tom neutro?',
        created_at: '2026-05-13T10:00:00.000Z',
      },
      {
        id: crypto.randomUUID(),
        estrategia_id: estrategiaId,
        role: 'assistant',
        conteudo: 'Sim, mantenho a versao atual preservada.',
        created_at: '2026-05-13T10:00:10.000Z',
      },
      {
        id: crypto.randomUUID(),
        estrategia_id: estrategiaId,
        role: 'user',
        conteudo: 'Agora torne o tom mais formal para diretores.',
        created_at: '2026-05-13T10:00:20.000Z',
      },
    ];

    expect(detectMktChatPreferredTone(ctx)).toEqual({
      valor: 'formal',
      origem: 'historico_usuario',
      estrategia_tom_atual: 'Consultivo',
    });
    expect(buildMktChatContextManifest(ctx).estrategia).toEqual(expect.objectContaining({
      tom_de_voz_atual: 'Consultivo',
      tom_de_voz_preferido: 'formal',
      tom_de_voz_origem: 'historico_usuario',
    }));
    expect(buildMktChatFallbackResponse({ context: ctx, message: 'Quais proximos passos?' }))
      .toContain('Tom de voz preferido: formal (historico_usuario).');
  });

  it('queues versioned strategy refinement only for actionable chat requests', () => {
    expect(shouldQueueMktChatStrategyRefinement('Torne a copy mais formal e redistribua budget.')).toBe(true);
    expect(shouldQueueMktChatStrategyRefinement('Qual era o budget da campanha?')).toBe(false);
  });

  it('builds a compact operational digest from diagnostic, strategy, copy, calendar, and roadmap', () => {
    expect(buildMktChatOperationalDigest(context())).toEqual({
      diagnostico: expect.stringContaining('budget R$ 12.000'),
      estrategia: expect.stringContaining('campanha Diagnostico Executivo (R$ 12.000)'),
      copy: expect.stringContaining('Transforme autoridade em pipeline.'),
      captacao: expect.stringContaining('landing "Diagnostique seu pipeline" com CTA "Baixar checklist" e 5 emails de nutricao'),
      calendario: expect.stringContaining('Quick win de autoridade'),
      roadmap: expect.stringContaining('Publicar diagnostico executivo'),
    });
  });

  it('builds a PRD context manifest with diagnostic, strategy, copy, calendar, roadmap, and history coverage', () => {
    const ctx = context();
    ctx.history = [
      {
        id: crypto.randomUUID(),
        estrategia_id: estrategiaId,
        role: 'user',
        conteudo: 'Quais proximos passos?',
        created_at: '2026-05-13T10:00:00.000Z',
      },
    ];

    expect(buildMktChatContextManifest(ctx)).toEqual({
      estrategia_id: estrategiaId,
      empresa_id: empresaId,
      briefing_original: 'uploads/empresa/viabilidade.pdf',
      diagnostico: expect.objectContaining({
        status: 'aprovado',
        score_viabilidade: 82,
        persona: 'Diretor Comercial',
        nicho: 'SaaS B2B',
        budget_estimado: 'R$ 12.000',
        timeline_estimado: '30 dias',
      }),
      estrategia: expect.objectContaining({
        status: 'versao_ativa',
        versao: 2,
        canais: 1,
        campanhas: 1,
        kpis: 1,
      }),
      copy: expect.objectContaining({
        total_variantes: 1,
        campanhas_cobertas: ['Diagnostico Executivo'],
        tipos: ['headline'],
      }),
      captacao: expect.objectContaining({
        total_lead_magnets: 1,
        funis: ['topo'],
        landing_pages: 1,
        emails_nutricao: 5,
      }),
      calendario: expect.objectContaining({ total_itens: 1, quick_wins: 1, canais: ['linkedin'] }),
      roadmap: expect.objectContaining({ total_tarefas: 1, fases: ['0-30d'], pendentes: 1 }),
      historico: { turnos_considerados: 1, janela_maxima_turnos: 20 },
    });
  });
});
