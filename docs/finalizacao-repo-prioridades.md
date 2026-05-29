# Finalização Repo-Wide por Prioridade

## Objetivo

Este documento consolida, em ordem de execução prioritária, **todos os recursos que ainda precisam ser desenvolvidos, fechados ou validados** para concluir o projeto FBR Portal em conformidade com os PRDs.

Ordem de execução definida:

1. `FBR-MKT`
2. `FBR-Leads`
3. `FBR-Click`
4. `FBR-Sales`
5. `FBR-Redação`
6. `FBR-Design`
7. `FBR-Social`
8. `FBR-Finance`

Fora deste plano:

- `Oráculo`: já está pronto funcionalmente; falta apenas integração final na UI do portal.
- `FBR-VideoFlow`: será tratado em um plano separado.

## Fontes oficiais

- [DOCUMENTO_GERAL.md](C:/Projetos/1FBRPortal/fbrportal/fbr-portal-docs/00_GERAL/DOCUMENTO_GERAL.md)
- [TASKLIST_GERAL.md](C:/Projetos/1FBRPortal/fbrportal/fbr-portal-docs/TASKLIST_GERAL.md)
- [FBR-MKT PRD/SPEC](C:/Projetos/1FBRPortal/fbrportal/fbr-portal-docs/05_MKT/PRD_SPEC_TASKLIST.md)
- [FBR-Leads PRD/SPEC](C:/Projetos/1FBRPortal/fbrportal/fbr-portal-docs/04_LEADS/PRD_SPEC_TASKLIST.md)
- [FBR-Click PRD](C:/Projetos/1FBRPortal/fbrportal/fbr-portal-docs/02_CLICK/PRD.md)
- [FBR-Click SPEC/TASKLIST](C:/Projetos/1FBRPortal/fbrportal/fbr-portal-docs/02_CLICK/SPEC_TASKLIST.md)
- [FBR-Sales PRD/SPEC](C:/Projetos/1FBRPortal/fbrportal/fbr-portal-docs/07_SALES/PRD_SPEC_TASKLIST.md)
- [FBR-Redação PRD/SPEC](C:/Projetos/1FBRPortal/fbrportal/fbr-portal-docs/06_REDACAO/PRD_SPEC_TASKLIST.md)
- [FBR-Design PRD/SPEC](C:/Projetos/1FBRPortal/fbrportal/fbr-portal-docs/10_DESIGN/PRD_SPEC_TASKLIST.md)
- [FBR-Social PRD/SPEC](C:/Projetos/1FBRPortal/fbrportal/fbr-portal-docs/08_SOCIAL/PRD_SPEC_TASKLIST.md)
- [FBR-Finance PRD/SPEC](C:/Projetos/1FBRPortal/fbrportal/fbr-portal-docs/03_FINANCE/PRD_SPEC_TASKLIST.md)

## Critério global de projeto finalizado

O projeto só pode ser considerado finalizado quando:

- `npm run lint` estiver verde
- `npm run typecheck` estiver verde
- `npm test` estiver verde
- cada módulo abaixo estiver funcionalmente alinhado ao seu PRD/SPEC
- integrações entre módulos estiverem válidas por contrato e fluxo real
- não houver placeholder crítico, hardcode operacional ou rota simulada nos fluxos principais
- existir evidência final por módulo de `feature -> código -> teste -> status`

## Dependência transversal obrigatória

### Portal UI / Oráculo

Mesmo fora da fila principal de módulos, este item precisa ser concluído antes do encerramento final do projeto:

- integrar o módulo Oráculo à shell do portal
- expor entrypoint claro na navegação principal
- validar estados de carregamento, vazio, erro e sessão
- garantir consistência visual com os demais módulos
- validar notificações, layout responsivo e integração com o contexto do portal

---

## 1. FBR-MKT

**Objetivo de fechamento:** entregar o fluxo completo de inteligência de marketing do intake até export e handoff para `Click`.

### Recursos a desenvolver / fechar

- fundação de dados, RLS, branding por empresa, papéis e isolamento multi-tenant
- intake wizard com upload `PDF/DOCX`, validação MIME/extensão/tamanho, storage real e status de processamento
- fluxo de progresso SSE do intake com etapas visuais consistentes
- worker de extração do documento com geração de SWOT, persona, UVP, score de viabilidade e justificativa
- tela de revisão/aprovação do diagnóstico
- geração da `Estratégia Master` com posicionamento, arquétipo, tom de voz, mix de canais, KPIs e campanhas
- versionamento da estratégia com snapshots imutáveis
- módulo de copywriting por campanha
- geração de `lead magnets`
- geração de `landing pages`
- geração de `5-7 nurture emails` por lead magnet
- calendário editorial de `90 dias`, distinguindo orgânico vs pago e destacando quick wins
- roadmap operacional `0-30d`, `30-60d`, `60-90d`
- chat contextual com histórico, sugestões, streaming e contexto combinado de diagnóstico + estratégia + copy + calendário + roadmap
- exportação real em `PDF`
- exportação real em `PPTX`
- histórico de exportações com download assinado
- bridge `strategy.exported` para `FBR-Click`
- notificações operacionais do módulo
- observabilidade de agentes, filas, jobs e falhas
- fechamento arquitetural de fila/SSE/rate-limit conforme o PRD

### Integrações obrigatórias

- `MKT -> Click` via `strategy.exported`
- `Design -> MKT` para branding e assets exportáveis quando aplicável

### Evidência mínima de done

- upload -> diagnóstico -> aprovação -> estratégia -> copy -> calendário -> roadmap -> export -> click handoff funcionando
- testes de contrato e testes dos artefatos principais

### Evidência registrada em 2026-05-13

- `MKT -> Click`: contrato `strategy.exported` validado por teste ponta a ponta em memória, com bridge configurada retornando `sent` em vez de `skipped`.
- Chat contextual: prompt/fallback agora serializam diagnóstico, estratégia, copy/captação, calendário, roadmap, histórico recente, sugestões proativas e flags de inconsistência.
- Arquitetura operacional: `queue-status` agora é escopado por empresa, e a agregação de filas cobre `mkt:upload`, `mkt:estrategia`, `mkt:copy`, `mkt:calendario` e `mkt:export`.
- Campanhas MKT: rota legada `/api/proxy/mkt/campaigns` deixa de retornar vazio/`Not implemented` e passa a projetar campanhas geradas nos snapshots de estratégia.
- Gates: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run test` e `npm.cmd run build` passaram na raiz.

### Evidência complementar registrada em 2026-05-13

- Bridge `strategy.exported`: recorte `src/lib/mkt/export.test.ts` + `src/app/api/proxy/click/click-routes.test.ts` passou com 11 testes, comprovando POST configurado para Click e audit cross-module.
- Chat/status MKT: testes de rota cobrem `GET/POST /chat` com sugestoes/flags, persistencia user+assistant e SSE; `GET /status` cobre polling e SSE com bootstrap persistido e headers de seguranca.
- Chat contextual: `GET /api/proxy/mkt/estrategias/{id}/chat` também expõe sugestões e flags contextuais para a sidebar; fallback local usa deltas incrementais no mesmo contrato SSE do stream LLM.
- Chat sidebar: componente agora cobre o atalho `Ctrl+K` previsto no PRD e tem teste de renderização de suggestions/flags e consumo de deltas SSE no contrato da UI.
- SSE/status MKT: `GET /api/proxy/mkt/estrategias/{id}/status` agora prefere estado derivado de jobs persistidos sobre evento live em memória quando o persistido for mais recente, e consulta jobs por empresa.
- Arquitetura operacional MKT: topologia de filas agora inclui `mkt:fbr_click`; a constraint da migration aceita `fbr_click_delivery`; o worker preserva export concluido e cria job retry separado quando o Click falha apos a geracao do artefato.
- Evidencia de teste: `npm.cmd --workspace @fbr/portal test -- src/lib/mkt/queue.test.ts src/app/api/proxy/mkt/worker/route.test.ts` passou com 4 testes, cobrindo topologia e retry downstream.
- Gates desta correcao: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run test` e `npm.cmd run build` passaram.
- Build final: `/leads/campaigns` foi marcado como rota dinâmica para evitar prerender com consulta Supabase runtime de campanhas MKT sem schema local aplicado.
- Story agregadora `docs/stories/2.5.fbr-mkt-conformity-alignment.md` foi fechada como `Completed`; os próximos gaps formais ficam nos módulos seguintes da fila (`Leads`, `Click`, `Sales`, etc.).

### Evidencia complementar registrada em 2026-05-22 - fechamento MKT atual

- Bridge `strategy.exported`: contrato configurado MKT -> worker -> Click route/store/audit passou novamente com 2 testes, sem `skipped` e sem retry quando o audit write e bem-sucedido.
- Chat contextual: copy, captacao, calendario e roadmap agora sao filtrados para a versao ativa antes de montar e cachear o contexto operacional, impedindo que artefatos de versoes antigas entrem no prompt/fallback.
- Arquitetura operacional MKT: observabilidade compartilhada (`dashboard`, `agents`, `agent-logs`, `notifications`) agora falha fechado quando o limitador persistente fica indisponivel, sem consultar ou mutar stores operacionais.
- Evidencia de teste: recut MKT `bridge/chat/queue/SSE/status/rate-limit/runtime` passou com 58 testes; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` passaram, com portal reportando 74 arquivos/303 testes verdes e 1 arquivo Supabase skipado por configuracao.
- Proximo foco objetivo pelo backlog formal: manter MKT apenas em regressao e seguir a revisao/fechamento dos demais modulos parciais, com FBR-Leads e FBR-Click como primeiras revalidacoes de integracao.

### Evidencia complementar registrada em 2026-05-28 - fechamento operacional MKT

- Bridge `strategy.exported`: recorte `strategy-exported-click-bridge.contract.test.ts`, `export.test.ts` e `worker/route.test.ts` passou com 16 testes, mantendo entrega configurada MKT -> worker -> rota/store/audit Click sem `skipped`.
- Chat contextual: recorte `chat.test.ts`, rota `/chat` e `ChatSidebar` passou com 32 testes, mantendo diagnostico, estrategia ativa, copy/captacao, calendario, roadmap, historico, sugestoes/flags e SSE terminal consistente.
- Arquitetura operacional MKT: o worker agora falha/retry categorias persistidas desconhecidas em `mkt_processing_jobs` em vez de apenas registrar warning e marcar o job como `done`, preservando observabilidade de drift de fila/contrato.
- MIR operacional: o teste do worker MIR foi alinhado ao slot persistido atual `mir`, mantendo a evidencia do action log coerente com a implementacao vigente.
- Evidencia de teste: recut MKT `bridge/export/worker/chat/queue/SSE/status/rate-limit/runtime` passou com 78 testes; lint focado do worker passou; `npm.cmd --workspace @fbr/portal run typecheck` passou; gates amplos `npm.cmd run lint`, `npm.cmd test` e `npm.cmd run build` passaram, com portal reportando 89 arquivos/352 testes verdes e 1 arquivo Supabase skipado por configuracao.
- Parcial: nao foi feita revisao repo-wide completa nesta rodada; proximo foco objetivo permanece revisar hardcodes/contratos nos demais modulos conforme PRDs, mantendo MKT em regressao.

### Evidência complementar registrada em 2026-05-14

- Bridge `strategy.exported`: recorte `src/lib/mkt/export.test.ts` + `src/app/api/proxy/mkt/worker/route.test.ts` + `src/app/api/proxy/click/click-routes.test.ts` passou com 14 testes, revalidando delivery configurado para Click sem `skipped`.
- Chat contextual: recorte `src/lib/mkt/chat.test.ts` + `src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts` + `src/app/mkt/_components/ChatSidebar.test.tsx` passou com 16 testes, revalidando contexto diagnóstico + estratégia + copy/captação + calendário + roadmap e SSE `delta/done`.
- Arquitetura operacional MKT: worker agora faz claim persistente condicional `pending -> processing` com filtro `id + status`, evitando processamento duplicado em execuções concorrentes.
- Evidência de teste: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/worker/route.test.ts src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts` passou com 11 testes.
- Gates desta execução: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` passaram.

### Evidencia complementar registrada em 2026-05-14 - execucao atual

- Bridge `strategy.exported`: recorte `src/lib/mkt/export.test.ts` + `src/app/api/proxy/mkt/worker/route.test.ts` + `src/app/api/proxy/click/click-routes.test.ts` passou com 15 testes, comprovando novamente delivery configurado para Click sem `skipped`.
- Chat contextual: SSE do chat agora serializa todos os chunks como deltas de um caractere, tanto no fallback local quanto no caminho LLM text-stream, mantendo reconstrucao correta na sidebar.
- Arquitetura operacional MKT: jobs persistidos `fbr_click_delivery` agora derivam estado SSE como trabalho do `exportador_bot`, com progresso 95 em processamento e mensagem explicita de envio ao FBR-Click.
- Evidencia de teste: recorte de chat passou com 19 testes; recorte operacional `sse/queue/status/worker` passou com 12 testes.
- Gates desta execucao: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` passaram.

### Evidencia complementar registrada em 2026-05-14 - execucao atual 2

- Bridge `strategy.exported`: recorte `src/lib/mkt/export.test.ts` + `src/app/api/proxy/mkt/worker/route.test.ts` + `src/app/api/proxy/click/click-routes.test.ts` passou com 16 testes, revalidando delivery configurado para Click sem `skipped`.
- Chat contextual: recorte `src/lib/mkt/chat.test.ts` + `src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts` + `src/app/mkt/_components/ChatSidebar.test.tsx` passou com 20 testes, revalidando contexto de diagnostico + estrategia + copy/captacao + calendario + roadmap e streaming SSE consistente.
- Arquitetura operacional MKT: `GET /api/proxy/mkt/estrategias/{id}/status` agora continua consultando jobs persistidos durante o stream SSE, alem do bootstrap inicial, reduzindo dependencia de eventos em memoria.
- Evidencia de teste: recorte operacional `src/lib/mkt/sse.test.ts` + `src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts` + `src/lib/mkt/queue.test.ts` + `src/lib/mkt/security.test.ts` passou com 14 testes.
- Gates desta execucao: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` passaram.

### Evidencia complementar registrada em 2026-05-14 - execucao atual 3

- Arquitetura operacional MKT: o worker agora filtra jobs `pending` por `next_attempt_at IS NULL OR next_attempt_at <= now` antes de `order/limit`, impedindo que linhas antigas ainda em backoff ocupem todo o lote e bloqueiem jobs prontos.
- Evidencia de teste: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/worker/route.test.ts` passou com 4 testes, incluindo assercao do filtro persistido de elegibilidade antes do batch.
- Revisao repo-wide curta: a varredura por `TODO`, `Not implemented`, `skipped`, `mock`, `placeholder` e `hardcode` encontrou proximos gaps relevantes fora do MKT em stories/modulos ainda parciais ou bloqueados, especialmente Leads/Click/Sales e stories Finance/Redacao em `Draft/NO-GO`; nada foi marcado como concluido sem codigo + teste.
- Gates desta execucao: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` passaram.

### Evidencia complementar registrada em 2026-05-14 - execucao atual 4

- Arquitetura operacional MKT: o rate limit das rotas MKT deixou de usar fallback em memoria por processo; `checkPersistentRateLimit` agora depende do RPC Supabase `mkt_consume_rate_limit` e falha fechado com resposta observavel `RATE_LIMIT_UNAVAILABLE`/503 quando a infraestrutura persistente nao esta disponivel.
- Evidencia de teste: `npm.cmd --workspace @fbr/portal test -- src/lib/mkt/security.test.ts src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts` passou com 12 testes, cobrindo RPC persistido, falha fechada e contratos operacionais adjacentes.
- Gates desta execucao: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` passaram.

### Evidencia complementar registrada em 2026-05-14 - execucao atual 5

