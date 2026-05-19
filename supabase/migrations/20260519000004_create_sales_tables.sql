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
