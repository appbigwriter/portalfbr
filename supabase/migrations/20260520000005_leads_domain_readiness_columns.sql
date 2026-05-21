-- Adds explicit deliverability readiness metadata for Leads domain runtime.

ALTER TABLE leads_domains
  ADD COLUMN IF NOT EXISTS pause_reason TEXT,
  ADD COLUMN IF NOT EXISTS provider_status TEXT NOT NULL DEFAULT 'not_configured'
    CHECK (provider_status IN ('not_configured', 'ready', 'error'));