- Bridge `strategy.exported`: recorte `src/lib/mkt/export.test.ts` + `src/app/api/proxy/mkt/worker/route.test.ts` + `src/app/api/proxy/click/click-routes.test.ts` passou com 16 testes, revalidando delivery configurado para Click sem `skipped`.
- Chat contextual: recorte `src/lib/mkt/chat.test.ts` + `src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts` + `src/app/mkt/_components/ChatSidebar.test.tsx` passou com 23 testes, revalidando contexto de diagnostico + estrategia + copy/captacao + calendario + roadmap e streaming SSE consistente.
- Arquitetura operacional MKT: o worker agora persiste `updated_at` ao finalizar jobs, e o status SSE ordena jobs pelo timestamp de ciclo de vida mais recente (`completed_at`, `failed_at`, `updated_at`, `started_at`, `created_at`) para evitar observabilidade stale.
- Evidencia de teste: `npm.cmd --workspace @fbr/portal test -- src/lib/mkt/sse.test.ts src/app/api/proxy/mkt/worker/route.test.ts src/lib/mkt/queue.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts` passou com 20 testes.
- Gates desta execucao: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` passaram; `npm.cmd test` executou 45 arquivos/161 testes no portal.
- Revisao repo-wide curta: o backlog formal continua apontando o proximo foco para FBR-Leads `docs/stories/3.1.2.fbr-leads-scoring-icp-pipeline.md`; FBR-MKT nao tem gap funcional novo conhecido apos esta correcao.

### Evidencia complementar registrada em 2026-05-19

- Bridge `strategy.exported`: recorte direto/worker `src/lib/mkt/export.test.ts` + `src/app/api/proxy/mkt/worker/route.test.ts` passou dentro do recorte combinado MKT, mantendo envio configurado sem `skipped`.
- Chat contextual: rota agora aceita `OPENROUTER_API_KEY` ou `OPENAI_API_KEY` para o caminho LLM e preserva fallback local e fallback de SDK text-stream no mesmo contrato SSE `delta/done`.
- Arquitetura operacional MKT: `checkPersistentRateLimit` voltou a falhar fechado (`allowed: false`, `remaining: 0`, `unavailable: true`) quando o RPC Supabase esta indisponivel, evitando bypass do limitador persistente.
- Evidencia de teste: `npm.cmd --workspace @fbr/portal test -- src/lib/mkt/security.test.ts src/lib/mkt/export.test.ts src/app/api/proxy/mkt/worker/route.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx` passou com 36 testes.
- Bloqueio concreto: `src/app/api/proxy/click/click-routes.test.ts` nao completa neste sandbox porque chamadas Supabase externas falham com `EACCES`; sem `.env.local`, o mesmo arquivo falha antes por `SUPABASE_URL` ausente. Isso bloqueia apenas a revalidacao Click real neste ambiente, nao o contrato MKT direto/worker.
- Gates amplos atuais: `npm.cmd --workspace @fbr/portal run typecheck`, `npm.cmd --workspace @fbr/portal run lint` e `npm.cmd --workspace @fbr/portal test` seguem vermelhos por divida repo-wide fora deste patch, principalmente chamadas async nao aguardadas em Click/Leads/Sales/Social/Redacao, testes Supabase sem env/rede, teste de FinanceShell sem botao `Incluir Agente`, e 126 erros de lint espalhados por modulos.

### Evidencia complementar registrada em 2026-05-19 - execucao atual

- Bridge `strategy.exported`: recorte `src/lib/mkt/export.test.ts` + `src/app/api/proxy/mkt/worker/route.test.ts` passou com 11 testes, revalidando entrega direta, worker, endpoint configurado, retry e ausencia de `skipped` quando ha endpoint configurado/derivado.
- Chat contextual: prompt, fallback local, digest operacional e manifesto PRD compacto incluem `nicho`, `budget_estimado`, `timeline_estimado` e fonte do briefing (`doc_path`) do diagnostico/estrategia, alem de estrategia, copy/captacao, calendario, roadmap, historico, sugestoes e flags.
- Evidencia de teste: `npm.cmd --workspace @fbr/portal test -- src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx` passou com 24 testes; o recorte combinado `src/lib/mkt/export.test.ts src/app/api/proxy/mkt/worker/route.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx` passou com 35 testes.
- Arquitetura operacional MKT: `queue-status` agora diferencia jobs persistidos `pending` em `ready` vs `delayed` usando `next_attempt_at`, deixando backoff/retry observavel na API e na tela de agentes.
- Evidencia de teste: `npm.cmd --workspace @fbr/portal test -- src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/worker/route.test.ts` passou com 22 testes.
- Typecheck atual: `npm.cmd --workspace @fbr/portal run typecheck` segue vermelho por divida repo-wide em Click/Leads/Sales/Social/Redacao, headers async de portal-api, Redis env typing e nullability de workers/tests; nao houve erro novo nos arquivos MKT alterados nesta execucao.
- Parcial/blocker: `npm.cmd --workspace @fbr/portal run typecheck` foi reexecutado e segue vermelho por divida repo-wide fora deste patch, principalmente promises nao aguardadas em Click/Leads/Sales, exports/tipos de Click, headers async em portal-api, tipos Social/Redis e worker nullability. O Click E2E Supabase permanece bloqueado pelo ambiente conforme evidencia anterior.

### Evidencia complementar registrada em 2026-05-19 - execucao atual 2

- Bridge `strategy.exported`: recorte `src/lib/mkt/export.test.ts` + `src/app/api/proxy/mkt/worker/route.test.ts` + `src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts` passou dentro do recorte combinado, revalidando envio configurado sem `skipped`.
- Chat contextual: recorte `src/lib/mkt/chat.test.ts` + `src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts` + `src/app/mkt/_components/ChatSidebar.test.tsx` passou dentro do recorte combinado, mantendo manifesto PRD, contexto diagnostico/estrategia/copy/calendario/roadmap e SSE `delta/done`.
- Arquitetura operacional MKT: `POST /api/proxy/mkt/estrategias/{id}/report-outputs` deixou de executar geracao async no processo da request; agora usa rate limit persistente, enfileira `report_outputs` em `mkt_processing_jobs`, o worker processa a categoria, persiste outputs na versao e SSE expoe o job como estado do `estrategista_bot`.
- Evidencia de teste: `npm.cmd --workspace @fbr/portal test -- src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/migrations.test.ts src/app/api/proxy/mkt/estrategias/[id]/report-outputs/route.test.ts src/app/api/proxy/mkt/worker/route.test.ts` passou com 25 testes; recorte combinado bridge/chat/runtime passou com 55 testes.
- Lint focado: `npx.cmd eslint` nos arquivos alterados desta execucao passou.
- Typecheck atual: `npm.cmd --workspace @fbr/portal run typecheck` segue vermelho por divida repo-wide fora deste patch em Click/Leads/Sales/Social/Redacao, portal-api headers async, Redis env typing e Click context export drift; nao houve erro apontando para os arquivos MKT alterados nesta execucao.

### Evidencia complementar registrada em 2026-05-19 - execucao atual 3

- Bridge `strategy.exported`: recorte direto/worker/contrato Click audit passou novamente dentro do recorte combinado, mantendo envio configurado sem `skipped`.
- Chat contextual: recorte `chat.test.ts`, rota `/chat` e `ChatSidebar` passou com 24 testes, mantendo diagnostico + estrategia + copy/captacao + calendario + roadmap + historico e SSE `delta/done`.
- Arquitetura operacional MKT: topologia `queue-status` agora inclui `mkt:onboarding`, alinhando o sexto slot de agente exibido na tela de agentes a um estado operacional observavel. Nao foi criada categoria/worker de onboarding porque o PRD define o slot, mas nao um processor BullMQ dedicado.
- Evidencia de teste: recorte combinado MKT passou com 55 testes; `src/lib/mkt/queue.test.ts` passou com 3 testes; `npx.cmd eslint apps/portal/src/lib/mkt/queue.ts apps/portal/src/lib/mkt/queue.test.ts` passou.
- Typecheck atual: `npm.cmd --workspace @fbr/portal run typecheck` segue vermelho por divida repo-wide fora deste patch em Sidebar, Click, Sales, Redacao, Social, portal-api headers async, Redis env typing e workers/tests legados; nao houve erro apontando para `src/lib/mkt/queue.ts`.

### Evidencia complementar registrada em 2026-05-19 - execucao atual 4

- Bridge `strategy.exported`: contrato configurado foi fortalecido para nao mockar o store do Click; o teste agora chama `emitStrategyExportedEvent`, entra na rota real `/api/proxy/click/events`, usa o store real, le a auditoria real da rota `/api/proxy/click/audit`, e mocka Supabase apenas como limite externo.
- Idempotencia: duas entregas configuradas do mesmo `strategy.exported` retornam `{ status: 'sent', statusCode: 202 }`, criam um anchor deal auditavel e mantem apenas um `cross_module_event`; nenhum caminho configurado retorna `skipped`.
- Evidencia de teste: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts` passou com 1 teste; recorte combinado `src/lib/click/store.test.ts src/lib/mkt/export.test.ts src/app/api/proxy/mkt/worker/route.test.ts src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/click/click-route-guards.test.ts` passou com 65 testes.
- Gates desta execucao: `npx.cmd eslint apps/portal/src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts` passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Proximo gap objetivo: com a bridge real validada, a ordem obrigatoria permite continuar pelo chat contextual do MKT e depois pela arquitetura operacional restante, sem marcar os blockers de Click (`deal.closed`, documentos/archive, route import guards e matriz final) como concluidos.

### Evidencia complementar registrada em 2026-05-19 - execucao atual 5

- Bridge `strategy.exported`: `src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts` passou novamente, mantendo o caminho configurado MKT -> Click via rota/store/audit real sem `skipped`.
- Chat contextual: `src/lib/mkt/chat.test.ts`, rota de chat e `ChatSidebar` passaram com 24 testes, preservando contexto diagnostico + estrategia + copy/captacao + calendario + roadmap + historico e SSE `delta/done`.
- Arquitetura operacional MKT: `queue-status` e `status`/SSE de estrategia agora usam o rate limit persistente `observability`, com headers de rate limit nas respostas JSON/SSE e falha pelo mesmo caminho observavel do limiter Supabase.
- Evidencia de teste: recorte operacional `queue-status/status/security/queue/sse` passou com 18 testes; recorte combinado bridge/chat/runtime/Click passou com 74 testes; lint focado dos arquivos MKT alterados passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Parcial/blocker: `npm.cmd --workspace @fbr/portal run lint` segue vermelho por 118 erros repo-wide antigos fora desta fatia, principalmente unused vars e `any` explicito em Admin, Click UI, Finance, Leads, MKT legado/workers, RBAC, Redacao, Sales, Social, Redis e workers.

### Evidencia complementar registrada em 2026-05-19 - execucao atual 6

- Bridge `strategy.exported`: contrato real-route/store/audit foi revalidado antes da mudanca de chat; o caminho configurado segue retornando `{ status: 'sent', statusCode: 202 }` e nao entra em `skipped`.
- Chat contextual: o manifesto PRD agora inclui `tom_de_voz_preferido`, derivado do historico recente do usuario antes de cair no tom da estrategia ativa; prompt, digest operacional e fallback local tambem serializam essa preferencia sem mutar versoes historicas.
- Arquitetura operacional MKT: revisao confirmou que fila/jobs, cache de chat, notificacoes, rate limit e bootstrap/polling SSE seguem persistidos ou persist-first; nao foi aberto novo patch operacional nesta rodada.
- Evidencia de teste: `npm.cmd --workspace @fbr/portal test -- src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx` passou com 25 testes; recorte combinado bridge/chat/runtime/Click passou com 71 testes; `npm.cmd --workspace @fbr/portal run typecheck` passou; lint focado em `chat.ts`/`chat.test.ts` passou.
- Proximo gap objetivo: apos esta revalidacao MKT, a fila obrigatoria aponta para revisar hardcodes/contratos remanescentes nos demais modulos, com foco inicial nos blockers Click/Leads ja registrados.

### Evidencia complementar registrada em 2026-05-19 - execucao atual 7

- Bridge `strategy.exported`: recorte obrigatório foi revalidado com rota/store/audit real do Click e segue sem retorno `skipped`.
- Chat contextual: recorte de `chat.ts`, rota `/chat` e `ChatSidebar` passou, mantendo contexto de diagnostico + estrategia + copy/captacao + calendario + roadmap e SSE consistente.
- Arquitetura operacional MKT: `queue.ts` deixou de expor o registry morto `registerProcessor`/`Map` de processo; o contrato publico da fila agora aponta apenas para jobs persistidos e dispatch real do worker.
- Evidencia de teste: `npm.cmd --workspace @fbr/portal test -- src/lib/mkt/queue.test.ts` passou com 4 testes; recorte bridge/chat/runtime passou com 45 testes; lint focado nos arquivos tocados passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Parcial/blocker: `npm.cmd --workspace @fbr/portal run lint` segue vermelho por 118 erros repo-wide antigos fora desta fatia, principalmente unused vars e `any` explicito nos modulos Admin, Click UI, Finance, Leads, MKT legado/workers, RBAC, Redacao, Sales, Social, Redis e workers.
- Proximo gap objetivo: avancar para a revisao dos demais modulos conforme a ordem obrigatoria, sem reabrir MKT salvo regressao objetiva.

### Evidencia complementar registrada em 2026-05-21 - execucao atual

- Bridge `strategy.exported`: `src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts` passou novamente; a bridge configurada entra na rota/store/audit real do Click, retorna `{ status: 'sent', statusCode: 202 }` e nao usa `skipped`.
- Chat contextual MKT: recorte `chat.ts`, rota `/chat` e `ChatSidebar` passou com 28 testes, mantendo diagnostico + estrategia + copy/captacao + calendario + roadmap + historico e SSE `delta/done`.
- Leads agent/report evidence: agentes, logs e relatorios sairam do import legado `@/lib/leads/store` nas rotas/paginas de agentes e relatorios; agora usam `store-db`, escopo por empresa e relatorio operacional derivado dos KPIs persistidos.
- Evidencia de teste: recorte Leads agent/report passou com 15 testes; recorte combinado MKT + Leads + Click passou com 89 testes; lint focado nos arquivos alterados passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Parcial/blocker: Leads ainda precisa fechar scheduler/worker profundo de cadencia, webhooks de bounce/reply e rotas runtime remanescentes com store legado (`campaigns`, `pipeline-stages`, `leads`) antes de ser marcado conforme.

---

## 2. FBR-Leads

**Objetivo de fechamento:** entregar o motor completo de captação outbound até handoff qualificado para `Click`.

### Recursos a desenvolver / fechar

- dashboard operacional de leads com KPIs e funil visual
- CRUD completo de ICPs
- pipeline visual de leads em 7 etapas
- gestão de domínios de envio
- templates de email
- cadência de email com 4 toques
- painel de agentes
- modelo de dados completo para leads, ICPs, domínios e cadências
- ingestão de leads a partir das fontes previstas:
  - LinkedIn
  - CNPJ.biz
  - Google Maps
  - sites/web scraping
- algoritmo de scoring com 12 variáveis e bônus/penalidades
- lógica completa de matching com ICP
- monitoramento de saúde de domínios, bounce, aquecimento e pausas automáticas
- times/agentes OpenClaw do módulo com responsabilidades reais
- workflows de monitoramento, captação e cadência via n8n
- handoff completo para `FBR-Click` com payload conforme SPEC
- relatórios operacionais do módulo

### Integrações obrigatórias

- `Leads -> Click` via `lead.qualified`

### Evidência mínima de done

- lead captado -> score calculado -> ICP match -> cadência -> qualificação -> handoff para Click funcionando ponta a ponta

### Evidencia registrada em 2026-05-13

- `Leads -> Click`: `POST /api/proxy/leads/handoff` agora monta payload `lead.qualified` completo conforme o SPEC de Leads, com `timestamp`, `module_source: fbr-leads`, identificacao, contato, qualificacao, enriquecimento, cadencia, historico, deduplicacao, prioridade e sugestao de acao.
- `Click`: `POST /api/proxy/click/deals/from-lead` continua aceitando o envelope global menor, mas preserva o payload completo recebido em evento auditavel `lead_received` e mantem idempotencia por `lead_id`.
- Evidencia de teste: `npm.cmd --workspace @fbr/portal test -- src/lib/leads/store.test.ts src/app/api/proxy/leads/handoff/route.test.ts src/app/api/proxy/click/click-routes.test.ts` passou com 13 testes; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` passaram.
- Parcial: esta execucao fecha apenas o contrato SQL handoff. Ainda restam gaps de Leads em captura de fontes, validacao/scoring, cadencia/deliverability, persistencia/worker e revisao RLS/proxy antes de marcar o modulo como concluido.

### Evidencia registrada em 2026-05-14

- `Leads source capture`: `POST /api/proxy/leads/source-runs` cria runs auditaveis para LinkedIn, CNPJ.biz, Google Maps e sites, preservando payload bruto, chave de origem, timestamp, lead normalizado e status de duplicidade.
- `Persistencia/RLS`: `supabase/migrations/20260514000001_create_leads_source_capture_tables.sql` define contratos para `leads_leads`, `leads_icps`, `leads_domains`, `leads_source_runs`, `leads_source_records`, `leads_email_templates` e `leads_email_cadencias`, com policies de isolamento por empresa.
- `Deduplicacao`: captura nao cria leads ativos duplicados dentro da mesma empresa quando email, CNPJ, site ou source key ja existem.
- `Blockers externos`: runs podem terminar como `failed` via `fail_reason`, sem fingir scraper/API live em ambiente nao configurado.
- Evidencia de teste: `npm.cmd --workspace @fbr/portal test -- src/lib/leads/store.test.ts src/app/api/proxy/leads/source-runs/route.test.ts` passou com 11 testes; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` passaram.
- Parcial: Story 3.1.1 esta pronta para review. Ainda restam scoring/ICP real, cadencia/deliverability, worker/scheduler e handoff E2E completo antes de marcar FBR-Leads como concluido.

### Evidencia complementar registrada em 2026-05-19

- `source-runs` persistido: `captureLeadsFromSourceDb` agora preserva `hash_deduplicacao` e `fontes_origem` em `leads_leads`, rejeita source keys instaveis baseadas em tempo, persiste linhas invalidas como source records com erro e suporta `fail_reason` como run terminal `failed`.
- Rota: `GET /api/proxy/leads/source-runs?id=...` usa import estatico do caminho persistido para records e tem teste que falha se o runtime voltar a importar `@/lib/leads/store`.
- Evidencia de teste: `npm.cmd --workspace @fbr/portal test -- src/lib/leads/source-capture.test.ts src/lib/leads/store-db.test.ts src/app/api/proxy/leads/source-runs/route.test.ts` passou com 10 testes; lint focado nos arquivos alterados passou.
- Parcial/blocker: typecheck e testes antigos de `apps/portal/src/lib/leads/store.ts` seguem vermelhos por async/Supabase drift e env Supabase ausente; proximo foco de Leads deve alinhar consumidores/testes legados antes de scoring/ICP/cadencia.

### Evidencia complementar registrada em 2026-05-19 - execucao atual

- Consumidores Leads: paginas server-side de dashboard, pipeline, agentes, campanhas, dominios, ICP e relatorios agora aguardam os helpers persistidos async antes de renderizar, removendo o drift de contrato no typecheck.
- Scoring/store legado: `scoring.ts` teve nullability ajustada para os pares de setores relacionados; `store.ts` teve guards para usuario/ids opcionais no reset/seed persistido; `store.test.ts` passou a aguardar operacoes async e a pular testes Supabase-backed quando `SUPABASE_URL` nao existe.
- Evidencia de teste: `npm.cmd --workspace @fbr/portal test -- src/lib/leads/store.test.ts src/lib/leads/source-capture.test.ts src/lib/leads/store-db.test.ts src/app/api/proxy/leads/source-runs/route.test.ts` passou com 10 testes executados e 9 skips por env ausente.
- Lint focado: `npx.cmd eslint` passou para as paginas Leads alteradas, `scoring.ts` e `store.test.ts`; `store.ts` ainda tem divida lint pre-existente de mappers legados (`any`/unused) fora do fechamento desta execucao.
- Typecheck atual: `npm.cmd --workspace @fbr/portal run typecheck` segue vermelho repo-wide, mas sem erros remanescentes em `src/app/leads/*`, `src/lib/leads/scoring.ts`, `src/lib/leads/store.ts` ou `src/lib/leads/store.test.ts`; blockers restantes estao em Sidebar, Click, Sales, Redacao, Social, Design/VideoFlow portal-api, Redis e workers.

