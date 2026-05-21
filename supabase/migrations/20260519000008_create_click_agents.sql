CREATE TABLE IF NOT EXISTS click_agents (
  id TEXT NOT NULL,
  empresa_id UUID NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  slot TEXT NOT NULL CHECK (slot IN ('sdr', 'qualificador', 'proposta', 'negociador', 'closer', 'sucesso')),
  arva_agent_id TEXT,
  nome TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'offline' CHECK (status IN ('online', 'offline', 'error')),
  paused BOOLEAN NOT NULL DEFAULT false,
  heartbeat_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (empresa_id, id),
  UNIQUE (empresa_id, slot)
);

CREATE INDEX IF NOT EXISTS idx_click_agents_empresa_slot ON click_agents(empresa_id, slot);
CREATE INDEX IF NOT EXISTS idx_click_agents_status ON click_agents(empresa_id, status, paused);

ALTER TABLE click_agents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "click_agents_company_select" ON click_agents
  FOR SELECT USING (empresa_id::text = current_setting('request.jwt.claims', true)::jsonb->>'empresa_id');

CREATE POLICY "click_agents_company_insert" ON click_agents
  FOR INSERT WITH CHECK (empresa_id::text = current_setting('request.jwt.claims', true)::jsonb->>'empresa_id');

CREATE POLICY "click_agents_company_update" ON click_agents
  FOR UPDATE USING (empresa_id::text = current_setting('request.jwt.claims', true)::jsonb->>'empresa_id')
  WITH CHECK (empresa_id::text = current_setting('request.jwt.claims', true)::jsonb->>'empresa_id');
