-- Migration: Create VideoFlow Tables
-- Date: 2026-05-20
-- Tables: videoflow_productions, videoflow_concepts, videoflow_agents, videoflow_template_presets

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE videoflow_productions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id        UUID NOT NULL,
  nome              TEXT NOT NULL,
  briefing          JSONB NOT NULL,
  vetor_da          JSONB,
  handoff           JSONB,
  status            TEXT NOT NULL DEFAULT 'briefing',
  custo_estimado    NUMERIC(10,2) NOT NULL DEFAULT 0,
  custo_real        NUMERIC(10,2) NOT NULL DEFAULT 0,
  etapa_pipeline    TEXT,
  owner_id          UUID,
  created_by        UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE videoflow_concepts (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id        UUID NOT NULL,
  titulo            TEXT NOT NULL,
  video_url         TEXT,
  thumbnail_url     TEXT,
  canal             TEXT,
  tom               TEXT,
  tags              JSONB NOT NULL DEFAULT '[]'::jsonb,
  vetor_da_extraido JSONB,
  analise_narrativa JSONB,
  analise_sonora    JSONB,
  score_qualidade   NUMERIC(3,2),
  aprovado          BOOLEAN NOT NULL DEFAULT false,
  usos              INTEGER NOT NULL DEFAULT 0,
  embedding         JSONB,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE videoflow_agents (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id        UUID NOT NULL,
  nome              TEXT NOT NULL,
  funcao            TEXT NOT NULL,
  descricao         TEXT,
  model             TEXT,
  prompt            TEXT,
  ativo             BOOLEAN NOT NULL DEFAULT true,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE videoflow_template_presets (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id        UUID NOT NULL,
  nome              TEXT NOT NULL,
  tipo              TEXT NOT NULL,
  descricao         TEXT,
  duracao_padrao    INTEGER NOT NULL,
  proporcao_padrao  TEXT NOT NULL,
  plataforma_padrao TEXT NOT NULL,
  vetor_da          JSONB,
  ativo             BOOLEAN NOT NULL DEFAULT true,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE videoflow_productions ENABLE ROW LEVEL SECURITY;
ALTER TABLE videoflow_concepts ENABLE ROW LEVEL SECURITY;
ALTER TABLE videoflow_agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE videoflow_template_presets ENABLE ROW LEVEL SECURITY;

-- RLS policies: users can only see their own company's data
CREATE POLICY videoflow_productions_company_isolation ON videoflow_productions
  FOR ALL USING (empresa_id = auth.uid());

CREATE POLICY videoflow_concepts_company_isolation ON videoflow_concepts
  FOR ALL USING (empresa_id = auth.uid());

CREATE POLICY videoflow_agents_company_isolation ON videoflow_agents
  FOR ALL USING (empresa_id = auth.uid());

CREATE POLICY videoflow_template_presets_company_isolation ON videoflow_template_presets
  FOR ALL USING (empresa_id = auth.uid());

-- Indexes for common query patterns
CREATE INDEX idx_videoflow_productions_empresa ON videoflow_productions(empresa_id);
CREATE INDEX idx_videoflow_productions_status ON videoflow_productions(empresa_id, status);
CREATE INDEX idx_videoflow_productions_nome_search ON videoflow_productions USING gin(nome gin_trgm_ops);

CREATE INDEX idx_videoflow_concepts_empresa ON videoflow_concepts(empresa_id);
CREATE INDEX idx_videoflow_concepts_canal ON videoflow_concepts(empresa_id, canal);
CREATE INDEX idx_videoflow_concepts_aprovado ON videoflow_concepts(empresa_id, aprovado);
CREATE INDEX idx_videoflow_concepts_titulo_search ON videoflow_concepts USING gin(titulo gin_trgm_ops);

CREATE INDEX idx_videoflow_agents_empresa ON videoflow_agents(empresa_id);
CREATE INDEX idx_videoflow_agents_funcao ON videoflow_agents(empresa_id, funcao, ativo);

CREATE INDEX idx_videoflow_template_presets_empresa ON videoflow_template_presets(empresa_id);
CREATE INDEX idx_videoflow_template_presets_tipo ON videoflow_template_presets(empresa_id, tipo, ativo);
