'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { z } from 'zod';
import { createDealSchema } from '@/lib/click/schemas';
import type { ClickAgent, ClickDeal, ClickDealDocument, ClickDealHistory, ClickKpi, ClickMessage, ClickStage, ClickTask } from '@/lib/click/types';
import { AgentDashboard } from './AgentDashboard';
import { requestJson } from './api';
import { CreateDealModal } from './CreateDealModal';
import { DealDetail } from './DealDetail';
import { PipelineBoard } from './PipelineBoard';

const discardReasons = ['Sem fit com ICP', 'Sem resposta apos follow-up', 'Budget insuficiente', 'Concorrente escolhido'] as const;

export function ClickWorkspace({
  companyId,
  initialAgents,
  initialDeals,
  initialDocumentsByDeal,
  initialHistory,
  initialMessages,
  initialTasks,
  isAdmin,
}: {
  companyId: string;
  initialAgents: ClickAgent[];
  initialDeals: ClickDeal[];
  initialDocumentsByDeal: Record<string, ClickDealDocument[]>;
  initialHistory: ClickDealHistory[];
  initialKpis: ClickKpi[];
  initialMessages: ClickMessage[];
  initialTasks: ClickTask[];
  isAdmin: boolean;
}) {
  const [agents, setAgents] = useState(initialAgents);
  const [deals, setDeals] = useState(initialDeals);
  const [messages, setMessages] = useState(initialMessages);
  const [tasks, setTasks] = useState(initialTasks);
  const [history, setHistory] = useState(initialHistory);
  const [selectedId, setSelectedId] = useState(initialDeals[0]?.id ?? '');
  const [modalOpen, setModalOpen] = useState(false);
  const [documentsByDeal] = useState(initialDocumentsByDeal);
  const [discardReason, setDiscardReason] = useState<(typeof discardReasons)[number]>(discardReasons[0]);

  const activeDeals = useMemo(() => deals.filter((deal) => !deal.dispositionStatus), [deals]);
  const selectedDeal = activeDeals.find((deal) => deal.id === selectedId) ?? activeDeals[0];

  const incomingSqlDeals = useMemo(
    () =>
      activeDeals
        .filter((deal) => deal.source === 'fbr_leads' && deal.stage === 'contato_inicial')
        .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)),
    [activeDeals],
  );

  async function moveDeal(dealId: string, stage: ClickStage) {
    const currentDeal = deals.find((deal) => deal.id === dealId);
    if (!currentDeal || currentDeal.stage === stage) return;

    const payload = await requestJson<{ deal: ClickDeal }>(`/api/proxy/click/deals/${dealId}/stage`, {
      body: JSON.stringify({ stage }),
      method: 'PATCH',
    });

    setDeals((current) =>
      current.map((deal) => (deal.id === dealId ? payload.deal : deal)),
    );
    setHistory((current) => [
      ...current,
      {
        id: `history-ui-${current.length + 1}`,
        workspaceId: payload.deal.workspaceId,
        dealId,
        type: 'stage_changed',
        actorId: payload.deal.userId,
        actorType: 'human',
        description: `Estagio alterado de ${currentDeal.stage} para ${stage}.`,
        createdAt: new Date().toISOString(),
      },
    ]);
  }

  async function createDeal(input: z.infer<typeof createDealSchema>) {
    const payload = await requestJson<{ deal: ClickDeal }>('/api/proxy/click/deals', {
      body: JSON.stringify(input),
      method: 'POST',
    });

    setDeals((current) => [...current, payload.deal]);
    setSelectedId(payload.deal.id);
    setHistory((current) => [
      ...current,
      {
        id: `history-ui-${current.length + 1}`,
        workspaceId: payload.deal.workspaceId,
        dealId: payload.deal.id,
        type: 'created',
        actorId: payload.deal.userId,
        actorType: 'human',
        description: 'Deal manual criado.',
        createdAt: payload.deal.createdAt,
      },
    ]);
    return payload.deal;
  }

  function focusDeal(dealId: string) {
    setSelectedId(dealId);
  }

  async function archiveDeal() {
    if (!selectedDeal) return;

    await persistDisposition(selectedDeal.id, 'archived', 'Primeiro negocio pronto para handoff ao FBR-Sales');
  }

  async function discardDeal() {
    if (!selectedDeal) return;

    await persistDisposition(selectedDeal.id, 'discarded', discardReason);
  }

  async function persistDisposition(dealId: string, status: 'archived' | 'discarded', reason: string) {
    const payload = await requestJson<{ deal: ClickDeal }>(`/api/proxy/click/deals/${dealId}/disposition`, {
      body: JSON.stringify({ status, reason }),
      method: 'POST',
    });

    setDeals((current) => current.map((deal) => (deal.id === dealId ? payload.deal : deal)));
    setHistory((current) => [
      ...current,
      {
        id: `history-ui-${current.length + 1}`,
        workspaceId: payload.deal.workspaceId,
        dealId,
        type: 'deal_disposition_changed',
        actorId: payload.deal.disposedBy ?? payload.deal.userId,
        actorType: 'human',
        description: `Deal ${status === 'archived' ? 'arquivado' : 'descartado'} com motivo: ${reason}.`,
        createdAt: payload.deal.disposedAt ?? new Date().toISOString(),
        metadata: { status, reason },
      },
    ]);
  }

  async function sendMessage(dealId: string, body: string) {
    const payload = await requestJson<{ message: ClickMessage }>(`/api/proxy/click/deals/${dealId}/messages`, {
      body: JSON.stringify({
        actorType: 'human',
        body,
      }),
      method: 'POST',
    });
    setMessages((current) => [...current, payload.message]);
    setHistory((current) => [
      ...current,
      {
        id: `history-ui-${current.length + 1}`,
        workspaceId: payload.message.workspaceId,
        dealId,
        type: 'message_sent',
        actorId: payload.message.authorId,
        actorType: payload.message.actorType,
        description: 'Mensagem registrada no deal.',
        createdAt: payload.message.createdAt,
      },
    ]);
  }

  async function saveTask(dealId: string, input: {
    id?: string;
    title: string;
    description?: string | null;
    assigneeId?: string | null;
    dueAt?: string | null;
    priority?: ClickTask['priority'];
    status?: ClickTask['status'];
  }) {
    const payload = await requestJson<{ task: ClickTask }>(`/api/proxy/click/deals/${dealId}/tasks`, {
      body: JSON.stringify(input),
      method: input.id ? 'PATCH' : 'POST',
    });
    setTasks((current) => {
      const exists = current.some((task) => task.id === payload.task.id);
      return exists
        ? current.map((task) => (task.id === payload.task.id ? payload.task : task))
        : [...current, payload.task];
    });
    setHistory((current) => [
      ...current,
      {
        id: `history-ui-${current.length + 1}`,
        workspaceId: payload.task.workspaceId,
        dealId,
        type: 'task_updated',
        actorId: payload.task.assigneeId ?? companyId,
        actorType: 'human',
        description: `Tarefa ${payload.task.status}.`,
        createdAt: new Date().toISOString(),
        metadata: {
          taskId: payload.task.id,
          priority: payload.task.priority,
          dueAt: payload.task.dueAt ?? null,
        },
      },
    ]);
    return payload.task;
  }

  async function handleAgentPausedChange(agent: ClickAgent, paused: boolean) {
    const payload = await requestJson<{ agent: ClickAgent }>(`/api/proxy/click/agents/${agent.id}`, {
      body: JSON.stringify({ paused }),
      method: 'PATCH',
    });
    setAgents((current) => current.map((item) => (item.id === payload.agent.id ? payload.agent : item)));
  }

  return (
    <main className="fbr-module-shell">
      <nav className="fbr-module-breadcrumb">
        <Link href="/">Portal</Link>
        <span>/</span>
        <span>Click</span>
      </nav>

      <section className="fbr-module-hero" aria-label="Hero">
        <div className="fbr-module-hero__copy">
          <p>FBR-Click</p>
          <h1>Operacao comercial clara, do SQL ao handoff</h1>
          <span>O trabalho comeca por duas entradas: SQL do FBR-Leads ou deal manual. Depois o time atua no pipeline, registra mensagens, tarefas, documentos e fecha o handoff para FBR-Sales.</span>
        </div>
        <div className="fbr-module-hero__actions">
          <button onClick={() => setModalOpen(true)} type="button">
            Criar deal manual
          </button>
          <button disabled={!incomingSqlDeals[0]} onClick={() => incomingSqlDeals[0] && focusDeal(incomingSqlDeals[0].id)} type="button">
            Abrir proximo SQL
          </button>
        </div>
      </section>



      <section className="click-workspace-grid">
        <div className="click-workspace-main">
          <PipelineBoard deals={activeDeals} onMove={moveDeal} onOpen={(deal) => setSelectedId(deal.id)} />
        </div>
        <div className="click-workspace-side">
          {selectedDeal && (
            <section className="click-action-card" aria-label="Acoes do fluxo">
              <header>
                <div>
                  <p>Fluxo operacional</p>
                  <h2>O que fazer agora</h2>
                </div>
              </header>
              <div className="click-action-card__body">
                <button onClick={() => sendMessage(selectedDeal.id, '@sdr iniciar primeiro contato')} type="button">
                  Registrar acao do Comercial Bot
                </button>
                <button onClick={() => setSelectedId(selectedDeal.id)} type="button">
                  Abrir ficha completa
                </button>
                <div className="click-disposition">
                  <label>
                    Motivo de descarte
                    <select value={discardReason} onChange={(event) => setDiscardReason(event.target.value as (typeof discardReasons)[number])}>
                      {discardReasons.map((reason) => (
                        <option key={reason} value={reason}>
                          {reason}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="click-disposition__actions">
                    <button onClick={discardDeal} type="button">
                      Descartar deal
                    </button>
                    <button disabled={selectedDeal.stage !== 'fechamento'} onClick={archiveDeal} type="button">
                      Arquivar e handoff
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}

          {selectedDeal && (
            <DealDetail
              deal={selectedDeal}
              documents={documentsByDeal[selectedDeal.id] ?? []}
              history={history}
              messages={messages}
              onMessage={sendMessage}
              onMove={moveDeal}
              onTaskSave={saveTask}
              tasks={tasks}
              {...(selectedDeal.dispositionStatus
                ? {
                    dispositionLabel: `${selectedDeal.dispositionStatus === 'archived' ? 'Arquivado' : 'Descartado'} - ${selectedDeal.dispositionReason}`,
                  }
                : {})}
            />
          )}
        </div>
      </section>

      <AgentDashboard agents={agents} companyId={companyId} isAdmin={isAdmin} onAgentPausedChange={handleAgentPausedChange} />

      <details className="click-secondary-panels">
        <summary>Ver superfícies secundarias do modulo</summary>
        <section className="click-nav-links" aria-label="Navegacao Click">
          <Link href="/click/audit">Audit Log</Link>
          <Link href="/click/kpis">KPIs & Metricas</Link>
        </section>
        <section className="click-architecture" aria-label="Arquitetura Click">
          <h2>Arquitetura de Microservicos</h2>
          <div className="click-architecture__grid">
            {[
              { name: 'Portal Proxy', transport: 'REST', desc: 'Gateway de autenticacao e roteamento' },
              { name: 'Click Backend', transport: 'REST', desc: 'Logica de deals, tarefas e pipeline' },
              { name: 'Arva Gateway', transport: 'SSE', desc: 'Execucao e orquestracao de agentes' },
              { name: 'Leads Bridge', transport: 'Webhook', desc: 'Recepcao de SQLs do FBR-Leads' },
              { name: 'Message Broker', transport: 'SSE', desc: 'Canais de comunicacao em tempo real' },
              { name: 'Audit Service', transport: 'REST', desc: 'Log imutavel append-only' },
            ].map((item) => (
              <article key={item.name}>
                <h3>{item.name}</h3>
                <p>{item.desc}</p>
                <span>{item.transport}</span>
              </article>
            ))}
          </div>
        </section>
        <section className="click-security" aria-label="Grid de seguranca">
          <h2>10 Camadas de Seguranca</h2>
          <div className="click-security__grid">
            {[
              { name: 'iron-session', desc: 'Sessao criptografada com cookie httpOnly' },
              { name: 'JWT Agent Auth', desc: 'Token com escopo e expiracao' },
              { name: 'Workspace Isolation', desc: 'Contexto x-workspace-id obrigatorio' },
              { name: 'RLS', desc: 'Row Level Security no PostgreSQL' },
              { name: 'Rate Limiting', desc: 'Protecao contra abuso de triggers' },
              { name: 'Audit Append-Only', desc: 'Log imutavel de todas as acoes' },
              { name: 'Approval Flow', desc: 'Acoes criticas exigem aprovacao' },
              { name: 'HMAC Webhooks', desc: 'Assinatura de webhooks recebidos' },
              { name: 'Zod Validation', desc: 'Validacao de entrada em todas as rotas' },
              { name: 'Admin Kill Switch', desc: 'Controle total sobre agentes ativos' },
            ].map((item) => (
              <article key={item.name}>
                <strong>{item.name}</strong>
                <p>{item.desc}</p>
              </article>
            ))}
          </div>
        </section>
      </details>

      <CreateDealModal open={modalOpen} onClose={() => setModalOpen(false)} onCreate={createDeal} />
    </main>
  );
}
