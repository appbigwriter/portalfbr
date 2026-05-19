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