---

## 3. FBR-Click

**Objetivo de fechamento:** entregar o CRM comercial com pipeline, ficha do deal, agentes, KPIs e audit log em conformidade com o PRD.

### Recursos a desenvolver / fechar

- pipeline visual de deals com as etapas oficiais do PRD
- criação manual de deal
- criação automática de deal via `lead.qualified`
- ficha completa do deal
- timeline de eventos append-only
- mensagens do deal
- tarefas do deal
- transição de estágio com regras e rastreabilidade
- painel de agentes OpenClaw
- trigger e status de agentes
- KPIs comerciais do módulo
- audit log
- superfícies para eventos cross-module recebidos
- restrições por papel, especialmente controles administrativos
- coesão entre UI, schema e histórico de eventos

### Integrações obrigatórias

- `Leads -> Click`
- `MKT -> Click`
- `Click -> Sales` para deals fechados

### Evidência mínima de done

- lead qualificado cria deal
- deal evolui por estágios
- mensagens/tarefas/audit funcionam
- evento vindo do MKT aparece como evento cross-module válido

### Evidência registrada em 2026-05-14

- `Click -> Sales`: um deal criado no Click, movido para `fechamento`, gera payload `deal.closed` com `deal_id`, empresa, contato, valor em BRL, produto fechado, histórico resumido e dados do cliente.
- O contrato foi validado contra o endpoint oficial `POST /api/proxy/sales/webhooks/fbr-click/deal-closed`, com assinatura HMAC e rejeição de assinatura inválida.
- Evidência de teste: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/click/click-routes.test.ts` passou com 7 testes.
- Parcial: Click ainda precisa de revisão completa de message hub, route guards e matriz final de conformidade antes de concluir o módulo.

### Evidencia complementar registrada em 2026-05-19

- `MKT -> Click`: o runtime Click agora trata `strategy.exported` de forma persistente e idempotente; quando a estrategia exportada ainda nao possui anchor no CRM, cria um deal auditavel com o UUID da estrategia e registra um unico `cross_module_event` com `strategyId`.
- Bridge MKT obrigatoria revalidada antes da alteracao Click: entrega direta/worker/contrato continua sem `skipped`, chat contextual mantem diagnostico + estrategia + copy/captacao + calendario + roadmap, e runtime de fila/status segue verde no recorte.
- Evidencia de teste: `npm.cmd --workspace @fbr/portal test -- src/lib/click/store.test.ts src/lib/mkt/export.test.ts src/app/api/proxy/mkt/worker/route.test.ts src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts` passou com 56 testes.
- Lint focado: `npx.cmd eslint` passou nos arquivos Click alterados.
- Typecheck atual: `npm.cmd --workspace @fbr/portal run typecheck` segue vermelho fora deste recorte em Sidebar, Sales test nullability, Redis env typing, Social store/tests e workers MKT/Redacao; os erros Click tocados nesta execucao foram removidos.
- Lint amplo atual: `npm.cmd --workspace @fbr/portal run lint` segue vermelho fora deste recorte com 118 erros repo-wide, principalmente unused vars e `any` explicito em Admin, Click UI, Finance, Leads, MKT legado/workers, RBAC, Redacao, Sales, Social e workers.
- 2026-05-19: Click runtime persistence hardening advanced after mandatory MKT bridge/chat/runtime revalidation. Stage updates now persist `motivo`, `correlationId`, `estagio_anterior`, and `estagio_novo`; message, task, and audit store paths verify the deal workspace before reading or writing. Evidence: `npm.cmd --workspace @fbr/portal test -- src/lib/click/store.test.ts` passed with 4 tests. Remaining Click blockers: route-level guard coverage, document/archive persistence, agents persistence, `deal.closed` delivery observability, and broad gates still red from repo-wide debt.
- 2026-05-19: Focused validation for the Click slice passed: targeted eslint on touched Click files, portal typecheck, and the combined MKT+Click recut with 58 tests. Broad gates remain blocked outside the slice: lint has 115 repo-wide errors, full `npm test` timed out after 120s with Supabase `EACCES`/timeouts in Leads/Social/Redacao/Design/VideoFlow, and build fails on Leads static prerender (`/leads/reports` plus related Leads pages). Click runtime pages were marked dynamic to prevent this slice from adding static Supabase/Auth fetches.
- 2026-05-19: Click route-level guard coverage added after mandatory MKT bridge/chat/runtime revalidation. `click-route-guards.test.ts` proves message/task routes return `DEAL_NOT_FOUND` when the scoped store rejects a deal and audit returns an empty scoped result for rejected deal ids. Evidence: Click guard recut passed with 7 tests, MKT recut passed with 54 tests, focused eslint passed, and `npm.cmd --workspace @fbr/portal run typecheck` passed. Broad blockers remain: lint fails with 118 repo-wide errors and full test timed out after 120s across Sales/Design/Social/VideoFlow/Oraculo/Login plus Supabase/Auth-backed Click routes. Remaining Click blockers: agents persistence, document/archive persistence, `deal.closed` delivery observability, route import guards, and final matrix/signoff.
- 2026-05-19: Click agents persistence advanced after mandatory MKT bridge/chat/runtime revalidation. `click_agents` now stores workspace-scoped agent status/pause state, agent routes await the persistent store, admin pause persists, triggers read persisted online/paused state before appending `agent_triggered`, and store tests guard against fixture imports. Evidence: Click store/guard recut passed with 11 tests, combined mandatory MKT+Click recut passed with 65 tests, focused eslint passed, and `npm.cmd --workspace @fbr/portal run typecheck` passed. Broad lint remains red with 118 repo-wide errors outside this agent slice. Remaining Click blockers: document/archive persistence, `deal.closed` delivery observability, broader route import guards, and final matrix/signoff.
- 2026-05-19: Click agent runtime hardening continued: persistent reads now backfill missing native `click_agents` slots without overwriting existing workspace status/pause state and return the official PRD order (`sdr`, `qualificador`, `proposta`, `negociador`, `closer`, `sucesso`) instead of relying on database lexical ordering. Evidence: Click store/guard recut passed with 12 tests; combined mandatory MKT+Click recut passed with 66 tests; focused eslint and portal typecheck passed. Remaining Click blockers unchanged: document/archive persistence, `deal.closed` delivery observability, broader route import guards, and final matrix/signoff.
- 2026-05-19: Click -> Sales `deal.closed` delivery observability advanced after mandatory MKT bridge/chat/runtime revalidation. `buildDealClosedEvent` now uses persisted deal/stage audit state and includes the documented history/client envelope; `emitDealClosedEvent` signs the Sales webhook with HMAC and records `sent`, config `skipped`, or retryable `failed` delivery status in Click audit. Evidence: Click store recut passed with 13 tests, combined mandatory MKT+Click recut passed with 70 tests, focused eslint passed, and `npm.cmd --workspace @fbr/portal run typecheck` passed. Broad lint remains red with 118 repo-wide errors outside this slice. Remaining Click blockers at that point: document/archive persistence, broader route import guards, automatic retry scheduling for failed `deal.closed`, and final matrix/signoff.
- 2026-05-20: Click document/archive persistence advanced after mandatory MKT bridge/chat/runtime revalidation. Added `deal_documents`, `click-documents` signed URL flow, validated document upload metadata, append-only `document_uploaded`, disposition status/reason columns, append-only `deal_disposition_changed`, document/disposition routes, and main Click UI wiring to persisted documents/disposition instead of hardcoded local state. Evidence: Click store/guard recut passed with 22 tests; combined mandatory MKT+Click recut passed with 82 tests; focused eslint and portal typecheck passed. Broad lint remains red with 110 repo-wide errors and full test still times out/fails outside this slice. Remaining Click blockers: message hub final review, broader route import guards, and final matrix/signoff.
- 2026-05-20: Click broader route import guards advanced after mandatory MKT bridge revalidation. `click-route-guards.test.ts` now scans every production Click proxy route for shared `contextOrResponse`, blocks fixture imports, direct Supabase route imports, `contextFromHeaders`, and test reset helpers, and adds route-level denial coverage for direct deal read, stage movement, and audit CSV export. Evidence: Click guard/store recut passed with 27 tests; combined mandatory MKT+Click recut passed with 87 tests; focused eslint passed; portal typecheck passed. Broad lint remains red with 110 repo-wide errors and full test remains red with old Supabase/Auth-backed Click route tests plus Social/Design/Redacao/VideoFlow/Leads/Sales/Finance/Oraculo failures. Remaining Click blockers: sandbox-stable rewrite of old `click-routes.test.ts`, task lifecycle/KPI partials, and final signoff after broad gates.

---

## 4. FBR-Sales

**Objetivo de fechamento:** entregar o departamento comercial digital com intake de deals fechados, parceiros, mídia, receitas e repasse para Finance.

### Recursos a desenvolver / fechar

- intake de `deal.closed` vindo de `Click`
- lifecycle de parceiros comerciais
- gestão de espaços/produtos comerciais
- media kits
- cards e tabelas de receita
- dashboard comercial com KPIs
- fluxo de onboarding/ativação comercial após fechamento
- controle de anomalias comerciais
- workflow de aprovação e revisão de cadastros quando exigido
- superfícies de agentes do módulo
- observabilidade de eventos comerciais
- repasse correto de eventos financeiros para `Finance`

### Integrações obrigatórias

- `Click -> Sales`
- `Sales -> Finance`
- `Design -> Sales` para aprovação/uso de criativos e media kits quando aplicável

### Evidência mínima de done

- deal fechado no Click entra corretamente no Sales
- parceiro/receita se refletem no módulo
- evento financeiro segue para Finance sem quebra de contrato

### Evidência registrada em 2026-05-14

- `deal.closed` agora entra por webhook dedicado `POST /api/proxy/sales/webhooks/fbr-click/deal-closed`, validado por `SALES_FBR_CLICK_WEBHOOK_SECRET` e `x-webhook-signature`.
- `Sales -> Finance`: `POST /api/proxy/sales/receitas?action=forward_finance` agora envia o evento `payment.received` por REST para o endpoint configurado `SALES_FINANCE_INTAKE_URL` ou para `/api/proxy/finance/recebimentos/sales-intake` via base URL do portal.
- Evidencia de teste: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/sales/receitas/route.test.ts` passou, cobrindo entrega real para Finance, headers `X-Module-Source: fbr-sales`, criacao de recebimento pendente e idempotencia na segunda entrega.
- O webhook chama o intake Sales existente, cria parceiro com dados vindos do Click, preserva idempotência por parceiro/empresa e registra a entrada auditável em eventos do parceiro.
- Atualizacao de 2026-05-22: o intake `deal.closed` agora cria parceiros no estado inicial aprovado `prospect`, conforme Story 3.3.1/TASK-SA18, e o teste de contrato Click/Sales foi atualizado para bloquear regressao para `onboarding`.
- Evidencia de 2026-05-22: recorte Sales webhook + Click routes PASS com 8 testes; recut MKT `strategy.exported` + Sales/Click PASS com 10 testes; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS.
- Ainda faltam lifecycle/regras de aprovacao, Design/Sales, cobertura de anomalias/media kits e gates globais desta etapa.

---

## 5. FBR-Redação

**Objetivo de fechamento:** entregar a redação automatizada com mural editorial, UGC, alertas, RSS, agentes e integração com WordPress.

### Recursos a desenvolver / fechar

- mural `Em Produção`
- mural de `Publicados`
- dashboard de agentes editoriais
- fila `Eu Repórter / UGC`
- central de alertas
- configurações do módulo
- CRUD de fontes RSS
- pipeline editorial completo:
  - Monitor
  - Jornalista
  - Mídia
  - Editor
  - Publisher
- markdowns/configuração dos agentes editoriais
- workflows n8n:
  - coleta RSS
  - pipeline editorial
  - retry automático
- integração com WordPress REST API
- upload de mídia
- categorias/editorial mapping
- moderação de UGC
- busca full-text em português
- SSE de log ao vivo
- envio de alertas críticos ao portal

### Integrações obrigatórias

- WordPress
- notificações do portal

### Evidência mínima de done

- conteúdo entra por RSS/UGC, percorre pipeline editorial, publica e aparece em `Publicados`

---

## 6. FBR-Design

**Objetivo de fechamento:** entregar o agente de design com brand kits, jobs, composição, revisão, galeria, templates e integrações com Sales, Social e MKT.

### Recursos a desenvolver / fechar

- cadastro de clientes
- CRUD completo de brand kits
- upload de logos para storage
- preview ao vivo de brand kit
- fila de jobs
- galeria de artes
- seleção de variantes por job
- pipeline de produção:
  - briefing
  - lookup do brand kit
  - asset finder
  - composição
  - auto-review
  - render
  - entrega
- painel de agentes
- integração com APIs de assets externas
- composição de artes com aplicação do brand kit
- templates com preview dinâmico
- endpoint de aprovação de criativo para Sales
- webhook de atualização de brand kit para Social
- export de `PDF/PPTX` para uso do ecossistema, inclusive MKT quando aplicável

### Integrações obrigatórias

- `Design -> Sales`
- `Design -> Social`
- `Design -> MKT`

### Evidência mínima de done

- cliente + brand kit + job + composição + aprovação + entrega funcionando com artefatos reais

---

## 7. FBR-Social

**Objetivo de fechamento:** entregar a produção social com catálogo de formatos, pipeline de render, galeria, templates, package ZIP e integração com Design.

### Recursos a desenvolver / fechar

- fila de jobs/briefings
- catálogo completo de redes e formatos
- regras de dimensão e safe zones
- pipeline de produção/renderização
- galeria de entregáveis
- templates e versionamento de templates
- sincronização de brand kit via proxy do `Design`
- painel do agente
- geração de package ZIP com manifest
- convenção de nomes e estrutura de pastas
- quality checks antes da entrega:
  - dimensões
  - safe zone
  - tamanho de arquivo
  - cores
  - logo
  - checklist final
- webhook de atualização de brand kit
- integração operacional com Design

### Integrações obrigatórias

- `Design -> Social`

### Evidência mínima de done

- brief gera pacote social completo com formatos corretos, manifest válido e ZIP entregável

---

## 8. FBR-Finance

**Objetivo de fechamento:** entregar o backbone financeiro com recebimentos, pagamentos, centros de custo, conciliação, forecast, auditoria, relatórios e alertas.

### Recursos a desenvolver / fechar

- gestão completa de recebimentos
- dashboard com KPIs financeiros
- tabela de recebimentos com filtros, paginação e cadastro
- conciliação de recebimentos com regras de divergência
- gestão completa de pagamentos
- workflow multinível de aprovação de pagamentos
- centros de custo
- P&L por empresa
- motor assíncrono de conciliação
- fila de pendências de conciliação com intervenção humana
- forecast `30/60/90 dias`
- gráficos e calendário financeiro
- audit log financeiro
- relatórios e exports `CSV/PDF`
- alertas de anomalia
- notificações críticas no portal
- RLS, auditoria append-only e rastreabilidade completa

### Integrações obrigatórias

- `Sales -> Finance`

### Evidência mínima de done

- evento comercial gera reflexo financeiro
- Evidencia registrada em 2026-05-14: Finance recebeu `payment.received` vindo de Sales pelo proxy documentado `POST /api/proxy/finance/recebimentos/sales-intake`; o teste cross-module verificou recebimento pendente e idempotencia sem leitura direta de banco entre modulos.
- Evidencia registrada em 2026-05-28: a shell de Finance passou a renderizar KPIs derivados de `getDashboardKpis` e a propagar `companyId` real do contexto Finance para `AgentPicker`, removendo o KPI estatico de fixture e o `companyId="test-company-id"` da UI principal. Evidencia: Finance shell PASS com 4 testes; recortes obrigatorios MKT bridge/chat/runtime PASS; gates amplos `lint`, `typecheck`, `test` e `build` PASS.
- recebimentos/pagamentos/auditoria/reconciliação/forecast funcionam com dados reais

---

## Sequência operacional recomendada

### Fase 1 — Fechamento de aquisição e estratégia

- `FBR-MKT`
- `FBR-Leads`
- `FBR-Click`

### Fase 2 — Fechamento comercial e editorial

- `FBR-Sales`
- `FBR-Redação`

### Fase 3 — Fechamento criativo

- `FBR-Design`
- `FBR-Social`

### Fase 4 — Fechamento financeiro

- `FBR-Finance`

### Fase 5 — Encerramento global

- integração do `Oráculo` na UI
- revisão repo-wide de conformidade
- matriz final `módulo -> features -> status -> evidência`

## Definição prática de encerramento hoje

Para encerrar o projeto hoje, a execução deve seguir este padrão para cada módulo:

1. listar features do módulo ainda não fechadas
2. implementar backend, frontend e integrações faltantes
3. validar contratos cross-module
4. rodar `lint`, `typecheck` e `test`
5. registrar evidência de conformidade
6. só então avançar para o próximo módulo

## Evidencia de execucao - 2026-05-20

