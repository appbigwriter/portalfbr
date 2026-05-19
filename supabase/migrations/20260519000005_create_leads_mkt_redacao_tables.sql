-- Migration: Create remaining tables for Leads and Redação, and fix naming alignment
-- Date: 2026-05-19

-- Leads Campaigns
CREATE TABLE IF NOT EXISTS leads_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL,
  nome TEXT NOT NULL,
  descricao TEXT,
  icp_id UUID REFERENCES leads_icps(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'ativa', 'pausada', 'concluida')),
  total_leads INTEGER NOT NULL DEFAULT 0,
  leads_qualificados INTEGER NOT NULL DEFAULT 0,
  taxa_abertura NUMERIC NOT NULL DEFAULT 0,
  taxa_clique NUMERIC NOT NULL DEFAULT 0,
  taxa_resposta NUMERIC NOT NULL DEFAULT 0,
  bounce_rate NUMERIC NOT NULL DEFAULT 0,
  dominio_id UUID REFERENCES leads_domains(id) ON DELETE SET NULL,
  mkt_campaign_id TEXT,
  mkt_campaign_nome TEXT,
  mkt_responsavel TEXT,
  mkt_canal TEXT,
  cadencia_config JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Leads Agents
CREATE TABLE IF NOT EXISTS leads_agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  time_numero INTEGER NOT NULL CHECK (time_numero BETWEEN 1 AND 6),
  time_nome TEXT NOT NULL,
  role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'online' CHECK (status IN ('online', 'offline', 'processando', 'erro')),
  tasks_ativas INTEGER NOT NULL DEFAULT 0,
  processadas_24h INTEGER NOT NULL DEFAULT 0,
  fila INTEGER NOT NULL DEFAULT 0,
  llm_primario TEXT,
  paused BOOLEAN NOT NULL DEFAULT FALSE,
  company_id UUID NOT NULL DEFAULT '11111111-1111-4111-8111-111111111111'::uuid
);

-- Leads Agent Logs
CREATE TABLE IF NOT EXISTS leads_agent_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_nome TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('agent_start', 'agent_progress', 'agent_complete', 'agent_failure', 'alerta_novo')),
  mensagem TEXT NOT NULL,
  lead_id UUID REFERENCES leads_leads(id) ON DELETE SET NULL,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  company_id UUID NOT NULL DEFAULT '11111111-1111-4111-8111-111111111111'::uuid
);

-- Leads Reports
CREATE TABLE IF NOT EXISTS leads_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL,
  periodo TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('semanal', 'mensal', 'custom')),
  leads_captados INTEGER NOT NULL DEFAULT 0,
  leads_qualificados INTEGER NOT NULL DEFAULT 0,
  sqls_entregues INTEGER NOT NULL DEFAULT 0,
  taxa_resposta NUMERIC NOT NULL DEFAULT 0,
  bounce_rate NUMERIC NOT NULL DEFAULT 0,
  score_medio NUMERIC NOT NULL DEFAULT 0,
  icp_perfomance JSONB NOT NULL DEFAULT '[]'::jsonb,
  sugestoes TEXT[] NOT NULL DEFAULT '{}'::text[],
  gerado_por TEXT NOT NULL DEFAULT 'time6_inteligencia',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Redação Fontes RSS
CREATE TABLE IF NOT EXISTS redacao_fontes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  cidade TEXT NOT NULL,
  url TEXT NOT NULL,
  nome TEXT NOT NULL,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  ultimo_ok TIMESTAMPTZ,
  intervalo_minutos INTEGER NOT NULL DEFAULT 15,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Redação UGC Submissions
CREATE TABLE IF NOT EXISTS redacao_ugc (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  submissor TEXT,
  email TEXT,
  cidade TEXT,
  descricao TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'aceito', 'rejeitado')),
  artigo_id UUID,
  auto_aprovavel BOOLEAN NOT NULL DEFAULT FALSE,
  score_confianca INTEGER NOT NULL DEFAULT 0,
  moderado_por UUID,
  moderado_em TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Redação Alertas
CREATE TABLE IF NOT EXISTS redacao_alertas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('falha_agente', 'fonte_indisponivel', 'conteudo_sensivel', 'queda_performance', 'qualidade_baixa', 'imagem_nao_encontrada', 'limite_api_atingido', 'ugc_spam_detectado')),
  mensagem TEXT NOT NULL,
  nivel TEXT NOT NULL DEFAULT 'info' CHECK (nivel IN ('info', 'warn', 'error')),
  resolvido BOOLEAN NOT NULL DEFAULT FALSE,
  artigo_id UUID,
  agente TEXT,
  contexto JSONB NOT NULL DEFAULT '{}'::jsonb,
  resolvido_por TEXT,
  resolvido_em TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Redação Artigo History
