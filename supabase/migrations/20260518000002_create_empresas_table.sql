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