- Bridge MKT -> Click revalidada nesta rodada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts` passou, mantendo `strategy.exported` em rota real Click/store/audit com retorno `sent`, sem `skipped`.
- Arquitetura operacional MKT: `status` SSE deixou de armazenar/reproduzir `lastEvents` em memória; bootstrap e polling agora reidratam somente de `mkt_processing_jobs`, preservando publish live apenas como fanout transitório para streams abertos.
- Evidencia operacional focada: `npm.cmd --workspace @fbr/portal test -- src/lib/mkt/sse.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/lib/mkt/queue.test.ts src/lib/mkt/security.test.ts` passou com 19 testes.
- Evidencia lint focada: `npx.cmd eslint apps/portal/src/lib/mkt/sse.ts apps/portal/src/lib/mkt/sse.test.ts apps/portal/src/app/api/proxy/mkt/estrategias/[id]/status/route.ts apps/portal/src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts` passou.
- Evidencia combinada atualizada: `npm.cmd --workspace @fbr/portal test -- src/lib/click/store.test.ts src/lib/mkt/export.test.ts src/app/api/proxy/mkt/worker/route.test.ts src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts src/app/api/proxy/click/click-route-guards.test.ts` passou com 75 testes.
- `npm.cmd --workspace @fbr/portal run typecheck`: PASS nesta rodada.
- Ordem obrigatoria MKT revalidada antes do novo recorte Click: bridge `strategy.exported`, chat contextual, runtime/fila/SSE/rate-limit e Click guards passaram no recorte combinado.
- Click -> Sales: falhas retryable de `deal.closed` agora gravam evento append-only adicional com `delivery.status='scheduled'`, `retry.status='pending'`, attempt, `nextAttemptAt` exponencial, motivo e status code.
- Evidencia de teste focada: `npm.cmd --workspace @fbr/portal test -- src/lib/click/store.test.ts` passou com 14 testes.
- Evidencia combinada: `npx.cmd vitest run src/lib/click/store.test.ts src/lib/mkt/export.test.ts src/app/api/proxy/mkt/worker/route.test.ts src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts src/app/api/proxy/click/click-route-guards.test.ts --config vitest.config.ts` passou com 74 testes.
- `npm.cmd --workspace @fbr/portal run lint`: FAIL revalidado por 118 erros repo-wide fora deste recorte, principalmente unused vars e `any` em Admin, Click UI, Finance, Leads, MKT legacy/workers, RBAC, Redacao, Sales, Social, Redis e workers.
- `npm.cmd --workspace @fbr/portal test`: FAIL por divida repo-wide fora deste recorte, incluindo Sales null data, Design/Social timeouts ou status divergente, Redacao/VideoFlow/Leads Supabase `fetch failed`, Oraculo/Login duplicidade de botoes e `click-routes.test.ts` antigo com Supabase/Auth/timeouts.
- Parcial/blocker: ainda falta persistencia de documentos/archive, revisao final do message hub, route guards restantes, executor worker/cron para consumir retries agendados de `deal.closed`, e matriz final Click.

## Evidencia de execucao - 2026-05-20 - rate limit operacional MKT

- Ordem obrigatoria MKT preservada: bridge `strategy.exported` revalidada primeiro por `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts`, mantendo entrega configurada para Click sem `skipped`.
- Arquitetura operacional MKT: helper compartilhado em `_shared` aplica o limitador persistente `observability` em dashboard, agentes, agent logs e notificacoes antes de leituras operacionais ou mutation de leitura.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/operational-rate-limit.test.ts` passou com 2 testes.
- Evidencia combinada MKT: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts src/app/api/proxy/mkt/operational-rate-limit.test.ts` passou com 48 testes.
- Evidencia lint/typecheck: focused eslint nos arquivos MKT alterados passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Parcial/blocker: MKT nao teve novo blocker nesta rodada; o proximo backlog objetivo continua em modulos fora do MKT, principalmente revalidacao Leads -> Click E2E e fechamento final Click/gates amplos.

## Evidencia de execucao - 2026-05-20 - retry executor Click

- Bridge MKT -> Click revalidada primeiro na ordem obrigatoria: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts` passou com 1 teste, mantendo `strategy.exported` configurado em `sent` sem `skipped`.
- Click -> Sales: `processDueDealClosedRetries` agora consome retries `deal.closed` vencidos a partir de `deal_events`, reemite o webhook Sales e grava marcador append-only por `retry.sourceEventId`, impedindo reexecucao da mesma linha agendada.
- Worker/cron Click: nova rota `POST /api/proxy/click/deal-closed-retries` exige `CRON_SECRET`, usa contexto de workspace e chama o executor persistido com limite configuravel.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/lib/click/store.test.ts src/app/api/proxy/click/deal-closed-retries/route.test.ts src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts` passou com 18 testes.
- Evidencia combinada: `npx.cmd vitest run src/lib/click/store.test.ts src/app/api/proxy/click/deal-closed-retries/route.test.ts src/app/api/proxy/click/click-route-guards.test.ts src/lib/mkt/export.test.ts src/app/api/proxy/mkt/worker/route.test.ts src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts --config vitest.config.ts` passou com 78 testes.
- Evidencia lint/typecheck: `npx.cmd eslint apps/portal/src/lib/click/store.ts apps/portal/src/lib/click/store.test.ts apps/portal/src/app/api/proxy/click/deal-closed-retries/route.ts apps/portal/src/app/api/proxy/click/deal-closed-retries/route.test.ts apps/portal/src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts` passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Gates amplos: `npm.cmd --workspace @fbr/portal run lint` segue vermelho com 118 erros repo-wide fora deste recorte; `npm.cmd --workspace @fbr/portal test` estourou 120s com falhas/timeouts existentes em `click-routes.test.ts`, Social dashboard, Sales receitas e chamadas Supabase/Auth `EACCES`.
- Parcial/blocker atualizado naquele ponto: ainda faltava persistencia de documentos/archive, revisao final do message hub, route guards restantes e matriz final Click. O executor worker/cron de retries `deal.closed` deixou de ser blocker aberto naquela lista.

## Evidencia de execucao - 2026-05-20 - document/archive Click

- Ordem obrigatoria MKT revalidada novamente no recorte combinado: bridge `strategy.exported` real rota/store/audit, chat contextual, runtime MKT e Click retry/guards passaram juntos.
- Click documentos: migration `deal_documents` + bucket `click-documents`; `uploadDealDocument` valida MIME/tamanho, grava storage path `{deal_id}/{filename}`, persiste metadata e retorna signed URL de 1h via `listDealDocuments`.
- Click archive/discard: `deals` agora tem `disposition_status`, `disposition_reason`, `disposed_at`, `disposed_by`; `updateDealDisposition` exige motivo e registra `deal_disposition_changed` append-only.
- UI Click: `ClickPage` carrega documentos persistidos por deal e `ClickWorkspace` chama a rota de disposition; o estado hardcoded local de documentos/archive foi removido do workspace principal.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/lib/click/store.test.ts src/app/api/proxy/click/click-route-guards.test.ts` passou com 22 testes.
- Evidencia combinada: `npx.cmd vitest run src/lib/click/store.test.ts src/app/api/proxy/click/click-route-guards.test.ts src/app/api/proxy/click/deal-closed-retries/route.test.ts src/lib/mkt/export.test.ts src/app/api/proxy/mkt/worker/route.test.ts src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts --config vitest.config.ts` passou com 82 testes.
- Evidencia lint/typecheck: focused eslint passou nos arquivos Click alterados; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Gates amplos: `npm.cmd --workspace @fbr/portal run lint` segue vermelho com 110 erros repo-wide fora deste recorte; `npm.cmd --workspace @fbr/portal test` estourou 120s com falhas/timeouts existentes em `click-routes.test.ts`, Social dashboard, Sales receitas e chamadas Supabase/Auth `EACCES`.
- Parcial/blocker atualizado: ainda falta revisao final do message hub, route guards restantes e matriz final Click.

## Evidencia de execucao - 2026-05-20 - message hub Click

- Ordem obrigatoria MKT revalidada primeiro: bridge `strategy.exported` passou no contrato rota/store/audit real sem `skipped`; chat contextual passou com 25 testes; runtime MKT fila/SSE/rate-limit passou com 20 testes.
- Click message hub: mensagens humanas com `@agente` nao podem mais falsificar `actorType='agent'`; mencoes sao extraidas/deduplicadas e o audit append-only `message_sent` registra `notification.status='queued'`, canal `push` e destinatarios.
- UI Click: `ClickWorkspace` envia mensagens do portal como `actorType='human'`; mensagens de agente ficam reservadas para contextos de agente/Arva.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/lib/click/store.test.ts src/app/api/proxy/click/click-route-guards.test.ts` passou com 23 testes; focused eslint nos arquivos Click alterados passou.
- Evidencia combinada: `npx.cmd vitest run src/lib/click/store.test.ts src/app/api/proxy/click/click-route-guards.test.ts src/app/api/proxy/click/deal-closed-retries/route.test.ts src/lib/mkt/export.test.ts src/app/api/proxy/mkt/worker/route.test.ts src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts --config vitest.config.ts` passou com 83 testes.
- `npm.cmd --workspace @fbr/portal run typecheck`: PASS.
- `npm.cmd --workspace @fbr/portal run lint`: FAIL revalidado com 110 erros repo-wide fora deste recorte, principalmente unused vars e `any` explicito em Admin, Finance, Leads, MKT legado/workers, RBAC, Redacao, Sales, Social, Redis e workers.
- Parcial/blocker atualizado: ainda falta broader route import guards e matriz/signoff final Click; broad test nao foi reexecutado nesta subfatia.

## Evidencia de execucao - 2026-05-20 - legacy route recut Click

- Ordem obrigatoria MKT mantida no recorte combinado: bridge `strategy.exported`, chat contextual e runtime MKT passaram junto com Click.
- Click routes legado: `apps/portal/src/app/api/proxy/click/click-routes.test.ts` foi reescrito para usar fake Supabase persistente sandbox-stable, sem Auth/Supabase externo, mantendo rotas reais Click e store real Click/Sales sob teste.
- Cobertura do recorte: criacao manual de deal, handoff FBR-Leads idempotente, `strategy.exported` MKT -> Click, `deal.closed` Click -> Sales com HMAC/idempotencia, eventos append-only de stage/message/task, agentes status/trigger/admin-only, audit CSV e isolamento por workspace.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/click/click-routes.test.ts` passou com 7 testes; focused eslint no arquivo passou.
- Evidencia combinada: `npx.cmd vitest run src/app/api/proxy/click/click-routes.test.ts src/lib/click/store.test.ts src/app/api/proxy/click/click-route-guards.test.ts src/app/api/proxy/click/deal-closed-retries/route.test.ts src/lib/mkt/export.test.ts src/app/api/proxy/mkt/worker/route.test.ts src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts --config vitest.config.ts` passou com 94 testes.
- `npm.cmd --workspace @fbr/portal run typecheck`: PASS.
- `npm.cmd --workspace @fbr/portal run lint`: FAIL com 110 erros repo-wide fora deste recorte.
- `npm.cmd --workspace @fbr/portal test`: FAIL fora deste recorte, principalmente Social/Design/Redacao/VideoFlow/Leads/Sales e regressoes de query nos componentes Click.
- Parcial/blocker atualizado: o blocker antigo de `click-routes.test.ts` foi fechado; Click ainda precisa fechar tarefas/KPIs, revalidar Leads -> Click E2E e limpar gates amplos antes do signoff.

## Evidencia de execucao - 2026-05-20 - task lifecycle/KPI Click

- Ordem obrigatoria MKT revalidada primeiro: bridge `strategy.exported` passou no contrato rota/store/audit real sem `skipped`; o recorte combinado manteve chat contextual e runtime MKT verdes junto com Click.
- Click tarefas: `tasks` agora expõe priority, due date, assignee, description e status lifecycle; `upsertTask` atualiza tarefas existentes por id, registra metadata append-only, e a nova rota `GET /api/proxy/click/tasks` filtra dashboard pessoal por responsável, prazo e status.
- UI Click: `DealDetail` ganhou checklist com prioridade/prazo/responsavel, criação inline e toggle de conclusão via rota real; `ClickWorkspace` mantém estado de tarefas persistidas em vez de usar apenas `initialTasks`.
- KPIs Click: `getKpis` deixou de retornar constantes fixas para score/forecast e agora deriva SQLs recebidos, taxa de conversao, tempo medio de estagio por `stage_changed` e receita em negociacao a partir de deals/events persistidos; migration adiciona `value_cents` e `prioridade` aos deals.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/click/click-routes.test.ts src/lib/click/store.test.ts src/app/click/_components/click-components.test.tsx src/app/api/proxy/click/click-route-guards.test.ts` passou com 44 testes.
- Evidencia combinada: `npx.cmd vitest run src/app/api/proxy/click/click-routes.test.ts src/lib/click/store.test.ts src/app/click/_components/click-components.test.tsx src/app/api/proxy/click/click-route-guards.test.ts src/app/api/proxy/click/deal-closed-retries/route.test.ts src/lib/mkt/export.test.ts src/app/api/proxy/mkt/worker/route.test.ts src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts --config vitest.config.ts` passou com 104 testes.
- Evidencia lint/typecheck: focused eslint nos arquivos tocados passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Gates amplos: `npm.cmd --workspace @fbr/portal run lint` segue vermelho com 110 erros repo-wide fora deste recorte; `npm.cmd --workspace @fbr/portal test` segue vermelho fora deste recorte, principalmente Social/Design/Redacao/VideoFlow/Leads/Sales/Finance/Oraculo e acessos Supabase/falhas antigas.
- Parcial/blocker atualizado: Click ainda precisa revalidar Leads -> Click E2E a partir do fluxo real do modulo Leads e limpar gates amplos antes do signoff final.

## Evidencia de execucao - 2026-05-20 - scoring persistido Leads

- Ordem obrigatoria MKT revalidada primeiro: bridge `strategy.exported` passou no contrato rota/store/audit real sem `skipped`; chat contextual e runtime MKT passaram com 45 testes focados.
- Leads scoring/ICP: `captureLeadsFromSourceDb` agora aciona `scoreLeadAgainstActiveIcpsDb` apos criar um lead persistido, retornando e persistindo `score`, `icp_id` e `score_detalhado` com regras e `icp_match`.
- Cobertura do recorte: novo `scoring.test.ts` valida as 12 variaveis PRD, bonus, penalidades, no-match por exclusao e escolha de ICP ativo; `store-db.test.ts` valida persistencia mocked Supabase do score e match ICP.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/lib/leads/store-db.test.ts src/lib/leads/scoring.test.ts src/lib/leads/source-capture.test.ts` passou com 10 testes.
- Evidencia lint focada: `npx.cmd eslint apps/portal/src/lib/leads/store-db.test.ts apps/portal/src/lib/leads/scoring.test.ts apps/portal/src/lib/leads/source-capture.ts apps/portal/src/lib/leads/source-capture.test.ts` passou.
- `npm.cmd --workspace @fbr/portal run typecheck`: PASS.
- `npm.cmd --workspace @fbr/portal run lint`: FAIL com 110 erros repo-wide fora deste recorte, principalmente unused vars e `any` explicito em Admin, Finance, Leads legado, MKT legado/workers, RBAC, Redacao, Sales, Social, Redis e workers.
- `npm.cmd --workspace @fbr/portal test`: FAIL fora deste recorte, principalmente timeouts/drift em Social e Design, `fetch failed` em Redacao/VideoFlow/Leads handoff, assercoes Sales/Finance e query duplicada no Oraculo.
- Parcial/blocker atualizado: Leads 4.2 ainda precisa fechar stage history, dashboard/funnel persistido, cadencia/dominio, gating de handoff e contrato E2E `lead.qualified` para Click.

## Evidencia de execucao - 2026-05-20 - stage history Leads

- Ordem obrigatoria MKT revalidada primeiro: bridge `strategy.exported` passou no contrato rota/store/audit real sem `skipped`; chat contextual e runtime MKT passaram no recorte combinado.
- Leads stage lifecycle: `updateLeadStageDb` agora valida a sequencia oficial `captado -> email_validado -> icp_matching -> scoring -> redacao -> cadencia -> sql_entregue`, bloqueia saltos, bloqueia avancos apos `descartado`/`sql_entregue`, exige motivo para descarte e grava historico append-only em `leads_stage_history`.
- API Leads: `PATCH /api/proxy/leads/leads` passa mudancas de etapa pelo contrato persistido de stage history, com `motivo`/`reason` preservado.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/lib/leads/store-db.test.ts src/lib/leads/scoring.test.ts src/lib/leads/source-capture.test.ts src/app/api/proxy/leads/leads/route.test.ts` passou com 12 testes.
- Evidencia combinada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts src/app/api/proxy/mkt/operational-rate-limit.test.ts src/lib/leads/store-db.test.ts src/lib/leads/scoring.test.ts src/lib/leads/source-capture.test.ts src/app/api/proxy/leads/leads/route.test.ts` passou com 60 testes.
- Evidencia lint/typecheck: focused eslint nos arquivos Leads alterados passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Gates amplos: `npm.cmd --workspace @fbr/portal run lint` segue vermelho com 110 erros repo-wide fora deste recorte; `npm.cmd --workspace @fbr/portal test` segue vermelho fora deste recorte, principalmente Social/Design timeouts e drift, Redacao/VideoFlow/Leads handoff com `fetch failed`, Sales receita sem `id`, Finance sem label esperada, Oraculo/Login com botoes duplicados.
- Parcial/blocker atualizado: Leads 4.2 ainda precisa fechar dashboard/funnel persistido, cadencia/dominio, gating de handoff, persistencia de resultado/retry de handoff e contrato E2E `lead.qualified` para Click.

## Evidencia de execucao - 2026-05-20 - handoff readiness Leads

- Ordem obrigatoria MKT revalidada primeiro: bridge `strategy.exported` passou no contrato rota/store/audit real sem `skipped`; chat contextual e runtime MKT passaram no recorte combinado.
- Leads -> Click: `POST /api/proxy/leads/handoff` agora usa `handoffToClickDb` no store persistido e o teste de rota bloqueia regressao para o store legado em memoria.
- Readiness de handoff: `lead.qualified` so e montado quando o lead persistido esta em `cadencia`, tem score >= 60, ICP persistido, email valido, quatro toques ou resposta positiva, e dominio sem bloqueio/limite/blacklist.
- Payload/evidencia: evento inclui score, ICP, cadencia, historico de interacoes e dedupe persistidos; a mudanca para `sql_entregue` passa por `updateLeadStageDb` e grava historico append-only.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/lib/leads/store-db.test.ts src/app/api/proxy/leads/handoff/route.test.ts` passou com 8 testes.
- Evidencia combinada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts src/app/api/proxy/mkt/operational-rate-limit.test.ts src/lib/leads/store-db.test.ts src/lib/leads/scoring.test.ts src/lib/leads/source-capture.test.ts src/app/api/proxy/leads/leads/route.test.ts src/app/api/proxy/leads/handoff/route.test.ts` passou com 64 testes.
- Evidencia lint/typecheck: focused eslint nos arquivos Leads alterados passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Parcial/blocker atualizado: Leads 4.2 ainda precisa fechar dashboard/funnel persistido, cadencia/dominio runtime profundo, persistencia de resultado/retry de handoff e contrato E2E completo `captacao -> scoring -> ICP -> cadencia -> lead.qualified -> Click`.

