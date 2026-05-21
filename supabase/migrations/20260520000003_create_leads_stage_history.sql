-- Migration: Add append-only Leads stage history
-- Date: 2026-05-20
-- Story: 4.2

CREATE TABLE IF NOT EXISTS leads_stage_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  lead_id UUID NOT NULL REFERENCES leads_leads(id) ON DELETE CASCADE,
  actor_user_id UUID NOT NULL,
  previous_stage TEXT NOT NULL
    CHECK (previous_stage IN ('captado', 'email_validado', 'icp_matching', 'scoring', 'redacao', 'cadencia', 'sql_entregue', 'descartado')),
  next_stage TEXT NOT NULL
    CHECK (next_stage IN ('captado', 'email_validado', 'icp_matching', 'scoring', 'redacao', 'cadencia', 'sql_entregue', 'descartado')),
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_leads_stage_history_empresa_lead_created
  ON leads_stage_history(empresa_id, lead_id, created_at);

ALTER TABLE leads_stage_history ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'leads_stage_history'
      AND policyname = 'Company isolation for leads stage history'
  ) THEN
    CREATE POLICY "Company isolation for leads stage history" ON leads_stage_history
      FOR ALL USING (empresa_id = leads_current_empresa_id())
      WITH CHECK (empresa_id = leads_current_empresa_id());
  END IF;
END $$;
