-- Migration: 20260519000003_fix_array_types.sql
-- Descrição: Ajusta os tipos de colunas de Array nas tabelas messages e redacao_artigos para garantir compatibilidade total com o PostgreSQL

-- Garantir tipo uuid[] para mencoes no FBR-Click
ALTER TABLE IF EXISTS public.messages 
  ALTER COLUMN mencoes SET DATA TYPE uuid[] USING mencoes::uuid[];

-- Garantir tipo text[] para seo_keywords no FBR-Redação
ALTER TABLE IF EXISTS public.redacao_artigos 
  ALTER COLUMN seo_keywords SET DATA TYPE text[] USING seo_keywords::text[];
