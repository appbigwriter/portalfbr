# Backlog pendente por modulo contra PRDs

## Objetivo

Este documento lista, modulo por modulo, o que ainda falta fazer para concluir a conformidade do FBR Portal com os PRDs/SPECs. Ele deriva do estado registrado em `docs/finalizacao-repo-prioridades.md`, das stories de conformidade e da memoria da automacao `fechar-conformidade-prds-fbrportal`.

Nao marcar um item como concluido sem:

- codigo implementado no repo;
- teste ou contrato cobrindo o comportamento;
- evidencia registrada em story/checklist;
- gates minimos verdes: `npm run lint`, `npm run typecheck`, `npm test`.

## Resumo executivo

| Modulo | Status atual | Proximo foco objetivo |
|---|---|---|
| FBR-MKT | Concluido no estado atual da automacao | Revalidar apenas se houver regressao ou mudanca de contrato |
| FBR-Leads | Pronto para signoff final | Sem gap de codigo conhecido; seguir para QA/produto |
| FBR-Click | Parcial com cross-module gates verdes | Manter regressao; mover para gaps nao-Click salvo nova divergencia |
| FBR-Sales | Parcial | Agentes/logs/SSE cobertos; fechar signoff amplo |
| FBR-Redacao | Pendente/parcial | Pipeline editorial final e WordPress worker/UI |
| FBR-Design | Pendente/parcial | Brand kits reais, jobs, render, aprovacoes e integracoes |
| FBR-Social | Parcial com testes de contrato verdes | Pipeline persistido de producao/render, ZIP, quality checks e Design -> Social |
| FBR-Finance | Parcial/bloqueado por stories | Recebimentos/pagamentos completos, conciliacao, forecast, auditoria e alertas |
| Portal UI / Oraculo | Parcial validado | Manter shell regressivo verde; fechar integracao final apenas se novos gaps surgirem |
| FBR-VideoFlow | Fora da fila principal atual | Tratar em plano separado |

## Stories executaveis geradas

O backlog deste documento foi transformado no pacote de stories `3.x`, com mapa de execucao em `docs/stories/3.0.prd-backlog-execution-map.md`.

A revisao de recursos de sistema de 2026-05-14 gerou tambem o pacote `4.x`, com mapa de execucao em `docs/stories/4.0.system-resources-conformity-execution-map.md`. Esse pacote deve ser priorizado antes de marcar qualquer modulo como conforme, porque detalha o que precisa ser implementado, mudado ou refeito para remover stores em memoria, fixtures operacionais, jobs locais e readiness incompleto.

Proxima story executavel recomendada: `docs/stories/4.1.fbr-leads-runtime-supabase-source-capture.md`.

Stories 4.x criadas:

- `docs/stories/4.1.fbr-leads-runtime-supabase-source-capture.md`
- `docs/stories/4.2.fbr-leads-scoring-cadence-operational-runtime.md`
- `docs/stories/4.3.fbr-click-persistent-crm-audit-runtime.md`
- `docs/stories/4.4.fbr-sales-persistent-revenue-readiness-runtime.md`
- `docs/stories/4.5.fbr-finance-persistent-reconciliation-runtime.md`
- `docs/stories/4.6.fbr-redacao-persistent-editorial-workers.md`
- `docs/stories/4.7.fbr-design-persistent-render-storage-runtime.md`
- `docs/stories/4.8.fbr-social-persistent-render-zip-runtime.md`
- `docs/stories/4.9.portal-oraculo-persistent-shell-index-runtime.md`
- `docs/stories/4.10.videoflow-persistent-runtime-conformity-plan.md`
- `docs/stories/4.11.cross-module-rate-limit-sse-readiness-hardening.md`

---

## 1. FBR-MKT

### Status

Concluido no estado atual conhecido. A automacao fechou MKT com gates verdes e evidencia em `docs/stories/2.5.fbr-mkt-conformity-alignment.md`.

### Itens pendentes

- Nenhum gap funcional novo conhecido no MKT no estado atual.
- Manter somente revalidacao se outro modulo alterar contratos compartilhados, especialmente:
  - `MKT -> Click` via `strategy.exported`;
  - export PDF/PPTX;
  - fila/jobs/SSE/rate-limit;
  - chat contextual.

### Evidencia atual

