-- Migration: Create Finance Tables
-- Date: 2026-04-01
-- Story: 1.4.2
-- Required Finance table coverage:
-- companies -> finance_companies
-- cost_centers -> finance_cost_centers
-- transactions -> finance_transactions
-- receivables -> finance_receivables
-- payables -> finance_payables
-- bank_accounts -> finance_bank_accounts
-- bank_statements -> finance_bank_statements
-- reconciliation_items -> finance_reconciliation_items
-- budgets -> finance_budgets
-- suppliers -> finance_suppliers
-- approval_flows -> finance_approval_flows
-- forecasts -> finance_forecasts
-- audit_log -> finance_audit_log
-- agent_actions -> finance_agent_actions
--
-- SPEC baseline mapping:
-- empresas_financeiras -> finance_companies
-- recebimentos -> finance_receivables
-- pagamentos -> finance_payables
-- audit_financeiro -> finance_audit_log

-- 1. Companies (Finance context)
CREATE TABLE finance_companies (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id     UUID NOT NULL,
  name         TEXT NOT NULL,
  cnpj         TEXT,
  cost_center_base TEXT NOT NULL,
  annual_budget NUMERIC(15,2) DEFAULT 0 CHECK (annual_budget >= 0),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Cost Centers
CREATE TABLE finance_cost_centers (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES finance_companies(id),
  name         TEXT NOT NULL,
  description  TEXT,
  monthly_budget NUMERIC(15,2) DEFAULT 0 CHECK (monthly_budget >= 0),
  parent_id    UUID REFERENCES finance_cost_centers(id),
  is_active    BOOLEAN DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Suppliers
CREATE TABLE finance_suppliers (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES finance_companies(id),
  name         TEXT NOT NULL,
  cnpj         TEXT,
  category     TEXT NOT NULL, -- 'infra'|'ferramenta'|'servico'|'pessoa_fisica'
  is_active    BOOLEAN DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Bank Accounts
CREATE TABLE finance_bank_accounts (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES finance_companies(id),
  bank_name    TEXT NOT NULL,
  agency       TEXT,
  account_number TEXT,
  credentials_vault_key TEXT, -- Reference to encrypted storage
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Receivables (Recebimentos)
CREATE TABLE finance_receivables (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES finance_companies(id),
  partner_name TEXT NOT NULL,
  amount       NUMERIC(15,2) NOT NULL CHECK (amount > 0),
  currency     TEXT DEFAULT 'BRL',
  expected_date DATE NOT NULL,
  received_date DATE,
  status       TEXT DEFAULT 'pending', -- 'pending'|'received'|'overdue'|'divergent'
  statement_ref TEXT,
  created_by   UUID, -- References auth.users(id)
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Payables (Pagamentos)
CREATE TABLE finance_payables (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES finance_companies(id),
  supplier_id  UUID REFERENCES finance_suppliers(id),
  amount       NUMERIC(15,2) NOT NULL CHECK (amount > 0),
  due_date     DATE NOT NULL,
  payment_date DATE,
  status       TEXT DEFAULT 'pending', -- 'pending'|'approved'|'paid'|'rejected'
  is_recurring BOOLEAN DEFAULT FALSE,
  cost_center_id UUID REFERENCES finance_cost_centers(id),
  approved_by  UUID, -- References auth.users(id)
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Transactions (Unified table)
CREATE TABLE finance_transactions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES finance_companies(id),
  type         TEXT NOT NULL, -- 'inbound'|'outbound'
  amount       NUMERIC(15,2) NOT NULL CHECK (amount > 0),
  description  TEXT,
  reference_id UUID, -- Link to receivable or payable
  reference_type TEXT, -- 'receivable'|'payable'
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Bank Statements (Extratos)
CREATE TABLE finance_bank_statements (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES finance_companies(id),
  bank_account_id UUID REFERENCES finance_bank_accounts(id),
  movement_date DATE NOT NULL,
  description  TEXT NOT NULL,
  amount       NUMERIC(15,2) NOT NULL CHECK (amount > 0),
  type         TEXT NOT NULL, -- 'credit'|'debit'
  is_reconciled BOOLEAN DEFAULT FALSE,
  reference_id UUID, -- Link to reconciliation record
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Reconciliation Items
CREATE TABLE finance_reconciliation_items (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES finance_companies(id),
  statement_id UUID NOT NULL REFERENCES finance_bank_statements(id),
  reference_type TEXT NOT NULL, -- 'receivable'|'payable'
  reference_id   UUID NOT NULL,
  match_score    NUMERIC(5,2) NOT NULL,
  method         TEXT NOT NULL, -- 'automatic'|'manual'
  approved_by    UUID, -- References auth.users(id)
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Budgets
CREATE TABLE finance_budgets (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id   UUID NOT NULL REFERENCES finance_companies(id),
  cost_center_id UUID REFERENCES finance_cost_centers(id),
  year         INT NOT NULL,
  month        INT, -- Optional if annual
  amount       NUMERIC(15,2) NOT NULL CHECK (amount > 0),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Approval Flows
CREATE TABLE finance_approval_flows (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payable_id    UUID NOT NULL REFERENCES finance_payables(id),
  level         INT NOT NULL,
  approver_id   UUID, -- References auth.users(id)
  status        TEXT DEFAULT 'pending', -- 'pending'|'approved'|'rejected'
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at  TIMESTAMPTZ
);

-- 12. Forecasts
CREATE TABLE finance_forecasts (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id    UUID NOT NULL REFERENCES finance_companies(id),
  base_date     DATE NOT NULL,
  period        TEXT NOT NULL, -- '30d'|'60d'|'90d'
  projected_amount NUMERIC(15,2) NOT NULL CHECK (projected_amount > 0),
  scenario      TEXT NOT NULL, -- 'optimistic'|'base'|'pessimistic'
  actual_amount NUMERIC(15,2) CHECK (actual_amount IS NULL OR actual_amount >= 0),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 13. Audit Log (Append-only)
CREATE TABLE finance_audit_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  UUID NOT NULL,
  entity_type TEXT NOT NULL, -- 'receivable'|'payable'|'reconciliation'|'budget'
  entity_id   UUID NOT NULL,
  actor_type  TEXT NOT NULL, -- 'human'|'agent'
  actor_id    TEXT NOT NULL,
  action      TEXT NOT NULL,
  before_value JSONB,
  after_value  JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 14. Agent Actions
CREATE TABLE finance_agent_actions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id  UUID NOT NULL REFERENCES finance_companies(id),
  agent_id    TEXT NOT NULL, -- Reference to Arva agent id
  action_type TEXT NOT NULL,
  result      TEXT,
  confidence  NUMERIC(5,2),
  is_approved BOOLEAN DEFAULT FALSE,
  approved_by UUID, -- References auth.users(id)
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT finance_agent_actions_confidence_range CHECK (confidence IS NULL OR confidence BETWEEN 0 AND 100)
);
-- Migration: Create Finance RLS Policies
-- Date: 2026-04-01
-- Story: 1.4.2

CREATE OR REPLACE FUNCTION finance_current_company_id()
RETURNS UUID AS $$
  SELECT NULLIF(
    COALESCE(
      auth.jwt() -> 'user_metadata' ->> 'empresaId',
      auth.jwt() -> 'app_metadata' ->> 'empresaId',
      auth.jwt() -> 'user_metadata' ->> 'company_id',
      auth.jwt() -> 'app_metadata' ->> 'company_id'
    ),
    ''
  )::UUID;
$$ LANGUAGE SQL STABLE;

ALTER TABLE finance_companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_cost_centers ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_bank_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_receivables ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_payables ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_bank_statements ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_reconciliation_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_approval_flows ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_forecasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE finance_agent_actions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Company isolation for companies" ON finance_companies
  FOR ALL
  USING (id = finance_current_company_id())
  WITH CHECK (id = finance_current_company_id());

CREATE POLICY "Company isolation for cost centers" ON finance_cost_centers
  FOR ALL
  USING (company_id = finance_current_company_id())
  WITH CHECK (company_id = finance_current_company_id());

CREATE POLICY "Company isolation for suppliers" ON finance_suppliers
  FOR ALL
  USING (company_id = finance_current_company_id())
  WITH CHECK (company_id = finance_current_company_id());

CREATE POLICY "Company isolation for bank accounts" ON finance_bank_accounts
  FOR ALL
  USING (company_id = finance_current_company_id())
  WITH CHECK (company_id = finance_current_company_id());

CREATE POLICY "Company isolation for receivables" ON finance_receivables
  FOR ALL
  USING (company_id = finance_current_company_id())
  WITH CHECK (company_id = finance_current_company_id());

CREATE POLICY "Company isolation for payables" ON finance_payables
  FOR ALL
  USING (company_id = finance_current_company_id())
  WITH CHECK (company_id = finance_current_company_id());

CREATE POLICY "Company isolation for transactions" ON finance_transactions
  FOR ALL
  USING (company_id = finance_current_company_id())
  WITH CHECK (company_id = finance_current_company_id());

CREATE POLICY "Company isolation for bank statements" ON finance_bank_statements
  FOR ALL
  USING (company_id = finance_current_company_id())
  WITH CHECK (company_id = finance_current_company_id());

CREATE POLICY "Company isolation for reconciliation items" ON finance_reconciliation_items
  FOR ALL
  USING (company_id = finance_current_company_id())
  WITH CHECK (company_id = finance_current_company_id());

CREATE POLICY "Company isolation for budgets" ON finance_budgets
  FOR ALL
  USING (company_id = finance_current_company_id())
  WITH CHECK (company_id = finance_current_company_id());

CREATE POLICY "Company isolation for approval flows" ON finance_approval_flows
  FOR ALL
  USING (
    EXISTS (
      SELECT 1
      FROM finance_payables
      WHERE finance_payables.id = finance_approval_flows.payable_id
        AND finance_payables.company_id = finance_current_company_id()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM finance_payables
      WHERE finance_payables.id = finance_approval_flows.payable_id
        AND finance_payables.company_id = finance_current_company_id()
    )
  );

CREATE POLICY "Company isolation for forecasts" ON finance_forecasts
  FOR ALL
  USING (company_id = finance_current_company_id())
  WITH CHECK (company_id = finance_current_company_id());

CREATE POLICY "Company isolation for audit log reads" ON finance_audit_log
  FOR SELECT
  USING (company_id = finance_current_company_id());

CREATE POLICY "Company isolation for audit log inserts" ON finance_audit_log
  FOR INSERT
  WITH CHECK (
    company_id = finance_current_company_id()
    AND pg_trigger_depth() > 0
  );

CREATE POLICY "Company isolation for agent actions" ON finance_agent_actions
  FOR ALL
  USING (company_id = finance_current_company_id())
  WITH CHECK (company_id = finance_current_company_id());
-- Migration: Create Finance Triggers
-- Date: 2026-04-01
-- Story: 1.4.2

-- Audit Trigger for Receivables
CREATE OR REPLACE FUNCTION audit_receivable_changes()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO finance_audit_log (company_id, entity_type, entity_id, actor_type, actor_id, action, after_value)
    VALUES (NEW.company_id, 'receivable', NEW.id, 'human', COALESCE(NEW.created_by::TEXT, 'system'), 'created', to_jsonb(NEW));
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO finance_audit_log (company_id, entity_type, entity_id, actor_type, actor_id, action, before_value, after_value)
    VALUES (NEW.company_id, 'receivable', NEW.id, 'human', COALESCE(NEW.created_by::TEXT, 'system'), 'updated', to_jsonb(OLD), to_jsonb(NEW));
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_receivables
  AFTER INSERT OR UPDATE ON finance_receivables
  FOR EACH ROW
  EXECUTE FUNCTION audit_receivable_changes();

-- Audit Trigger for Payables
CREATE OR REPLACE FUNCTION audit_payable_changes()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO finance_audit_log (company_id, entity_type, entity_id, actor_type, actor_id, action, after_value)
    VALUES (NEW.company_id, 'payable', NEW.id, 'human', COALESCE(NEW.approved_by::TEXT, 'system'), 'created', to_jsonb(NEW));
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO finance_audit_log (company_id, entity_type, entity_id, actor_type, actor_id, action, before_value, after_value)
    VALUES (NEW.company_id, 'payable', NEW.id, 'human', COALESCE(NEW.approved_by::TEXT, 'system'), 'updated', to_jsonb(OLD), to_jsonb(NEW));
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_payables
  AFTER INSERT OR UPDATE ON finance_payables
  FOR EACH ROW
  EXECUTE FUNCTION audit_payable_changes();

-- Prevent UPDATE/DELETE on Audit Log
CREATE OR REPLACE FUNCTION protect_audit_log()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Finance audit log is append-only and cannot be modified or deleted.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_protect_audit_log
  BEFORE UPDATE OR DELETE ON finance_audit_log
  FOR EACH ROW
  EXECUTE FUNCTION protect_audit_log();
-- Migration: Create Design Tables
-- Date: 2026-05-08
-- Story: 1.11
-- Required Design table coverage:
-- clientes -> design_clients
-- brand_kits -> design_brand_kits
-- jobs -> design_jobs
-- job_variants -> design_job_variants
-- review_packs -> design_review_packs
-- review_rule_results -> design_review_rule_results
-- templates -> design_templates
-- deliverables -> design_deliverables
-- webhook_log -> design_webhook_log
-- audit_log -> design_audit_log
-- agent_actions -> design_agent_actions
--
-- SPEC baseline mapping:
-- ds_clientes -> design_clients
-- ds_brand_kits -> design_brand_kits
-- ds_jobs -> design_jobs
-- ds_templates -> design_templates
-- ds_webhook_log -> design_webhook_log
-- ds_audit_log -> design_audit_log

CREATE TABLE design_clients (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL,
  nome              TEXT NOT NULL,
  empresa           TEXT NOT NULL,
  contato           TEXT,
  email             TEXT,
  segmento          TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'inativo', 'arquivado')),
  created_by        UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE design_brand_kits (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL,
  client_id         UUID NOT NULL REFERENCES design_clients(id),
  nome              TEXT NOT NULL,
  versao            INT NOT NULL DEFAULT 1 CHECK (versao > 0),
  ativo             BOOLEAN NOT NULL DEFAULT TRUE,
  cores             JSONB NOT NULL,
  fontes            JSONB NOT NULL,
  guidelines        JSONB NOT NULL,
  logo_variants     JSONB NOT NULL DEFAULT '{}'::jsonb,
  schema_version    TEXT NOT NULL DEFAULT '2.0',
  created_by        UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE design_jobs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL,
  client_id         UUID NOT NULL REFERENCES design_clients(id),
  brand_kit_id      UUID NOT NULL REFERENCES design_brand_kits(id),
  nome              TEXT NOT NULL,
  objetivo          TEXT NOT NULL,
  briefing_text     TEXT NOT NULL,
  tone              TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'briefing' CHECK (status IN ('briefing', 'asset_finder', 'composicao', 'auto_review', 'render', 'ready', 'approved', 'published')),
  requested_formats JSONB NOT NULL,
  pipeline_payload  JSONB NOT NULL DEFAULT '{}'::jsonb,
  notes             TEXT,
  approved_at       TIMESTAMPTZ,
  approved_by       UUID,
  created_by        UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE design_job_variants (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL,
  job_id            UUID NOT NULL REFERENCES design_jobs(id) ON DELETE CASCADE,
  format_slug       TEXT NOT NULL,
  label             TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'review_blocked', 'ready', 'approved', 'published')),
  progress          NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (progress >= 0 AND progress <= 100),
  width             INT NOT NULL CHECK (width > 0),
  height            INT NOT NULL CHECK (height > 0),
  text_area_percent NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (text_area_percent >= 0 AND text_area_percent <= 100),
  metadata          JSONB NOT NULL DEFAULT '{}'::jsonb,
  rendered_url      TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE design_review_packs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL,
  job_id            UUID NOT NULL REFERENCES design_jobs(id) ON DELETE CASCADE,
  variant_id        UUID NOT NULL REFERENCES design_job_variants(id) ON DELETE CASCADE,
  overall_status    TEXT NOT NULL CHECK (overall_status IN ('approved', 'warn', 'blocked')),
  delta_e           NUMERIC(8,2) NOT NULL DEFAULT 0 CHECK (delta_e >= 0),
  review_payload    JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE design_review_rule_results (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL,
  review_pack_id    UUID NOT NULL REFERENCES design_review_packs(id) ON DELETE CASCADE,
  rule_key          TEXT NOT NULL CHECK (rule_key IN ('no_links', 'no_spam_words', 'correct_proportions', 'safe_zone', 'brand_colors', 'logo_visibility', 'text_legibility', 'spam_ratio')),
  status            TEXT NOT NULL CHECK (status IN ('pass', 'warn', 'fail')),
  detail            TEXT NOT NULL,
  metric_label      TEXT,
  metric_value      TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE design_templates (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL,
  nome              TEXT NOT NULL,
  tipo              TEXT NOT NULL CHECK (tipo IN ('social', 'ads', 'identity', 'docs')),
  format_slugs      JSONB NOT NULL,
  summary           TEXT NOT NULL,
  layout_json       JSONB NOT NULL DEFAULT '{}'::jsonb,
  dynamic_tokens    JSONB NOT NULL DEFAULT '[]'::jsonb,
  publico           BOOLEAN NOT NULL DEFAULT FALSE,
  created_by        UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE design_deliverables (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL,
  job_id            UUID NOT NULL REFERENCES design_jobs(id) ON DELETE CASCADE,
  variant_id        UUID NOT NULL REFERENCES design_job_variants(id) ON DELETE CASCADE,
  format            TEXT NOT NULL CHECK (format IN ('png', 'jpg', 'pdf', 'pptx', 'zip')),
  status            TEXT NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'pronto', 'aprovado', 'publicado')),
  width             INT NOT NULL CHECK (width > 0),
  height            INT NOT NULL CHECK (height > 0),
  file_url          TEXT NOT NULL,
  storage_path      TEXT NOT NULL,
  export_payload    JSONB NOT NULL DEFAULT '{}'::jsonb,
  approved_at       TIMESTAMPTZ,
  approved_by       UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE design_webhook_log (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL,
  event             TEXT NOT NULL,
  target_system     TEXT NOT NULL,
  payload           JSONB NOT NULL,
  signature         TEXT,
  response_status   INT,
  response_body     TEXT,
  attempts          INT NOT NULL DEFAULT 1 CHECK (attempts > 0),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  delivered_at      TIMESTAMPTZ
);

CREATE TABLE design_audit_log (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL,
  entity_type       TEXT NOT NULL CHECK (entity_type IN ('brand_kit', 'job', 'variant', 'deliverable', 'template', 'webhook')),
  entity_id         UUID NOT NULL,
  actor_type        TEXT NOT NULL CHECK (actor_type IN ('human', 'agent', 'system')),
  actor_id          TEXT NOT NULL,
  action            TEXT NOT NULL,
  before_value      JSONB,
  after_value       JSONB,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE design_agent_actions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL,
  agent_id          TEXT NOT NULL,
  agent_slot        TEXT NOT NULL CHECK (agent_slot IN ('compositor', 'asset_finder', 'revisor')),
  action_type       TEXT NOT NULL,
  confidence        NUMERIC(5,2) CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 100)),
  result            TEXT,
  payload           JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_design_clients_company_id ON design_clients(company_id);
CREATE INDEX idx_design_brand_kits_company_id ON design_brand_kits(company_id);
CREATE INDEX idx_design_brand_kits_client_id ON design_brand_kits(client_id);
CREATE INDEX idx_design_jobs_company_id ON design_jobs(company_id);
CREATE INDEX idx_design_jobs_brand_kit_id ON design_jobs(brand_kit_id);
CREATE INDEX idx_design_job_variants_job_id ON design_job_variants(job_id);
CREATE INDEX idx_design_review_packs_job_id ON design_review_packs(job_id);
CREATE INDEX idx_design_review_rule_results_pack_id ON design_review_rule_results(review_pack_id);
CREATE INDEX idx_design_templates_company_id ON design_templates(company_id);
CREATE INDEX idx_design_deliverables_job_id ON design_deliverables(job_id);
CREATE INDEX idx_design_webhook_log_company_id ON design_webhook_log(company_id);
CREATE INDEX idx_design_audit_log_company_id ON design_audit_log(company_id);
CREATE INDEX idx_design_agent_actions_company_id ON design_agent_actions(company_id);
-- Migration: Create Social Tables
-- Date: 2026-05-08
-- Story: 1.9
-- Required Social table coverage:
-- brand_kit_cache -> social_brand_kit_cache
-- jobs -> social_jobs
-- templates -> social_templates
-- artes -> social_artes
-- quality_checks -> social_quality_checks
-- delivery_packages -> social_delivery_packages
-- agent_logs -> social_agent_logs
-- webhook_logs -> social_webhook_logs
--
-- SPEC baseline mapping:
-- brand_kit_cache -> social_brand_kit_cache
-- social_jobs -> social_jobs
-- social_templates -> social_templates
-- social_artes -> social_artes
-- social_quality_checks -> social_quality_checks
-- manifest_json -> social_delivery_packages.manifest_json
-- webhook_logs -> social_webhook_logs

CREATE TABLE social_brand_kit_cache (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL,
  product_name      TEXT NOT NULL,
  source            TEXT NOT NULL DEFAULT 'fbr-design',
  brand_payload     JSONB NOT NULL,
  stale             BOOLEAN NOT NULL DEFAULT FALSE,
  stale_reason      TEXT,
  source_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cached_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at        TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '24 hours',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE social_jobs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL,
  product_name      TEXT NOT NULL,
  brand_kit_id      UUID NOT NULL REFERENCES social_brand_kit_cache(id),
  content_type      TEXT NOT NULL,
  tone              TEXT NOT NULL,
  headline          TEXT NOT NULL CHECK (char_length(headline) <= 100),
  subheadline       TEXT NOT NULL,
  cta_text          TEXT NOT NULL,
  target_networks   TEXT[] NOT NULL CHECK (cardinality(target_networks) > 0),
  requested_formats TEXT[] NOT NULL CHECK (cardinality(requested_formats) > 0),
  status            TEXT NOT NULL DEFAULT 'fila' CHECK (status IN ('fila','brand_kit','templates','assets','composicao','render','quality_check','storage','revisao','pronta','erro')),
  queue_position    INT NOT NULL DEFAULT 0 CHECK (queue_position >= 0),
  eta_minutes       INT NOT NULL DEFAULT 0 CHECK (eta_minutes >= 0),
  origin_module     TEXT NOT NULL DEFAULT 'fbr-portal',
  render_engine     TEXT DEFAULT 'htmlcsstoimage',
  fallback_engine   TEXT DEFAULT 'bannerbear',
  created_by        UUID,
  approved_by       UUID,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE social_templates (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL,
  brand_kit_id      UUID NOT NULL REFERENCES social_brand_kit_cache(id),
  name              TEXT NOT NULL,
  network           TEXT NOT NULL,
  format_slug       TEXT NOT NULL,
  content_type      TEXT NOT NULL,
  version           INT NOT NULL CHECK (version > 0),
  active            BOOLEAN NOT NULL DEFAULT TRUE,
  config            JSONB NOT NULL,
  deleted_at        TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT social_templates_unique_version UNIQUE (company_id, network, format_slug, content_type, version)
);

CREATE TABLE social_artes (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL,
  job_id            UUID NOT NULL REFERENCES social_jobs(id) ON DELETE CASCADE,
  template_id       UUID NOT NULL REFERENCES social_templates(id),
  network           TEXT NOT NULL,
  format_slug       TEXT NOT NULL,
  version           INT NOT NULL DEFAULT 1 CHECK (version > 0),
  status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','rendered','quality_warning','ready','error')),
  ext               TEXT NOT NULL CHECK (ext IN ('png','jpg')),
  width             INT NOT NULL CHECK (width > 0),
  height            INT NOT NULL CHECK (height > 0),
  size_bytes        BIGINT NOT NULL CHECK (size_bytes > 0),
  file_name         TEXT NOT NULL,
  file_path         TEXT NOT NULL,
  preview_url       TEXT NOT NULL,
  device_mockup     TEXT NOT NULL,
  safe_zone_rect    JSONB,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE social_quality_checks (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL,
  arte_id           UUID NOT NULL REFERENCES social_artes(id) ON DELETE CASCADE,
  dimensions_ok     BOOLEAN NOT NULL DEFAULT FALSE,
  safe_zone_ok      BOOLEAN NOT NULL DEFAULT FALSE,
  file_size_ok      BOOLEAN NOT NULL DEFAULT FALSE,
  contrast_ok       BOOLEAN NOT NULL DEFAULT FALSE,
  logo_ok           BOOLEAN NOT NULL DEFAULT FALSE,
  contrast_ratio    NUMERIC(5,2) NOT NULL CHECK (contrast_ratio > 0),
  outcome           TEXT NOT NULL CHECK (outcome IN ('approved','warning','rejected')),
  notes             JSONB NOT NULL DEFAULT '[]'::jsonb,
  checked_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT social_quality_checks_one_per_arte UNIQUE (arte_id)
);

CREATE TABLE social_delivery_packages (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL,
  job_id            UUID NOT NULL REFERENCES social_jobs(id) ON DELETE CASCADE,
  zip_name          TEXT NOT NULL,
  manifest_json     JSONB NOT NULL,
  storage_path      TEXT NOT NULL,
  signed_url        TEXT,
  total_files       INT NOT NULL DEFAULT 0 CHECK (total_files >= 0),
  total_size_bytes  BIGINT NOT NULL DEFAULT 0 CHECK (total_size_bytes >= 0),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE social_agent_logs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID NOT NULL,
  job_id            UUID REFERENCES social_jobs(id) ON DELETE CASCADE,
  arte_id           UUID REFERENCES social_artes(id) ON DELETE CASCADE,
  agent_slot        TEXT NOT NULL,
  event_type        TEXT NOT NULL,
  status            TEXT NOT NULL,
  progress          INT CHECK (progress IS NULL OR (progress >= 0 AND progress <= 100)),
  message           TEXT NOT NULL,
  payload           JSONB,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE social_webhook_logs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id        UUID,
  source            TEXT NOT NULL,
  event             TEXT NOT NULL,
  brand_kit_id      UUID,
  payload           JSONB NOT NULL,
  signature         TEXT,
  status            TEXT NOT NULL,
  latency_ms        INT CHECK (latency_ms IS NULL OR latency_ms >= 0),
  processed_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_social_brand_kit_cache_company ON social_brand_kit_cache(company_id);
CREATE INDEX idx_social_jobs_company_status ON social_jobs(company_id, status);
CREATE INDEX idx_social_jobs_brand_kit ON social_jobs(brand_kit_id);
CREATE INDEX idx_social_templates_lookup ON social_templates(company_id, network, format_slug, content_type, active);
CREATE INDEX idx_social_artes_job ON social_artes(job_id);
CREATE INDEX idx_social_artes_company_network ON social_artes(company_id, network);
CREATE INDEX idx_social_quality_checks_company ON social_quality_checks(company_id);
CREATE INDEX idx_social_delivery_packages_job ON social_delivery_packages(job_id);
CREATE INDEX idx_social_agent_logs_job ON social_agent_logs(job_id);
CREATE INDEX idx_social_webhook_logs_brand_kit ON social_webhook_logs(brand_kit_id);
-- Migration: Create Design RLS Policies
-- Date: 2026-05-08
-- Story: 1.11

CREATE OR REPLACE FUNCTION design_current_company_id()
RETURNS UUID AS $$
  SELECT NULLIF(
    COALESCE(
      auth.jwt() -> 'user_metadata' ->> 'empresaId',
      auth.jwt() -> 'app_metadata' ->> 'empresaId',
      auth.jwt() -> 'user_metadata' ->> 'company_id',
      auth.jwt() -> 'app_metadata' ->> 'company_id'
    ),
    ''
  )::UUID;
$$ LANGUAGE SQL STABLE;

ALTER TABLE design_clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_brand_kits ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_job_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_review_packs ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_review_rule_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_deliverables ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_webhook_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE design_agent_actions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Company isolation for design clients" ON design_clients
  FOR ALL
  USING (company_id = design_current_company_id())
  WITH CHECK (company_id = design_current_company_id());

CREATE POLICY "Company isolation for design brand kits" ON design_brand_kits
  FOR ALL
  USING (company_id = design_current_company_id())
  WITH CHECK (company_id = design_current_company_id());

CREATE POLICY "Company isolation for design jobs" ON design_jobs
  FOR ALL
  USING (company_id = design_current_company_id())
  WITH CHECK (company_id = design_current_company_id());

CREATE POLICY "Company isolation for design job variants" ON design_job_variants
  FOR ALL
  USING (
    EXISTS (
      SELECT 1
      FROM design_jobs
      WHERE design_jobs.id = design_job_variants.job_id
        AND design_jobs.company_id = design_current_company_id()
    )
  )
  WITH CHECK (
    company_id = design_current_company_id()
    AND EXISTS (
      SELECT 1
      FROM design_jobs
      WHERE design_jobs.id = design_job_variants.job_id
        AND design_jobs.company_id = design_current_company_id()
    )
  );

CREATE POLICY "Company isolation for design review packs" ON design_review_packs
  FOR ALL
  USING (
    EXISTS (
      SELECT 1
      FROM design_jobs
      WHERE design_jobs.id = design_review_packs.job_id
        AND design_jobs.company_id = design_current_company_id()
    )
  )
  WITH CHECK (
    company_id = design_current_company_id()
    AND EXISTS (
      SELECT 1
      FROM design_jobs
      WHERE design_jobs.id = design_review_packs.job_id
        AND design_jobs.company_id = design_current_company_id()
    )
  );

CREATE POLICY "Company isolation for design review rule results" ON design_review_rule_results
  FOR ALL
  USING (
    EXISTS (
      SELECT 1
      FROM design_review_packs
      WHERE design_review_packs.id = design_review_rule_results.review_pack_id
        AND design_review_packs.company_id = design_current_company_id()
    )
  )
  WITH CHECK (
    company_id = design_current_company_id()
    AND EXISTS (
      SELECT 1
      FROM design_review_packs
      WHERE design_review_packs.id = design_review_rule_results.review_pack_id
        AND design_review_packs.company_id = design_current_company_id()
    )
  );

CREATE POLICY "Company isolation for design templates" ON design_templates
  FOR ALL
  USING (company_id = design_current_company_id())
  WITH CHECK (company_id = design_current_company_id());

CREATE POLICY "Company isolation for design deliverables" ON design_deliverables
  FOR ALL
  USING (
    EXISTS (
      SELECT 1
      FROM design_jobs
      WHERE design_jobs.id = design_deliverables.job_id
        AND design_jobs.company_id = design_current_company_id()
    )
  )
  WITH CHECK (
    company_id = design_current_company_id()
    AND EXISTS (
      SELECT 1
      FROM design_jobs
      WHERE design_jobs.id = design_deliverables.job_id
        AND design_jobs.company_id = design_current_company_id()
    )
  );

CREATE POLICY "Company isolation for design webhook log" ON design_webhook_log
  FOR ALL
  USING (company_id = design_current_company_id())
  WITH CHECK (company_id = design_current_company_id());

CREATE POLICY "Company isolation for design audit log reads" ON design_audit_log
  FOR SELECT
  USING (company_id = design_current_company_id());

CREATE POLICY "Company isolation for design audit log inserts" ON design_audit_log
  FOR INSERT
  WITH CHECK (
    company_id = design_current_company_id()
    AND pg_trigger_depth() > 0
  );

CREATE POLICY "Company isolation for design agent actions" ON design_agent_actions
  FOR ALL
  USING (company_id = design_current_company_id())
  WITH CHECK (company_id = design_current_company_id());
-- Migration: Create Social RLS Policies
-- Date: 2026-05-08
-- Story: 1.9

CREATE OR REPLACE FUNCTION social_current_company_id()
RETURNS UUID AS $$
  SELECT NULLIF(
    COALESCE(
      auth.jwt() -> 'user_metadata' ->> 'empresaId',
      auth.jwt() -> 'app_metadata' ->> 'empresaId',
      auth.jwt() -> 'user_metadata' ->> 'company_id',
      auth.jwt() -> 'app_metadata' ->> 'company_id'
    ),
    ''
  )::UUID;
$$ LANGUAGE SQL STABLE;

ALTER TABLE social_brand_kit_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_artes ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_quality_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_delivery_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_agent_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE social_webhook_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Company isolation for social brand kit cache" ON social_brand_kit_cache
  FOR ALL
  USING (company_id = social_current_company_id())
  WITH CHECK (company_id = social_current_company_id());

CREATE POLICY "Company isolation for social jobs" ON social_jobs
  FOR ALL
  USING (company_id = social_current_company_id())
  WITH CHECK (company_id = social_current_company_id());

CREATE POLICY "Company isolation for social templates" ON social_templates
  FOR ALL
  USING (company_id = social_current_company_id())
  WITH CHECK (company_id = social_current_company_id());

CREATE POLICY "Company isolation for social artes" ON social_artes
  FOR ALL
  USING (company_id = social_current_company_id())
  WITH CHECK (company_id = social_current_company_id());

CREATE POLICY "Company isolation for social quality checks" ON social_quality_checks
  FOR ALL
  USING (company_id = social_current_company_id())
  WITH CHECK (company_id = social_current_company_id());

CREATE POLICY "Company isolation for social delivery packages" ON social_delivery_packages
  FOR ALL
  USING (company_id = social_current_company_id())
  WITH CHECK (company_id = social_current_company_id());

CREATE POLICY "Company isolation for social agent logs" ON social_agent_logs
  FOR ALL
  USING (company_id = social_current_company_id())
  WITH CHECK (company_id = social_current_company_id());

CREATE POLICY "Company isolation for social webhook logs reads" ON social_webhook_logs
  FOR SELECT
  USING (
    company_id IS NULL
    OR company_id = social_current_company_id()
  );

CREATE POLICY "Company isolation for social webhook logs inserts" ON social_webhook_logs
  FOR INSERT
  WITH CHECK (
    company_id IS NULL
    OR company_id = social_current_company_id()
  );
-- Migration: Create Design Triggers
-- Date: 2026-05-08
-- Story: 1.11

CREATE OR REPLACE FUNCTION design_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_design_clients_updated_at
  BEFORE UPDATE ON design_clients
  FOR EACH ROW
  EXECUTE FUNCTION design_set_updated_at();

CREATE TRIGGER trg_design_brand_kits_updated_at
  BEFORE UPDATE ON design_brand_kits
  FOR EACH ROW
  EXECUTE FUNCTION design_set_updated_at();

CREATE TRIGGER trg_design_jobs_updated_at
  BEFORE UPDATE ON design_jobs
  FOR EACH ROW
  EXECUTE FUNCTION design_set_updated_at();

CREATE TRIGGER trg_design_job_variants_updated_at
  BEFORE UPDATE ON design_job_variants
  FOR EACH ROW
  EXECUTE FUNCTION design_set_updated_at();

CREATE TRIGGER trg_design_review_packs_updated_at
  BEFORE UPDATE ON design_review_packs
  FOR EACH ROW
  EXECUTE FUNCTION design_set_updated_at();

CREATE TRIGGER trg_design_templates_updated_at
  BEFORE UPDATE ON design_templates
  FOR EACH ROW
  EXECUTE FUNCTION design_set_updated_at();

CREATE TRIGGER trg_design_deliverables_updated_at
  BEFORE UPDATE ON design_deliverables
  FOR EACH ROW
  EXECUTE FUNCTION design_set_updated_at();

CREATE OR REPLACE FUNCTION audit_design_brand_kit_changes()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO design_audit_log (company_id, entity_type, entity_id, actor_type, actor_id, action, after_value)
    VALUES (NEW.company_id, 'brand_kit', NEW.id, 'human', COALESCE(NEW.created_by::TEXT, 'system'), 'created', to_jsonb(NEW));
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO design_audit_log (company_id, entity_type, entity_id, actor_type, actor_id, action, before_value, after_value)
    VALUES (NEW.company_id, 'brand_kit', NEW.id, 'human', COALESCE(NEW.created_by::TEXT, 'system'), 'updated', to_jsonb(OLD), to_jsonb(NEW));
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_design_brand_kits
  AFTER INSERT OR UPDATE ON design_brand_kits
  FOR EACH ROW
  EXECUTE FUNCTION audit_design_brand_kit_changes();

CREATE OR REPLACE FUNCTION audit_design_deliverable_changes()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO design_audit_log (company_id, entity_type, entity_id, actor_type, actor_id, action, after_value)
    VALUES (NEW.company_id, 'deliverable', NEW.id, 'human', COALESCE(NEW.approved_by::TEXT, 'system'), 'created', to_jsonb(NEW));
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO design_audit_log (company_id, entity_type, entity_id, actor_type, actor_id, action, before_value, after_value)
    VALUES (NEW.company_id, 'deliverable', NEW.id, 'human', COALESCE(NEW.approved_by::TEXT, 'system'), 'updated', to_jsonb(OLD), to_jsonb(NEW));
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_design_deliverables
  AFTER INSERT OR UPDATE ON design_deliverables
  FOR EACH ROW
  EXECUTE FUNCTION audit_design_deliverable_changes();

CREATE OR REPLACE FUNCTION protect_design_audit_log()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Design audit log is append-only and cannot be modified or deleted.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_protect_design_audit_log
  BEFORE UPDATE OR DELETE ON design_audit_log
  FOR EACH ROW
  EXECUTE FUNCTION protect_design_audit_log();
-- Migration: Create Social Triggers
-- Date: 2026-05-08
-- Story: 1.9

CREATE OR REPLACE FUNCTION social_touch_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_social_brand_kit_cache_touch
  BEFORE UPDATE ON social_brand_kit_cache
  FOR EACH ROW
  EXECUTE FUNCTION social_touch_updated_at();

CREATE TRIGGER trg_social_jobs_touch
  BEFORE UPDATE ON social_jobs
  FOR EACH ROW
  EXECUTE FUNCTION social_touch_updated_at();

CREATE TRIGGER trg_social_templates_touch
  BEFORE UPDATE ON social_templates
  FOR EACH ROW
  EXECUTE FUNCTION social_touch_updated_at();

CREATE TRIGGER trg_social_artes_touch
  BEFORE UPDATE ON social_artes
  FOR EACH ROW
  EXECUTE FUNCTION social_touch_updated_at();

CREATE OR REPLACE FUNCTION social_log_job_changes()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO social_agent_logs (company_id, job_id, agent_slot, event_type, status, progress, message, payload)
    VALUES (NEW.company_id, NEW.id, 'Compositor', 'job_created', NEW.status, 0, 'Job criado no pipeline social.', to_jsonb(NEW));
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO social_agent_logs (company_id, job_id, agent_slot, event_type, status, progress, message, payload)
    VALUES (NEW.company_id, NEW.id, 'Compositor', 'job_status_changed', NEW.status, NULL, 'Status do job atualizado.', jsonb_build_object('before', to_jsonb(OLD), 'after', to_jsonb(NEW)));
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_social_jobs_audit
  AFTER INSERT OR UPDATE ON social_jobs
  FOR EACH ROW
  EXECUTE FUNCTION social_log_job_changes();

CREATE OR REPLACE FUNCTION social_log_arte_changes()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO social_agent_logs (company_id, job_id, arte_id, agent_slot, event_type, status, progress, message, payload)
    VALUES (NEW.company_id, NEW.job_id, NEW.id, 'Compositor', 'arte_created', NEW.status, NULL, 'Arte criada para variante social.', to_jsonb(NEW));
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO social_agent_logs (company_id, job_id, arte_id, agent_slot, event_type, status, progress, message, payload)
    VALUES (NEW.company_id, NEW.job_id, NEW.id, 'Compositor', 'arte_status_changed', NEW.status, NULL, 'Status da arte atualizado.', jsonb_build_object('before', to_jsonb(OLD), 'after', to_jsonb(NEW)));
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_social_artes_audit
  AFTER INSERT OR UPDATE ON social_artes
  FOR EACH ROW
  EXECUTE FUNCTION social_log_arte_changes();

CREATE OR REPLACE FUNCTION protect_social_webhook_logs()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Social webhook log is append-only and cannot be modified or deleted.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_protect_social_webhook_logs
  BEFORE UPDATE OR DELETE ON social_webhook_logs
  FOR EACH ROW
  EXECUTE FUNCTION protect_social_webhook_logs();
-- Migration: Create MKT Tables
-- Date: 2026-05-11
-- Story: 2.5.1
-- Creates 16 tables for FBR-MKT data foundation
-- Following PRD_SPEC_TASKLIST.md and TASKS_MKT.md

-- 1. Organizations (MKT branding extension)
CREATE TABLE IF NOT EXISTS mkt_branding (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id        UUID NOT NULL,
  logo_path         TEXT,
  cor_primaria      TEXT NOT NULL DEFAULT '#0EA5E9',
  cor_secundaria    TEXT NOT NULL DEFAULT '#8B5CF6',
  fonte_principal   TEXT NOT NULL DEFAULT 'Inter',
  nome_empresa      TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT mkt_branding_unique_empresa UNIQUE (empresa_id)
);

-- 2. Estrategias (core entity)
CREATE TABLE IF NOT EXISTS mkt_estrategias (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL,
  empresa_id   UUID NOT NULL,
  nome         TEXT NOT NULL CHECK (char_length(nome) >= 3),
  nicho        TEXT,
  status       TEXT NOT NULL DEFAULT 'processando'
    CHECK (status IN ('processando', 'revisao', 'ativa', 'arquivada')),
  doc_path     TEXT,
  versao       INTEGER NOT NULL DEFAULT 0 CHECK (versao >= 0),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Diagnosticos
CREATE TABLE IF NOT EXISTS mkt_diagnosticos (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  estrategia_id UUID NOT NULL REFERENCES mkt_estrategias(id) ON DELETE CASCADE,
  swot          JSONB NOT NULL,
  persona       JSONB NOT NULL,
  uvp           TEXT NOT NULL,
  score_viab    INTEGER NOT NULL CHECK (score_viab >= 0 AND score_viab <= 100),
  justificativa TEXT NOT NULL,
  nicho         TEXT,
  budget_estimado TEXT,
  timeline_estimado TEXT,
  aprovado      BOOLEAN NOT NULL DEFAULT FALSE,
  aprovado_por  UUID,
  aprovado_em   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Estrategia Versoes (immutable snapshots)
CREATE TABLE IF NOT EXISTS mkt_estrategia_versoes (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  estrategia_id UUID NOT NULL REFERENCES mkt_estrategias(id) ON DELETE CASCADE,
  versao        INTEGER NOT NULL CHECK (versao >= 1),
  conteudo      JSONB NOT NULL,
  gerado_por    TEXT NOT NULL DEFAULT 'estrategista_bot',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT mkt_versoes_unique UNIQUE (estrategia_id, versao)
);

-- 5. Copywriting Variants
CREATE TABLE IF NOT EXISTS mkt_copywriting_variants (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  estrategia_id   UUID NOT NULL REFERENCES mkt_estrategias(id) ON DELETE CASCADE,
  versao          INTEGER NOT NULL CHECK (versao >= 1),
  campanha_nome   TEXT NOT NULL,
  tipo            TEXT NOT NULL CHECK (tipo IN ('headline', 'cta', 'body', 'landing_page', 'email')),
  canal           TEXT NOT NULL,
  conteudo        TEXT NOT NULL,
  tom             TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Lead Magnets
CREATE TABLE IF NOT EXISTS mkt_lead_magnets (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  estrategia_id   UUID NOT NULL REFERENCES mkt_estrategias(id) ON DELETE CASCADE,
  versao          INTEGER NOT NULL CHECK (versao >= 1),
  nome            TEXT NOT NULL,
  persona_alvo    TEXT NOT NULL,
  funil_estagio   TEXT NOT NULL CHECK (funil_estagio IN ('topo', 'meio', 'fundo')),
  landing_page    JSONB NOT NULL,
  nurture_emails  JSONB NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Calendar Items
CREATE TABLE IF NOT EXISTS mkt_calendar_items (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  estrategia_id   UUID NOT NULL REFERENCES mkt_estrategias(id) ON DELETE CASCADE,
  versao          INTEGER NOT NULL CHECK (versao >= 1),
  data            DATE NOT NULL,
  canal           TEXT NOT NULL,
  tipo            TEXT NOT NULL CHECK (tipo IN ('organico', 'pago')),
  tema            TEXT NOT NULL,
  copy_resumo     TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pendente'
    CHECK (status IN ('pendente', 'agendado', 'publicado')),
  is_quick_win    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Roadmap Tasks
CREATE TABLE IF NOT EXISTS mkt_roadmap_tasks (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  estrategia_id   UUID NOT NULL REFERENCES mkt_estrategias(id) ON DELETE CASCADE,
  versao          INTEGER NOT NULL CHECK (versao >= 1),
  fase            TEXT NOT NULL CHECK (fase IN ('0-30d', '30-60d', '60-90d')),
  item            TEXT NOT NULL,
  responsavel     TEXT,
  ferramenta      TEXT,
  status          TEXT NOT NULL DEFAULT 'pendente'
    CHECK (status IN ('pendente', 'em_progresso', 'concluido')),
  alerta_prazo    TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Chat Messages
CREATE TABLE IF NOT EXISTS mkt_chat_messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  estrategia_id   UUID NOT NULL REFERENCES mkt_estrategias(id) ON DELETE CASCADE,
  role            TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  conteudo        TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Exports
CREATE TABLE IF NOT EXISTS mkt_exports (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  estrategia_id         UUID NOT NULL REFERENCES mkt_estrategias(id) ON DELETE CASCADE,
  versao                INTEGER NOT NULL CHECK (versao >= 1),
  formato               TEXT NOT NULL CHECK (formato IN ('pdf', 'pptx')),
  status                TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'done', 'failed')),
  file_path             TEXT,
  signed_url            TEXT,
  signed_url_expires_at TIMESTAMPTZ,
  file_size_bytes       BIGINT CHECK (file_size_bytes IS NULL OR file_size_bytes > 0),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at          TIMESTAMPTZ
);

-- 11. Processing Jobs
CREATE TABLE IF NOT EXISTS mkt_processing_jobs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id      UUID NOT NULL,
  estrategia_id   UUID NOT NULL REFERENCES mkt_estrategias(id) ON DELETE CASCADE,
  categoria       TEXT NOT NULL
    CHECK (categoria IN ('upload', 'extracao', 'geracao_estrategia', 'copy', 'calendario', 'export', 'fbr_click_delivery')),
  status          TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'done', 'failed')),
  tentativas      INTEGER NOT NULL DEFAULT 0 CHECK (tentativas >= 0),
  max_tentativas  INTEGER NOT NULL DEFAULT 3 CHECK (max_tentativas >= 1),
  erro_mensagem   TEXT,
  payload         JSONB,
  started_at      TIMESTAMPTZ,
  completed_at    TIMESTAMPTZ,
  failed_at       TIMESTAMPTZ,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Agents
CREATE TABLE IF NOT EXISTS mkt_agents (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id      UUID NOT NULL,
  slot            TEXT NOT NULL
    CHECK (slot IN ('extrator', 'estrategista', 'redator', 'calendario', 'exportador', 'onboarding')),
  nome            TEXT NOT NULL,
  descricao       TEXT NOT NULL,
  ativo           BOOLEAN NOT NULL DEFAULT TRUE,
  arva_agent_id   TEXT,
  config          JSONB DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT mkt_agents_unique_slot UNIQUE (empresa_id, slot)
);

-- 13. Agent Action Logs (append-only)
CREATE TABLE IF NOT EXISTS mkt_agent_action_logs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id      UUID NOT NULL,
  agent_id        UUID,
  slot            TEXT NOT NULL
    CHECK (slot IN ('extrator', 'estrategista', 'redator', 'calendario', 'exportador', 'onboarding')),
  acao            TEXT NOT NULL,
  entidade_tipo   TEXT NOT NULL,
  entidade_id     UUID NOT NULL,
  detalhes        JSONB,
  executado_por   UUID NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_mkt_estrategias_empresa ON mkt_estrategias(empresa_id);
CREATE INDEX IF NOT EXISTS idx_mkt_estrategias_empresa_status ON mkt_estrategias(empresa_id, status);
CREATE INDEX IF NOT EXISTS idx_mkt_estrategias_ativas ON mkt_estrategias(empresa_id) WHERE status = 'ativa';
CREATE INDEX IF NOT EXISTS idx_mkt_diagnosticos_estrategia ON mkt_diagnosticos(estrategia_id);
CREATE INDEX IF NOT EXISTS idx_mkt_versoes_estrategia_versao ON mkt_estrategia_versoes(estrategia_id, versao);
CREATE INDEX IF NOT EXISTS idx_mkt_copy_estrategia ON mkt_copywriting_variants(estrategia_id);
CREATE INDEX IF NOT EXISTS idx_mkt_lead_magnets_estrategia ON mkt_lead_magnets(estrategia_id);
CREATE INDEX IF NOT EXISTS idx_mkt_calendar_estrategia ON mkt_calendar_items(estrategia_id);
CREATE INDEX IF NOT EXISTS idx_mkt_calendar_data ON mkt_calendar_items(estrategia_id, data);
CREATE INDEX IF NOT EXISTS idx_mkt_roadmap_estrategia ON mkt_roadmap_tasks(estrategia_id);
CREATE INDEX IF NOT EXISTS idx_mkt_chat_estrategia ON mkt_chat_messages(estrategia_id);
CREATE INDEX IF NOT EXISTS idx_mkt_exports_estrategia ON mkt_exports(estrategia_id);
CREATE INDEX IF NOT EXISTS idx_mkt_jobs_empresa_status ON mkt_processing_jobs(empresa_id, status);
CREATE INDEX IF NOT EXISTS idx_mkt_jobs_next_attempt ON mkt_processing_jobs(status, next_attempt_at);
CREATE INDEX IF NOT EXISTS idx_mkt_jobs_estrategia ON mkt_processing_jobs(estrategia_id);
CREATE INDEX IF NOT EXISTS idx_mkt_agents_empresa_slot ON mkt_agents(empresa_id, slot);
CREATE INDEX IF NOT EXISTS idx_mkt_agent_logs_empresa ON mkt_agent_action_logs(empresa_id);
CREATE INDEX IF NOT EXISTS idx_mkt_agent_logs_entidade ON mkt_agent_action_logs(entidade_tipo, entidade_id);
-- Migration: Create MKT RLS Policies
-- Date: 2026-05-11
-- Story: 2.5.1

CREATE OR REPLACE FUNCTION mkt_current_empresa_id()
RETURNS UUID AS $$
  SELECT NULLIF(
    COALESCE(
      auth.jwt() -> 'user_metadata' ->> 'empresaId',
      auth.jwt() -> 'app_metadata' ->> 'empresaId',
      auth.jwt() -> 'user_metadata' ->> 'company_id',
      auth.jwt() -> 'app_metadata' ->> 'company_id'
    ),
    ''
  )::UUID;
$$ LANGUAGE SQL STABLE;

CREATE OR REPLACE FUNCTION mkt_current_user_id()
RETURNS UUID AS $$
  SELECT NULLIF(
    COALESCE(
      auth.jwt() ->> 'sub',
      auth.jwt() -> 'user_metadata' ->> 'userId',
      auth.jwt() -> 'app_metadata' ->> 'userId'
    ),
    ''
  )::UUID;
$$ LANGUAGE SQL STABLE;

ALTER TABLE mkt_branding ENABLE ROW LEVEL SECURITY;
ALTER TABLE mkt_estrategias ENABLE ROW LEVEL SECURITY;
ALTER TABLE mkt_diagnosticos ENABLE ROW LEVEL SECURITY;
ALTER TABLE mkt_estrategia_versoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE mkt_copywriting_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE mkt_lead_magnets ENABLE ROW LEVEL SECURITY;
ALTER TABLE mkt_calendar_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE mkt_roadmap_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE mkt_chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE mkt_exports ENABLE ROW LEVEL SECURITY;
ALTER TABLE mkt_processing_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE mkt_agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE mkt_agent_action_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Company isolation for mkt branding" ON mkt_branding
  FOR ALL
  USING (empresa_id = mkt_current_empresa_id())
  WITH CHECK (empresa_id = mkt_current_empresa_id());

CREATE POLICY "Company isolation for mkt estrategias" ON mkt_estrategias
  FOR ALL
  USING (empresa_id = mkt_current_empresa_id())
  WITH CHECK (empresa_id = mkt_current_empresa_id());

CREATE POLICY "Company isolation for mkt diagnosticos" ON mkt_diagnosticos
  FOR ALL
  USING (estrategia_id IN (SELECT id FROM mkt_estrategias WHERE empresa_id = mkt_current_empresa_id()))
  WITH CHECK (estrategia_id IN (SELECT id FROM mkt_estrategias WHERE empresa_id = mkt_current_empresa_id()));

CREATE POLICY "Company isolation for mkt versoes" ON mkt_estrategia_versoes
  FOR ALL
  USING (estrategia_id IN (SELECT id FROM mkt_estrategias WHERE empresa_id = mkt_current_empresa_id()))
  WITH CHECK (estrategia_id IN (SELECT id FROM mkt_estrategias WHERE empresa_id = mkt_current_empresa_id()));

CREATE POLICY "Company isolation for mkt copywriting" ON mkt_copywriting_variants
  FOR ALL
  USING (estrategia_id IN (SELECT id FROM mkt_estrategias WHERE empresa_id = mkt_current_empresa_id()))
  WITH CHECK (estrategia_id IN (SELECT id FROM mkt_estrategias WHERE empresa_id = mkt_current_empresa_id()));

CREATE POLICY "Company isolation for mkt lead magnets" ON mkt_lead_magnets
  FOR ALL
  USING (estrategia_id IN (SELECT id FROM mkt_estrategias WHERE empresa_id = mkt_current_empresa_id()))
  WITH CHECK (estrategia_id IN (SELECT id FROM mkt_estrategias WHERE empresa_id = mkt_current_empresa_id()));

CREATE POLICY "Company isolation for mkt calendar" ON mkt_calendar_items
  FOR ALL
  USING (estrategia_id IN (SELECT id FROM mkt_estrategias WHERE empresa_id = mkt_current_empresa_id()))
  WITH CHECK (estrategia_id IN (SELECT id FROM mkt_estrategias WHERE empresa_id = mkt_current_empresa_id()));

CREATE POLICY "Company isolation for mkt roadmap" ON mkt_roadmap_tasks
  FOR ALL
  USING (estrategia_id IN (SELECT id FROM mkt_estrategias WHERE empresa_id = mkt_current_empresa_id()))
  WITH CHECK (estrategia_id IN (SELECT id FROM mkt_estrategias WHERE empresa_id = mkt_current_empresa_id()));

CREATE POLICY "Company isolation for mkt chat" ON mkt_chat_messages
  FOR ALL
  USING (estrategia_id IN (SELECT id FROM mkt_estrategias WHERE empresa_id = mkt_current_empresa_id()))
  WITH CHECK (estrategia_id IN (SELECT id FROM mkt_estrategias WHERE empresa_id = mkt_current_empresa_id()));

CREATE POLICY "Company isolation for mkt exports" ON mkt_exports
  FOR ALL
  USING (estrategia_id IN (SELECT id FROM mkt_estrategias WHERE empresa_id = mkt_current_empresa_id()))
  WITH CHECK (estrategia_id IN (SELECT id FROM mkt_estrategias WHERE empresa_id = mkt_current_empresa_id()));

CREATE POLICY "Company isolation for mkt jobs" ON mkt_processing_jobs
  FOR ALL
  USING (empresa_id = mkt_current_empresa_id())
  WITH CHECK (empresa_id = mkt_current_empresa_id());

CREATE POLICY "Company isolation for mkt agents" ON mkt_agents
  FOR ALL
  USING (empresa_id = mkt_current_empresa_id())
  WITH CHECK (empresa_id = mkt_current_empresa_id());

CREATE POLICY "Company isolation for mkt agent logs" ON mkt_agent_action_logs
  FOR ALL
  USING (empresa_id = mkt_current_empresa_id())
  WITH CHECK (empresa_id = mkt_current_empresa_id());
-- Migration: Create MKT Triggers
-- Date: 2026-05-11
-- Story: 2.5.1

CREATE OR REPLACE FUNCTION mkt_touch_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_mkt_branding_touch
  BEFORE UPDATE ON mkt_branding
  FOR EACH ROW EXECUTE FUNCTION mkt_touch_updated_at();

CREATE TRIGGER trg_mkt_estrategias_touch
  BEFORE UPDATE ON mkt_estrategias
  FOR EACH ROW EXECUTE FUNCTION mkt_touch_updated_at();

CREATE TRIGGER trg_mkt_agents_touch
  BEFORE UPDATE ON mkt_agents
  FOR EACH ROW EXECUTE FUNCTION mkt_touch_updated_at();

CREATE TRIGGER trg_mkt_jobs_touch
  BEFORE UPDATE ON mkt_processing_jobs
  FOR EACH ROW EXECUTE FUNCTION mkt_touch_updated_at();

CREATE OR REPLACE FUNCTION mkt_log_job_changes()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO mkt_agent_action_logs (empresa_id, slot, acao, entidade_tipo, entidade_id, detalhes, executado_por)
    VALUES (NEW.empresa_id, 'extrator', 'job_created', 'processing_job', NEW.id, to_jsonb(NEW), NEW.empresa_id);
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO mkt_agent_action_logs (empresa_id, slot, acao, entidade_tipo, entidade_id, detalhes, executado_por)
    VALUES (NEW.empresa_id, 'extrator', 'job_status_changed', 'processing_job', NEW.id,
      jsonb_build_object('before', OLD.status, 'after', NEW.status), NEW.empresa_id);
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_mkt_jobs_audit
  AFTER INSERT OR UPDATE ON mkt_processing_jobs
  FOR EACH ROW EXECUTE FUNCTION mkt_log_job_changes();

CREATE OR REPLACE FUNCTION mkt_log_estrategia_changes()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO mkt_agent_action_logs (empresa_id, slot, acao, entidade_tipo, entidade_id, detalhes, executado_por)
    VALUES (NEW.empresa_id, 'estrategista', 'estrategia_created', 'estrategia', NEW.id,
      jsonb_build_object('nome', NEW.nome, 'status', NEW.status), NEW.user_id);
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO mkt_agent_action_logs (empresa_id, slot, acao, entidade_tipo, entidade_id, detalhes, executado_por)
    VALUES (NEW.empresa_id, 'estrategista', 'estrategia_status_changed', 'estrategia', NEW.id,
      jsonb_build_object('before', OLD.status, 'after', NEW.status), NEW.user_id);
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_mkt_estrategias_audit
  AFTER INSERT OR UPDATE ON mkt_estrategias
  FOR EACH ROW EXECUTE FUNCTION mkt_log_estrategia_changes();

CREATE OR REPLACE FUNCTION mkt_protect_agent_action_logs()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'MKT agent action log is append-only and cannot be modified or deleted.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_protect_mkt_agent_logs
  BEFORE UPDATE OR DELETE ON mkt_agent_action_logs
  FOR EACH ROW EXECUTE FUNCTION mkt_protect_agent_action_logs();
-- Migration: Persist MKT route rate limits
-- Date: 2026-05-13
-- Story: 2.5.0
-- Replaces process-local route counters with a database-backed limiter.

CREATE TABLE IF NOT EXISTS mkt_rate_limits (
  key        TEXT PRIMARY KEY,
  count      INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  reset_at   TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mkt_rate_limits_reset_at ON mkt_rate_limits(reset_at);

CREATE OR REPLACE FUNCTION mkt_consume_rate_limit(
  p_key TEXT,
  p_limit INTEGER,
  p_window_ms INTEGER
)
RETURNS TABLE(allowed BOOLEAN, remaining INTEGER, reset_at_ms DOUBLE PRECISION)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_reset TIMESTAMPTZ;
  v_count INTEGER;
BEGIN
  INSERT INTO mkt_rate_limits AS rl (key, count, reset_at, updated_at)
  VALUES (p_key, 1, v_now + ((p_window_ms::TEXT || ' milliseconds')::INTERVAL), v_now)
  ON CONFLICT (key) DO UPDATE
    SET count = CASE
          WHEN rl.reset_at <= v_now THEN 1
          ELSE rl.count + 1
        END,
        reset_at = CASE
          WHEN rl.reset_at <= v_now THEN v_now + ((p_window_ms::TEXT || ' milliseconds')::INTERVAL)
          ELSE rl.reset_at
        END,
        updated_at = v_now
  RETURNING rl.count, rl.reset_at INTO v_count, v_reset;

  allowed := v_count <= p_limit;
  remaining := GREATEST(p_limit - v_count, 0);
  reset_at_ms := EXTRACT(EPOCH FROM v_reset) * 1000;
  RETURN NEXT;
END;
$$;
-- Migration: Create Leads source capture persistence contracts
-- Date: 2026-05-14
-- Story: 3.1.1

CREATE OR REPLACE FUNCTION leads_current_empresa_id()
RETURNS UUID AS $$
  SELECT NULLIF(
    COALESCE(
      auth.jwt() -> 'user_metadata' ->> 'empresaId',
      auth.jwt() -> 'app_metadata' ->> 'empresaId',
      auth.jwt() -> 'user_metadata' ->> 'company_id',
      auth.jwt() -> 'app_metadata' ->> 'company_id'
    ),
    ''
  )::UUID;
$$ LANGUAGE SQL STABLE;

CREATE OR REPLACE FUNCTION leads_current_user_id()
RETURNS UUID AS $$
  SELECT NULLIF(
    COALESCE(
      auth.jwt() ->> 'sub',
      auth.jwt() -> 'user_metadata' ->> 'userId',
      auth.jwt() -> 'app_metadata' ->> 'userId'
    ),
    ''
  )::UUID;
$$ LANGUAGE SQL STABLE;

CREATE TABLE IF NOT EXISTS leads_icps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  nome TEXT NOT NULL,
  descricao TEXT,
  setor TEXT[] NOT NULL DEFAULT '{}',
  porte TEXT[] NOT NULL DEFAULT '{}',
  cargo_alvo TEXT[] NOT NULL DEFAULT '{}',
  regiao TEXT[] NOT NULL DEFAULT '{}',
  score_minimo INTEGER NOT NULL DEFAULT 60 CHECK (score_minimo BETWEEN 1 AND 100),
  keywords TEXT[] NOT NULL DEFAULT '{}',
  exclusoes TEXT[] NOT NULL DEFAULT '{}',
  porte_funcionarios_min INTEGER,
  porte_funcionarios_max INTEGER,
  faturamento_minimo NUMERIC,
  dominio_email_permitido TEXT[] NOT NULL DEFAULT ARRAY['todos'],
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS leads_domains (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  dominio TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'aquecendo'
    CHECK (status IN ('saudavel', 'atencao', 'critico', 'bloqueado', 'aquecendo')),
  warming_phase TEXT NOT NULL DEFAULT 'fase1'
    CHECK (warming_phase IN ('fase1', 'fase2', 'fase3', 'fase4')),
  warming_dia INTEGER NOT NULL DEFAULT 0 CHECK (warming_dia >= 0),
  bounce_rate NUMERIC NOT NULL DEFAULT 0 CHECK (bounce_rate >= 0 AND bounce_rate <= 100),
  envios_hoje INTEGER NOT NULL DEFAULT 0 CHECK (envios_hoje >= 0),
  limite_diario INTEGER NOT NULL DEFAULT 5 CHECK (limite_diario >= 0),
  open_rate NUMERIC NOT NULL DEFAULT 0 CHECK (open_rate >= 0 AND open_rate <= 100),
  spam_complaint_rate NUMERIC NOT NULL DEFAULT 0 CHECK (spam_complaint_rate >= 0 AND spam_complaint_rate <= 100),
  blacklist BOOLEAN NOT NULL DEFAULT FALSE,
  spf_ok BOOLEAN NOT NULL DEFAULT FALSE,
  dkim_ok BOOLEAN NOT NULL DEFAULT FALSE,
  dmarc_ok BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT leads_domains_unique_empresa_domain UNIQUE (empresa_id, dominio)
);

CREATE TABLE IF NOT EXISTS leads_leads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  user_id UUID,
  icp_id UUID REFERENCES leads_icps(id) ON DELETE SET NULL,
  empresa_nome TEXT NOT NULL,
  empresa_cnpj TEXT,
  contato_nome TEXT,
  contato_email TEXT,
  contato_cargo TEXT,
  contato_linkedin TEXT,
  contato_telefone TEXT,
  setor TEXT,
  porte TEXT,
  regiao TEXT,
  cidade TEXT,
  estado TEXT,
  funcionarios INTEGER,
  faturamento NUMERIC,
  fonte TEXT NOT NULL DEFAULT 'manual'
    CHECK (fonte IN ('linkedin', 'cnpj_biz', 'google_maps', 'site', 'manual')),
  fonte_url TEXT,
  etapa TEXT NOT NULL DEFAULT 'captado',
  score INTEGER NOT NULL DEFAULT 0 CHECK (score BETWEEN 0 AND 100),
  email_valido TEXT NOT NULL DEFAULT 'nao_verificado'
    CHECK (email_valido IN ('safe', 'catch_all', 'invalido', 'disposable', 'nao_verificado')),
  motivo_descarte TEXT,
  presenca_digital TEXT CHECK (presenca_digital IS NULL OR presenca_digital IN ('forte', 'media', 'fraca', 'nenhuma')),
  site_url TEXT,
  site_tecnologias TEXT[] NOT NULL DEFAULT '{}',
  site_pagespeed INTEGER CHECK (site_pagespeed IS NULL OR site_pagespeed BETWEEN 0 AND 100),
  site_https BOOLEAN,
  site_blog_ativo BOOLEAN,
  headline TEXT,
  ultima_atividade DATE,
  conexoes_comum INTEGER,
  notas TEXT,
  hash_deduplicacao TEXT,
  fontes_origem TEXT[] NOT NULL DEFAULT '{}',
  score_detalhado JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS leads_source_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  fonte TEXT NOT NULL CHECK (fonte IN ('linkedin', 'cnpj_biz', 'google_maps', 'site')),
  query JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'done', 'failed')),
  total_records INTEGER NOT NULL DEFAULT 0 CHECK (total_records >= 0),
  leads_created INTEGER NOT NULL DEFAULT 0 CHECK (leads_created >= 0),
  duplicates INTEGER NOT NULL DEFAULT 0 CHECK (duplicates >= 0),
  failed_records INTEGER NOT NULL DEFAULT 0 CHECK (failed_records >= 0),
  error TEXT,
  created_by UUID,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS leads_source_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  source_run_id UUID NOT NULL REFERENCES leads_source_runs(id) ON DELETE CASCADE,
  fonte TEXT NOT NULL CHECK (fonte IN ('linkedin', 'cnpj_biz', 'google_maps', 'site')),
  source_key TEXT NOT NULL,
  raw_payload JSONB NOT NULL,
  normalized_lead_id UUID REFERENCES leads_leads(id) ON DELETE SET NULL,
  duplicate_status TEXT NOT NULL DEFAULT 'new' CHECK (duplicate_status IN ('new', 'duplicate')),
  duplicate_of_lead_id UUID REFERENCES leads_leads(id) ON DELETE SET NULL,
  error TEXT,
  captured_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT leads_source_records_unique_run_key UNIQUE (source_run_id, source_key)
);

CREATE TABLE IF NOT EXISTS leads_email_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  icp_id UUID REFERENCES leads_icps(id) ON DELETE SET NULL,
  nome TEXT NOT NULL,
  toque INTEGER NOT NULL CHECK (toque BETWEEN 1 AND 4),
  subject_template TEXT NOT NULL,
  body_template TEXT NOT NULL,
  variaveis TEXT[] NOT NULL DEFAULT '{}',
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS leads_email_cadencias (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  lead_id UUID NOT NULL REFERENCES leads_leads(id) ON DELETE CASCADE,
  dominio_id UUID REFERENCES leads_domains(id) ON DELETE SET NULL,
  toque INTEGER NOT NULL CHECK (toque BETWEEN 1 AND 4),
  status TEXT NOT NULL DEFAULT 'enviado'
    CHECK (status IN ('enviado', 'bounce', 'aberto', 'clicou', 'respondido')),
  subject TEXT,
  body TEXT,
  agente TEXT,
  enviado_em TIMESTAMPTZ,
  aberto_em TIMESTAMPTZ,
  respondido_em TIMESTAMPTZ,
  resposta_tipo TEXT CHECK (resposta_tipo IS NULL OR resposta_tipo IN ('positiva', 'neutra', 'negativa', 'stop')),
  resposta_conteudo TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_leads_leads_empresa ON leads_leads(empresa_id);
CREATE INDEX IF NOT EXISTS idx_leads_leads_empresa_hash ON leads_leads(empresa_id, hash_deduplicacao);
CREATE INDEX IF NOT EXISTS idx_leads_source_runs_empresa_status ON leads_source_runs(empresa_id, status);
CREATE INDEX IF NOT EXISTS idx_leads_source_records_run ON leads_source_records(source_run_id);
CREATE INDEX IF NOT EXISTS idx_leads_source_records_empresa_key ON leads_source_records(empresa_id, source_key);
CREATE INDEX IF NOT EXISTS idx_leads_cadencias_empresa_lead ON leads_email_cadencias(empresa_id, lead_id);

ALTER TABLE leads_icps ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads_domains ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads_source_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads_source_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads_email_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE leads_email_cadencias ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Company isolation for leads icps" ON leads_icps
  FOR ALL USING (empresa_id = leads_current_empresa_id())
  WITH CHECK (empresa_id = leads_current_empresa_id());

CREATE POLICY "Company isolation for leads domains" ON leads_domains
  FOR ALL USING (empresa_id = leads_current_empresa_id())
  WITH CHECK (empresa_id = leads_current_empresa_id());

CREATE POLICY "Company isolation for leads leads" ON leads_leads
  FOR ALL USING (empresa_id = leads_current_empresa_id())
  WITH CHECK (empresa_id = leads_current_empresa_id());

CREATE POLICY "Company isolation for leads source runs" ON leads_source_runs
  FOR ALL USING (empresa_id = leads_current_empresa_id())
  WITH CHECK (empresa_id = leads_current_empresa_id());

CREATE POLICY "Company isolation for leads source records" ON leads_source_records
  FOR ALL USING (empresa_id = leads_current_empresa_id())
  WITH CHECK (empresa_id = leads_current_empresa_id());

CREATE POLICY "Company isolation for leads templates" ON leads_email_templates
  FOR ALL USING (empresa_id = leads_current_empresa_id())
  WITH CHECK (empresa_id = leads_current_empresa_id());

CREATE POLICY "Company isolation for leads cadencias" ON leads_email_cadencias
  FOR ALL USING (empresa_id = leads_current_empresa_id())
  WITH CHECK (empresa_id = leads_current_empresa_id());
-- Migration: Persist MKT chat context cache
-- Date: 2026-05-14
-- Story: 2.5.8
-- Provides the PRD 30-minute context cache without relying on process memory.

CREATE TABLE IF NOT EXISTS mkt_chat_context_cache (
  estrategia_id UUID NOT NULL REFERENCES mkt_estrategias(id) ON DELETE CASCADE,
  empresa_id    UUID NOT NULL,
  payload       JSONB NOT NULL,
  expires_at    TIMESTAMPTZ NOT NULL,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (estrategia_id, empresa_id)
);

CREATE INDEX IF NOT EXISTS idx_mkt_chat_context_cache_expires_at
  ON mkt_chat_context_cache(expires_at);

-- Migration: Persist MKT operational notifications
-- Date: 2026-05-14
-- Story: 2.5.10 / operational architecture closure
-- Replaces process-local notification arrays with company-scoped persisted state.

CREATE TABLE IF NOT EXISTS mkt_notifications (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id     UUID NOT NULL,
  user_id        UUID,
  tipo           TEXT NOT NULL
    CHECK (tipo IN ('strategy_ready', 'export_ready', 'critical_failure', 'upload_completed', 'diagnostico_ready')),
  titulo         TEXT NOT NULL,
  mensagem       TEXT NOT NULL,
  entidade_id    UUID,
  entidade_tipo  TEXT,
  lida           BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mkt_notifications_empresa_created
  ON mkt_notifications(empresa_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mkt_notifications_empresa_unread
  ON mkt_notifications(empresa_id, lida, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mkt_notifications_user
  ON mkt_notifications(user_id, created_at DESC)
  WHERE user_id IS NOT NULL;

ALTER TABLE mkt_notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Company isolation for mkt notifications" ON mkt_notifications
  FOR ALL
  USING (empresa_id = mkt_current_empresa_id())
  WITH CHECK (empresa_id = mkt_current_empresa_id());
-- RBAC Tables Migration
-- Creates: users, user_roles, roles, permissions, role_permissions

-- Companies table
CREATE TABLE IF NOT EXISTS empresas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  logo_url TEXT,
  plano TEXT DEFAULT 'free',
  ativo BOOLEAN DEFAULT true,
  criado_em TIMESTAMPTZ DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ DEFAULT NOW()
);

-- Users table (extends auth.users)
CREATE TABLE IF NOT EXISTS portal_users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  empresa_id UUID REFERENCES empresas(id) ON DELETE SET NULL,
  nome TEXT NOT NULL,
  avatar_url TEXT,
  cargo TEXT,
  telefone TEXT,
  ativo BOOLEAN DEFAULT true,
  ultimo_login TIMESTAMPTZ,
  criado_em TIMESTAMPTZ DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ DEFAULT NOW()
);

-- Roles table
CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL UNIQUE,
  descricao TEXT,
  nivel INTEGER DEFAULT 0,
  is_default BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- User-Role junction (user can have multiple roles)
CREATE TABLE IF NOT EXISTS user_roles (
  user_id UUID REFERENCES portal_users(id) ON DELETE CASCADE,
  role_id UUID REFERENCES roles(id) ON DELETE CASCADE,
  empresa_id UUID REFERENCES empresas(id) ON DELETE CASCADE,
  granted_by UUID REFERENCES portal_users(id),
  granted_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (user_id, role_id, empresa_id)
);

-- Permissions table
CREATE TABLE IF NOT EXISTS permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  modulo TEXT NOT NULL,
  acao TEXT NOT NULL,
  descricao TEXT,
  UNIQUE(modulo, acao)
);

-- Role-Permission junction
CREATE TABLE IF NOT EXISTS role_permissions (
  role_id UUID REFERENCES roles(id) ON DELETE CASCADE,
  permission_id UUID REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

-- Insert default roles
INSERT INTO roles (nome, descricao, nivel, is_default) VALUES
  ('owner', 'Proprietário da empresa - acesso total', 100, false),
  ('admin', 'Administrador - gestão completa', 90, false),
  ('gestor', 'Gestor - supervisão de equipes', 70, false),
  ('operador', 'Operador - uso day-to-day', 50, true),
  ('viewer', 'Visualizador - apenas leitura', 10, false)
ON CONFLICT (nome) DO NOTHING;

-- Insert default permissions
INSERT INTO permissions (modulo, acao, descricao) VALUES
  -- MKT
  ('mkt', 'read', 'Visualizar estratégias'),
  ('mkt', 'create', 'Criar estratégias'),
  ('mkt', 'edit', 'Editar estratégias'),
  ('mkt', 'delete', 'Excluir estratégias'),
  ('mkt', 'export', 'Exportar estratégias'),
  -- Leads
  ('leads', 'read', 'Visualizar leads'),
  ('leads', 'create', 'Criar leads'),
  ('leads', 'edit', 'Editar leads'),
  ('leads', 'delete', 'Excluir leads'),
  ('leads', 'qualificar', 'Qualificar leads'),
  -- Click
  ('click', 'read', 'Visualizar deals'),
  ('click', 'create', 'Criar deals'),
  ('click', 'edit', 'Editar deals'),
  ('click', 'delete', 'Excluir deals'),
  ('click', 'move_stage', 'Mover pipeline'),
  -- Sales
  ('sales', 'read', 'Visualizar parceiros'),
  ('sales', 'create', 'Criar parceiros'),
  ('sales', 'edit', 'Editar parceiros'),
  ('sales', 'delete', 'Excluir parceiros'),
  ('sales', 'approve', 'Aprovar receitas'),
  -- Finance
  ('finance', 'read', 'Visualizar finanças'),
  ('finance', 'create', 'Criar lançamentos'),
  ('finance', 'edit', 'Editar lançamentos'),
  ('finance', 'delete', 'Excluir lançamentos'),
  ('finance', 'approve', 'Aprovar pagamentos'),
  ('finance', 'conciliar', 'Conciliar extratos'),
  -- Redacao
  ('redacao', 'read', 'Visualizar artigos'),
  ('redacao', 'create', 'Criar artigos'),
  ('redacao', 'edit', 'Editar artigos'),
  ('redacao', 'publish', 'Publicar artigos'),
  ('redacao', 'delete', 'Excluir artigos'),
  -- Design
  ('design', 'read', 'Visualizar jobs'),
  ('design', 'create', 'Criar jobs'),
  ('design', 'edit', 'Editar jobs'),
  ('design', 'approve', 'Aprovar deliveries'),
  ('design', 'delete', 'Excluir jobs'),
  -- Social
  ('social', 'read', 'Visualizar posts'),
  ('social', 'create', 'Criar posts'),
  ('social', 'edit', 'Editar posts'),
  ('social', 'publish', 'Publicar posts'),
  ('social', 'delete', 'Excluir posts'),
  -- Admin
  ('admin', 'users', 'Gerenciar usuários'),
  ('admin', 'roles', 'Gerenciar roles'),
  ('admin', 'settings', 'Configurações do sistema')
ON CONFLICT (modulo, acao) DO NOTHING;

-- Grant all permissions to owner role
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p WHERE r.nome = 'owner'
ON CONFLICT DO NOTHING;

-- Grant basic permissions to operador role
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r, permissions p 
WHERE r.nome = 'operador' AND p.acao IN ('read', 'create', 'edit')
ON CONFLICT DO NOTHING;

-- RLS Policies
ALTER TABLE portal_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE empresas ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_permissions ENABLE ROW LEVEL SECURITY;

-- Users: user can read own profile, admins can read all
CREATE POLICY "Users can read own profile" ON portal_users
  FOR SELECT USING (auth.uid() = id);

CREATE POLICY "Admins can manage users" ON portal_users
  FOR ALL USING (
    EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON ur.role_id = r.id WHERE ur.user_id = auth.uid() AND r.nome IN ('owner', 'admin'))
  );

-- Indexes
CREATE INDEX idx_portal_users_empresa ON portal_users(empresa_id);
CREATE INDEX idx_user_roles_user ON user_roles(user_id);
CREATE INDEX idx_user_roles_empresa ON user_roles(empresa_id);
CREATE INDEX idx_role_permissions_role ON role_permissions(role_id);
-- Fix empresas RLS policies
-- Enable public registration for demo purposes, should be restricted in production

-- Drop existing policies if any
DROP POLICY IF EXISTS "Public can read empresas" ON empresas;
DROP POLICY IF EXISTS "Public can insert empresas" ON empresas;
DROP POLICY IF EXISTS "Public can update empresas" ON empresas;
DROP POLICY IF EXISTS "Public can delete empresas" ON empresas;
DROP POLICY IF EXISTS "Authenticated can insert empresas" ON empresas;
DROP POLICY IF EXISTS "Authenticated can update empresas" ON empresas;
DROP POLICY IF EXISTS "Authenticated can delete empresas" ON empresas;

-- Allow anyone to read empresas (for demo)
CREATE POLICY "Public can read empresas" ON empresas
  FOR SELECT USING (true);

-- Allow authenticated users to insert empresas (for demo)
CREATE POLICY "Authenticated can insert empresas" ON empresas
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- Allow authenticated users to update empresas (for demo)
CREATE POLICY "Authenticated can update empresas" ON empresas
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Allow authenticated users to delete empresas (for demo)
CREATE POLICY "Authenticated can delete empresas" ON empresas
  FOR DELETE USING (auth.uid() IS NOT NULL);
-- Create empresas table if it doesn't exist
CREATE TABLE IF NOT EXISTS empresas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  logo_url TEXT,
  plano TEXT DEFAULT 'free',
  ativo BOOLEAN DEFAULT true,
  criado_em TIMESTAMPTZ DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE empresas ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if any
DROP POLICY IF EXISTS "Public can read empresas" ON empresas;
DROP POLICY IF EXISTS "Public can insert empresas" ON empresas;
DROP POLICY IF EXISTS "Public can update empresas" ON empresas;
DROP POLICY IF EXISTS "Public can delete empresas" ON empresas;
DROP POLICY IF EXISTS "Authenticated can insert empresas" ON empresas;
DROP POLICY IF EXISTS "Authenticated can update empresas" ON empresas;
DROP POLICY IF EXISTS "Authenticated can delete empresas" ON empresas;

-- Allow anyone to read empresas (for demo)
CREATE POLICY "Public can read empresas" ON empresas
  FOR SELECT USING (true);

-- Allow authenticated users to insert empresas (for demo)
CREATE POLICY "Authenticated can insert empresas" ON empresas
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

-- Allow authenticated users to update empresas (for demo)
CREATE POLICY "Authenticated can update empresas" ON empresas
  FOR UPDATE USING (auth.uid() IS NOT NULL);

-- Allow authenticated users to delete empresas (for demo)
CREATE POLICY "Authenticated can delete empresas" ON empresas
  FOR DELETE USING (auth.uid() IS NOT NULL);

-- Create index on slug for better performance
CREATE INDEX IF NOT EXISTS idx_empresas_slug ON empresas(slug);
-- Migration 001: Tabelas do FBR-Click (CRM)
CREATE TABLE deals (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL REFERENCES auth.users(id),
  empresa_id   UUID NOT NULL REFERENCES empresas(id),
  titulo       TEXT NOT NULL,
  empresa_nome TEXT NOT NULL,
  contato_nome TEXT,
  contato_email TEXT,
  estagio      TEXT NOT NULL DEFAULT 'contato_inicial'
                CHECK (estagio IN ('contato_inicial','descoberta','proposta','negociacao','fechamento')),
  score        INTEGER DEFAULT 0 CHECK (score >= 0 AND score <= 100),
  source       TEXT DEFAULT 'manual' CHECK (source IN ('fbr_leads','manual')),
  lead_id      UUID,
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  updated_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE deal_events (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id    UUID NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('human','agent')),
  actor_id   TEXT NOT NULL,
  tipo       TEXT NOT NULL,
  descricao  TEXT NOT NULL,
  metadata   JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE tasks (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id      UUID REFERENCES deals(id) ON DELETE SET NULL,
  assignee_id  UUID REFERENCES auth.users(id),
  titulo       TEXT NOT NULL,
  descricao    TEXT,
  prioridade   TEXT DEFAULT 'media' CHECK (prioridade IN ('baixa','media','alta','urgente')),
  status       TEXT DEFAULT 'pendente' CHECK (status IN ('pendente','em_andamento','concluida','cancelada')),
  prazo        TIMESTAMPTZ,
  created_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE messages (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id    UUID REFERENCES deals(id) ON DELETE CASCADE,
  sender_id  UUID NOT NULL REFERENCES auth.users(id),
  conteudo   TEXT NOT NULL,
  mencoes    UUID[] DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- RLS Policies
ALTER TABLE deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE deal_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages ENABLE ROW LEVEL SECURITY;

-- Deals: usuário vê seus próprios deals (simplificado temporariamente para empresa)
CREATE POLICY "deals_select_own" ON deals
  FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "deals_insert_own" ON deals
  FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "deals_update_own" ON deals
  FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "deals_delete_own" ON deals
  FOR DELETE USING (user_id = auth.uid());

-- Deal Events: herda acesso do deal pai
CREATE POLICY "deal_events_select" ON deal_events
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM deals WHERE deals.id = deal_events.deal_id AND deals.user_id = auth.uid())
  );
CREATE POLICY "deal_events_insert" ON deal_events
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM deals WHERE deals.id = deal_events.deal_id AND deals.user_id = auth.uid())
  );

-- Tasks: vê tarefas onde é assignee OU deal é seu
CREATE POLICY "tasks_select" ON tasks
  FOR SELECT USING (
    assignee_id = auth.uid() OR
    EXISTS (SELECT 1 FROM deals WHERE deals.id = tasks.deal_id AND deals.user_id = auth.uid())
  );
CREATE POLICY "tasks_insert" ON tasks
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM deals WHERE deals.id = tasks.deal_id AND deals.user_id = auth.uid()) OR deal_id IS NULL
  );
CREATE POLICY "tasks_update" ON tasks
  FOR UPDATE USING (
    assignee_id = auth.uid() OR
    EXISTS (SELECT 1 FROM deals WHERE deals.id = tasks.deal_id AND deals.user_id = auth.uid())
  );

-- Messages: herda acesso do deal pai
CREATE POLICY "messages_select" ON messages
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM deals WHERE deals.id = messages.deal_id AND deals.user_id = auth.uid())
  );
CREATE POLICY "messages_insert" ON messages
  FOR INSERT WITH CHECK (
    sender_id = auth.uid() AND
    EXISTS (SELECT 1 FROM deals WHERE deals.id = messages.deal_id AND deals.user_id = auth.uid())
  );

-- Índices
CREATE INDEX idx_deals_estagio ON deals(estagio);
CREATE INDEX idx_deals_user_id ON deals(user_id);
CREATE INDEX idx_deals_empresa_id ON deals(empresa_id);
CREATE INDEX idx_deals_score ON deals(score DESC);
CREATE INDEX idx_deals_created_at ON deals(created_at DESC);
CREATE INDEX idx_deals_updated_at ON deals(updated_at DESC);
CREATE INDEX idx_deals_lead_id ON deals(lead_id) WHERE lead_id IS NOT NULL;
CREATE INDEX idx_deal_events_deal_id ON deal_events(deal_id);
CREATE INDEX idx_deal_events_created_at ON deal_events(created_at DESC);
CREATE INDEX idx_deal_events_tipo ON deal_events(tipo);
CREATE INDEX idx_tasks_deal_id ON tasks(deal_id);
CREATE INDEX idx_tasks_assignee_id ON tasks(assignee_id);
CREATE INDEX idx_tasks_status ON tasks(status);
CREATE INDEX idx_tasks_prazo ON tasks(prazo) WHERE prazo IS NOT NULL;
CREATE INDEX idx_messages_deal_id ON messages(deal_id);
CREATE INDEX idx_messages_created_at ON messages(created_at DESC);

-- Triggers
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_deals_updated_at
  BEFORE UPDATE ON deals
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE OR REPLACE FUNCTION prevent_deal_events_modification()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'deal_events é append-only — UPDATE e DELETE não são permitidos';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_deal_events_prevent_update
  BEFORE UPDATE ON deal_events
  FOR EACH ROW EXECUTE FUNCTION prevent_deal_events_modification();

CREATE TRIGGER trg_deal_events_prevent_delete
  BEFORE DELETE ON deal_events
  FOR EACH ROW EXECUTE FUNCTION prevent_deal_events_modification();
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
-- Migration: 20260519000003_fix_array_types.sql
-- Descrição: Ajusta os tipos de colunas de Array nas tabelas messages e redacao_artigos para garantir compatibilidade total com o PostgreSQL

-- Garantir tipo uuid[] para mencoes no FBR-Click
ALTER TABLE IF EXISTS public.messages 
  ALTER COLUMN mencoes SET DATA TYPE uuid[] USING mencoes::uuid[];

-- Garantir tipo text[] para seo_keywords no FBR-Redação
ALTER TABLE IF EXISTS public.redacao_artigos 
  ALTER COLUMN seo_keywords SET DATA TYPE text[] USING seo_keywords::text[];
-- Migration: Create FBR-Sales Tables
-- Date: 2026-05-19
-- Description: Tabelas reais para suportar o módulo FBR-Sales (Módulo 6 - Comercial/Faturamento)

-- 1. Tabela: sales_partners
CREATE TABLE IF NOT EXISTS public.sales_partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  nome text NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('ad_network', 'agencia', 'anunciante', 'produtor_conteudo', 'patrocinio_direto')),
  ad_network text CHECK (ad_network IN ('google_adsense', 'google_gam', 'taboola', 'outbrain', 'mgid', 'ezoic', 'mediavine', 'youtube_partner')),
  estagio text NOT NULL DEFAULT 'prospect' CHECK (estagio IN ('prospect', 'negociacao', 'contract', 'onboarding', 'active', 'paused', 'encerrado')),
  contato_nome text,
  contato_email text,
  contato_telefone text,
  site text,
  cnpj text,
  cpf text,
  cidade text,
  estado text,
  pais text NOT NULL DEFAULT 'Brasil',
  valor_estimado numeric,
  sla_pagamento integer NOT NULL DEFAULT 30,
  data_contrato timestamptz,
  data_vencimento_contrato timestamptz,
  valor_contrato numeric,
  observacoes text,
  owner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Tabela: sales_partner_events (timeline de eventos)
CREATE TABLE IF NOT EXISTS public.sales_partner_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.sales_partners(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('transicao_estagio', 'documento_anexado', 'proposta_enviada', 'proposta_aceita', 'proposta_rejeitada', 'contrato_assinado', 'pagamento_recebido', 'onboarding_iniciado', 'onboarding_concluido', 'sla_violado', 'anomalia_detectada', 'pausa_iniciada', 'pausa_encerrada', 'parceiro_encerrado', 'nota_adicionada')),
  de text CHECK (de IN ('prospect', 'negociacao', 'contract', 'onboarding', 'active', 'paused', 'encerrado')),
  para text CHECK (para IN ('prospect', 'negociacao', 'contract', 'onboarding', 'active', 'paused', 'encerrado')),
  actor_type text NOT NULL DEFAULT 'humano' CHECK (actor_type IN ('humano', 'agente', 'sistema')),
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_nome text,
  descricao text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Tabela: sales_espacos
CREATE TABLE IF NOT EXISTS public.sales_espacos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  produto_id text,
  produto_nome text,
  nome text NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('banner', 'video', 'native', 'audio', 'newsletter', 'podcast', 'sponsored_content')),
  posicao text,
  dimensao_largura integer,
  dimensao_altura integer,
  cpm_base numeric NOT NULL DEFAULT 0,
  ocupacao integer NOT NULL DEFAULT 0 CHECK (ocupacao >= 0 AND ocupacao <= 100),
  demanda text NOT NULL DEFAULT 'normal' CHECK (demanda IN ('baixa', 'normal', 'alta')),
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 4. Tabela: sales_rate_cards
CREATE TABLE IF NOT EXISTS public.sales_rate_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  espaco_id uuid NOT NULL REFERENCES public.sales_espacos(id) ON DELETE CASCADE,
  nome text NOT NULL,
  cpm numeric NOT NULL,
  modelo text NOT NULL CHECK (modelo IN ('cpm', 'cpc', 'rpm', 'fixed')),
  validade_inicio timestamptz,
  validade_fim timestamptz,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Tabela: sales_receitas
CREATE TABLE IF NOT EXISTS public.sales_receitas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  parceiro_id uuid NOT NULL REFERENCES public.sales_partners(id) ON DELETE CASCADE,
  periodo_ref text NOT NULL,
  valor_esperado numeric NOT NULL,
  valor_recebido numeric,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'reconciliado', 'anomalia')),
  data_esperada timestamptz,
  data_recebimento timestamptz,
  divergencia_percentual numeric,
  observacoes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 6. Tabela: sales_anomalies
CREATE TABLE IF NOT EXISTS public.sales_anomalies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  receita_id uuid REFERENCES public.sales_receitas(id) ON DELETE SET NULL,
  parceiro_id uuid NOT NULL REFERENCES public.sales_partners(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('valor_divergente', 'atraso_pagamento', 'padrao_incomum', 'duplicata', 'ausencia_dados', 'sazonalidade')),
  descricao text NOT NULL,
  severidade text NOT NULL CHECK (severidade IN ('critica', 'alta', 'media', 'baixa')),
  score integer NOT NULL CHECK (score >= 0),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pendente_revisao' CHECK (status IN ('pendente_revisao', 'aprovada', 'rejeitada')),
  revisao_observacao text,
  revisado_por uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  revisado_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 7. Tabela: sales_media_kits
CREATE TABLE IF NOT EXISTS public.sales_media_kits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  produto_id text NOT NULL,
  produto_nome text,
  periodo_inicio text NOT NULL,
  periodo_fim text NOT NULL,
  status text NOT NULL DEFAULT 'gerando' CHECK (status IN ('gerando', 'concluido', 'erro')),
  download_url text,
  share_url text,
  share_expira_em timestamptz,
  erro text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_sales_partners_company ON public.sales_partners(company_id);
CREATE INDEX IF NOT EXISTS idx_sales_partners_estagio ON public.sales_partners(estagio);
CREATE INDEX IF NOT EXISTS idx_sales_partner_events_partner ON public.sales_partner_events(partner_id);
CREATE INDEX IF NOT EXISTS idx_sales_espacos_company ON public.sales_espacos(company_id);
CREATE INDEX IF NOT EXISTS idx_sales_rate_cards_espaco ON public.sales_rate_cards(espaco_id);
CREATE INDEX IF NOT EXISTS idx_sales_receitas_company ON public.sales_receitas(company_id);
CREATE INDEX IF NOT EXISTS idx_sales_receitas_parceiro ON public.sales_receitas(parceiro_id);
CREATE INDEX IF NOT EXISTS idx_sales_receitas_periodo ON public.sales_receitas(periodo_ref);
CREATE INDEX IF NOT EXISTS idx_sales_anomalies_company ON public.sales_anomalies(company_id);
CREATE INDEX IF NOT EXISTS idx_sales_anomalies_receita ON public.sales_anomalies(receita_id) WHERE receita_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sales_media_kits_company ON public.sales_media_kits(company_id);

-- Row Level Security (RLS)
ALTER TABLE public.sales_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_partner_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_espacos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_rate_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_receitas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_anomalies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_media_kits ENABLE ROW LEVEL SECURITY;

-- Políticas Simples de Bypass
CREATE POLICY "sales_partners_allow_all" ON public.sales_partners FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "sales_partner_events_allow_all" ON public.sales_partner_events FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "sales_espacos_allow_all" ON public.sales_espacos FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "sales_rate_cards_allow_all" ON public.sales_rate_cards FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "sales_receitas_allow_all" ON public.sales_receitas FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "sales_anomalies_allow_all" ON public.sales_anomalies FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "sales_media_kits_allow_all" ON public.sales_media_kits FOR ALL USING (true) WITH CHECK (true);

-- Triggers de updated_at
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_sales_partners_updated_at BEFORE UPDATE ON public.sales_partners FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_sales_espacos_updated_at BEFORE UPDATE ON public.sales_espacos FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_sales_rate_cards_updated_at BEFORE UPDATE ON public.sales_rate_cards FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_sales_receitas_updated_at BEFORE UPDATE ON public.sales_receitas FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_sales_media_kits_updated_at BEFORE UPDATE ON public.sales_media_kits FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Trigger Append-Only para sales_partner_events
CREATE OR REPLACE FUNCTION prevent_sales_partner_events_modification()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'sales_partner_events é append-only — UPDATE e DELETE não são permitidos';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_sales_partner_events_prevent_update
  BEFORE UPDATE ON public.sales_partner_events
  FOR EACH ROW EXECUTE FUNCTION prevent_sales_partner_events_modification();

CREATE TRIGGER trg_sales_partner_events_prevent_delete
  BEFORE DELETE ON public.sales_partner_events
  FOR EACH ROW EXECUTE FUNCTION prevent_sales_partner_events_modification();
-- Migration: Allow Bypassing Append-Only Triggers In Tests
-- Date: 2026-05-19

CREATE OR REPLACE FUNCTION prevent_deal_events_modification()
RETURNS TRIGGER AS $$
BEGIN
  IF current_setting('app.is_test', true) = 'true' THEN
    IF TG_OP = 'UPDATE' THEN
      RETURN NEW;
    ELSE
      RETURN OLD;
    END IF;
  END IF;
  RAISE EXCEPTION 'deal_events é append-only — UPDATE e DELETE não são permitidos';
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION prevent_sales_partner_events_modification()
RETURNS TRIGGER AS $$
BEGIN
  IF current_setting('app.is_test', true) = 'true' THEN
    IF TG_OP = 'UPDATE' THEN
      RETURN NEW;
    ELSE
      RETURN OLD;
    END IF;
  END IF;
  RAISE EXCEPTION 'sales_partner_events é append-only — UPDATE e DELETE não são permitidos';
END;
$$ LANGUAGE plpgsql;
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
-- Allow report output generation to use the persisted MKT job queue.

ALTER TABLE mkt_processing_jobs
  DROP CONSTRAINT IF EXISTS mkt_processing_jobs_categoria_check;

ALTER TABLE mkt_processing_jobs
  ADD CONSTRAINT mkt_processing_jobs_categoria_check
  CHECK (categoria IN (
    'upload',
    'extracao',
    'geracao_estrategia',
    'copy',
    'calendario',
    'export',
    'fbr_click_delivery',
    'report_outputs'
  ));
CREATE TABLE IF NOT EXISTS click_agents (
  id TEXT NOT NULL,
  empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  slot TEXT NOT NULL CHECK (slot IN ('sdr', 'qualificador', 'proposta', 'negociador', 'closer', 'sucesso')),
  arva_agent_id TEXT,
  nome TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'offline' CHECK (status IN ('online', 'offline', 'error')),
  paused BOOLEAN NOT NULL DEFAULT false,
  heartbeat_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  UNIQUE (empresa_id, slot)
);

CREATE INDEX IF NOT EXISTS idx_click_agents_empresa_slot ON click_agents(empresa_id, slot);
CREATE INDEX IF NOT EXISTS idx_click_agents_status ON click_agents(empresa_id, status, paused);

ALTER TABLE click_agents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "click_agents_company_select" ON click_agents
  FOR SELECT USING (empresa_id::text = current_setting('request.jwt.claims', true)::jsonb->>'empresa_id');

CREATE POLICY "click_agents_company_insert" ON click_agents
  FOR INSERT WITH CHECK (empresa_id::text = current_setting('request.jwt.claims', true)::jsonb->>'empresa_id');

CREATE POLICY "click_agents_company_update" ON click_agents
  FOR UPDATE USING (empresa_id::text = current_setting('request.jwt.claims', true)::jsonb->>'empresa_id')
  WITH CHECK (empresa_id::text = current_setting('request.jwt.claims', true)::jsonb->>'empresa_id');
ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS disposition_status TEXT CHECK (disposition_status IN ('archived', 'discarded')),
  ADD COLUMN IF NOT EXISTS disposition_reason TEXT,
  ADD COLUMN IF NOT EXISTS disposed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS disposed_by UUID REFERENCES auth.users(id);

ALTER TABLE deals
  ADD CONSTRAINT deals_disposition_reason_required
  CHECK (
    disposition_status IS NULL
    OR (disposition_reason IS NOT NULL AND length(trim(disposition_reason)) > 0)
  ) NOT VALID;

CREATE TABLE IF NOT EXISTS deal_documents (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id      UUID NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  nome         TEXT NOT NULL,
  tipo_mime    TEXT NOT NULL CHECK (tipo_mime IN (
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/png',
    'image/jpeg'
  )),
  tamanho      INTEGER NOT NULL CHECK (tamanho > 0 AND tamanho <= 10485760),
  storage_path TEXT NOT NULL,
  uploaded_by  UUID REFERENCES auth.users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (deal_id, storage_path)
);

ALTER TABLE deal_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "deal_documents_select" ON deal_documents
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM deals WHERE deals.id = deal_documents.deal_id AND deals.user_id = auth.uid())
  );

CREATE POLICY "deal_documents_insert" ON deal_documents
  FOR INSERT WITH CHECK (
    uploaded_by = auth.uid()
    AND EXISTS (SELECT 1 FROM deals WHERE deals.id = deal_documents.deal_id AND deals.user_id = auth.uid())
  );

CREATE POLICY "deal_documents_delete" ON deal_documents
  FOR DELETE USING (
    EXISTS (SELECT 1 FROM deals WHERE deals.id = deal_documents.deal_id AND deals.user_id = auth.uid())
  );

CREATE INDEX IF NOT EXISTS idx_deal_documents_deal_id ON deal_documents(deal_id);
CREATE INDEX IF NOT EXISTS idx_deal_documents_created_at ON deal_documents(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deals_disposition_status ON deals(disposition_status) WHERE disposition_status IS NOT NULL;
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
-- FBR-Click task lifecycle and KPI derivation hardening.
-- Keeps existing rows compatible while making deal value/priority observable for KPI cards.

ALTER TABLE deals
  ADD COLUMN IF NOT EXISTS value_cents INTEGER NOT NULL DEFAULT 0 CHECK (value_cents >= 0),
  ADD COLUMN IF NOT EXISTS prioridade TEXT NOT NULL DEFAULT 'media' CHECK (prioridade IN ('baixa','media','alta'));

CREATE INDEX IF NOT EXISTS idx_deals_value_cents ON deals(value_cents);
CREATE INDEX IF NOT EXISTS idx_deals_prioridade ON deals(prioridade);

CREATE INDEX IF NOT EXISTS idx_tasks_assignee_status_prazo ON tasks(assignee_id, status, prazo);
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
-- Adds explicit deliverability readiness metadata for Leads domain runtime.

ALTER TABLE leads_domains
  ADD COLUMN IF NOT EXISTS pause_reason TEXT,
  ADD COLUMN IF NOT EXISTS provider_status TEXT NOT NULL DEFAULT 'not_configured'
    CHECK (provider_status IN ('not_configured', 'ready', 'error'));
-- Migration: Shared persistent app rate limits
-- Date: 2026-05-22
-- Story: 4.11
-- Generalizes the persistent limiter used by auth, MKT, Click, and future production routes.

CREATE TABLE IF NOT EXISTS app_rate_limits (
  key        TEXT PRIMARY KEY,
  count      INTEGER NOT NULL DEFAULT 0 CHECK (count >= 0),
  reset_at   TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_rate_limits_reset_at ON app_rate_limits(reset_at);

DO $$
BEGIN
  IF to_regclass('public.mkt_rate_limits') IS NOT NULL THEN
    INSERT INTO app_rate_limits (key, count, reset_at, updated_at)
    SELECT key, count, reset_at, updated_at
    FROM mkt_rate_limits
    WHERE reset_at > NOW()
    ON CONFLICT (key) DO UPDATE
      SET count = GREATEST(app_rate_limits.count, EXCLUDED.count),
          reset_at = GREATEST(app_rate_limits.reset_at, EXCLUDED.reset_at),
          updated_at = GREATEST(app_rate_limits.updated_at, EXCLUDED.updated_at);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION app_consume_rate_limit(
  p_key TEXT,
  p_limit INTEGER,
  p_window_ms INTEGER
)
RETURNS TABLE(allowed BOOLEAN, remaining INTEGER, reset_at_ms DOUBLE PRECISION)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_reset TIMESTAMPTZ;
  v_count INTEGER;
BEGIN
  INSERT INTO app_rate_limits AS rl (key, count, reset_at, updated_at)
  VALUES (p_key, 1, v_now + ((p_window_ms::TEXT || ' milliseconds')::INTERVAL), v_now)
  ON CONFLICT (key) DO UPDATE
    SET count = CASE
          WHEN rl.reset_at <= v_now THEN 1
          ELSE rl.count + 1
        END,
        reset_at = CASE
          WHEN rl.reset_at <= v_now THEN v_now + ((p_window_ms::TEXT || ' milliseconds')::INTERVAL)
          ELSE rl.reset_at
        END,
        updated_at = v_now
  RETURNING rl.count, rl.reset_at INTO v_count, v_reset;

  allowed := v_count <= p_limit;
  remaining := GREATEST(p_limit - v_count, 0);
  reset_at_ms := EXTRACT(EPOCH FROM v_reset) * 1000;
  RETURN NEXT;
END;
$$;
-- Migration: Persist Sales -> Finance delivery attempts
-- Date: 2026-05-22
-- Description: Observability and retry state for payment.received forwarding.

CREATE TABLE IF NOT EXISTS public.sales_finance_delivery_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  receita_id uuid REFERENCES public.sales_receitas(id) ON DELETE SET NULL,
  event_name text NOT NULL CHECK (event_name = 'payment.received'),
  event_payload jsonb NOT NULL,
  status text NOT NULL CHECK (status IN ('sent', 'failed', 'skipped')),
  endpoint text,
  status_code integer,
  response_payload jsonb,
  error_message text,
  retry_count integer NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  next_attempt_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sales_finance_delivery_attempts_company
  ON public.sales_finance_delivery_attempts(company_id);

CREATE INDEX IF NOT EXISTS idx_sales_finance_delivery_attempts_receita
  ON public.sales_finance_delivery_attempts(receita_id)
  WHERE receita_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_sales_finance_delivery_attempts_retry
  ON public.sales_finance_delivery_attempts(status, next_attempt_at)
  WHERE status = 'failed';

ALTER TABLE public.sales_finance_delivery_attempts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "sales_finance_delivery_attempts_allow_all"
  ON public.sales_finance_delivery_attempts
  FOR ALL
  USING (true)
  WITH CHECK (true);
-- Persist Redacao WordPress publication attempts and external post state.

ALTER TABLE redacao_artigos ADD COLUMN IF NOT EXISTS wordpress_post_id INTEGER;
ALTER TABLE redacao_artigos ADD COLUMN IF NOT EXISTS wordpress_status TEXT CHECK (wordpress_status IN ('pending', 'published', 'failed'));
ALTER TABLE redacao_artigos ADD COLUMN IF NOT EXISTS wordpress_error TEXT;

CREATE TABLE IF NOT EXISTS redacao_wordpress_publications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  artigo_id UUID REFERENCES redacao_artigos(id) ON DELETE CASCADE,
  wordpress_post_id INTEGER,
  wordpress_status TEXT NOT NULL CHECK (wordpress_status IN ('pending', 'published', 'failed')),
  wordpress_url TEXT,
  error_message TEXT,
  attempt INTEGER NOT NULL DEFAULT 1 CHECK (attempt > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_redacao_wordpress_publications_empresa
  ON redacao_wordpress_publications(empresa_id);

CREATE INDEX IF NOT EXISTS idx_redacao_wordpress_publications_artigo
  ON redacao_wordpress_publications(artigo_id, created_at DESC);

ALTER TABLE redacao_wordpress_publications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Company isolation for redacao wordpress publications" ON redacao_wordpress_publications
  FOR ALL USING (empresa_id = leads_current_empresa_id())
  WITH CHECK (empresa_id = leads_current_empresa_id());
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
ALTER TABLE deals
DROP CONSTRAINT IF EXISTS deals_source_check;

ALTER TABLE deals
ADD CONSTRAINT deals_source_check
CHECK (source IN ('fbr_leads', 'fbr_mkt', 'manual'));
-- Allow Marketing Ingest Report generation to use the persisted MKT job queue.

ALTER TABLE mkt_processing_jobs
  DROP CONSTRAINT IF EXISTS mkt_processing_jobs_categoria_check;

ALTER TABLE mkt_processing_jobs
  ADD CONSTRAINT mkt_processing_jobs_categoria_check
  CHECK (categoria IN (
    'upload',
    'extracao',
    'geracao_estrategia',
    'copy',
    'calendario',
    'export',
    'fbr_click_delivery',
    'report_outputs',
    'mir_generation'
  ));
ALTER TABLE public.sales_media_kits
  ADD COLUMN IF NOT EXISTS storage_path text,
  ADD COLUMN IF NOT EXISTS formatos text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS file_size_bytes bigint;

CREATE INDEX IF NOT EXISTS idx_sales_media_kits_status
  ON public.sales_media_kits(company_id, status);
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
CREATE TABLE IF NOT EXISTS public.sales_design_creative_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  arte_id uuid NOT NULL,
  job_id uuid,
  brand_kit_id uuid,
  formato text NOT NULL,
  status text NOT NULL CHECK (status IN ('aprovado', 'publicado')),
  approved_at timestamptz NOT NULL,
  source_event text NOT NULL DEFAULT 'criativo_aprovado' CHECK (source_event = 'criativo_aprovado'),
  delivery_status text NOT NULL DEFAULT 'received' CHECK (delivery_status = 'received'),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  received_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, arte_id)
);

CREATE INDEX IF NOT EXISTS idx_sales_design_creative_approvals_company
  ON public.sales_design_creative_approvals(company_id);

CREATE OR REPLACE FUNCTION public.sales_current_company_id()
RETURNS uuid AS $$
  SELECT NULLIF(
    COALESCE(
      auth.jwt() -> 'user_metadata' ->> 'empresaId',
      auth.jwt() -> 'app_metadata' ->> 'empresaId',
      auth.jwt() -> 'user_metadata' ->> 'company_id',
      auth.jwt() -> 'app_metadata' ->> 'company_id',
      current_setting('request.jwt.claims', true)::jsonb ->> 'empresa_id',
      current_setting('request.jwt.claims', true)::jsonb ->> 'company_id'
    ),
    ''
  )::uuid;
$$ LANGUAGE sql STABLE;

ALTER TABLE public.sales_design_creative_approvals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "sales_partners_allow_all" ON public.sales_partners;
DROP POLICY IF EXISTS "sales_partner_events_allow_all" ON public.sales_partner_events;
DROP POLICY IF EXISTS "sales_espacos_allow_all" ON public.sales_espacos;
DROP POLICY IF EXISTS "sales_rate_cards_allow_all" ON public.sales_rate_cards;
DROP POLICY IF EXISTS "sales_receitas_allow_all" ON public.sales_receitas;
DROP POLICY IF EXISTS "sales_anomalies_allow_all" ON public.sales_anomalies;
DROP POLICY IF EXISTS "sales_media_kits_allow_all" ON public.sales_media_kits;
DROP POLICY IF EXISTS "sales_finance_delivery_attempts_allow_all" ON public.sales_finance_delivery_attempts;
DROP POLICY IF EXISTS "sales_design_creative_approvals_allow_all"
  ON public.sales_design_creative_approvals;

DROP POLICY IF EXISTS "sales_partners_company_isolation" ON public.sales_partners;
DROP POLICY IF EXISTS "sales_partner_events_company_isolation" ON public.sales_partner_events;
DROP POLICY IF EXISTS "sales_espacos_company_isolation" ON public.sales_espacos;
DROP POLICY IF EXISTS "sales_rate_cards_company_isolation" ON public.sales_rate_cards;
DROP POLICY IF EXISTS "sales_receitas_company_isolation" ON public.sales_receitas;
DROP POLICY IF EXISTS "sales_anomalies_company_isolation" ON public.sales_anomalies;
DROP POLICY IF EXISTS "sales_media_kits_company_isolation" ON public.sales_media_kits;
DROP POLICY IF EXISTS "sales_finance_delivery_attempts_company_isolation" ON public.sales_finance_delivery_attempts;
DROP POLICY IF EXISTS "sales_design_creative_approvals_company_isolation"
  ON public.sales_design_creative_approvals;

CREATE POLICY "sales_partners_company_isolation" ON public.sales_partners
  FOR ALL USING (company_id = public.sales_current_company_id())
  WITH CHECK (company_id = public.sales_current_company_id());

CREATE POLICY "sales_partner_events_company_isolation" ON public.sales_partner_events
  FOR ALL USING (company_id = public.sales_current_company_id())
  WITH CHECK (company_id = public.sales_current_company_id());

CREATE POLICY "sales_espacos_company_isolation" ON public.sales_espacos
  FOR ALL USING (company_id = public.sales_current_company_id())
  WITH CHECK (company_id = public.sales_current_company_id());

CREATE POLICY "sales_rate_cards_company_isolation" ON public.sales_rate_cards
  FOR ALL USING (company_id = public.sales_current_company_id())
  WITH CHECK (company_id = public.sales_current_company_id());

CREATE POLICY "sales_receitas_company_isolation" ON public.sales_receitas
  FOR ALL USING (company_id = public.sales_current_company_id())
  WITH CHECK (company_id = public.sales_current_company_id());

CREATE POLICY "sales_anomalies_company_isolation" ON public.sales_anomalies
  FOR ALL USING (company_id = public.sales_current_company_id())
  WITH CHECK (company_id = public.sales_current_company_id());

CREATE POLICY "sales_media_kits_company_isolation" ON public.sales_media_kits
  FOR ALL USING (company_id = public.sales_current_company_id())
  WITH CHECK (company_id = public.sales_current_company_id());

CREATE POLICY "sales_finance_delivery_attempts_company_isolation" ON public.sales_finance_delivery_attempts
  FOR ALL USING (company_id = public.sales_current_company_id())
  WITH CHECK (company_id = public.sales_current_company_id());

CREATE POLICY "sales_design_creative_approvals_company_isolation"
  ON public.sales_design_creative_approvals
  FOR ALL USING (company_id = public.sales_current_company_id())
  WITH CHECK (company_id = public.sales_current_company_id());

DO $$
DECLARE
  constraint_name text;
BEGIN
  SELECT con.conname
  INTO constraint_name
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
  WHERE nsp.nspname = 'public'
    AND rel.relname = 'sales_partner_events'
    AND con.contype = 'c'
    AND pg_get_constraintdef(con.oid) LIKE '%tipo%';

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.sales_partner_events DROP CONSTRAINT %I', constraint_name);
  END IF;
END $$;

ALTER TABLE public.sales_partner_events
  ADD CONSTRAINT sales_partner_events_tipo_check
  CHECK (tipo IN (
    'transicao_estagio',
    'documento_anexado',
    'proposta_enviada',
    'proposta_aceita',
    'proposta_rejeitada',
    'contrato_assinado',
    'pagamento_recebido',
    'onboarding_iniciado',
    'onboarding_concluido',
    'sla_violado',
    'anomalia_detectada',
    'pausa_iniciada',
    'pausa_encerrada',
    'parceiro_encerrado',
    'criativo_aprovado',
    'nota_adicionada'
  ));