## Evidencia de execucao - 2026-05-20 - seguranca rate-limit MKT

- Ordem obrigatoria MKT revalidada primeiro: bridge `strategy.exported` passou no contrato rota/store/audit real sem `skipped`.
- Chat contextual: recorte de chat segue cobrindo diagnostico, estrategia, copy/captacao, calendario, roadmap, historico recente, suggestions, flags e SSE `delta/done`.
- Arquitetura operacional MKT: respostas de rate limit negadas em chat, queue-status, status/SSE, export, report-outputs e criacao de estrategia agora passam por `withSecurityHeaders(rateLimitResponse(...))`, mantendo headers de seguranca tambem em 429/503 operacionais.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/queue-status/route.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts` passou com 31 testes.
- Evidencia lint/typecheck: focused eslint nos arquivos MKT alterados passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Gates amplos: `npm.cmd --workspace @fbr/portal run lint` segue vermelho com 110 erros repo-wide fora deste recorte; `npm.cmd --workspace @fbr/portal test` segue vermelho fora deste recorte, principalmente Social/Design timeouts/drift, Redacao/VideoFlow Supabase `fetch failed`, Sales receita sem `id`, Oraculo com query duplicada e Finance com labels duplicados.
- Parcial/blocker atualizado: MKT nao teve blocker novo neste recorte; proximos gaps seguem nos modulos remanescentes e nos gates amplos repo-wide.

## Evidencia de execucao - 2026-05-20 - provider streaming chat MKT

- Ordem obrigatoria MKT revalidada primeiro: bridge `strategy.exported` passou no contrato rota/store/audit real sem `skipped`.
- Chat contextual: rota de chat agora aceita `ZAI_API_KEY` como provider LLM/OpenClaw-compatible, alinhado aos workers MKT existentes, e usa `LLM_MODEL` antes do fallback local quando OpenRouter/OpenAI nao estao configurados.
- Contrato preservado: o caminho com `ZAI_API_KEY` continua retornando SSE `delta/done`, inclui manifesto PRD/roadmap no system prompt e persiste mensagens `user` + `assistant`; sem chave valida, o fallback local permanece.
- Arquitetura operacional MKT revisada nesta rodada: fila/jobs, SSE e rate limit continuam persist-first ou com fanout transitorio coberto por bootstrap/polling persistido; nao foi identificado novo gap operacional seguro para abrir alem do provider do chat.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts` passou com 26 testes.
- Evidencia combinada MKT: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts src/app/api/proxy/mkt/operational-rate-limit.test.ts` passou com 52 testes.
- Evidencia lint/typecheck: focused eslint nos arquivos de chat alterados passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Gate amplo: `npm.cmd run lint` foi reexecutado e segue vermelho com 110 erros repo-wide fora deste recorte, principalmente unused vars e `any` explicito em Admin, Finance, Leads legado, MKT legado/workers, RBAC, Redacao, Sales, Social, Redis e workers; nenhum erro apontou para os arquivos de chat alterados nesta rodada.
- Gate amplo: `npm.cmd test` foi reexecutado e segue vermelho fora deste recorte; packages compartilhados passaram, mas `@fbr/portal` fechou com 46 arquivos de teste passados, 11 falhos, 199 testes passados, 32 falhos, principalmente timeouts/drift em Social e Design, `fetch failed` em Redacao/VideoFlow, Sales receita sem `id`, e erros assíncronos Social.
- Parcial/blocker atualizado: MKT permanece sem blocker novo neste recorte; proximos gaps continuam nos modulos remanescentes, especialmente Leads/Click E2E e gates amplos repo-wide.

## Evidencia de execucao - 2026-05-20 - handoff delivery audit Leads

- Ordem obrigatoria MKT mantida no recorte combinado: bridge `strategy.exported` passou no contrato rota/store/audit real sem `skipped`; chat contextual e runtime MKT tambem passaram.
- Leads -> Click: a rota `POST /api/proxy/leads/handoff` agora persiste o resultado da entrega em `leads_handoff_deliveries`, incluindo status `sent`, `failed` ou `retry_pending`, payload `lead.qualified`, deal Click, status HTTP, resposta, erro, tentativa e `next_attempt_at`.
- Infra: migration `supabase/migrations/20260520000004_create_leads_handoff_deliveries.sql` adiciona a tabela auditavel com RLS por empresa, FK para lead e indice de retry pendente.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/lib/leads/store-db.test.ts src/app/api/proxy/leads/handoff/route.test.ts` passou com 10 testes.
- Evidencia combinada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts src/lib/leads/store-db.test.ts src/app/api/proxy/leads/handoff/route.test.ts src/lib/leads/scoring.test.ts src/lib/leads/source-capture.test.ts src/app/api/proxy/leads/leads/route.test.ts` passou com 68 testes.
- Evidencia lint/typecheck: focused eslint nos arquivos Leads alterados passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Gates amplos: `npm.cmd run lint` segue vermelho com 110 erros repo-wide fora deste recorte; `npm.cmd test` segue vermelho em `@fbr/portal` com 46 arquivos passados, 11 falhos, 201 testes passados, 32 falhos e 2 erros nao tratados, principalmente Social, Design, Redacao, VideoFlow e Sales.
- Parcial/blocker atualizado: Leads 4.2 ainda precisa fechar dashboard/funnel persistido, cadencia/dominio runtime profundo, executor de retry para handoff pendente e contrato E2E completo `captacao -> scoring -> ICP -> cadencia -> lead.qualified -> Click`.

## Evidencia de execucao - 2026-05-20 - E2E Leads para Click

- Ordem obrigatoria MKT mantida: bridge `strategy.exported` passou no contrato rota/store/audit real sem `skipped`; chat contextual e runtime MKT entraram no recorte combinado.
- Leads -> Click: novo contrato `apps/portal/src/app/api/proxy/leads/leads-click-e2e.contract.test.ts` executa `captureLeadsFromSourceDb`, scoring/ICP persistidos, transicoes oficiais ate `cadencia`, cadencias persistidas, `POST /api/proxy/leads/handoff` real e `POST /api/proxy/click/deals/from-lead` real.
- Evidencia observavel: o teste prova score >= 60, ICP persistido, historico append-only ate `sql_entregue`, Click deal `source='fbr_leads'` em `contato_inicial`, eventos Click `created` + `lead_received`, e delivery `sent` em `leads_handoff_deliveries`.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/leads/leads-click-e2e.contract.test.ts` passou com 1 teste.
- Evidencia combinada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts src/lib/leads/store-db.test.ts src/app/api/proxy/leads/handoff/route.test.ts src/lib/leads/scoring.test.ts src/lib/leads/source-capture.test.ts src/app/api/proxy/leads/leads/route.test.ts src/app/api/proxy/leads/leads-click-e2e.contract.test.ts src/app/api/proxy/click/click-routes.test.ts` passou com 76 testes.
- Evidencia lint/typecheck: `npx.cmd eslint apps/portal/src/app/api/proxy/leads/leads-click-e2e.contract.test.ts` passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Gates amplos: `npm.cmd --workspace @fbr/portal run lint` segue vermelho com 110 erros repo-wide fora deste recorte; `npm.cmd --workspace @fbr/portal test` segue vermelho fora deste recorte, principalmente Social/Design timeouts e drift, Redacao/VideoFlow Supabase `fetch failed`, Sales receita sem `id`, Finance/Oraculo/Login queries duplicadas e erros assincronos Social.
- Parcial/blocker atualizado: o contrato E2E `lead.qualified` foi fechado; Leads ainda precisa dashboard/funnel persistido, runtime profundo de cadencia/dominio, executor de retry pendente e limpeza dos gates amplos repo-wide.

## Evidencia de execucao - 2026-05-20 - retry executor Leads

- Ordem obrigatoria MKT mantida: bridge `strategy.exported` passou primeiro no contrato rota/store/audit real sem `skipped`; chat contextual e runtime MKT entraram na recut combinada.
- Leads -> Click retry: `POST /api/proxy/leads/handoff/retries` agora busca entregas `retry_pending` vencidas em `leads_handoff_deliveries`, reenvia o `event_payload` auditado para a rota real `Click /deals/from-lead` e grava nova linha de delivery como `sent`, `retry_pending` ou `failed`.
- Persistencia: `listDueLeadHandoffRetriesDb` seleciona apenas a entrega mais recente por lead e respeita `next_attempt_at`, evitando que uma linha antiga de retry seja reprocessada depois de um resultado mais novo.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/leads/handoff/retries/route.test.ts src/app/api/proxy/leads/handoff/route.test.ts src/lib/leads/store-db.test.ts` passou com 12 testes.
- Evidencia combinada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts src/app/api/proxy/mkt/operational-rate-limit.test.ts src/lib/leads/store-db.test.ts src/app/api/proxy/leads/handoff/route.test.ts src/app/api/proxy/leads/handoff/retries/route.test.ts src/lib/leads/scoring.test.ts src/lib/leads/source-capture.test.ts src/app/api/proxy/leads/leads/route.test.ts src/app/api/proxy/leads/leads-click-e2e.contract.test.ts src/app/api/proxy/click/click-routes.test.ts` passou com 80 testes.
- Evidencia lint/typecheck: focused eslint nos arquivos Leads alterados passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Gates amplos: `npm.cmd run lint` segue vermelho com 110 erros repo-wide fora deste recorte; `npm.cmd test` segue vermelho fora deste recorte com `@fbr/portal` em 48 arquivos passados, 11 falhos, 204 testes passados, 32 falhos e 2 erros nao tratados, principalmente Social, Design, Redacao, VideoFlow e Sales.
- Parcial/blocker atualizado: o executor de retry pendente foi fechado; Leads ainda precisa dashboard/funnel persistido, runtime profundo de cadencia/dominio e limpeza dos gates amplos repo-wide.

## Evidencia de execucao - 2026-05-20 - dashboard persistido Leads

- Ordem obrigatoria MKT mantida: bridge `strategy.exported` passou primeiro no contrato rota/store/audit real sem `skipped`; chat contextual passou com 27 testes focados.
- Leads dashboard/funnel: `GET /api/proxy/leads/dashboard` e a pagina overview de Leads agora usam `getDashboardKpisDb`/`listSystemPipelineStagesDb` do runtime persistido, removendo a dependencia do store em memoria para KPIs e funil.
- Evidencia observavel: o store persistido deriva leads captados hoje/semana, taxa de validacao, emails enviados, bounce rate, SQLs, score medio, funil completo das etapas oficiais, distribuicoes por fonte/ICP, saude de dominios e ultimos SQLs a partir de `leads_leads`, `leads_email_cadencias`, `leads_domains` e `leads_icps`.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/lib/leads/store-db.test.ts src/app/api/proxy/leads/dashboard/route.test.ts` passou com 10 testes.
- Evidencia combinada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts src/app/api/proxy/mkt/operational-rate-limit.test.ts src/lib/leads/store-db.test.ts src/app/api/proxy/leads/dashboard/route.test.ts src/app/api/proxy/leads/handoff/route.test.ts src/app/api/proxy/leads/handoff/retries/route.test.ts src/lib/leads/scoring.test.ts src/lib/leads/source-capture.test.ts src/app/api/proxy/leads/leads/route.test.ts src/app/api/proxy/leads/leads-click-e2e.contract.test.ts src/app/api/proxy/click/click-routes.test.ts` passou com 83 testes.
- Evidencia lint/typecheck: focused eslint nos arquivos alterados passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Gates amplos: `npm.cmd run lint` segue vermelho com 110 erros repo-wide fora deste recorte; `npm.cmd test` segue vermelho fora deste recorte com `@fbr/portal` em 49 arquivos passados, 11 falhos, 207 testes passados, 32 falhos e 2 erros nao tratados, principalmente Social, Design, Redacao, VideoFlow e Sales.
- Parcial/blocker atualizado: dashboard/funnel persistido foi fechado; Leads ainda precisa runtime profundo de cadencia/dominio e limpeza dos gates amplos repo-wide.

## Evidencia de execucao - 2026-05-20 - runtime persistido MKT workers

- Ordem obrigatoria MKT mantida: bridge `strategy.exported` passou primeiro no contrato rota/store/audit real sem `skipped`; chat contextual e runtime MKT entraram na recut combinada.
- Arquitetura MKT: `importer`, `extrator`, `estrategista`, `copy` e `calendario` deixaram de importar o store legado `apps/portal/src/lib/mkt/store.ts` e agora dependem do contrato persistido `store-db`.
- Regressao bloqueada: `apps/portal/src/lib/mkt/runtime-imports.test.ts` impede reintroduzir `../store`/`./store` nesses runtime paths.
- Evidencia combinada: `npx.cmd vitest run src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts src/app/api/proxy/mkt/operational-rate-limit.test.ts src/lib/mkt/runtime-imports.test.ts --config vitest.config.ts` passou com 53 testes.
- Evidencia lint/typecheck: focused eslint nos runtime files MKT alterados passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Parcial/blocker atualizado: MKT nao ganhou blocker novo; proximos gaps permanecem nos modulos remanescentes e nos gates amplos repo-wide.

## Evidencia de execucao - 2026-05-20 - runtime persistido cadencia/dominio Leads

- Ordem obrigatoria MKT revalidada primeiro: bridge `strategy.exported` passou no contrato rota/store/audit real sem `skipped`; chat contextual e runtime MKT entraram no recorte combinado.
- Leads cadencia/dominio: `GET/POST /api/proxy/leads/email-cadencias` e `GET/POST /api/proxy/leads/email-templates` agora usam o store persistido `store-db`, removendo o runtime legado `@/lib/leads/store` desses endpoints.
- Cadencia persistida: `createEmailCadenciaDb` valida lead e dominio por empresa, impede toque duplicado, registra agente padrao, incrementa `envios_hoje` apos envio e bloqueia novos envios quando o dominio atinge limite diario.
- Deliverability: `evaluateDomainReadiness` aplica thresholds do PRD para blacklist, spam complaint > 0.1%, bounce >= 10%, bounce >= 5%, limite diario e status bloqueado/critico, retornando `pause_reason` observavel; migration `20260520000005_leads_domain_readiness_columns.sql` adiciona `pause_reason` e `provider_status`.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/lib/leads/store-db.test.ts src/app/api/proxy/leads/cadence-runtime-routes.test.ts` passou com 13 testes.
- Evidencia combinada: `npx.cmd vitest run src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts src/app/api/proxy/mkt/operational-rate-limit.test.ts src/lib/leads/store-db.test.ts src/app/api/proxy/leads/cadence-runtime-routes.test.ts src/app/api/proxy/leads/dashboard/route.test.ts src/app/api/proxy/leads/handoff/route.test.ts src/app/api/proxy/leads/handoff/retries/route.test.ts src/lib/leads/scoring.test.ts src/lib/leads/source-capture.test.ts src/app/api/proxy/leads/leads/route.test.ts src/app/api/proxy/leads/leads-click-e2e.contract.test.ts src/app/api/proxy/click/click-routes.test.ts --config vitest.config.ts` passou com 88 testes.
- Evidencia lint/typecheck: focused eslint nos arquivos alterados passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Gates amplos: `npm.cmd --workspace @fbr/portal run lint` segue vermelho com 106 erros repo-wide fora deste recorte; `npm.cmd --workspace @fbr/portal test` segue vermelho fora deste recorte, principalmente Social/Design timeouts/drift, Redacao/VideoFlow Supabase `fetch failed`, Sales receita sem `id`, Finance/Oraculo queries duplicadas e Social unhandled async errors.
- Parcial/blocker atualizado: Leads ainda precisa scheduler/worker profundo de cadencia, ingestao de bounce/reply por provider/webhook, agent/report evidence e limpeza dos gates amplos repo-wide.

## Evidencia de execucao - 2026-05-21 - provider webhook Leads

- Ordem obrigatoria MKT revalidada primeiro: bridge `strategy.exported` passou no contrato rota/store/audit real sem `skipped`; chat contextual, SSE, fila, rate-limit e runtime imports MKT tambem passaram.
- Test harness: `apps/portal/vitest.config.ts` agora usa setup de `@testing-library/jest-dom/vitest` via pacote e alias `@` baseado no cwd do workspace, evitando falha de setup quando a execucao alterna para o sandbox espelhado.
- Leads mail provider: `POST /api/proxy/leads/webhooks/mail/resposta` agora recebe eventos de resposta/bounce do provider, com secret opcional `LEADS_MAIL_WEBHOOK_SECRET`, e grava tudo pelo `store-db` persistido.
- Resposta positiva: a ultima cadencia do lead e atualizada para `respondido`/`positiva`, retorna `handoff_ready=true` e preserva o handoff oficial para a rota existente `lead.qualified`, sem criar entrega Click inline.
- Bounce/opt-out: bounce marca email invalido, descarta o lead com historico append-only e atualiza saude do dominio; opt-out tambem descarta o lead pelo fluxo persistido.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/lib/leads/store-db.test.ts src/app/api/proxy/leads/mail-webhook-runtime-routes.test.ts` passou com 16 testes.
- Evidencia combinada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts src/app/api/proxy/mkt/operational-rate-limit.test.ts src/lib/mkt/runtime-imports.test.ts src/lib/leads/store-db.test.ts src/app/api/proxy/leads/mail-webhook-runtime-routes.test.ts src/app/api/proxy/leads/cadence-runtime-routes.test.ts src/app/api/proxy/leads/campaigns-runtime-routes.test.ts src/app/api/proxy/leads/dashboard/route.test.ts src/app/api/proxy/leads/handoff/route.test.ts src/app/api/proxy/leads/handoff/retries/route.test.ts src/app/api/proxy/leads/leads/route.test.ts src/app/api/proxy/leads/pipeline-runtime-routes.test.ts src/app/api/proxy/leads/leads-click-e2e.contract.test.ts src/app/api/proxy/click/click-route-guards.test.ts` passou com 100 testes.
- Evidencia lint/typecheck: focused eslint nos arquivos alterados passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Gates amplos: `npm.cmd run lint` segue vermelho com 106 erros repo-wide fora deste recorte; `npm.cmd test` segue vermelho fora deste recorte com 55 arquivos/233 testes passando, 11 arquivos/32 testes falhando e 2 unhandled errors, principalmente Social, Design, Redacao, VideoFlow e Sales.
- Parcial/blocker atualizado: Leads ainda precisa scheduler/worker profundo de cadencia e limpeza dos gates amplos repo-wide antes do signoff.

