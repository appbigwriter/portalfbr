-- Migration: Create shared Portal notifications
-- Date: 2026-05-22
-- Story: 4.6 / Redacao portal notification fanout
-- Implements the PRD notification contract used by module alerts.

CREATE TABLE IF NOT EXISTS notificacoes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id      UUID NOT NULL,
  user_id         UUID,
  modulo          TEXT NOT NULL,
  tipo            TEXT NOT NULL,
  titulo          TEXT NOT NULL,
  mensagem        TEXT NOT NULL,
  link            TEXT,
  referencia_id   TEXT,
  lida            BOOLEAN NOT NULL DEFAULT FALSE,
  delivery_status TEXT NOT NULL DEFAULT 'sent'
    CHECK (delivery_status IN ('pending', 'sent', 'failed')),
  retry_count     INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  expires_at      TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notificacoes_empresa_created
  ON notificacoes(empresa_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notificacoes_empresa_unread
  ON notificacoes(empresa_id, lida, expires_at, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notificacoes_dedupe
  ON notificacoes(empresa_id, modulo, tipo, referencia_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notificacoes_user
  ON notificacoes(user_id, created_at DESC)
  WHERE user_id IS NOT NULL;

ALTER TABLE notificacoes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Company isolation for portal notifications" ON notificacoes
  FOR ALL USING (empresa_id = leads_current_empresa_id())
  WITH CHECK (empresa_id = leads_current_empresa_id());