- Bridge `strategy.exported` validada sem modo `skipped` quando configurada, incluindo contrato ponta a ponta de job de exportacao MKT -> worker -> rota real Click `/events` -> store/audit.
- Chat contextual validado com diagnostico, estrategia, copy/captacao, calendario e roadmap.
- Chat streaming alinhado ao runtime MKT com `ZAI_API_KEY`/`LLM_MODEL` antes do fallback local, preservando SSE `delta/done`.
- Chat streaming agora tambem encerra falhas parciais com `error` seguido de `done`, preservando terminalidade consistente para o consumidor SSE.
- Chat streaming parcial com falha de LLM agora persiste uma mensagem `assistant` com o motivo da interrupcao, preservando historico observavel do chat.
- Chat sidebar agora cobre o edge case PRD de resposta travada: aborta envio apos 10s e mostra "Tente novamente" sem quebrar o streaming SSE.
- Worker MKT filtra `next_attempt_at` antes do batch limit e persiste timestamps terminais de jobs para SSE/status.
- Worker MKT agora falha fechado fora de development quando `CRON_SECRET` esta ausente, sem aceitar `Bearer dev-secret` nem selecionar/mutar jobs; recorte worker passou com 8 testes, recorte bridge/chat/SSE/fila/worker passou com 56 testes e gates amplos `lint`/`typecheck`/`test`/`build` passaram.
- Worker MKT standalone agora tambem nao assume `http://localhost/api/proxy/mkt/worker` fora de development; resolve `MKT_WORKER_URL` ou base URL configurada da aplicacao e falha fechado antes de chamar a rota persistida se a URL produtiva faltar. Evidencia: recorte bridge/chat/SSE/fila/worker passou com 58 testes; gates amplos `lint`/`typecheck`/`test` passaram com portal 75 arquivos/307 testes verdes.
- Dashboard MKT nao exibe mais contagem aleatoria de acoes em projetos acompanhados; a tabela usa `versao` persistida como contagem auditavel de snapshots e o teste bloqueia reintroducao de `Math.random()` nessa superficie. Evidencia: recorte bridge/chat/fila/SSE/worker/dashboard passou com 55 testes; gates amplos `lint`, `typecheck`, `test` e `build` passaram, com portal reportando 76 arquivos/308 testes verdes e 1 arquivo de integracao Supabase skipado por configuracao.
- MIR agora roda no runtime operacional persistido: `POST /api/proxy/mkt/estrategias/{id}/mir` enfileira `mir_generation`, a constraint de `mkt_processing_jobs` aceita a categoria, a fila agrega em `mkt:estrategia`, e o worker conclui o job com status observavel. Evidencia: recorte bridge/chat/MIR/worker passou com 72 testes, incluindo teste direto do worker real para `mir_report`, action log e SSE; gates amplos `lint`, `typecheck`, `test` e `build` passaram, com portal reportando 80 arquivos/318 testes verdes e 1 arquivo de integracao Supabase skipado por configuracao.
- `queue-status` separa jobs persistidos `pending` entre `ready` e `delayed`, tornando backoff/retry observavel sem depender de memoria de processo.
- Runtime MKT de workers/importer alinhado ao `store-db` persistido; novo `runtime-imports.test.ts` bloqueia reintroduzir imports do store legado nesses caminhos.
- Rate limit transversal: auth login, auth forgot-password, MKT e trigger de agentes Click agora usam `persistent-rate-limit.ts` fail-closed em Supabase; `checkRateLimit` process-local ficou sem consumidores de producao.
- Chat contextual agora filtra copy, captacao, calendario e roadmap para a versao ativa antes de montar/salvar cache operacional, impedindo mistura de artefatos antigos com a estrategia atual.
- Observabilidade MKT agora falha fechado tambem quando o limitador persistente esta indisponivel; dashboard, agentes, logs e notificacoes param antes de ler/mutar estado operacional.
- Readiness transversal: `GET /api/proxy/readiness` agora expoe modo local/conformant para MKT -> Click, Click -> Sales, Sales -> Finance, Design -> Social, provedor LLM MKT e Supabase runtime/storage; modo conformant fica `blocked` quando endpoint/secret obrigatorio falta.
- Recut MKT de 2026-05-22 passou com 58 testes para bridge/chat/queue/SSE/status/rate-limit/runtime; gates amplos `npm run lint`, `npm run typecheck`, `npm test` e `npm run build` passaram, com portal reportando 74 arquivos/303 testes verdes e 1 arquivo de integracao Supabase skipado por configuracao.
- Recut MKT de 2026-05-26 revalidou a ordem obrigatoria atual: `strategy.exported` configurado segue para a rota/store/audit reais do Click sem `skipped`, chat contextual segue cobrindo diagnostico/estrategia/copy/captacao/calendario/roadmap com SSE terminal, e a pagina Leads campaigns deixou de importar o store MKT legado. Evidencia: recut bridge + worker + chat + Leads campaigns guard passou com 43 testes; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` passaram, com portal reportando 80 arquivos/320 testes verdes e 1 arquivo Supabase skipado por configuracao.
- Recut MKT de 2026-05-27 manteve a ordem obrigatoria verde e fechou gaps operacionais residuais: jobs `mir_generation` agora derivam estado SSE persistido com progresso, agente e mensagem proprios em vez de fallback generico, o rate limit persistido passou a falhar fechado (`allowed: false`, `503 RATE_LIMIT_UNAVAILABLE`) quando o RPC Supabase esta indisponivel, as paginas server-side de Leads ficaram `force-dynamic` para evitar prerender com fetch Supabase, e aprovacao de diagnostico MKT agora invalida o cache operacional do chat para nao reutilizar contexto pendente apos aprovacao. Evidencia: recorte bridge/chat/SSE/status/rate-limit passou com 50 testes, recorte de seguranca passou com 28 testes, guard de paginas Leads passou, recorte de cache diagnostico+bridge+chat passou com 34 testes, e gates amplos `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` passaram, com portal reportando 82 arquivos/326 testes verdes e 1 arquivo skipado por configuracao.

---

## 2. FBR-Leads

### Status

Pronto para signoff final. Source capture, scoring/ICP, cadencia, deliverability, dashboard, agentes/relatorios, handoff inicial e retry auditado para Click possuem evidencia de codigo e testes; o checklist RLS/proxy/access foi fechado com guarda transversal de rotas e gates amplos verdes.

### Falta fazer

- Signoff final QA/produto em `docs/stories/2.4.fbr-leads-conformity-alignment.md`.
- Manter regressao do guard `leads-proxy-access-guards.test.ts` em qualquer nova rota Leads.

### Evidencia fechada em 2026-05-14

- `POST /api/proxy/leads/source-runs` cria source runs auditaveis para `linkedin`, `cnpj_biz`, `google_maps` e `site`.
- Cada source record preserva payload bruto, chave de origem, timestamp, lead normalizado e status de duplicidade.
- Deduplicacao impede leads ativos duplicados por empresa usando email, CNPJ, site ou chave de origem.
- Runs com blocker externo usam `fail_reason` e ficam em estado terminal `failed`.
- Gates verdes: lint, typecheck, testes completos e build.

### Evidencia complementar em 2026-05-19

- Story 4.1 hardening: o caminho persistido de source capture agora grava `hash_deduplicacao` e `fontes_origem` em `leads_leads`, rejeita chaves instaveis geradas por tempo, persiste linhas invalidas como source records com erro e transforma `fail_reason` externo em run terminal `failed`.
- Rota `GET /api/proxy/leads/source-runs?id=...` usa import estatico do caminho persistido para records, e o teste impede reintroduzir `@/lib/leads/store` no runtime de source-runs.
- Evidencia de teste: `npm.cmd --workspace @fbr/portal test -- src/lib/leads/source-capture.test.ts src/lib/leads/store-db.test.ts src/app/api/proxy/leads/source-runs/route.test.ts` passou com 10 testes; lint focado nos arquivos alterados passou.
- Complemento de 2026-05-20: o ultimo caminho de falha que ainda usava `Date.now()` para `source_key` foi substituido por `fonte:invalid:<hash>` deterministico derivado do payload; recorte persistente de source capture passou novamente com 10 testes e lint focado.
- Avanco de 2026-05-20 em Story 4.2/3.1.2: leads novos capturados pelo runtime persistido agora chamam `scoreLeadAgainstActiveIcpsDb` logo apos a criacao, persistindo `score`, `icp_id` e `score_detalhado` com match ICP explicavel. Evidencia: `npm.cmd --workspace @fbr/portal test -- src/lib/leads/store-db.test.ts src/lib/leads/scoring.test.ts src/lib/leads/source-capture.test.ts` passou com 10 testes; lint focado nos arquivos alterados passou.
- Avanco complementar de 2026-05-20 em Story 4.2/3.1.2: transicoes de etapa persistidas agora validam a sequencia oficial, bloqueiam saltos/reativacao terminal, exigem motivo para descarte e gravam historico append-only em `leads_stage_history`. Evidencia: recorte Leads passou com 12 testes; recut obrigatoria MKT + Leads passou com 60 testes; focused eslint e typecheck passaram.
- Avanco complementar de 2026-05-20 em Story 4.2: handoff `lead.qualified` agora usa o caminho persistido `handoffToClickDb`, bloqueia envio sem score/ICP/cadencia/email/dominio prontos, inclui score/ICP/cadencia no payload e registra a transicao `sql_entregue` via historico append-only. Evidencia: recorte handoff passou com 8 testes; recut obrigatoria MKT + Leads passou com 64 testes; focused eslint e typecheck passaram.
- Avanco complementar de 2026-05-20 em Story 4.2: resultado de entrega `Leads -> Click` agora e persistido em `leads_handoff_deliveries` com status `sent`/`failed`/`retry_pending`, payload `lead.qualified`, resposta Click, erro e `next_attempt_at` para retry observavel. Evidencia: recorte handoff passou com 10 testes; recut obrigatoria MKT + Leads passou com 68 testes; focused eslint e typecheck passaram.
- Avanco complementar de 2026-05-20 em Story 4.2/3.1.4: contrato E2E `captacao -> scoring -> ICP -> cadencia -> lead.qualified -> Click` agora atravessa source capture/scoring/stage/handoff reais de Leads e rota/store reais do Click, com Supabase fakeado apenas como limite externo. Evidencia: novo contrato passou isolado; recut MKT + Leads + Click passou com 76 testes; focused eslint passou.
- Avanco complementar de 2026-05-20 em Story 4.2: executor `POST /api/proxy/leads/handoff/retries` agora reenvia entregas `retry_pending` vencidas usando o `event_payload` auditado, grava nova linha `sent`/`retry_pending`/`failed` e evita reprocessar retries antigos quando existe entrega mais nova para o lead. Evidencia: recorte retry/handoff/store passou com 12 testes; recut obrigatoria MKT + Leads + Click passou com 80 testes; focused eslint e typecheck passaram.
- Avanco complementar de 2026-05-26 em Story 4.2/Click matrix: o contrato E2E atual tambem cobre retry auditado real. `POST /api/proxy/leads/handoff/retries` reenvia um `retry_pending` `lead.qualified` pela rota real Click `/deals/from-lead`, Click retorna idempotencia `created: false`, Leads grava nova entrega `sent`, e nao ha duplicacao de deal nem eventos Click. Evidencia: recut obrigatoria MKT bridge/export/chat + Leads E2E PASS com 41 testes; focused eslint e portal typecheck PASS; gates amplos `lint`, `typecheck`, `test` e `build` PASS com portal 80 arquivos/320 testes verdes e 1 arquivo Supabase skipado.
- Avanco complementar de 2026-05-22 em Story 4.2: `POST /api/proxy/leads/handoff` e `/handoff/retries` deixaram de montar requests internas para Click com `http://localhost`; agora derivam `/api/proxy/click/deals/from-lead` da origem da request ativa e os testes validam o destino, payload `lead.qualified` e contrato de entrega persistida. Evidencia: recorte MKT bridge/chat + Leads handoff passou com 34 testes; focused eslint passou; `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` passaram, com portal 70 arquivos/282 testes verdes e 1 arquivo de integracao Supabase skipado por configuracao.
- Avanco complementar de 2026-05-22 em Story 4.2: `apps/portal/src/workers/leadWorker.ts` deixou de ser um worker BullMQ simulado com score aleatorio, UUID zero e handoff hardcoded para `http://localhost:3000`; agora e adaptador CLI/loop para as rotas persistidas de cadencia n8n e retry de handoff, com contexto vindo de `LEADS_WORKER_COMPANY_ID`/`LEADS_WORKER_USER_ID`. Evidencia: bridge MKT + worker Leads + cadencia + handoff retry PASS com 10 testes; focused eslint PASS; `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` PASS com portal 72 arquivos/288 testes verdes e 1 arquivo de integracao Supabase skipado por configuracao.
- Avanco complementar de 2026-05-22 em Story 4.2: `apps/portal/src/workers/test-lead.ts` deixou de enfileirar `scrape-lead` em BullMQ com Redis localhost e passou a chamar `runLeadWorkerBatch`, preservando os contratos persistidos de cadencia n8n e retry de handoff tambem no entrypoint manual. Evidencia: worker Leads PASS com 2 testes; recut obrigatoria MKT bridge + Leads worker/cadencia/retry PASS com 10 testes; eslint focado e typecheck do portal PASS; `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` PASS com portal 74 arquivos/303 testes verdes e 1 arquivo de integracao Supabase skipado por configuracao.
- Avanco complementar de 2026-05-20 em Story 4.2: dashboard/funnel de Leads agora usa `getDashboardKpisDb` no store persistido e a pagina overview usa `listSystemPipelineStagesDb`, removendo dependencia do store em memoria para KPIs/funil. O teste cobre KPIs, funil completo de etapas oficiais, fontes, ICP, saude de dominios, ultimos SQLs e guard contra reimportar `@/lib/leads/store` na rota de dashboard. Evidencia: recorte dashboard/store passou com 10 testes; recut obrigatoria MKT + Leads + Click passou com 83 testes; focused eslint e typecheck passaram.
- Avanco complementar de 2026-05-20 em Story 4.2/3.1.3: runtime de cadencia/templates agora usa store persistido em `GET/POST /api/proxy/leads/email-cadencias` e `GET/POST /api/proxy/leads/email-templates`, com bloqueio de toque duplicado, incremento de `envios_hoje`, limite diario de dominio e `pause_reason`/`provider_status` persistidos. Evidencia: recorte cadence/store passou com 13 testes; recut obrigatoria MKT + Leads + Click passou com 88 testes; focused eslint e typecheck passaram.
- Avanco complementar de 2026-05-21 em Story 4.2/3.1.4: agentes/logs/relatorios de Leads agora usam o store persistido em `GET/POST /api/proxy/leads/agents`, `GET /api/proxy/leads/reports`, `/leads/agents` e `/leads/reports`; o relatorio operacional e derivado dos KPIs persistidos e testes bloqueiam reintroducao de `@/lib/leads/store` nessas superficies. Evidencia: recorte agent/report passou com 15 testes; recut obrigatoria MKT + Leads + Click passou com 89 testes; focused eslint e typecheck passaram.
- Avanco complementar de 2026-05-21 em Story 4.2: `GET/POST/PATCH /api/proxy/leads/leads`, `/leads/pipeline` e `GET /api/proxy/leads/pipeline-stages` agora usam `store-db`; `pipeline-stages` passou a expor somente as etapas oficiais read-only do PRD, e a UI do pipeline nao oferece mais criacao/edicao de etapas em memoria. Evidencia: recorte leads/pipeline passou com 7 testes; recut obrigatoria MKT + Leads + Click passou com 103 testes; focused eslint e typecheck passaram. Broad gates desta execucao: `npm.cmd run lint` ainda falha com 106 erros repo-wide fora do recorte; `npm.cmd test` ainda falha fora do recorte com 53 arquivos/225 testes passando e 11 arquivos/32 testes falhando em Social, Design, Redacao, VideoFlow e Sales.
- Avanco complementar de 2026-05-21 em Story 4.2: `GET/POST/PATCH/DELETE /api/proxy/leads/campaigns`, `/leads/campaigns`, `/leads/domains` e `/leads/icp` agora usam `store-db`; CRUD de campanhas e company-scoped, valida `CampaignSchema`, persiste status/cadencia_config e preserva campos de linkage com FBR-MKT. Evidencia: recorte campaigns/store passou com 15 testes; recut obrigatoria MKT + Leads + Click passou com 100 testes; focused eslint e typecheck passaram.
- Avanco complementar de 2026-05-21 em Story 4.2: `POST /api/proxy/leads/webhooks/mail/resposta` agora ingere respostas/bounces do provider de email via runtime persistido; resposta positiva atualiza cadencia `respondido` e deixa o handoff seguir pelo contrato existente, bounce invalida email, descarta o lead com historico append-only e atualiza saude do dominio. Evidencia: recorte store/webhook passou com 16 testes; recut obrigatoria MKT + Leads + Click passou com 100 testes; focused eslint e typecheck passaram.
- Avanco complementar de 2026-05-21 em Story 4.2/3.1.3: `POST /api/proxy/leads/webhooks/n8n/cadencia` agora executa a cadencia persistida como workflow-equivalente do PRD, validando `N8N_WEBHOOK_SECRET` quando configurado, calculando proximo toque por janelas/dias uteis do PRD, rotacionando dominio pronto, renderizando template ativo e registrando logs de agente. Evidencia: recorte store/cadencia passou com 20 testes; recut obrigatoria MKT + Leads + Click passou com 105 testes; focused eslint, typecheck e build passaram.
- Avanco complementar de 2026-05-26 em Story 2.4: checklist RLS/proxy/access fechado para rotas protegidas de Leads. `domains`, `icp` e `source-runs` passaram a usar `contextOrResponse`; o novo `leads-proxy-access-guards.test.ts` varre todas as rotas `api/proxy/leads/**/route.ts` para bloquear `contextFromHeaders` local, stores legados e Supabase direto. Evidencia: recorte obrigatorio MKT bridge/chat PASS com 39 testes; recorte Leads proxy/access PASS com 16 testes; gates amplos `lint`, `typecheck`, `test` e `build` PASS, com portal 81 arquivos/322 testes verdes e 1 arquivo Supabase skipado.
- Broad gates atualizados em 2026-05-21: `npm.cmd run lint` ainda falha com 106 erros repo-wide fora do recorte; `npm.cmd test` ainda falha fora do recorte com 55 arquivos/233 testes passando e 11 arquivos/32 testes falhando em Social, Design, Redacao, VideoFlow e Sales, mais 2 unhandled errors.
- Broad gates atualizados apos o executor de cadencia em 2026-05-21: `npm.cmd run lint` ainda falha com 105 erros repo-wide fora do recorte; `npm.cmd test` ainda falha fora do recorte com 58 arquivos/242 testes passando e 8 arquivos/28 testes falhando, principalmente Social, Design, Redacao, VideoFlow e Sales; `npm.cmd run build` passou.
- Broad gates atualizados apos a estabilizacao Social em 2026-05-21: Social saiu do conjunto de falhas; `npm.cmd test` ainda falha com 61 arquivos do portal passando, 5 falhando, 253 testes passando e 17 falhando, agora concentrados em Design, Leads legado, Redacao, VideoFlow e Sales/Finance.
- Parcial/blocker atualizado em 2026-05-20: `npm.cmd --workspace @fbr/portal run typecheck` passou, mas `npm.cmd run lint` segue vermelho por 106 erros repo-wide e `npm.cmd test` segue vermelho fora do recorte, principalmente em Social/Design/Redacao/VideoFlow/Sales/Finance/Oraculo. Isso precisa ser fechado antes de mover FBR-Leads para conforme.