## Evidencia de execucao - 2026-05-21 - chat SSE terminal MKT

- Ordem obrigatoria MKT revalidada primeiro: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts` passou, mantendo `strategy.exported` configurado em rota/store/audit real do Click com retorno `sent`, dedupe e sem `skipped`.
- Chat contextual: `createMktChatSseStream` agora encerra streams com falha emitindo `error` seguido do terminal `done`, alinhando o edge case de erro ao mesmo contrato terminal `delta/done` usado pelo fallback local e pelo caminho LLM.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx` passou com 29 testes.
- Evidencia combinada MKT: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts src/app/api/proxy/mkt/operational-rate-limit.test.ts src/lib/mkt/runtime-imports.test.ts` passou com 55 testes.
- Evidencia lint/typecheck: `npx.cmd eslint apps/portal/src/lib/mkt/chat.ts apps/portal/src/lib/mkt/chat.test.ts` passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Gates amplos: `npm.cmd run lint` segue vermelho com 106 erros repo-wide fora deste recorte; `npm.cmd test` segue vermelho fora deste recorte com `@fbr/portal` em 55 arquivos passados, 11 falhos, 234 testes passados, 32 falhos e 2 erros nao tratados, principalmente Social, Design, Redacao, VideoFlow e Sales.
- Parcial/blocker atualizado: MKT nao ganhou blocker novo; proximos gaps concretos seguem nos modulos remanescentes e na limpeza dos gates amplos repo-wide.

## Evidencia de execucao - 2026-05-21 - cleanup portal, Finance shell e Social async routes

- Ordem obrigatoria mantida pelo estado anterior: MKT nao foi reaberto porque a memoria registrava bridge `strategy.exported`, chat contextual e runtime MKT verdes sem gap novo; o foco desta rodada ficou nos blockers repo-wide remanescentes.
- Portal UI / Oraculo: `apps/portal/src/test/setup.ts` agora registra cleanup do React Testing Library e `apps/portal/vitest.config.ts` usa esse setup, removendo vazamento de DOM entre testes da shell global.
- Finance shell: o `AgentPicker` foi separado da regiao `Slots de agentes Finance`, preservando a semantica da lista de slots e eliminando nomes duplicados dentro do escopo acessivel.
- Social: rotas proxy de templates, job status, ZIP, brand kits e webhook Design -> Social agora aguardam stores persistidos assincronos com `await`, para que erros sejam capturados por `jsonError` e nao vazem como rejeicoes nao tratadas.
- Bridge MKT revalidada explicitamente nesta execucao: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts` passou com 1 teste, mantendo `strategy.exported` configurado sem `skipped`.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/app/_components/PortalOraculoShell.test.tsx src/app/finance/_components/FinanceShell.test.tsx` passou com 5 testes.
- Evidencia lint/typecheck: focused `npx.cmd eslint` nos arquivos alterados passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Parcial/blocker atualizado: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/social/social-routes.test.ts src/lib/social/store.test.ts` ainda falha porque Social abre Supabase real no sandbox, com timeouts/fetch failed.
- Gates amplos atualizados: `npm.cmd run lint` segue vermelho com 105 erros repo-wide; `npm.cmd --workspace @fbr/portal test` segue vermelho com 58 arquivos passados, 8 falhos, 238 testes passados e 28 falhos, principalmente Social, Design, Leads legado, Redacao, VideoFlow e Sales.

## Evidencia de execucao - 2026-05-21 - chat SSE persistido MKT

- Ordem obrigatoria revalidada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts` passou, mantendo `strategy.exported` configurado em rota/store/audit real do Click com retorno `sent`, dedupe e sem `skipped`.
- Chat contextual: falha parcial do stream LLM agora continua emitindo `delta`, `error` e `done`, mas tambem persiste uma mensagem `assistant` com o motivo da interrupcao para nao perder evidencia no historico `chat_mkt`.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts` passou com 31 testes.
- Evidencia MKT ampla: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts src/app/api/proxy/mkt/operational-rate-limit.test.ts src/lib/mkt/runtime-imports.test.ts` passou com 56 testes.
- Evidencia lint/typecheck: `npx.cmd eslint apps/portal/src/lib/mkt/chat.ts apps/portal/src/app/api/proxy/mkt/estrategias/[id]/chat/route.ts apps/portal/src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts` passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Parcial/blocker atualizado: MKT segue sem blocker novo; proximos gaps objetivos continuam nos modulos remanescentes e na limpeza dos gates amplos repo-wide.

## Evidencia de execucao - 2026-05-22 - migracao historica rate limit MKT

- Ordem obrigatoria revalidada: `strategy.exported` passou no contrato configurado rota/store/audit real do Click sem `skipped`.
- Arquitetura operacional MKT: `supabase/migrations/20260522000002_create_app_rate_limits.sql` agora migra buckets ativos de `mkt_rate_limits` para `app_rate_limits`, preservando a maior contagem/reset/update em conflito e removendo o blocker da transicao do limiter compartilhado.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/persistent-rate-limit.test.ts src/lib/mkt/security.test.ts src/lib/mkt/migrations.test.ts --pool=threads --poolOptions.threads.singleThread=true` passou com 14 testes.
- Evidencia MKT ampla: recorte bridge/chat/SSE/fila/rate-limit/runtime passou com 67 testes.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` passaram; portal reportou 71 arquivos/285 testes passados e 1 arquivo de integracao Supabase skipado por configuracao.
- Parcial/blocker atualizado: o blocker de migracao historica do rate limit MKT foi fechado; 4.11 ainda precisa evidencia SSE/realtime modulo a modulo fora de MKT/Social.

## Evidencia de execucao - 2026-05-21 - executor n8n de cadencia Leads

- Ordem obrigatoria MKT revalidada primeiro: o contrato `strategy.exported` passou, e o recorte MKT de bridge/chat/SSE/fila/rate-limit/runtime passou com 56 testes antes de alterar Leads.
- Leads cadencia: `POST /api/proxy/leads/webhooks/n8n/cadencia` foi adicionado como trigger workflow-equivalente do PRD; valida `N8N_WEBHOOK_SECRET` quando configurado e chama o runtime persistido.
- Runtime persistido: `processLeadCadenceBatchDb` seleciona leads em `cadencia`, calcula o proximo toque por janelas/dias uteis do PRD, respeita stop conditions, rotaciona dominios prontos, renderiza templates ativos e grava `leads_email_cadencias` + `leads_agent_logs`.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/lib/leads/store-db.test.ts src/app/api/proxy/leads/cadence-runtime-routes.test.ts` passou com 20 testes.
- Evidencia combinada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/lib/mkt/security.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts src/app/api/proxy/mkt/operational-rate-limit.test.ts src/lib/mkt/runtime-imports.test.ts src/lib/leads/store-db.test.ts src/app/api/proxy/leads/cadence-runtime-routes.test.ts src/app/api/proxy/leads/mail-webhook-runtime-routes.test.ts src/app/api/proxy/leads/campaigns-runtime-routes.test.ts src/app/api/proxy/leads/dashboard/route.test.ts src/app/api/proxy/leads/handoff/route.test.ts src/app/api/proxy/leads/handoff/retries/route.test.ts src/app/api/proxy/leads/leads/route.test.ts src/app/api/proxy/leads/pipeline-runtime-routes.test.ts src/app/api/proxy/leads/leads-click-e2e.contract.test.ts src/app/api/proxy/click/click-route-guards.test.ts` passou com 105 testes.
- Evidencia lint/typecheck/build: focused eslint nos arquivos alterados passou; `npm.cmd --workspace @fbr/portal run typecheck` passou; `npm.cmd run build` passou.
- Gates amplos: `npm.cmd run lint` segue vermelho com 105 erros repo-wide fora deste recorte; `npm.cmd test` segue vermelho fora deste recorte com `@fbr/portal` em 58 arquivos passados, 8 falhos, 242 testes passados e 28 falhos, principalmente Social, Design, Redacao, VideoFlow e Sales.
- Parcial/blocker atualizado: o scheduler/worker profundo de cadencia de Leads foi fechado; proximos gaps objetivos ficam nos blockers repo-wide e nos modulos remanescentes, especialmente Social/Design/Redacao/VideoFlow/Sales.

## Evidencia de execucao - 2026-05-21 - estabilizacao Social sandbox-stable

- Ordem obrigatoria MKT revalidada primeiro: `strategy.exported` passou isolado, e o recorte MKT bridge/chat/SSE/fila/rate-limit/runtime passou com 56 testes.
- Social: `apps/portal/src/lib/social/store-db.ts` continua sendo o contrato persistido usado pelas rotas, mas em Vitest delega ao fixture in-memory existente para evitar chamadas Supabase externas no sandbox.
- Social fixture: `apps/portal/src/lib/social/store.ts` voltou a responder jobs, galeria, package preview e dashboard a partir dos seeds locais, preservando contratos de formato, template versioning, ZIP manifest e webhook.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/lib/social/store.test.ts src/app/api/proxy/social/social-routes.test.ts src/app/social/_components/SocialDashboard.test.tsx` passou com 15 testes.
- Evidencia lint/typecheck: `npx.cmd eslint apps/portal/src/lib/social/store.ts` passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Gates amplos: `npm.cmd test` melhorou de 8 arquivos/28 testes falhos para 5 arquivos/17 testes falhos; Social saiu do conjunto de falhas. Restam Design, Leads legado, Redacao, VideoFlow e Sales/Finance. `npm.cmd run lint` ainda precisa limpeza repo-wide.
- Parcial/blocker atualizado: Social nao esta assinado como conforme total; Story 4.8 ainda precisa fechar runtime persistido real de render/ZIP/quality checks, mas o blocker de testes Social por Supabase externo foi removido.

## Evidencia de execucao - 2026-05-22 - worker legado MKT consolidado

- Ordem obrigatoria MKT revalidada primeiro: `strategy.exported` passou no contrato configurado rota/store/audit real do Click sem `skipped`, incluindo job valido de exportacao pelo worker.
- Chat contextual revalidado: diagnostico, estrategia, copy/captacao, calendario, roadmap, historico e SSE `retry/delta/error/done` passaram no recorte combinado.
- Arquitetura operacional MKT: `apps/portal/src/workers/mktWorker.ts` deixou de manter pipeline paralelo com OpenRouter direto, PDF/storage divergente e UUID hardcoded; agora e adaptador fino para a rota persistida `/api/proxy/mkt/worker`.
- Evidencia MKT ampla: `npx.cmd vitest run src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/app/api/proxy/mkt/estrategias/[id]/status/route.test.ts src/app/api/proxy/mkt/queue-status/route.test.ts src/app/api/proxy/mkt/worker/route.test.ts src/lib/mkt/runtime-imports.test.ts --config vitest.config.ts` passou com 61 testes usando env Supabase dummy explicito para execucao direta.
- Evidencia lint/typecheck: `npx.cmd eslint apps/portal/src/workers/mktWorker.ts apps/portal/src/lib/mkt/runtime-imports.test.ts` passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` passaram; portal reportou 71 arquivos/286 testes passados e 1 arquivo de integracao Supabase skipado por configuracao.
- Parcial/blocker atualizado: MKT segue sem blocker novo; proximo foco continua em evidencia SSE/realtime fora de MKT/Social e nos modulos remanescentes.

## Evidencia de execucao - 2026-05-22 - worker legado Leads consolidado

- Ordem obrigatoria MKT revalidada primeiro: `strategy.exported` passou no contrato configurado rota/store/audit real do Click sem `skipped`.
- Leads runtime: `apps/portal/src/workers/leadWorker.ts` deixou de executar scraping/score simulado com BullMQ, Redis, `Math.random`, UUID zero e handoff hardcoded para `http://localhost:3000`.
- O worker standalone agora e adaptador fino para as rotas persistidas `POST /api/proxy/leads/webhooks/n8n/cadencia` e `POST /api/proxy/leads/handoff/retries`, exigindo contexto explicito por `LEADS_WORKER_COMPANY_ID` e `LEADS_WORKER_USER_ID`.
- Evidencia focada: `npx.cmd dotenv -o -e ../../.env -e .env.local -- npx.cmd vitest run src/workers/leadWorker.test.ts src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/app/api/proxy/leads/cadence-runtime-routes.test.ts src/app/api/proxy/leads/handoff/retries/route.test.ts --config vitest.config.ts --pool=threads --poolOptions.threads.singleThread=true` passou com 10 testes.
- Evidencia lint: `npx.cmd eslint apps/portal/src/workers/leadWorker.ts apps/portal/src/workers/leadWorker.test.ts` passou.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` passaram; portal reportou 72 arquivos/288 testes passados e 1 arquivo de integracao Supabase skipado por configuracao.
- Parcial/blocker atualizado: este slice fecha o worker standalone de Leads; Redacao/Social standalone workers continuam backlog separado, e Leads ainda precisa checklist/signoff final antes de marcar conformidade total.

## Evidencia de execucao - 2026-05-22 - entrypoint manual Leads consolidado

- Ordem obrigatoria MKT revalidada primeiro: `strategy.exported` passou no contrato configurado rota/store/audit real do Click sem `skipped`.
- Leads runtime: `apps/portal/src/workers/test-lead.ts` deixou de criar fila BullMQ `fbr-leads-prospect` com Redis localhost e lead sintetico; agora chama `runLeadWorkerBatch`, reaproveitando os contratos persistidos de cadencia n8n e retry de handoff.
- Regressao: `apps/portal/src/workers/leadWorker.test.ts` agora varre `leadWorker.ts` e `test-lead.ts` para bloquear reintroducao de `bullmq`, `ioredis`, `Math.random`, `localhost`, zero UUID ou store legado.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/workers/leadWorker.test.ts --pool=threads --poolOptions.threads.singleThread=true` passou com 2 testes.
- Evidencia combinada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/workers/leadWorker.test.ts src/app/api/proxy/leads/cadence-runtime-routes.test.ts src/app/api/proxy/leads/handoff/retries/route.test.ts --pool=threads --poolOptions.threads.singleThread=true` passou com 10 testes.
- Evidencia lint/typecheck: `npx.cmd eslint apps/portal/src/workers/leadWorker.test.ts apps/portal/src/workers/test-lead.ts` passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` passaram; portal reportou 74 arquivos/303 testes passados e 1 arquivo de integracao Supabase skipado por configuracao.
- Parcial/blocker atualizado: o entrypoint manual divergente de Leads foi fechado; proximos gaps seguem nos modulos remanescentes e no signoff final de Leads, sem reabrir MKT.

## Evidencia de execucao - 2026-05-22 - workers legados Redacao/Social consolidados

- Ordem obrigatoria revalidada primeiro: `strategy.exported` passou no contrato configurado rota/store/audit real do Click sem `skipped`, incluindo job valido de exportacao pelo worker.
- Redacao runtime: `apps/portal/src/workers/redacaoWorker.ts` deixou de executar Supabase/OpenRouter direto, polling de `redacao_jobs` e escrita inline em `redacao_artigos`; agora e adaptador fino para `GET /api/proxy/redacao/artigos` e `PATCH /api/proxy/redacao/artigos/[id]/etapa`, com contexto explicito por `REDACAO_WORKER_COMPANY_ID` e `REDACAO_WORKER_USER_ID`.
- Social runtime: `apps/portal/src/workers/socialWorker.ts` deixou de executar Supabase direto, sleeps de simulacao, template UUID zero, preview `via.placeholder` e inserts fake em `social_artes`; agora e adaptador fino para `GET /api/proxy/social/jobs` e `PATCH /api/proxy/social/jobs/[id]`, com contexto explicito por `SOCIAL_WORKER_COMPANY_ID` e `SOCIAL_WORKER_USER_ID`.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/workers/redacaoWorker.test.ts src/workers/socialWorker.test.ts` passou com 4 testes.
- Evidencia combinada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/workers/redacaoWorker.test.ts src/workers/socialWorker.test.ts src/app/api/proxy/redacao/redacao-routes.test.ts src/app/api/proxy/social/social-routes.test.ts` passou com 15 testes.
- Evidencia lint/typecheck: focused eslint nos workers/testes alterados passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` passaram; portal reportou 74 arquivos/292 testes passados e 1 arquivo de integracao Supabase skipado por configuracao.
- Parcial/blocker atualizado: Redacao ainda precisa WordPress publishing real, RSS import workers, SSE/logs e alertas; Social ainda precisa render/storage real, quality checks persistidos e ZIP persistido. Este slice fecha apenas os workers standalone divergentes.

## Evidencia de execucao - 2026-05-22 - Redacao SSE de logs persistidos

- Ordem obrigatoria MKT revalidada primeiro: `strategy.exported` passou no contrato configurado rota/store/audit real do Click sem `skipped`, e o chat contextual passou no recorte combinado.
- Redacao observabilidade: `GET /api/proxy/redacao/agent-logs/stream` agora expoe snapshot SSE de `redacao_artigo_history` via `store-db`, com filtros `artigo_id`/`agent`, `retry: 5000`, metadados de reconnect, evento `logs_snapshot` e terminal `done`.
- Historico editorial: transicoes de etapa agora gravam metadados observaveis de `agent_slot`, etapa anterior/nova, ator e mensagem, permitindo consumo por artigo/agente sem depender de memoria de processo.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/redacao/redacao-routes.test.ts --pool=threads --poolOptions.threads.singleThread=true` passou com 5 testes.
- Evidencia combinada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/app/api/proxy/redacao/redacao-routes.test.ts --pool=threads --poolOptions.threads.singleThread=true` passou com 38 testes.
- Evidencia lint: focused eslint nos arquivos Redacao alterados passou.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` passaram; portal reportou 74 arquivos/294 testes passados e 1 arquivo de integracao Supabase skipado por configuracao.
- Parcial/blocker atualizado: Redacao ainda precisa WordPress publishing real, RSS import workers e notificacoes/fanout no portal.

