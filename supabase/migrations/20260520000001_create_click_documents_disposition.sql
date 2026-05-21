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