### Integracao pendente ou a revalidar

- `Leads -> Click` via `lead.qualified` agora tem contrato ponta a ponta validado no recorte persistido:
  - lead captado;
  - score calculado e persistido;
  - ICP match persistido;
  - etapa validada com historico persistido;
  - gating persistido de handoff;
  - resultado de handoff persistido;
  - cadencia executada;
  - lead qualificado;
  - handoff para Click.
- Ainda pendente em Leads: signoff final QA/produto; nao ha gap de codigo/teste conhecido apos o checklist RLS/proxy de 2026-05-26.

### Criterio de fechamento

- Fluxo completo `captacao -> scoring -> ICP match -> cadencia -> qualificacao -> Click` funcionando com teste de contrato.
- Gates verdes e evidencia na story `docs/stories/2.4.fbr-leads-conformity-alignment.md`.

---

## 3. FBR-Click

### Status

Parcial com cross-module gates verdes. Integracoes `MKT -> Click`, `Leads -> Click` e `Click -> Sales` possuem evidencia de rota/store/runtime e gates amplos verdes; o modulo deve permanecer em regressao, salvo nova divergencia contra PRD.

### Falta fazer

- Revisar pipeline visual de deals contra as etapas oficiais do PRD.
- Validar criacao manual de deal.
- Criacao automatica de deal via `lead.qualified` em fluxo real validada em 2026-05-26, incluindo retry auditado idempotente sem duplicar deal/eventos.
- Completar ficha do deal.
- Garantir timeline de eventos append-only.
- Completar mensagens do deal.
- Tarefas do deal: lifecycle com prioridade, prazo, responsavel, filtros pessoais e checklist UI validado em 2026-05-20.
- Validar transicao de estagio com regras e rastreabilidade.
- Revisar painel de agentes OpenClaw.
- Implementar ou validar trigger e status de agentes.
- KPIs comerciais: derivacao persistida de SQLs, conversao, tempo medio de estagio e receita em negociacao validada em 2026-05-20.
- Fechar audit log e export de auditoria.
- Garantir superficies para eventos cross-module recebidos:
  - `lead.qualified`;
  - `strategy.exported`;
  - `deal.closed`.
