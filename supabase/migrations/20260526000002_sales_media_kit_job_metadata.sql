ALTER TABLE public.sales_media_kits
  ADD COLUMN IF NOT EXISTS storage_path text,
  ADD COLUMN IF NOT EXISTS formatos text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS file_size_bytes bigint;

CREATE INDEX IF NOT EXISTS idx_sales_media_kits_status
  ON public.sales_media_kits(company_id, status);
