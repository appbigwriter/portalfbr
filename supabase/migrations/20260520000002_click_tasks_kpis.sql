-- FBR-Click task lifecycle and KPI derivation hardening.
-- Keeps existing rows compatible while making deal value/priority observable for KPI cards.

ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS value_cents INTEGER NOT NULL DEFAULT 0 CHECK (value_cents >= 0),
  ADD COLUMN IF NOT EXISTS prioridade TEXT NOT NULL DEFAULT 'media' CHECK (prioridade IN ('baixa','media','alta'));

CREATE INDEX IF NOT EXISTS idx_deals_value_cents ON deals(value_cents);
CREATE INDEX IF NOT EXISTS idx_deals_prioridade ON deals(prioridade);

CREATE INDEX IF NOT EXISTS idx_tasks_assignee_status_prazo ON tasks(assignee_id, status, prazo);