- Revisar restricoes por papel, especialmente controles administrativos.
- Fechar coesao entre UI, schema e historico de eventos.
- Revisar message hub: autoria/mentions de `@agente` endurecidas em 2026-05-20 e registrada na matriz Click.
- Documentos/archive: persistencia API/store/UI validada em 2026-05-20 e registrada na matriz Click.
- Route import guards: varredura de todas as rotas `api/proxy/click/**/route.ts` validada em 2026-05-20 contra fixtures, Supabase direto e bypass de contexto; manter como regressao permanente.
- Tarefas/KPIs: recorte de 2026-05-20 fechou lifecycle de tarefas e derivacao KPI persistida na matriz Click.
- Retry worker `deal.closed`: em 2026-05-26, `POST /api/proxy/click/deal-closed-retries` deixou de aceitar fallback produtivo `dev-secret`; sem `CRON_SECRET` fora de development retorna 503 antes de processar retries. Evidencia: recorte obrigatório MKT bridge/chat + Click retry PASS com 46 testes; gates amplos `lint`, `typecheck`, `test` e `build` PASS.
- Leads -> Click E2E/retry: em 2026-05-26, `leads-click-e2e.contract.test.ts` passou a provar source capture -> scoring -> ICP -> cadencia -> handoff inicial -> retry auditado -> rota/store real Click, com idempotencia `created: false` e sem duplicacao. Evidencia: recut obrigatoria MKT bridge/export/chat + Leads E2E PASS com 41 testes; gates amplos `lint`, `typecheck`, `test` e `build` PASS.
- Produzir matriz final de conformidade Click: matriz atual registrada em `docs/stories/3.2.3.fbr-click-agents-cross-module-final-matrix.md`; o blocker de Leads -> Click E2E e gates amplos vermelhos foi removido em 2026-05-26.

### Integracoes pendentes ou a revalidar

- `Leads -> Click`: contrato ponta a ponta com lead real do modulo Leads revalidado em 2026-05-26, incluindo retry auditado idempotente.
- `MKT -> Click`: manter contrato `strategy.exported` ja validado.
- `Click -> Sales`: contrato `deal.closed` ja validado em recorte, com agendamento e executor de retry persistido; retry worker agora falha fechado sem `CRON_SECRET` em producao; ja entrou na matriz Click atual, aguardando signoff final.
- Teste legado `apps/portal/src/app/api/proxy/click/click-routes.test.ts` foi reescrito em 2026-05-20 para usar fake persistente sandbox-stable, sem acesso Supabase/Auth externo.

### Criterio de fechamento

- Lead qualificado cria deal.
- Deal evolui por estagios.
- Mensagens, tarefas e auditoria funcionam.
- Evento vindo do MKT aparece como evento cross-module valido.
- Deal fechado gera entrada correta em Sales.
- Gates verdes e evidencia na story `docs/stories/2.2.fbr-click-conformity-alignment.md`.

---

## 4. FBR-Sales

### Status

Parcial. O webhook `deal.closed`, o estado inicial `prospect`, o repasse `Sales -> Finance`, media kits, dedupe/evento/review route de anomalias, lifecycle route, Design -> Sales, hardening RLS de migrations, proxy guards e limpeza de pre-read fixture-backed em `deal.closed` possuem evidencia, mas ainda falta signoff amplo.

### Falta fazer

- Fechar signoff amplo do lifecycle de parceiros comerciais.
- Completar regras de aprovacao e revisao de cadastros quando exigido.
- Completar gestao de espacos/produtos comerciais.
- Completar media kits restantes: conteudo PRD de inventario/rate cards ja foi adicionado; ainda falta signoff amplo e eventuais secoes comerciais finais.
- Completar cards e tabelas de receita.
- Revisar dashboard comercial com KPIs.
- Completar fluxo de onboarding/ativacao comercial apos fechamento.
- Ampliar cobertura de anomalias comerciais: dedupe/evento e review-route ja cobertos; ainda falta signoff amplo.
- Completar superficies de agentes do modulo.
- Completar observabilidade de eventos comerciais.
- Manter regressao da integracao `Design -> Sales` para aprovacao/uso de criativos e media kits; emissor e receiver configurado ja estao cobertos.
- Manter regressao do hardening RLS Sales: policies `allow_all` foram substituidas por isolamento `company_id = sales_current_company_id()` na migration de fechamento, com guard de teste.
- Manter regressao da barreira fixture/persistido: a leitura duplicada em `testPartners` do `deal.closed` fica dentro de `useFixtureStore()`, com guard em `store-runtime.test.ts`.
- Manter regressao da superficie operacional de agentes Sales: `GET /api/proxy/sales/agents`, `GET /api/proxy/sales/agents/stream` e `GET /api/proxy/sales/agents/{agentId}/logs` agora cobrem os 9 agentes PRD com status, metricas, logs filtrados, SSE terminal, paginacao e 404 com agentes disponiveis.
- Revalidar gates globais depois do fechamento.

### Integracoes pendentes ou a revalidar

- `Click -> Sales`: webhook ja implementado, precisa entrar no fluxo final do modulo.
- `Sales -> Finance`: recorte validado, mas precisa compor fechamento total.
- `Design -> Sales`: emissor Design e receiver Sales cobertos; manter regressao e avaliar uso de media kits no signoff amplo.

### Evidencia complementar em 2026-05-22

- Sales -> Finance `payment.received` agora grava tentativa observavel em `sales_finance_delivery_attempts` para resultados `sent`, `failed` e `skipped`, incluindo `receita_id`, payload, endpoint, status code, resposta/erro, retry count e `next_attempt_at` para falhas.
- `POST /api/proxy/sales/receitas?action=forward_finance` deixou de usar fallback implicito via `NEXTAUTH_URL`/`APP_URL`; sem `SALES_FINANCE_INTAKE_URL`, o resultado fica `skipped` com motivo explicito e tentativa persistida, alinhado a readiness conformant.
- Evidencia executada: bridge MKT `strategy.exported` PASS isolado; recorte combinado MKT bridge + Sales -> Finance PASS; Sales route test PASS; focused eslint PASS; portal typecheck PASS; `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` PASS com 70 arquivos/282 testes no portal e 1 arquivo de integracao Supabase skipado por configuracao.
- Click -> Sales `deal.closed` agora cria parceiros no estado inicial aprovado `prospect`, conforme Story 3.3.1/TASK-SA18, preservando idempotencia de duplicatas e HMAC no webhook. Evidencia: `npm.cmd --workspace @fbr/portal test -- src/app/api/proxy/sales/webhooks/fbr-click/deal-closed/route.test.ts src/app/api/proxy/click/click-routes.test.ts --pool=threads --poolOptions.threads.singleThread=true` PASS com 8 testes; recut com MKT `strategy.exported` PASS com 10 testes; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS, com portal 71 arquivos/284 testes verdes e 1 arquivo de integracao Supabase skipado por configuracao.

### Criterio de fechamento

- Deal fechado no Click entra corretamente no Sales.
- Parceiro/receita refletem o estado comercial correto.
- Evento financeiro segue para Finance sem quebra de contrato.
- Estado inicial `prospect` resolvido e registrado.
- Gates verdes e evidencia na story `docs/stories/2.7.fbr-sales-conformity-alignment.md`.

---

## 5. FBR-Redacao

### Status

Pendente/parcial. Existem stories indicando superficies mockadas ou incompletas; nao marcar como conforme ate haver pipeline editorial real.

### Falta fazer

- Mural `Em Producao`.
- Mural de `Publicados`.
- Dashboard de agentes editoriais.
- Fila `Eu Reporter / UGC`.
- Central de alertas.
- Configuracoes do modulo.
- CRUD de fontes RSS.
- Pipeline editorial completo:
  - Monitor;
  - Jornalista;
  - Midia;
  - Editor;
  - Publisher.
- Markdowns/configuracao dos agentes editoriais.
- Workflows n8n, ou equivalente aprovado no repo:
  - pipeline editorial;
  - retry automatico.
