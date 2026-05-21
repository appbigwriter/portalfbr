-- FBR-Leads -> FBR-Click handoff delivery audit and retry state.

CREATE TABLE IF NOT EXISTS leads_handoff_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  lead_id UUID NOT NULL REFERENCES leads_leads(id) ON DELETE CASCADE,
  event TEXT NOT NULL DEFAULT 'lead.qualified' CHECK (event = 'lead.qualified'),
  status TEXT NOT NULL CHECK (status IN ('sent', 'failed', 'retry_pending')),
  click_deal_id TEXT,
  http_status INTEGER,
  response_body JSONB,
  error_message TEXT,
  attempt INTEGER NOT NULL DEFAULT 1 CHECK (attempt >= 1),
  next_attempt_at TIMESTAMPTZ,
  event_payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_leads_handoff_deliveries_empresa_lead
  ON leads_handoff_deliveries(empresa_id, lead_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_leads_handoff_deliveries_retry
  ON leads_handoff_deliveries(empresa_id, status, next_attempt_at)
  WHERE status = 'retry_pending';

ALTER TABLE leads_handoff_deliveries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Company isolation for leads handoff deliveries" ON leads_handoff_deliveries
  FOR ALL USING (empresa_id = leads_current_empresa_id())
  WITH CHECK (empresa_id = leads_current_empresa_id());