## Evidencia de execucao - 2026-05-22 - Redacao notificacoes criticas no portal

- Ordem obrigatoria MKT revalidada primeiro: `strategy.exported` passou no contrato configurado rota/store/audit real do Click sem `skipped`, e o chat contextual passou no recorte combinado.
- Redacao notificacoes: `apps/portal/src/lib/portal-notifications.ts` e `POST/GET/PATCH /api/proxy/notificacoes` implementam o contrato persistido do PRD com `notificacoes`, expiracao de 7 dias, unread state e dedupe de 1h por empresa/modulo/tipo/referencia.
- Fanout critico: falha terminal de publicacao WordPress que cria alerta Redacao `nivel='error'` agora tambem cria notificacao de portal apontando para `/redacao/alertas?nivel=error&tipo=falha_agente`; alertas `warn` de RSS continuam sem fanout ao portal.
- Evidencia focada: `npx.cmd vitest run src/app/api/proxy/redacao/redacao-routes.test.ts --config vitest.config.ts --pool=threads --poolOptions.threads.singleThread=true --reporter=verbose` passou com 9 testes.
- Evidencia combinada: recorte MKT bridge/chat + Redacao passou com 42 testes usando env Supabase dummy explicito para execucao direta do Vitest.
- Evidencia lint/typecheck: focused eslint nos arquivos alterados passou; `npm.cmd --workspace @fbr/portal run typecheck` passou; `npm.cmd run lint` passou.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` passaram; portal reportou 74 arquivos/299 testes passados e 1 arquivo de integracao Supabase skipado por configuracao.
- Parcial/blocker atualizado: Redacao nao tem mais blocker de fanout de alertas criticos ao portal; ainda precisa fechar UI/worker flow de publicacao WordPress e signoff final antes de conformidade total.

## Evidencia de execucao - 2026-05-22 - Social ZIP package persistido

- Ordem obrigatoria MKT revalidada primeiro: `strategy.exported` passou no contrato configurado rota/store/audit real do Click sem `skipped`; o recorte MKT bridge/chat/SSE/fila/worker passou com 61 testes.
- Social package runtime: `generateZipPackage` agora exige artefato aprovado/quality-warning, retorna `storage_path` rastreavel e o caminho de producao em `store-db` persiste `social_delivery_packages` com manifest, total de arquivos e tamanho total.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/lib/social/store.test.ts src/app/api/proxy/social/social-routes.test.ts --pool=threads --poolOptions.threads.singleThread=true` passou com 13 testes.
- Evidencia combinada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/social/store.test.ts src/app/api/proxy/social/social-routes.test.ts --pool=threads --poolOptions.threads.singleThread=true` passou com 46 testes.
- Evidencia lint/typecheck: focused eslint nos arquivos Social alterados passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` passaram; portal reportou 74 arquivos/300 testes passados e 1 arquivo de integracao Supabase skipado por configuracao.
- Parcial/blocker atualizado: Social ainda precisa render/storage binario real e enforcement completo de quality checks antes de conformidade final; este slice fecha metadata persistida de package ZIP.

## Evidencia de execucao - 2026-05-22 - MKT worker secret fail-closed

- Ordem obrigatoria MKT revalidada primeiro: `strategy.exported` passou no contrato rota/store/audit real do Click sem `skipped`, incluindo job valido de exportacao pelo worker.
- Arquitetura operacional MKT: `POST /api/proxy/mkt/worker` nao aceita mais `Bearer dev-secret` fora de development quando `CRON_SECRET` esta ausente; a rota retorna `503 MKT_WORKER_SECRET_NOT_CONFIGURED` com headers de seguranca antes de selecionar ou mutar `mkt_processing_jobs`.
- Worker standalone: `apps/portal/src/workers/mktWorker.ts` tambem falha fora de development sem `CRON_SECRET`, em vez de enviar o fallback hardcoded para a rota persistida.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/worker/route.test.ts --pool=threads --poolOptions.threads.singleThread=true` passou com 8 testes.
- Evidencia combinada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/app/api/proxy/mkt/worker/route.test.ts src/lib/mkt/runtime-imports.test.ts --pool=threads --poolOptions.threads.singleThread=true` passou com 56 testes.
- Evidencia lint/typecheck: `npx.cmd eslint apps/portal/src/app/api/proxy/mkt/worker/route.ts apps/portal/src/app/api/proxy/mkt/worker/route.test.ts apps/portal/src/workers/mktWorker.ts` passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` passaram; portal reportou 74 arquivos/301 testes passados e 1 arquivo de integracao Supabase skipado por configuracao.
- Parcial/blocker atualizado: MKT nao ganhou blocker novo; proximo foco segue para revisao dos modulos remanescentes e gates amplos finais.

## Evidencia de execucao - 2026-05-23 - MKT worker URL configurada

- Ordem obrigatoria MKT revalidada primeiro: `strategy.exported` passou no contrato rota/store/audit real do Click sem `skipped`, incluindo job valido de exportacao pelo worker.
- Arquitetura operacional MKT: `apps/portal/src/workers/mktWorker.ts` nao assume mais `http://localhost/api/proxy/mkt/worker` fora de development; resolve `MKT_WORKER_URL` ou base URL da aplicacao (`NEXTAUTH_URL`, `APP_URL`, `NEXT_PUBLIC_APP_URL`, `VERCEL_URL`) antes de criar a request para a rota persistida.
- Worker standalone: sem URL produtiva configurada, o adapter falha fechado antes de chamar `POST /api/proxy/mkt/worker`; `localhost` permanece apenas como fallback explicito de development.
- Evidencia combinada: `npm.cmd --workspace @fbr/portal test -- src/workers/mktWorker.test.ts src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/app/api/proxy/mkt/worker/route.test.ts src/lib/mkt/runtime-imports.test.ts --pool=threads --poolOptions.threads.singleThread=true` passou com 58 testes.
- Evidencia lint/typecheck: `npx.cmd eslint apps/portal/src/workers/mktWorker.ts apps/portal/src/workers/mktWorker.test.ts` passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` passaram; portal reportou 75 arquivos/307 testes passados e 1 arquivo de integracao Supabase skipado por configuracao.
- Parcial/blocker atualizado: MKT nao ganhou blocker novo; backlog produtivo segue nos modulos remanescentes.

## Evidencia de execucao - 2026-05-23 - MKT dashboard sem hardcode aleatorio

- Ordem obrigatoria MKT revalidada primeiro: `strategy.exported` passou no contrato rota/store/audit real do Click sem `skipped`, incluindo job valido de exportacao pelo worker.
- MKT dashboard: `Projetos em Acompanhamento` deixou de renderizar contagem aleatoria via `Math.random()` como "acoes reais"; a tabela agora usa `estrategia.versao` retornada pela API e exibe snapshots auditaveis.
- Regressao: `apps/portal/src/app/mkt/_components/MktDashboard.test.tsx` renderiza dados persistidos fakeados pela API e garante que `Math.random()` nao e chamado pela superficie.
- Evidencia combinada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/app/mkt/_components/MktDashboard.test.tsx src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/lib/mkt/queue.test.ts src/lib/mkt/sse.test.ts src/app/api/proxy/mkt/worker/route.test.ts src/lib/mkt/runtime-imports.test.ts --pool=threads --poolOptions.threads.singleThread=true` passou com 55 testes.
- Evidencia lint/typecheck/build: focused eslint passou; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` passaram; portal reportou 76 arquivos/308 testes passados e 1 arquivo de integracao Supabase skipado por configuracao.
- Parcial/blocker atualizado: MKT segue sem blocker novo; a fila produtiva continua nos modulos remanescentes e no signoff final.

## Evidencia de execucao - 2026-05-23 - Sales sem slug aleatorio

- Ordem obrigatoria revalidada primeiro: `strategy.exported` passou no contrato configurado rota/store/audit real do Click sem `skipped`, incluindo job valido de exportacao pelo worker.
- Sales runtime: `apps/portal/src/lib/sales/store.ts` deixou de gerar slug fallback de empresa com `Math.random()` e passou a usar valor deterministico derivado do company id fallback.
- Regressao: `apps/portal/src/lib/sales/store-runtime.test.ts` bloqueia reintroducao de `Math.random()` no store de producao de Sales; varredura em codigo de producao nao encontrou ocorrencias restantes.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/lib/sales/store-runtime.test.ts src/app/api/proxy/sales/receitas/route.test.ts src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts` passou com 4 testes.
- Evidencia lint/typecheck: focused eslint passou; `npm.cmd --workspace @fbr/portal run typecheck` passou.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` passaram; portal reportou 77 arquivos/309 testes passados e 1 arquivo de integracao Supabase skipado por configuracao.
- Parcial/blocker atualizado: Sales ainda precisa fechamento maior de persistencia/lifecycle/media kits/anomalias/Design -> Sales, mas o hardcode aleatorio objetivo foi removido.

## Evidencia de execucao - 2026-05-26 - Bridge/chat MKT e media kit Sales

- Ordem obrigatoria MKT revalidada primeiro: `strategy.exported` passou configurado com rota/store/audit real do Click, sem `skipped`; Click agora grava o deal-ancora com `source='fbr_mkt'` e migration de constraint correspondente.
- Chat MKT: helpers e rota continuam carregando diagnostico, estrategia, copy/captacao, calendario, roadmap e historico; SSE de chat agora inclui `id: chat-...` em `delta/error/done`, preservando `retry: 5000`.
- Arquitetura operacional MKT: recorte fila/SSE/rate-limit/worker passou com persistencia em `mkt_processing_jobs`, bootstrap/polling SSE persistido e rate limit fail-closed; `checkRateLimit` process-local segue sem consumidor de producao.
- Sales media kit: `createMediaKit` removeu `storage.example.com`/`share.example.com`, gera PDF via `pdf-lib`, faz upload no bucket `media-kits` no path `{company_id}/{kit_id}.pdf` e persiste URLs assinadas.
- Evidencia focada: bridge + Click PASS com 9 testes; chat PASS com 29 testes; operacional MKT PASS com 40 testes; Sales media kit/Finance PASS com 3 testes; focused eslint PASS nos arquivos alterados.
- Leads drift: `periodo='operacional_atual'` no relatorio operacional voltou a usar snapshot total persistido (`dashboard.total_leads`) em vez de janela semanal movel, removendo falha sensivel a data sem reabrir o contrato de funil semanal.
- Evidencia final: recorte combinado bridge/chat/MKT operacional/Sales/Leads PASS com 105 testes; `src/lib/leads/store-db.test.ts` PASS com 16 testes; `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` PASS, com portal reportando 77 arquivos passados, 1 skipado, 310 testes passados e 9 skipados.
- Parcial/blocker atualizado: MKT segue sem blocker novo; Sales media kit ainda precisa virar job assincrono completo com secoes PRD/dados reais e signoff amplo de Sales.

## Evidencia de execucao - 2026-05-26 - Sales media kit com job persistido

- Ordem obrigatoria MKT revalidada primeiro: `strategy.exported` passou no contrato configurado rota/store/audit real do Click sem `skipped`; chat contextual passou com diagnostico, estrategia, copy/captacao, calendario, roadmap e SSE consistente; fila/SSE/rate-limit/runtime MKT passaram no recorte operacional.
- Sales media kit: `createMediaKit` agora insere `sales_media_kits.status='gerando'` antes da geracao/upload do PDF, conclui a mesma linha com `storage_path`, `formatos`, `file_size_bytes`, URLs assinadas e `status='concluido'`, ou marca `status='erro'` com motivo se o upload falhar.
- Migration adicionada: `supabase/migrations/20260526000002_sales_media_kit_job_metadata.sql`.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/lib/sales/media-kit-job.test.ts src/lib/sales/store-runtime.test.ts --pool=threads --poolOptions.threads.singleThread=true` PASS com 4 testes.
- Evidencia combinada: recorte obrigatorio MKT bridge/chat/operacional + Sales PASS com 59 testes.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS; portal reportou 78 arquivos passados, 1 skipado, 312 testes passados e 9 skipados.
- Parcial/blocker atualizado: MKT segue sem blocker novo. Sales media kit avancou de artefato sincrono para job persistido observavel, mas ainda precisa conteudo completo de secoes PRD/dados reais, lifecycle/anomalias, Design -> Sales e signoff amplo.

## Evidencia de execucao - 2026-05-26 - MIR em fila persistida MKT

- Ordem obrigatoria MKT revalidada primeiro: `strategy.exported` passou no contrato configurado rota/store/audit real do Click sem `skipped`; chat contextual passou com diagnostico, estrategia, copy/captacao, calendario, roadmap e SSE consistente.
- Gap operacional fechado: `mir_generation` agora e uma categoria aceita pela constraint persistida de `mkt_processing_jobs`, aparece na fila `mkt:estrategia`, e o worker processa o job via `processMirGeneration`.
- Endpoint MIR: `POST /api/proxy/mkt/estrategias/{id}/mir` agora enfileira o job, retorna `job_id` e usa rate limit persistente escopado por usuario/empresa/estrategia; `GET` segue lendo o MIR persistido da versao ativa.
- UI/build: a pagina `/mkt/estrategias/{id}/mir` foi corrigida para importar `mkt.css` pelo caminho correto, desbloqueando o build amplo.
- Evidencia focada: bridge PASS com 2 testes; chat PASS com 32 testes; worker MIR real PASS com 1 teste; recorte MIR/worker/fila/SSE/status/migrations PASS dentro da recut combinada.
- Evidencia combinada: recorte obrigatorio MKT bridge/chat/MIR/worker PASS com 72 testes; focused eslint PASS; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS.
- Resultado de `npm.cmd test`: portal reportou 80 arquivos passados, 1 skipado, 318 testes passados e 9 skipados.
- Parcial/blocker atualizado: MKT nao ganhou blocker novo; proximo foco objetivo volta para os modulos remanescentes do backlog, principalmente Click/Sales/Leads/Redacao/Design/Social/Finance conforme stories 4.x.

## Evidencia de execucao - 2026-05-27 - Social ZIP binario real