- Coleta RSS recorrente: rota/worker de importacao persistida foram adicionados em 2026-05-22; falta plugar agenda operacional se o runtime externo exigir.
- Integracao com WordPress REST API: publicacao real de artigo editado foi adicionada em 2026-05-22 com tentativa persistida, external post id/status, erro/retry e log `wordpress_published`; falta validar fluxo UI/worker completo.
- Readiness de WordPress REST API em modo conformant foi explicitado em 2026-05-21 e agora complementa o endpoint real de publicacao.
- Upload de midia.
- Categorias/editorial mapping.
- Moderacao de UGC.
- Busca full-text em portugues.
- SSE de alertas persistidos validado em recorte; SSE de logs por agente/artigo validado em recorte via `redacao_artigo_history`.
- Envio de alertas criticos ao portal: fanout persistido para `/api/proxy/notificacoes` foi adicionado em 2026-05-22 com dedupe de 1h por artigo/tipo.
- Substituir superficies mockadas por persistencia/execucao aderente ao PRD; worker standalone divergente consolidado em 2026-05-22 para usar as rotas persistidas de artigos/etapas, stream de alertas persistidos, stream de logs de artigo/agente, contrato real de publicacao WordPress, importacao RSS persistida e fanout de alertas criticos ao portal adicionados em 2026-05-22, mas UI/worker de publish completo segue pendente.

### Integracoes pendentes

- WordPress: contrato real de publicacao existe para artigo `editado`, com tentativa persistida e readiness transversal; falta fechar UI/worker e operacao recorrente.
- RSS: `POST /api/proxy/redacao/rss/import` e `runRedacaoRssImportBatch` criam candidatos `coletado`, deduplicam por URL/titulo e registram log `rss_imported`; falta apenas agendamento operacional externo se requerido.
- Notificacoes do portal: contrato compartilhado `/api/proxy/notificacoes` e migration `notificacoes` existem; alertas Redacao `error` fazem fanout com dedupe.

### Criterio de fechamento

- Conteudo entra por RSS/UGC.
- Conteudo percorre pipeline editorial.
- Conteudo publica no WordPress.
- Conteudo aparece em `Publicados`.
- Logs/SSE/alertas observaveis.
- Gates verdes e evidencia na story `docs/stories/2.6.fbr-redacao-conformity-alignment.md`.

---

## 6. FBR-Design

### Status

Pendente/parcial. O modulo precisa fechar agente de design, brand kits, jobs, composicao, revisao, galeria, templates e integracoes.

### Falta fazer

- Cadastro de clientes.
- CRUD completo de brand kits.
- Upload de logos para storage.
- Preview ao vivo de brand kit.
- Fila de jobs.
- Galeria de artes.
- Selecao de variantes por job.
- Pipeline de producao:
  - briefing;
  - lookup do brand kit;
  - asset finder;
  - composicao;
  - auto-review;
  - render;
  - entrega.
- Painel de agentes.
- Integracao com APIs de assets externas.
- Composicao de artes com aplicacao do brand kit.
- Templates com preview dinamico.
- Endpoint de aprovacao de criativo para Sales.
- Webhook de atualizacao de brand kit para Social.
- Hardening transversal de 2026-05-21: assinatura do webhook `brand_kit.updated` deixou de usar segredo literal no store e passou a usar `DESIGN_SOCIAL_WEBHOOK_SECRET`, com fallback local-dev sinalizado como readiness `degraded`.
- Export de `PDF/PPTX` para uso do ecossistema, inclusive MKT quando aplicavel.
- Evidencia de artefatos reais em storage/galeria.

### Integracoes pendentes

- `Design -> Sales`.
- `Design -> Social`.
- `Design -> MKT`.

### Criterio de fechamento

- Cliente + brand kit + job + composicao + aprovacao + entrega funcionando com artefatos reais.
- Gates verdes e evidencia na story `docs/stories/2.10.fbr-design-conformity-alignment.md`.

---

## 7. FBR-Social

### Status

Parcial com contratos de teste estabilizados. O modulo tem catalogo, rotas, dashboard, templates, ZIP e webhook cobertos em testes sandbox-stable, mas ainda precisa fechar producao social persistida completa com pipeline de render, galeria, quality checks e integracao operacional com Design.

### Falta fazer

- Fila de jobs/briefings.
- Catalogo completo de redes e formatos.
- Regras de dimensao e safe zones.
- Pipeline de producao/renderizacao.
- Galeria de entregaveis.
- Templates e versionamento de templates.
- Sincronizacao de brand kit via proxy do `Design`.
- Painel do agente.
- Geracao de package ZIP com manifest; metadata, `storage_path` e upload do binario real do pacote foram adicionados, mas ainda falta fechar pipeline produtiva completa de render/storage.
- Convencao de nomes e estrutura de pastas.
- Quality checks antes da entrega:
  - dimensoes;
  - safe zone;
  - tamanho de arquivo;
  - cores;
  - logo;
  - checklist final.
