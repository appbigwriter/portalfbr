-- Migration: Social brand kit refresh flags
-- Date: 2026-05-27
-- Story: 4.8

ALTER TABLE social_jobs
  ADD COLUMN IF NOT EXISTS needs_refresh BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS refresh_reason TEXT;

ALTER TABLE social_templates
  ADD COLUMN IF NOT EXISTS needs_refresh BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS refresh_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_social_jobs_brand_kit_refresh
  ON social_jobs(company_id, brand_kit_id, needs_refresh);

CREATE INDEX IF NOT EXISTS idx_social_templates_brand_kit_refresh
  ON social_templates(company_id, brand_kit_id, needs_refresh);