CREATE TABLE IF NOT EXISTS redacao_artigo_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  artigo_id UUID REFERENCES redacao_artigos(id) ON DELETE CASCADE,
  empresa_id UUID NOT NULL,
  event_type TEXT NOT NULL,
  actor_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Fix redacao_artigos table columns alignment to support both company_id and empresa_id
ALTER TABLE redacao_artigos ADD COLUMN IF NOT EXISTS empresa_id UUID;
ALTER TABLE redacao_artigos ADD COLUMN IF NOT EXISTS cidade TEXT;
ALTER TABLE redacao_artigos ADD COLUMN IF NOT EXISTS tipo TEXT CHECK (tipo IN ('noticia', 'analise', 'traducao'));
ALTER TABLE redacao_artigos ADD COLUMN IF NOT EXISTS fonte_url TEXT;
ALTER TABLE redacao_artigos ADD COLUMN IF NOT EXISTS fonte_nome TEXT;
ALTER TABLE redacao_artigos ADD COLUMN IF NOT EXISTS etapa TEXT DEFAULT 'coletado';
ALTER TABLE redacao_artigos ADD COLUMN IF NOT EXISTS agente_atual TEXT;
ALTER TABLE redacao_artigos ADD COLUMN IF NOT EXISTS url_publicado TEXT;
ALTER TABLE redacao_artigos ADD COLUMN IF NOT EXISTS imagem_url TEXT;
ALTER TABLE redacao_artigos ADD COLUMN IF NOT EXISTS retry_count INTEGER DEFAULT 0;
ALTER TABLE redacao_artigos ADD COLUMN IF NOT EXISTS created_by UUID;
ALTER TABLE redacao_artigos ADD COLUMN IF NOT EXISTS publicado_em TIMESTAMPTZ;
ALTER TABLE redacao_artigos ALTER COLUMN job_id DROP NOT NULL;
ALTER TABLE redacao_artigos ALTER COLUMN body_markdown DROP NOT NULL;
ALTER TABLE redacao_artigos ADD COLUMN IF NOT EXISTS conteudo_pt TEXT;
ALTER TABLE redacao_artigos ADD COLUMN IF NOT EXISTS conteudo_en TEXT;

-- RLS Enable
ALTER TABLE leads_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads_agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads_agent_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE redacao_fontes ENABLE ROW LEVEL SECURITY;
ALTER TABLE redacao_ugc ENABLE ROW LEVEL SECURITY;
ALTER TABLE redacao_alertas ENABLE ROW LEVEL SECURITY;
ALTER TABLE redacao_artigo_history ENABLE ROW LEVEL SECURITY;

-- Policies
CREATE POLICY "Company isolation for leads campaigns" ON leads_campaigns
  FOR ALL USING (company_id = leads_current_empresa_id())
  WITH CHECK (company_id = leads_current_empresa_id());

CREATE POLICY "Company isolation for leads agents" ON leads_agents
  FOR ALL USING (company_id = leads_current_empresa_id())
  WITH CHECK (company_id = leads_current_empresa_id());

CREATE POLICY "Company isolation for leads agent logs" ON leads_agent_logs
  FOR ALL USING (company_id = leads_current_empresa_id())
  WITH CHECK (company_id = leads_current_empresa_id());

CREATE POLICY "Company isolation for leads reports" ON leads_reports
  FOR ALL USING (company_id = leads_current_empresa_id())
  WITH CHECK (company_id = leads_current_empresa_id());

CREATE POLICY "Company isolation for redacao fontes" ON redacao_fontes
  FOR ALL USING (empresa_id = leads_current_empresa_id())
  WITH CHECK (empresa_id = leads_current_empresa_id());

CREATE POLICY "Company isolation for redacao ugc" ON redacao_ugc
  FOR ALL USING (empresa_id = leads_current_empresa_id())
  WITH CHECK (empresa_id = leads_current_empresa_id());

CREATE POLICY "Company isolation for redacao alertas" ON redacao_alertas
  FOR ALL USING (empresa_id = leads_current_empresa_id())
  WITH CHECK (empresa_id = leads_current_empresa_id());

CREATE POLICY "Company isolation for redacao history" ON redacao_artigo_history
  FOR ALL USING (empresa_id = leads_current_empresa_id())
  WITH CHECK (empresa_id = leads_current_empresa_id());