- Webhook de atualizacao de brand kit.
- Integracao operacional com Design.
- Hardening parcial de 2026-05-21: rotas Social agora aguardam stores persistidos assincronos antes de responder, removendo rejeicoes Promises fora do handler.
- Estabilizacao de testes de 2026-05-21: `store-db` continua como contrato persistente de runtime, mas delega ao fixture in-memory somente em Vitest; `store`, rotas Social e dashboard passaram com 15 testes sem chamada Supabase externa no sandbox.
- Consolidacao parcial de 2026-05-22: `apps/portal/src/workers/socialWorker.ts` deixou de inserir artes fakeadas com UUID zero/placeholder e agora delega status de jobs as rotas persistidas `GET/PATCH /api/proxy/social/jobs`; render/storage/quality/ZIP reais seguem pendentes.
- Avanco complementar de 2026-05-22: `POST /api/proxy/social/gallery/zip` agora inclui `storage_path`, bloqueia pacote sem artefato aprovado e o caminho persistido grava `social_delivery_packages` com manifest, total de arquivos e tamanho total. Evidencia: recorte Social PASS com 13 testes; recorte obrigatorio MKT bridge/chat + Social PASS com 46 testes; eslint focado e typecheck PASS.
- Avanco complementar de 2026-05-27: ZIP Social agora consulta quality checks persistidos antes de delivery, baixa os artefatos aprovados/warning do storage, gera um ZIP binario com `manifest.json`, faz upload em `storage.from('social')` e persiste `social_delivery_packages` com signed URL e tamanho real do ZIP. O webhook `brand_kit.updated` agora tambem marca templates ativos e jobs nao terminais do brand kit com `needs_refresh`/`refresh_reason`, reencaminhando jobs para `brand_kit`, e a criacao persistida de job deixou de gravar `brand_kit_id` hardcoded como UUID zero. Evidencia: recorte Social PASS com 17 testes; recorte obrigatorio MKT bridge/chat + Social PASS com 51 testes; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS, com portal reportando 82 arquivos/330 testes verdes e 1 arquivo Supabase skipado.
- Avanco complementar de 2026-05-27: dashboard/KPIs produtivos de Social deixaram de retornar arrays vazios e contagens fixas para quality checks, templates, brand kits, agentes, `aprovadas` e `redes_ativas`; `store-db` agora le essas superficies das tabelas persistidas e o teste bloqueia regressao para hardcodes/UUID zero. Evidencia: recorte Social PASS com 18 testes; recorte obrigatorio MKT bridge/chat + Social PASS com 52 testes; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS, com portal reportando 82 arquivos/331 testes verdes e 1 arquivo Supabase skipado.
- Avanco complementar de 2026-05-27: o caminho persistido de status do job Social agora materializa artefatos antes de permitir `storage`, `revisao` ou `pronta`: resolve template ativo por formato, gera PNG local com dimensoes do catalogo, faz upload em `storage.from('social')`, persiste `social_artes`, grava `social_quality_checks` e emite log `arte_generated`. Evidencia: recorte obrigatorio MKT bridge/chat + Social PASS com 53 testes; eslint focado PASS; `npm.cmd --workspace @fbr/portal run typecheck` PASS; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS, com portal reportando 82 arquivos/332 testes verdes e 1 arquivo Supabase skipado.
- Avanco complementar de 2026-05-27: o worker/status persistido de Social agora materializa artefatos ja nos estados `render` e `quality_check`, impedindo avanco pelo pipeline de render sem storage, quality check e log operacional. Evidencia: recorte obrigatorio MKT bridge/chat + Social PASS com 53 testes; eslint focado PASS; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS, com portal reportando 82 arquivos/332 testes verdes e 1 arquivo Supabase skipado.
- Avanco complementar de 2026-05-27: a troca de status Social agora falha fechado antes de gravar estados `render`/`quality_check`/`storage`/`revisao`/`pronta` quando a materializacao de artefatos, storage ou quality checks falha; o teste de rota bloqueia reordenar o update de status antes do render persistido. Evidencia: recorte obrigatorio MKT bridge/chat + Social PASS com 53 testes; eslint focado PASS; gates amplos `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS, com portal reportando 83 arquivos/334 testes verdes e 1 arquivo skipado.

### Integracao pendente

- `Design -> Social`: webhook de invalidacao e refresh operacional de jobs/templates agora coberto; render/storage persistido por fallback local esta coberto desde os estagios `render`/`quality_check`, mas ainda falta signoff de provider de render dedicado.
- Fechamento da Story 4.8 para runtime persistido real de render/ZIP, sem depender do fixture de teste.

### Criterio de fechamento

- Brief gera pacote social completo.
- Formatos corretos.
- Manifest valido.
- ZIP entregavel.
- Quality checks registrados.
- Gates verdes e evidencia na story `docs/stories/2.8.fbr-social-conformity-alignment.md`.

---

## 8. FBR-Finance

### Status

Parcial/bloqueado por stories. O intake `Sales -> Finance` tem recorte validado, mas o backbone financeiro ainda nao esta totalmente conforme.

### Falta fazer

- Gestao completa de recebimentos.
- Dashboard com KPIs financeiros persistidos alem da shell inicial ja conectada a `getDashboardKpis`.
- Tabela de recebimentos com filtros, paginacao e cadastro.
- Conciliacao de recebimentos com regras de divergencia.
- Gestao completa de pagamentos.
- Workflow multinivel de aprovacao de pagamentos.
- Centros de custo.
- P&L por empresa.
- Motor assincrono de conciliacao.
- Fila de pendencias de conciliacao com intervencao humana.
- Forecast `30/60/90 dias`.
- Graficos e calendario financeiro.
- Audit log financeiro.
- Relatorios e exports `CSV/PDF`.
- Alertas de anomalia.
- Notificacoes criticas no portal.
- RLS, auditoria append-only e rastreabilidade completa.
- Resolver stories Finance em `Draft/NO-GO` antes de marcar conformidade total.

### Integracao pendente ou a revalidar

- `Sales -> Finance` tem recorte validado por `POST /api/proxy/finance/recebimentos/sales-intake`, mas precisa compor o fluxo financeiro completo.
- 2026-05-28: a shell de Finance deixou de usar KPI estatico de fixture e deixou de enviar `companyId="test-company-id"` ao `AgentPicker`; `FinancePage` agora carrega KPIs via `getDashboardKpis` e passa `companyId`/KPIs para `FinanceShell`. Evidencia: Finance shell PASS com 4 testes; recut obrigatoria MKT bridge/chat PASS com 34 testes; recut operacional MKT PASS com 65 testes; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS, com portal reportando 89 arquivos passados, 1 skipado, 351 testes passados e 9 skipados. Backbone Finance ainda segue parcial.

### Criterio de fechamento

- Evento comercial gera reflexo financeiro.
- Recebimentos, pagamentos, auditoria, conciliacao e forecast funcionam com dados reais.
- RLS/auditoria append-only validados.
- Gates verdes e evidencia na story `docs/stories/2.3.fbr-finance-conformity-alignment.md`.

---

## 9. Portal UI / Oraculo

### Status

Dependencia transversal obrigatoria fora da fila principal. O Oraculo esta funcionalmente pronto segundo o plano, mas falta integracao final na UI do portal.

### Falta fazer

- Integrar o modulo Oraculo a shell do portal.
- Expor entrypoint claro na navegacao principal.
- Validar estados de carregamento, vazio, erro e sessao.
- Garantir consistencia visual com os demais modulos.
- Validar notificacoes, layout responsivo e integracao com o contexto do portal.

### Criterio de fechamento

- Usuario acessa Oraculo pela navegacao principal do portal.
- Estados principais cobertos.
- Comportamento integrado a sessao/contexto do portal.
- Gates verdes e evidencia na story `docs/stories/2.12.portal-oraculo-global-shell.md`.
- Regressao de teste da shell global revalidada em 2026-05-21 com cleanup RTL explicito e recorte Oraculo + Finance verde.

### Evidencia transversal de 2026-05-21

- `MKT -> Click strategy.exported`: contrato revalidado e verde, sem `skipped` quando configurado.
- Rate limit transversal: `auth/login`, `auth/forgot-password`, MKT e Click agent trigger usam helper persistido compartilhado; recorte de 91 testes passou, com typecheck e lint focado verdes.
- Readiness transversal: rota protegida `/api/proxy/readiness` adicionada com testes para env configurado e ausente em modo conformant; Design -> Social removeu segredo hardcoded nos stores de Design e Social; Redacao -> WordPress agora aparece como `redacao-wordpress-publishing` e bloqueia modo conformant quando URL/usuario/application password faltam. Recut combinada bridge/chat/readiness passou com 37 testes; lint, typecheck e testes root passaram.
- Oraculo + Finance shell: recorte de UI passou com 5 testes, removendo regressao de DOM duplicado e escopo acessivel incorreto.
- Broad gates revalidados em 2026-05-21: `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` passaram no repo root. O portal passou 70 arquivos/277 testes; `src/lib/leads/store.test.ts` ficou explicitamente condicionado a `RUN_SUPABASE_INTEGRATION_TESTS=true` por depender de Supabase externo real.

### Evidencia transversal de 2026-05-22

- `MKT -> Click strategy.exported`: contrato focado revalidado e verde, mantendo entrega `sent` sem `skipped` quando configurado.
- Chat MKT: recorte combinado bridge/chat/readiness/Social passou com 43 testes, preservando contexto de diagnostico, estrategia, copy/captacao, calendario, roadmap, historico e SSE `delta/error/done`.
- SSE/realtime fora do MKT: `GET /api/proxy/social/agent/stream` agora emite snapshot persistido com `retry: 5000`, metadados de polling/reconnect, evento terminal `done` e leitura de `social_agent_logs` filtrada por `company_id`.
- Readiness VideoFlow: `/api/proxy/readiness?mode=conformant` agora expoe `videoflow-production-runtime` como bloqueante quando faltam `REDIS_URL`, `FBR_SOCIAL_API_URL` ou `FBR_SOCIAL_API_KEY`, refletindo fila de producao e handoff FBR-Social exigidos pelo PRD.
- Evidencia adicional executada para VideoFlow readiness: recorte readiness PASS com 6 testes, recorte combinado MKT/chat/readiness/Social PASS com 43 testes, eslint focado PASS e typecheck do portal PASS.
- Evidencia executada: Social route test PASS com 6 testes, recorte combinado PASS com 43 testes, eslint focado PASS, typecheck do portal PASS, `npm.cmd run lint` PASS, `npm.cmd run typecheck` PASS e `npm.cmd test` PASS com 70 arquivos/278 testes no portal e 1 arquivo de integracao Supabase skipado por configuracao.
- Guardas de runtime persistido para Design/Redacao: os testes de rota agora varrem `api/proxy/design/**/route.ts` e `api/proxy/redacao/**/route.ts` para bloquear imports dos stores em memoria (`@/lib/design/store`, `@/lib/redacao/store`), `fixtureStore` ou helpers de reset nas rotas de producao.
- Evidencia executada nesta rodada: bridge `strategy.exported` + chat MKT + Design + Redacao PASS com 42 testes; `npm.cmd run lint` PASS; `npm.cmd run typecheck` PASS; `npm.cmd test` PASS com 70 arquivos/280 testes no portal e 1 arquivo de integracao Supabase skipado por configuracao.
- Chat MKT: contexto de copy/captacao ampliado para incluir landing hero, beneficios, prova social, CTA e emails de nutricao dos lead magnets persistidos, mantendo diagnostico, estrategia, calendario, roadmap, historico e SSE `delta/error/done`.
- Rate limit transversal: helper compartilhado agora usa RPC/tabela generalizados `app_consume_rate_limit`/`app_rate_limits`; `mkt_consume_rate_limit` permanece apenas como artefato historico de compatibilidade.
- Evidencia executada nesta rodada: bridge `strategy.exported` PASS isolado; recorte MKT operacional + chat + rate limit PASS com 63 testes; `npm.cmd run lint` PASS; `npm.cmd run typecheck` PASS; `npm.cmd test` PASS com 70 arquivos/281 testes no portal e 1 arquivo de integracao Supabase skipado por configuracao.
- Bridge/chat/MKT operacional: `strategy.exported` foi revalidado novamente sem `skipped`; chat agora carrega diagnostico, versao, copy, captacao, calendario e roadmap em paralelo antes do prompt/streaming; SSE MKT serializa `id` por evento para reconexao observavel alem de `retry: 5000`.
- Evidencia executada nesta rodada: bridge + chat PASS com 32 testes; recorte MKT operacional/SSE/rate-limit PASS com 64 testes; `npm.cmd run lint` PASS; `npm.cmd run typecheck` PASS; `npm.cmd test` PASS com 70 arquivos/282 testes no portal e 1 arquivo de integracao Supabase skipado por configuracao.
- Chat/MKT operacional: stream do chat agora tambem emite `retry: 5000` antes dos deltas, alinhando a semantica de reconexao com o SSE de status sem alterar o contrato `delta/error/done`.
- Evidencia executada nesta rodada: bridge + chat PASS com 32 testes; recorte MKT operacional/SSE/rate-limit/imports PASS com 65 testes; `npm.cmd run lint` PASS; `npm.cmd run typecheck` PASS; `npm.cmd test` PASS com 70 arquivos/282 testes no portal e 1 arquivo de integracao Supabase skipado por configuracao.
- Bridge/chat MKT: contrato reforcado em 2026-05-22 agora prova um job valido de exportacao configurado atravessando worker, upload, `MKT_CLICK_BRIDGE_URL`, rota real Click `/events`, store e audit sem `skipped` e sem retry `fbr_click_delivery`; recorte bridge/chat PASS com 33 testes; `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` PASS com portal 70 arquivos/283 testes e 1 arquivo de integracao Supabase skipado por configuracao.
- Rate limit MKT/shared: migration `app_rate_limits` agora migra buckets ativos historicos de `mkt_rate_limits` de forma idempotente, fechando o blocker de transicao do limiter compartilhado. Evidencia focada: bridge + persistent-rate-limit + MKT security/migrations PASS com 14 testes; recorte operacional MKT PASS com 67 testes; `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` PASS com portal 71 arquivos/285 testes e 1 arquivo de integracao Supabase skipado por configuracao.
- Worker MKT legado: `apps/portal/src/workers/mktWorker.ts` agora e apenas adaptador da rota persistida `/api/proxy/mkt/worker`, removendo pipeline paralelo com OpenRouter/PDF/storage divergente e UUID hardcoded. Evidencia: recorte bridge/chat/queue/SSE/worker/runtime PASS com 61 testes; eslint focado PASS; typecheck do portal PASS; gates amplos `lint`, `typecheck` e `test` PASS com portal 71 arquivos/286 testes e 1 arquivo de integracao Supabase skipado por configuracao.
- Workers Redacao/Social legados: `apps/portal/src/workers/redacaoWorker.ts` e `apps/portal/src/workers/socialWorker.ts` agora sao adaptadores das rotas persistidas de artigos/etapas e jobs/status, removendo Supabase/OpenRouter direto, polling divergente e artefatos fakeados no entrypoint standalone. Evidencia: bridge MKT PASS isolado; recorte combinado MKT + Redacao + Social PASS com 15 testes; `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` PASS com portal 74 arquivos/292 testes e 1 arquivo de integracao Supabase skipado por configuracao. Redacao WordPress/RSS/SSE/alertas e Social render/storage/quality/ZIP continuam parciais.
- Redacao SSE de alertas: `GET /api/proxy/redacao/alertas/stream` agora emite snapshot a partir de `store-db` persistido com `retry: 5000`, metadados de reconnect, contagem de pendentes, evento `alertas_snapshot` e evento terminal `done`; guardas de rota continuam bloqueando store em memoria em producao. Evidencia: bridge/chat MKT + Redacao PASS com 37 testes; recorte Redacao PASS com 4 testes; eslint focado PASS; `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` PASS com portal 74 arquivos/293 testes e 1 arquivo de integracao Supabase skipado por configuracao.
- Redacao SSE de logs: `GET /api/proxy/redacao/agent-logs/stream` agora emite snapshot de `redacao_artigo_history` via `store-db`, com filtros `artigo_id`/`agent`, `retry: 5000`, metadados de reconnect, evento `logs_snapshot` e terminal `done`; transicoes de etapa gravam metadados observaveis de agente e etapa anterior/nova. Evidencia: bridge/chat MKT + Redacao PASS com 38 testes; recorte Redacao PASS com 5 testes; eslint focado PASS; `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` PASS com portal 74 arquivos/294 testes e 1 arquivo de integracao Supabase skipado por configuracao. RSS import e notificacoes/fanout no portal seguem pendentes.
- Redacao WordPress publish: `POST /api/proxy/redacao/artigos/{id}/publicar-wordpress` agora usa WordPress REST configurado com Application Password, publica artigos `editado`, persiste tentativa em `redacao_wordpress_publications`, grava `wordpress_post_id`/status/url/erro no artigo e emite log `wordpress_published`/`wordpress_publish_failed`; falhas terminais criam alerta do publisher. Evidencia: bridge obrigatoria + Redacao PASS com 9 testes; bridge + chat MKT + Redacao PASS com 40 testes; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS, com portal 74 arquivos/296 testes e 1 arquivo de integracao Supabase skipado por configuracao.

---

- Redacao RSS import: `POST /api/proxy/redacao/rss/import` agora busca fontes ativas, cria candidatos `coletado`, deduplica por URL/titulo, atualiza `ultimo_ok`, registra log `rss_imported` em `redacao_artigo_history` e o worker delega por `runRedacaoRssImportBatch`. Evidencia: bridge MKT obrigatoria PASS com 2 testes; recorte Redacao RSS/worker PASS com 11 testes; recut MKT chat + Redacao PASS com 44 testes; eslint focado PASS; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS, com portal 74 arquivos/298 testes e 1 arquivo de integracao Supabase skipado por configuracao.
- Redacao notificacoes do portal: alertas criticos `nivel='error'` agora geram notificacao persistida em `notificacoes` via `/api/proxy/notificacoes`, com dedupe de 1h por modulo/tipo/referencia e expiracao de 7 dias; `warn` permanece apenas em Redacao. Evidencia: Redacao route recut PASS com 9 testes; recut MKT bridge/chat + Redacao PASS com 42 testes; eslint focado PASS; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS, com portal 74 arquivos/299 testes e 1 arquivo de integracao Supabase skipado por configuracao.
- MKT dashboard hardcode cleanup: `Projetos em Acompanhamento` deixou de renderizar `Math.random()` como "acoes reais"; agora mostra snapshots derivados de `estrategia.versao` e `MktDashboard.test.tsx` prova que a superficie usa dados da API sem chamar aleatoriedade. Evidencia: recorte MKT obrigatorio bridge/chat/dashboard/fila/SSE/worker PASS com 55 testes; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS, com portal 76 arquivos/308 testes e 1 arquivo de integracao Supabase skipado por configuracao.
- Sales runtime hardcode cleanup: `apps/portal/src/lib/sales/store.ts` deixou de gerar slug fallback de empresa com `Math.random()` e passou a usar identificador deterministico derivado do company id fallback; `store-runtime.test.ts` bloqueia reintroducao de aleatoriedade no store de producao. Evidencia: recorte obrigatorio MKT bridge + Sales/Finance + guard PASS com 4 testes; `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` PASS, com portal 77 arquivos/309 testes e 1 arquivo de integracao Supabase skipado por configuracao.
- 2026-05-26: Bridge MKT -> Click preserva origem `fbr_mkt` no deal-ancora do Click, com migration da constraint `deals.source`; chat MKT emite `id` em eventos SSE `delta/error/done`; Sales media kit remove URLs `example.com`, passa a gerar/uploadar PDF no bucket `media-kits` com URLs assinadas e agora persiste lifecycle de job `gerando -> concluido` ou `erro` com `storage_path`, `formatos` e `file_size_bytes`; Leads operacional removeu drift de data em `periodo='operacional_atual'` usando snapshot total persistido. Evidencia focada: bridge+Click PASS com 9 testes, chat PASS com 29 testes, operacional MKT PASS com 40 testes, Sales media kit/Finance PASS com 4 testes focados e 59 testes no recorte obrigatorio MKT+Sales; gates amplos `lint`, `typecheck`, `test` e `build` PASS.
- 2026-05-27: Sales media kit agora enriquece o PDF com dados persistidos de `sales_espacos` e `sales_rate_cards` do produto, incluindo secoes de resumo comercial, inventario publicitario, rate cards ativos e indicadores para proposta. Evidencia: Sales media kit PASS com 5 testes; recut obrigatoria MKT bridge/chat + Sales PASS com 39 testes; focused eslint PASS; portal typecheck PASS; root lint PASS; root test PASS com portal 81 arquivos/323 testes verdes e 1 arquivo Supabase skipado.
- 2026-05-27: Sales passou a expor a rota canonica do PRD `POST /api/proxy/sales/receitas/reconciliar`, mantendo a compatibilidade do query-action legado. Evidencia: Sales route PASS com 2 testes; recut obrigatoria MKT bridge/chat + Sales PASS com 36 testes; focused eslint, portal typecheck, root lint/typecheck/test/build PASS com portal 82 arquivos/333 testes verdes e 1 arquivo Supabase skipado.
- 2026-05-27: Sales reconciliation agora deduplica anomalias pendentes recorrentes por empresa/receita/parceiro/tipo/status, atualiza contador/metadados de ocorrencia e registra um unico evento operacional `anomalia_detectada` no historico do parceiro. Evidencia: Sales anomaly PASS com 1 teste; recut obrigatoria MKT bridge/chat + Sales PASS com 42 testes; focused eslint, portal typecheck, root lint/typecheck/test/build PASS com portal 83 arquivos/334 testes verdes e 1 arquivo Supabase skipado.
- 2026-05-27: Sales anomalias agora tem contrato de rota cobrindo `GET /api/proxy/sales/anomalias` com filtros por empresa/status/tipo e `PATCH /api/proxy/sales/anomalias/{id}` com aprovacao unica, evento humano em `sales_partner_events` e 409 para revisao duplicada. Evidencia: Sales anomalias route PASS com 2 testes; recut obrigatoria MKT bridge/chat + Sales PASS com 44 testes; focused eslint PASS; portal typecheck PASS; `npm.cmd run lint`, `npm.cmd run typecheck` e `npm.cmd test` PASS, com portal 84 arquivos/336 testes verdes e 1 arquivo skipado.
- 2026-05-27: Sales lifecycle agora tem cobertura de rota para as transicoes PRD `prospect -> negociacao -> contract -> onboarding -> active -> paused -> active -> encerrado`, com bloqueios de proposta/contrato/checklist/motivo/aprovacao humana e auditoria `sales_partner_events`. Evidencia: lifecycle route PASS com 1 teste; recut obrigatoria MKT bridge/chat + Sales PASS com 45 testes; focused eslint PASS; portal typecheck PASS; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS, com portal 85 arquivos/337 testes verdes e 1 arquivo skipado.
- 2026-05-27: Design -> Sales agora expõe handoff observavel em `aprovar-para-campanha`: retorno `sales_notification`, audit `criativo_consultado_por_sales`, log `design_webhook_log.target_system='fbr-sales'`, HMAC e status `skipped` quando `FBR_SALES_WEBHOOK_URL` nao esta configurada. Evidencia: Design routes PASS com 4 testes; recut obrigatoria MKT bridge/chat + Design + Sales PASS com 49 testes; focused eslint PASS; portal typecheck PASS; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS.
- 2026-05-27: Sales agora recebe a entrega configurada de Design em `POST /api/proxy/sales/webhooks/fbr-design/criativo-aprovado`, valida HMAC, rejeita origem diferente de `fbr-design`, persiste `sales_design_creative_approvals` e deduplica retries por empresa/criativo. Evidencia: receiver Sales PASS com 2 testes; recut obrigatoria MKT bridge/chat + Design + Sales PASS com 51 testes; focused eslint e portal typecheck PASS; root `lint`, `typecheck`, `test` e `build` PASS com portal 86 arquivos/339 testes verdes e 1 arquivo skipado.
- 2026-05-27: Sales RLS deixou de depender de policies `allow_all` nas migrations de fechamento; `sales_current_company_id()` isola tabelas core, eventos, espacos, rate cards, receitas, anomalias, media kits, tentativas Sales -> Finance e recebimentos Design -> Sales por empresa autenticada. Evidencia: Sales runtime guard PASS com 4 testes; recut obrigatoria MKT bridge/chat + Design + Sales PASS com 52 testes; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS, com portal 86 arquivos/340 testes verdes e 1 arquivo skipado.
- 2026-05-27: Sales agora tem guarda transversal de proxy para rotas de producao: rotas protegidas precisam de `contextOrResponse`, webhooks payload-scoped continuam assinados/source-constrained, e as rotas nao podem usar Supabase direto, `store-db` direto, fixtures/reset helpers ou aleatoriedade. Evidencia: Sales proxy guard PASS com 3 testes; recut obrigatoria MKT bridge/chat + Design + Sales PASS com 55 testes; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS, com portal 87 arquivos/343 testes verdes e 1 arquivo skipado. Proximo blocker objetivo: substituir caminhos fixture-backed restantes por runtime persistido e produzir signoff amplo de Sales.
- 2026-05-27: Sales removeu um pre-read residual em `testPartners` antes do gate `useFixtureStore()` no intake `deal.closed`; a deduplicacao fixture-backed fica confinada ao branch de teste e o caminho produtivo segue em `sales_partners`, com guard em `store-runtime.test.ts`. Evidencia: Sales runtime guard PASS com 5 testes; recut obrigatoria MKT bridge/chat + Sales PASS com 48 testes; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS, com portal 87 arquivos/344 testes verdes e 1 arquivo skipado. Proximo blocker objetivo: signoff amplo de Sales contra PRD/SPEC.
- 2026-05-27: Durante o signoff amplo, foi fechado o drift objetivo de agentes Sales: `GET /api/proxy/sales/agents` e `GET /api/proxy/sales/agents/stream` agora expõem os 9 agentes do PRD com status, metricas, logs, SSE `agents_snapshot`, reconnect metadata e terminal `done`, derivados de parceiros/eventos/receitas/anomalias/media kits/tentativas Finance/aprovacoes Design em vez de cards estaticos de UI. Evidencia: Sales agents + proxy guard PASS com 5 testes; recut obrigatoria MKT bridge/chat + Sales PASS com 50 testes; `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd test` e `npm.cmd run build` PASS, com portal 88 arquivos/346 testes verdes e 1 arquivo skipado. Proximo blocker objetivo: concluir o signoff produto/QA de Sales sem novo gap de codigo conhecido neste recorte.

- 2026-05-27: Social render deixou de ser apenas fallback PNG local no caminho persistido: `ensureRenderedSocialArtifacts` agora tenta `HTMLCSSTOIMAGE_API_URL`/`HTMLCSSTOIMAGE_API_KEY` antes do fallback deterministico, gera HTML inline escapado a partir de job/template/brand kit, persiste `render_engine` e motivo de fallback em `social_agent_logs`, e registra o engine nas notas de quality check. Evidencia: recut obrigatoria MKT bridge/chat + Social render/ZIP/rotas PASS com 56 testes; focused eslint PASS; portal typecheck PASS. Proximo blocker objetivo: configurar credenciais reais do provider no ambiente conformant e seguir para signoff amplo de Social.

## 10. FBR-VideoFlow

### Status

Fora da fila principal atual. Deve ser tratado em plano separado, conforme `docs/finalizacao-repo-prioridades.md`.

### Falta fazer

- Criar ou atualizar plano proprio de conformidade do VideoFlow.
- Revisar PRD/SPEC especifico.
- Definir matriz `feature -> codigo -> teste -> evidencia`.
- Executar fechamento em thread/plano dedicado.
- Configurar ou tratar explicitamente `REDIS_URL`, `FBR_SOCIAL_API_URL` e `FBR_SOCIAL_API_KEY`; desde 2026-05-22 esses itens bloqueiam readiness conformant via `videoflow-production-runtime`.

### Criterio de fechamento

- Plano especifico aprovado.
- Implementacao e testes alinhados ao PRD/SPEC de VideoFlow.
- Gates verdes e evidencia na story `docs/stories/2.9.videoflow-conformity-alignment.md`.

---

## Ordem recomendada de execucao

1. FBR-Leads, a partir de `docs/stories/3.1.2.fbr-leads-scoring-icp-pipeline.md`.
2. FBR-Click.
3. FBR-Sales.
4. FBR-Redacao.
5. FBR-Design.
6. FBR-Social.
7. FBR-Finance.
8. Portal UI / Oraculo.
9. FBR-VideoFlow em plano separado.

## Observacao final

O MKT nao deve ser reaberto sem regressao concreta. A fila produtiva segue nos blockers repo-wide restantes: Design, signoff final de Leads, Redacao, VideoFlow e Sales/Finance.