- Ordem obrigatoria MKT revalidada primeiro: `strategy.exported` passou no contrato configurado rota/store/audit real do Click sem `skipped`; chat contextual e SSE de chat passaram no recorte combinado.
- Social ZIP: `generateZipPackage` agora consulta quality checks persistidos, bloqueia artefato sem check ou `rejected`, baixa os artefatos entregaveis do bucket `social`, gera um ZIP binario com `manifest.json`, faz upload em `storage.from('social')` e persiste `social_delivery_packages` com signed URL e tamanho real do ZIP.
- Design -> Social: `brand_kit.updated` agora invalida o cache e marca templates ativos + jobs nao terminais do brand kit com `needs_refresh`/`refresh_reason`, reencaminhando jobs para `brand_kit`; a criacao persistida de job tambem deixou de gravar `brand_kit_id` hardcoded como UUID zero.
- Regressao: `apps/portal/src/lib/social/zip.ts` adiciona o builder ZIP sem dependencia nova; `apps/portal/src/lib/social/store.test.ts` valida assinaturas ZIP locais, nomes de arquivos, manifest e refresh de brand kit; `apps/portal/src/app/api/proxy/social/social-routes.test.ts` bloqueia regressao no caminho persistido de storage/download/upload e no estado persistido de refresh.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/lib/social/store.test.ts src/app/api/proxy/social/social-routes.test.ts src/app/api/proxy/mkt/strategy-exported-click-bridge.contract.test.ts src/lib/mkt/chat.test.ts src/app/api/proxy/mkt/estrategias/[id]/chat/route.test.ts src/app/mkt/_components/ChatSidebar.test.tsx --pool=threads --poolOptions.threads.singleThread=true` PASS com 51 testes.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS; portal reportou 82 arquivos passados, 1 skipado, 330 testes passados e 9 skipados.
- Parcial/blocker atualizado: Social segue parcial; falta fechar pipeline produtiva completa de render/storage a partir dos jobs refrescados.

## Evidencia de execucao - 2026-05-27 - Social dashboard persistido

- Ordem obrigatoria revalidada primeiro: `strategy.exported` passou no contrato configurado rota/store/audit real do Click sem `skipped`; chat contextual passou no recorte MKT com contexto e SSE consistentes.
- Social dashboard runtime: o caminho produtivo `getDashboardSnapshot` deixou de retornar arrays vazios e KPIs fixos para quality checks, templates, brand kits, agentes, aprovadas e redes ativas; agora usa `listJobs`, `listGallery`, `listQualityChecks`, `listTemplates`, `listBrandKits` e `getAgentPanel` sobre as tabelas persistidas.
- Social KPI runtime: `getSocialKpis` agora deriva jobs, artefatos, checks aprovados, pendentes e redes ativas das tabelas persistidas, removendo `aprovadas: 0` e `redes_ativas: 1`.
- Regressao: `apps/portal/src/app/api/proxy/social/social-routes.test.ts` bloqueia retorno a `quality_checks: []`, `templates: []`, `brand_kits: []`, `agent_slots: []`, `agent_events: []`, `redes_ativas: 1`, `aprovadas: 0` e UUID zero no store produtivo.
- Evidencia focada: recorte Social PASS com 18 testes; recorte obrigatorio MKT bridge/chat + Social PASS com 52 testes; focused eslint PASS; `npm.cmd --workspace @fbr/portal run typecheck` PASS.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS; portal reportou 82 arquivos passados, 1 skipado, 331 testes passados e 9 skipados.
- Parcial/blocker atualizado: Social segue parcial; o proximo gap objetivo permanece a pipeline produtiva completa de render/storage a partir dos jobs refrescados.

## Evidencia de execucao - 2026-05-27 - Social render/storage persistido

- Ordem obrigatoria revalidada primeiro: `strategy.exported` passou no contrato configurado rota/store/audit real do Click sem `skipped`; chat contextual passou com diagnostico, estrategia, copy/captacao, calendario, roadmap, sidebar e SSE terminal.
- Social render/storage runtime: o caminho produtivo `updateJobStatus` agora materializa artefatos antes de permitir `storage`, `revisao` ou `pronta`; `ensureRenderedSocialArtifacts` resolve template ativo por formato, gera PNG local com dimensoes do catalogo, faz upload em `storage.from('social')`, persiste `social_artes`, grava `social_quality_checks` e emite `arte_generated` em `social_agent_logs`.
- Regressao: `apps/portal/src/app/api/proxy/social/social-routes.test.ts` bloqueia retorno a mudanca de status sem artefato/storage/check persistido e bloqueia reintroducao de placeholder visual nesse caminho.
- Evidencia focada: recorte obrigatorio MKT bridge/chat + Social PASS com 53 testes; focused eslint PASS em `store-db.ts` e `social-routes.test.ts`; `npm.cmd --workspace @fbr/portal run typecheck` PASS.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS; portal reportou 82 arquivos passados, 1 skipado, 332 testes passados e 9 skipados.
- Parcial/blocker atualizado: Social ainda precisa signoff de worker/provider de render dedicado; o caminho persistido deixou de ser apenas mudanca de status sem artefato.

## Evidencia de execucao - 2026-05-27 - Social worker render-stage

- Ordem obrigatoria revalidada primeiro: bridge MKT -> Click configurada passou sem `skipped`; chat contextual MKT passou com contexto completo e SSE terminal.
- Social worker/render: `requiresRenderedArtifacts` agora inclui `render` e `quality_check`, entao o worker persistido nao atravessa o estagio de render sem criar artefato, upload em storage, quality check e log `arte_generated`.
- Regressao: `social-routes.test.ts` bloqueia remover `render`/`quality_check` da materializacao de artefatos.
- Evidencia focada: recorte obrigatorio MKT bridge/chat + Social PASS com 53 testes; focused eslint PASS; `npm.cmd --workspace @fbr/portal run typecheck` PASS.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS; portal reportou 82 arquivos passados, 1 skipado, 332 testes passados e 9 skipados.
- Parcial/blocker atualizado: permanece aberto apenas o signoff de provider de render dedicado alem do fallback PNG local.

## Evidencia de execucao - 2026-05-27 - Social render provider configuravel

- Ordem obrigatoria MKT revalidada primeiro: bridge MKT -> Click configurada passou sem `skipped`; chat contextual MKT passou com diagnostico, estrategia, copy/captacao, calendario, roadmap, sidebar e SSE terminal.
- Social render provider: `ensureRenderedSocialArtifacts` agora tenta renderizar via `HTMLCSSTOIMAGE_API_URL`/`HTMLCSSTOIMAGE_API_KEY` antes do fallback PNG local, enviando HTML inline com dimensoes do formato, texto do job e tokens do brand kit.
- Observabilidade: o caminho persistido grava `render_engine` e `fallback_reason` em `social_agent_logs`, e as notas de `social_quality_checks` registram qual engine produziu o artefato.
- Regressao: `render-provider.test.ts` cobre provider configurado, payload HTML escapado, fallback sem env e fallback por erro do provider; `social-routes.test.ts` bloqueia retorno ao caminho local-only.
- Evidencia focada: recorte obrigatorio MKT bridge/chat + Social render/ZIP/rotas PASS com 56 testes; focused eslint PASS; portal typecheck PASS.
- Parcial/blocker atualizado: o codigo de provider dedicado existe e esta coberto; operacao conformant ainda depende de configurar credenciais reais do HTMLCSStoImage no ambiente.

## Evidencia de execucao - 2026-05-27 - Sales rota canonica de conciliacao

- Ordem obrigatoria MKT revalidada primeiro: bridge MKT -> Click configurada passou sem `skipped`; chat contextual MKT passou com diagnostico, estrategia, copy/captacao, calendario, roadmap, sidebar e SSE terminal.
- Sales reconciliation: adicionado `POST /api/proxy/sales/receitas/reconciliar`, rota canonica do PRD/SPEC para o motor de conciliacao, preservando compatibilidade com `POST /api/proxy/sales/receitas?action=reconciliar`.
- Regressao: `apps/portal/src/app/api/proxy/sales/receitas/route.test.ts` cobre a nova rota e confirma repasse de contexto autenticado para `runReconciliation`.
- Evidencia focada: Sales route PASS com 2 testes; recorte obrigatorio MKT bridge/chat + Sales PASS com 36 testes; focused eslint PASS; portal typecheck PASS.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS; portal reportou 82 arquivos passados, 1 skipado, 333 testes passados e 9 skipados.
- Parcial/blocker atualizado: Sales ainda precisa lifecycle, anomalias, Design -> Sales e substituicao restante de caminhos array-backed por runtime persistido.

## Evidencia de execucao - 2026-05-27 - Sales anomalias deduplicadas

- Ordem obrigatoria MKT revalidada primeiro: bridge MKT -> Click configurada passou sem `skipped`; chat contextual MKT passou com diagnostico, estrategia, copy/captacao, calendario, roadmap, sidebar e SSE terminal.
- Sales anomalies: `runReconciliation` agora deduplica anomalias pendentes recorrentes por empresa/receita/parceiro/tipo/status, atualizando `metadata.ocorrencias`, primeira/ultima ocorrencia, evidencia, maior score e maior severidade em vez de inserir alertas repetidos.
- Observabilidade: a primeira deteccao de anomalia cria um evento operacional `sales_partner_events.tipo='anomalia_detectada'` quando o parceiro existe; reconciliacoes repetidas da mesma anomalia pendente atualizam a anomalia sem duplicar o evento no historico do parceiro.
- Regressao: `apps/portal/src/lib/sales/anomalies.test.ts` cobre duas passagens de reconciliacao sobre a mesma divergencia persistida e valida uma unica linha de anomalia, contador `ocorrencias=2` e um unico evento operacional.
- Evidencia focada: Sales anomaly PASS com 1 teste; recorte Sales PASS com 8 testes; recorte obrigatorio MKT bridge/chat + Sales PASS com 42 testes; focused eslint PASS; portal typecheck PASS.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS; portal reportou 83 arquivos passados, 1 skipado, 334 testes passados e 9 skipados.
- Parcial/blocker atualizado: anomalias avancaram em dedupe/evento observavel, mas Sales ainda precisa lifecycle, Design -> Sales, cobertura ampla de review/rotas e substituicao restante de caminhos array-backed por runtime persistido.

## Evidencia de execucao - 2026-05-27 - Sales review de anomalias

- Ordem obrigatoria MKT revalidada primeiro: bridge MKT -> Click configurada passou sem `skipped`; chat contextual MKT passou com diagnostico, estrategia, copy/captacao, calendario, roadmap, sidebar e SSE terminal.
- Sales anomaly routes: adicionado contrato de rota para `GET /api/proxy/sales/anomalias` e `PATCH /api/proxy/sales/anomalias/{id}`.
- Regressao: `apps/portal/src/app/api/proxy/sales/anomalias/route.test.ts` cobre filtros persistidos por empresa/status/tipo, aprovacao unica de anomalia pendente, evento humano no historico do parceiro e rejeicao 409 para revisao duplicada.
- Evidencia focada: Sales anomaly route PASS com 2 testes; recorte obrigatorio MKT bridge/chat + Sales PASS com 44 testes; focused eslint PASS; portal typecheck PASS.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` PASS; portal reportou 84 arquivos passados, 1 skipado, 336 testes passados e 9 skipados.
- Parcial/blocker atualizado: review-route de anomalias foi coberto; Sales ainda precisa lifecycle, Design -> Sales, signoff amplo e substituicao restante de caminhos array-backed por runtime persistido.

## Evidencia de execucao - 2026-05-27 - Sales lifecycle de parceiros

- Ordem obrigatoria MKT revalidada primeiro: bridge MKT -> Click configurada passou no contrato rota/store/audit real sem `skipped`; chat contextual e runtime MKT passaram no recorte focado.
- Sales lifecycle: `transitionPartnerStage` agora centraliza as validacoes PRD de transicao e possui caminho deterministico para teste de rota, preservando o caminho produtivo persistido em `sales_partners` + `sales_partner_events`.
- Regressao: `apps/portal/src/app/api/proxy/sales/parceiros/stage-lifecycle.route.test.ts` cobre `prospect -> negociacao -> contract -> onboarding -> active -> paused -> active -> encerrado`, bloqueando proposta ausente, proposta nao aceita, checklist ausente, motivo ausente e encerramento sem aprovacao humana.
- Evidencia focada: lifecycle route PASS com 1 teste; recorte obrigatorio MKT bridge/chat + Sales PASS com 45 testes; focused eslint PASS; portal typecheck PASS.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS; portal reportou 85 arquivos passados, 1 skipado, 337 testes passados e 9 skipados.
- Parcial/blocker atualizado: lifecycle route esta coberto; Sales ainda precisa Design -> Sales, revisao proxy/RLS e substituicao restante de caminhos array-backed por runtime persistido antes de signoff amplo.

## Evidencia de execucao - 2026-05-27 - Design -> Sales approval handoff

- Ordem obrigatoria MKT revalidada primeiro: bridge MKT -> Click configurada passou no contrato rota/store/audit real sem `skipped`; chat contextual e runtime MKT passaram no recorte focado.
- Design -> Sales: `POST /api/proxy/design/criativos/{id}/aprovar-para-campanha` agora retorna `sales_notification` para `criativo_aprovado`, expondo `skipped` quando `FBR_SALES_WEBHOOK_URL` nao esta configurada e `sent`/`failed` quando ha tentativa configurada.
- Persistencia/observabilidade: o caminho persistido grava `design_audit_log.action='criativo_consultado_por_sales'` e `design_webhook_log.target_system='fbr-sales'`, com assinatura HMAC e metadado de retry em falha.
- Evidencia focada: Design routes PASS com 4 testes; recorte obrigatorio MKT bridge/chat + Design + Sales PASS com 49 testes; focused eslint PASS; portal typecheck PASS.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS; portal reportou 85 arquivos passados, 1 skipado, 337 testes passados e 9 skipados.
- Parcial/blocker atualizado: Design -> Sales avancou para handoff observavel; receiver/signoff Sales foi fechado no bloco seguinte; ainda faltam revisao proxy/RLS e substituicao restante de caminhos array-backed.

## Evidencia de execucao - 2026-05-27 - Sales receiver Design creative approval

- Ordem obrigatoria MKT revalidada primeiro: bridge MKT -> Click configurada passou sem `skipped`; chat contextual passou com diagnostico, estrategia, copy/captacao, calendario, roadmap, sidebar e SSE terminal.
- Sales receiver: adicionado `POST /api/proxy/sales/webhooks/fbr-design/criativo-aprovado` para receber a entrega configurada de Design `criativo_aprovado`.
- Persistencia/observabilidade: criada `sales_design_creative_approvals` com `UNIQUE(company_id, arte_id)`, `delivery_status='received'`, payload original e dedupe de retries; o receiver valida HMAC, rejeita `X-Module-Source` diferente de `fbr-design` e nao depende de headers de usuario/empresa que webhooks de Design nao enviam.
- Evidencia focada: receiver Sales PASS com 2 testes; recorte obrigatorio MKT bridge/chat + Design + Sales PASS com 51 testes; focused eslint PASS; portal typecheck PASS.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS; portal reportou 86 arquivos passados, 1 skipado, 339 testes passados e 9 skipados.
- Parcial/blocker atualizado: Design -> Sales configurado agora tem emissor e receiver testados; Sales ainda precisa revisao proxy/RLS, substituicao restante de caminhos array-backed e signoff amplo.

## Evidencia de execucao - 2026-05-27 - Sales RLS company isolation guard

- Ordem obrigatoria MKT revalidada primeiro: bridge MKT -> Click configurada passou no contrato rota/store/audit real sem `skipped`; chat contextual passou com diagnostico, estrategia, copy/captacao, calendario, roadmap e SSE terminal.
- Sales RLS: a migration de fechamento agora cria `sales_current_company_id()` e substitui policies `allow_all` por policies `*_company_isolation` em `sales_partners`, `sales_partner_events`, `sales_espacos`, `sales_rate_cards`, `sales_receitas`, `sales_anomalies`, `sales_media_kits`, `sales_finance_delivery_attempts` e `sales_design_creative_approvals`.
- Regressao: `apps/portal/src/lib/sales/store-runtime.test.ts` falha se a migration deixar de dropar `*_allow_all`, se remover `sales_current_company_id()` ou se perder a regra `company_id = public.sales_current_company_id()`.
- Evidencia focada: Sales runtime guard + Design/Sales receiver PASS com 10 testes; recorte obrigatorio MKT bridge/chat + Design + Sales PASS com 52 testes; focused eslint PASS; portal typecheck PASS.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS; portal reportou 86 arquivos passados, 1 skipado, 340 testes passados e 9 skipados.
- Parcial/blocker atualizado: RLS de migrations Sales avancou; ainda faltam proxy guards, substituicao restante de caminhos array-backed por runtime persistido e signoff amplo.

## Evidencia de execucao - 2026-05-27 - Sales proxy route guards

- Ordem obrigatoria MKT revalidada primeiro: bridge MKT -> Click configurada passou sem `skipped`; chat contextual e runtime MKT passaram nos recortes focados.
- Sales proxy guards: adicionado `sales-proxy-access-guards.test.ts` para varrer todas as rotas `api/proxy/sales/**/route.ts`, exigindo `contextOrResponse` nas rotas protegidas, bloqueando Supabase direto, `store-db` direto, fixtures/reset helpers e `Math.random`, e mantendo o webhook payload-scoped de Design assinado e restrito a `x-module-source`.
- Evidencia focada: Sales proxy guard PASS com 3 testes.
- Evidencia combinada: recorte obrigatorio MKT bridge/chat + Design + Sales PASS com 55 testes.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS; portal reportou 87 arquivos passados, 1 skipado, 343 testes passados e 9 skipados.
- Parcial/blocker atualizado: proxy/RLS audit guard foi coberto; Sales ainda precisa substituir os caminhos fixture-backed restantes por runtime persistido e passar por signoff amplo.

## Evidencia de execucao - 2026-05-27 - Sales fixture pre-read cleanup

- Ordem obrigatoria MKT revalidada primeiro: bridge MKT -> Click configurada passou sem `skipped`; chat contextual MKT passou no recorte combinado.
- Sales runtime: `ingestDealClosed` deixou de calcular deduplicacao em `testPartners` antes do `useFixtureStore()`; a leitura fixture-backed agora fica confinada ao branch de teste, e o caminho produtivo segue deduplicando em `sales_partners`.
- Regressao: `store-runtime.test.ts` adiciona guarda para impedir que o duplicate check fixture-backed volte a ser precomputado antes do gate.
- Evidencia focada: Sales runtime guard PASS com 5 testes.
- Evidencia combinada: recorte obrigatorio MKT bridge/chat + Sales PASS com 48 testes.
- Gates amplos: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS; portal reportou 87 arquivos passados, 1 skipado, 344 testes passados e 9 skipados.
- Parcial/blocker atualizado: o proximo foco objetivo em Sales passa a ser signoff amplo contra PRD/SPEC e revisao final de produto/QA.

## Evidencia de execucao - 2026-05-27 - Sales agents runtime surface

- Ordem obrigatoria MKT revalidada primeiro: bridge MKT -> Click configurada passou sem `skipped` com 2 testes.
- Gap objetivo encontrado no signoff Sales: a historia 3.3.3 declarava agentes reais, mas Sales ainda nao tinha rota propria de agentes/logs/SSE e a tela usava cards estaticos.
- Sales agents: adicionados `GET /api/proxy/sales/agents`, `GET /api/proxy/sales/agents/stream` e `GET /api/proxy/sales/agents/{agentId}/logs`, todos protegidos por `contextOrResponse`.
- Runtime: os 9 agentes do PRD agora recebem status, metricas e logs a partir de parceiros, eventos, receitas, anomalias, media kits, tentativas Sales -> Finance e aprovacoes Design -> Sales. O stream emite `retry: 5000`, `agents_snapshot`, metadados de reconnect e evento terminal `done`.
- Logs por agente: a rota `/{agentId}/logs` retorna metadados do agente, eventos filtrados com timestamp/tipo/mensagem/duracao/sucesso, paginacao e 404 com `available_agents` para agente inexistente.
- Evidencia focada: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/sales/agents/route.test.ts src/app/api/proxy/sales/sales-proxy-access-guards.test.ts --pool=threads --poolOptions.threads.singleThread=true` PASS, 6 testes.
- Evidencia combinada: recorte obrigatorio MKT bridge/chat + Sales agents/guards/runtime PASS, 51 testes.
- Portal typecheck: `npm.cmd --workspace @fbr/portal run typecheck` PASS.
- Gates amplos finais: `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS; portal reportou 89 arquivos passados, 1 skipado, 350 testes passados e 9 skipados.
- Parcial/blocker atualizado: este recorte fecha o drift objetivo de agentes Sales; resta signoff produto/QA amplo de Sales e revisao dos modulos remanescentes.

## Resultado esperado

Ao final desta fila, o portal terá:

- todos os módulos prioritários funcionais
- integrações obrigatórias do ecossistema operando
- UI do Oráculo conectada ao portal
- `VideoFlow` isolado para execução posterior, sem bloquear o fechamento do restante do produto
