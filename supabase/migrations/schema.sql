-- WARNING: This schema is for context only and is not meant to be run.
-- Table order and constraints may not be valid for execution.

CREATE TABLE public.deal_events (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  deal_id uuid NOT NULL,
  actor_type text NOT NULL CHECK (actor_type = ANY (ARRAY['human'::text, 'agent'::text])),
  actor_id text NOT NULL,
  tipo text NOT NULL,
  descricao text NOT NULL,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamp with time zone DEFAULT now(),
  CONSTRAINT deal_events_pkey PRIMARY KEY (id),
  CONSTRAINT deal_events_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id)
);
CREATE TABLE public.deals (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  empresa_id uuid NOT NULL,
  titulo text NOT NULL,
  empresa_nome text NOT NULL,
  contato_nome text,
  contato_email text,
  estagio text NOT NULL DEFAULT 'contato_inicial'::text CHECK (estagio = ANY (ARRAY['contato_inicial'::text, 'descoberta'::text, 'proposta'::text, 'negociacao'::text, 'fechamento'::text])),
  score integer DEFAULT 0 CHECK (score >= 0 AND score <= 100),
  source text DEFAULT 'manual'::text CHECK (source = ANY (ARRAY['fbr_leads'::text, 'manual'::text])),
  lead_id uuid,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  CONSTRAINT deals_pkey PRIMARY KEY (id),
  CONSTRAINT deals_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id),
  CONSTRAINT deals_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES public.empresas(id)
);
CREATE TABLE public.empresas (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  slug text NOT NULL UNIQUE,
  logo_url text,
  plano text DEFAULT 'free'::text,
  ativo boolean DEFAULT true,
  criado_em timestamp with time zone DEFAULT now(),
  atualizado_em timestamp with time zone DEFAULT now(),
  CONSTRAINT empresas_pkey PRIMARY KEY (id)
);
CREATE TABLE public.messages (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  deal_id uuid,
  sender_id uuid NOT NULL,
  conteudo text NOT NULL,
  mencoes uuid[] DEFAULT '{}'::uuid[],
  created_at timestamp with time zone DEFAULT now(),
  CONSTRAINT messages_pkey PRIMARY KEY (id),
  CONSTRAINT messages_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id),
  CONSTRAINT messages_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES auth.users(id)
);
CREATE TABLE public.redacao_artigos (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL,
  company_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  title text NOT NULL,
  body_markdown text NOT NULL,
  seo_keywords text[] NOT NULL DEFAULT '{}'::text[],
  meta_description text,
  status text NOT NULL DEFAULT 'rascunho'::text CHECK (status = ANY (ARRAY['rascunho'::text, 'aguardando_aprovacao'::text, 'aprovado'::text, 'rejeitado'::text])),
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT redacao_artigos_pkey PRIMARY KEY (id),
  CONSTRAINT redacao_artigos_job_id_fkey FOREIGN KEY (job_id) REFERENCES public.redacao_jobs(id)
);
CREATE TABLE public.redacao_jobs (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  origin_module text NOT NULL DEFAULT 'fbr-mkt'::text,
  content_type text NOT NULL CHECK (content_type = ANY (ARRAY['lead_magnet'::text, 'artigo'::text, 'email'::text, 'copy_ads'::text, 'webinar_script'::text])),
  headline text NOT NULL,
  description text NOT NULL,
  status text NOT NULL DEFAULT 'fila'::text CHECK (status = ANY (ARRAY['fila'::text, 'pesquisa'::text, 'escrita'::text, 'revisao'::text, 'pronto'::text, 'erro'::text])),
  target_audience text,
  tone text,
  expected_length text,
  assigned_to uuid,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT redacao_jobs_pkey PRIMARY KEY (id)
);
CREATE TABLE public.tasks (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  deal_id uuid,
  assignee_id uuid,
  titulo text NOT NULL,
  descricao text,
  prioridade text DEFAULT 'media'::text CHECK (prioridade = ANY (ARRAY['baixa'::text, 'media'::text, 'alta'::text, 'urgente'::text])),
  status text DEFAULT 'pendente'::text CHECK (status = ANY (ARRAY['pendente'::text, 'em_andamento'::text, 'concluida'::text, 'cancelada'::text])),
  prazo timestamp with time zone,
  created_at timestamp with time zone DEFAULT now(),
  CONSTRAINT tasks_pkey PRIMARY KEY (id),
  CONSTRAINT tasks_deal_id_fkey FOREIGN KEY (deal_id) REFERENCES public.deals(id),
  CONSTRAINT tasks_assignee_id_fkey FOREIGN KEY (assignee_id) REFERENCES auth.users(id)
);