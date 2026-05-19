-- Migration: Create Redação Tables
-- Date: 2026-05-19
-- Story: 1.10
-- Required Redação table coverage to receive Handoff from MKT:

CREATE TABLE IF NOT EXISTS redacao_jobs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL,
  origin_module     TEXT NOT NULL DEFAULT 'fbr-mkt',
  content_type      TEXT NOT NULL CHECK (content_type IN ('lead_magnet', 'artigo', 'email', 'copy_ads', 'webinar_script')),
  headline          TEXT NOT NULL,
  description       TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'fila' CHECK (status IN ('fila','pesquisa','escrita','revisao','pronto','erro')),
  target_audience   TEXT,
  tone              TEXT,
  expected_length   TEXT,
  assigned_to       UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS redacao_artigos (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id            UUID NOT NULL REFERENCES redacao_jobs(id) ON DELETE CASCADE,
  company_id        UUID NOT NULL,
  version           INT NOT NULL DEFAULT 1 CHECK (version > 0),
  title             TEXT NOT NULL,
  body_markdown     TEXT NOT NULL,
  seo_keywords      TEXT[] NOT NULL DEFAULT '{}',
  meta_description  TEXT,
  status            TEXT NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho','aguardando_aprovacao','aprovado','rejeitado')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_redacao_jobs_company ON redacao_jobs(company_id);
CREATE INDEX IF NOT EXISTS idx_redacao_jobs_status ON redacao_jobs(status);
CREATE INDEX IF NOT EXISTS idx_redacao_artigos_job ON redacao_artigos(job_id);
