Marketing

De zero à estratégia
completa em 7 passos
O fluxo é linear na primeira vez e iterativo a partir daí. O assistente contextual permite refinar qualquer etapa sem recomeçar do zero.

01
Diagnóstico — Geração da Folha de Negócio
Wizard dinâmico: "Fale sobre a empresa, objetivos e o que pretende fazer daqui para frente." A IA faz perguntas adaptativas de aprofundamento e estrutura a folha com pontos positivos, negativos e oportunidades de melhoria. Alternativa: upload de relatório existente (PDF/DOCX/MD até 50MB).
02
Processamento Assíncrono e Extração Estruturada
Processamento em background com status em tempo real via SSE. Extrai: Score de viabilidade 0–100, Matriz SWOT completa, Persona demográfica + psicográfica, UVP (Unique Value Proposition), nicho de mercado e estimativa de budget/timeline.
03
Revisão e Validação Humana dos Dados
Preview completo dos dados extraídos. O estrategista pode corrigir qualquer interpretação da IA — SWOT campo a campo, persona demográfica e psicográfica, UVP — antes de confirmar. A IA sugere, o humano decide. Salvamento automático de cada edição.
04
Geração da Estratégia Master
IA gera estratégia completa com base nos dados validados: Brand Archetype justificado, Mix de Canais com fundamentação por persona e UVP, KPIs por canal (CAC, LTV, Conversão), 3–5 campanhas prioritárias com públicos segmentados. Dashboard interativo expansível por canal.
05
Desdobramento Tático — Campanhas, Calendário & Lead Magnets
Seleção de campanhas → briefings completos com copywriting automático. Calendário 90 dias gerado com sazonalidade do nicho e Quick Wins marcados. Lead magnets, landing pages e sequências de email gerados em paralelo. Qualquer ajuste via chat contextual.
06
Configuração dos Agentes Virtuais
O estrategista define quantos colaboradores virtuais o negócio necessita, cria cargos e personas com perfis adequados à função e gera os 7 arquivos Markdown de memória de cada agente no padrão OpenClaw. Agentes são registrados no FBR-CLICK como membros ativos.
07
Export Executivo e Distribuição
PDF executivo de 15–30 páginas com branding da organização ou PPTX de 10–15 slides para apresentação ao cliente ou sócios. Geração assíncrona em fila. Notificação por email (Resend) quando pronto. Download com URL assinada (MinIO, TTL 7 dias). Snapshot da estratégia salvo como versão.


Leads

Por que este projeto existe
"O time de vendas não deve garimpar clientes — deve fechar negócios. O garimpo, a validação, o aquecimento e a qualificação são trabalho de máquina. SQLs chegam prontos, com contexto completo, no FBR-Click."
FBR-Leads é a plataforma que automatiza o ciclo completo de prospecção outbound: captação → enriquecimento → validação → aquecimento → handoff. Seis times de agentes OpenClaw trabalham em paralelo — cada agente em uma única tarefa por vez — para entregar somente SQLs ao time comercial: leads que já demonstraram interesse, com histórico de interações e dados completos.

O sistema segue integralmente a Bíblia FBR v1.0: agentes OpenClaw com 7 Markdowns versionados em Git, orquestração via n8n dedicado, cascata Ollama → Claude → GPT-4o, mail server Postal self-hosted e toda interação humana centralizada no FBR-Click. O vendedor nunca precisa abrir o dashboard — SQLs chegam como deals com @menção direta.

Como um lead percorre o sistema
Todo lead segue um pipeline determinístico com descarte automático em qualquer etapa que falhe na validação. Apenas leads que passam por todas as etapas chegam ao time de vendas — nunca o contrário.

01
Captação
Scraping de sites institucionais, LinkedIn via Apify, CNPJ.biz, Google Maps e monitoramento de gatilhos de compra (vagas abertas, rodadas, expansões). Deduplicação automática por CNPJ/domínio.
Time 2 — Garimpeiros
02
Validação de E-mail
Verificação via ZeroBounce API antes de qualquer ação. E-mail inválido → descarte imediato. Nunca enviar para endereços não validados.
Time 3 — Analistas
03
Aderência ao ICP
Verificação de setor, porte, cargo e região contra o perfil de cliente ideal configurado. Fora do ICP → arquivado automaticamente, não descartado.
Time 3 — Analistas
04
Score 0–100
Modelo de IA calcula score com base em 12+ variáveis: porte, setor, cargo, gatilhos de compra, presença digital, localização, dados de enriquecimento. Abaixo do mínimo → descarte.
Time 3 — Analistas
05
Redação Personalizada
Pesquisa de contexto automática (notícias recentes, LinkedIn, site institucional). E-mail gerado via Claude API com menção específica à empresa. Revisão automática: sem links, sem spam words, tom de conversa.
Time 4 — Redatores
06
Cadência de 4 Toques
Dispatcher seleciona domínio saudável, respeita horário comercial do fuso do lead, aplica cadência: Dia 1 → Dia 4 → Dia 9 → Dia 16. Sem envios em fins de semana. Pausa automática se bounce detectado.
Time 5 — Cadenciadores
07
Handoff SQL → FBR-Click
Resposta positiva detectada → deal criado no FBR-Click com contexto completo, histórico de interações, score e dados da empresa. Vendedor notificado com @menção. Ciclo encerrado para o sistema.

