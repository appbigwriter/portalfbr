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
