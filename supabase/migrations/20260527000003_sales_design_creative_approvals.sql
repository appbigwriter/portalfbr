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
    AND pg_get_constraintdef(con.oid) LIKE '%tipo IN%';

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
