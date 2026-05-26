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
