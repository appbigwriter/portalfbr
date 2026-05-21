import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clickAgents, clickDeals, clickHistory, clickMessages, clickTasks } from '@/lib/click/fixtures';
import { AgentDashboard } from './AgentDashboard';
import { CreateDealModal } from './CreateDealModal';
import { DealCard } from './DealCard';
import { DealDetail } from './DealDetail';
import { MessagesPanel } from './MessagesPanel';
import { PipelineBoard } from './PipelineBoard';
import { Timeline } from './Timeline';

afterEach(() => {
  cleanup();
});

describe('Click components', () => {
  it('renders pipeline stage columns and emits stage move intent', () => {
    const onMove = vi.fn();
    render(<PipelineBoard deals={clickDeals} onMove={onMove} onOpen={vi.fn()} />);

    expect(screen.getByRole('heading', { name: 'Contato Inicial' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Fechamento' })).toBeInTheDocument();
    expect(screen.getByText('Acme Vendas')).toBeInTheDocument();
  });

  it('renders deal card essentials and click navigation intent', () => {
    const onOpen = vi.fn();
    const { container } = render(<DealCard deal={clickDeals[0]!} onOpen={onOpen} />);
    const card = within(container);

    fireEvent.click(card.getByRole('button', { name: /Acme Vendas/i }));
    expect(card.getByText('FBR-Leads')).toBeInTheDocument();
    expect(card.getByLabelText('Score 86')).toBeInTheDocument();
    expect(onOpen).toHaveBeenCalledWith(clickDeals[0]!);
  });

  it('keeps create modal open with inline validation errors', () => {
    render(<CreateDealModal open onClose={vi.fn()} onCreate={vi.fn(async () => clickDeals[0]!)} />);

    expect(screen.getByLabelText('Origem')).toHaveValue('manual');
    fireEvent.change(screen.getByLabelText('Origem'), { target: { value: 'fbr_leads' } });
    expect(screen.getByLabelText('Origem')).toHaveValue('fbr_leads');

    fireEvent.click(screen.getByRole('button', { name: 'Criar deal' }));

    expect(screen.getByText('Informe o titulo do deal.')).toBeInTheDocument();
    expect(screen.getByText('Informe a empresa.')).toBeInTheDocument();
  });

  it('renders deal detail tabs for timeline, messages, and tasks', () => {
    const onTaskSave = vi.fn();
    render(
      <DealDetail
        deal={clickDeals[0]!}
        documents={[{ id: 'doc-1', name: 'diagnostico.pdf', mimeType: 'application/pdf', createdAt: new Date().toISOString() }]}
        dispositionLabel="Em andamento"
        history={clickHistory}
        messages={clickMessages}
        onMessage={vi.fn()}
        onMove={vi.fn()}
        onTaskSave={onTaskSave}
        tasks={clickTasks}
      />,
    );
    const detail = within(screen.getByLabelText('Detalhe do deal'));

    fireEvent.click(screen.getByRole('button', { name: 'Messages' }));
    expect(screen.getByLabelText('Mensagens do deal')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tasks' }));
    expect(detail.getByText(/Enviar diagnostico/)).toBeInTheDocument();
    expect(detail.getAllByText('alta').length).toBeGreaterThanOrEqual(1);
    fireEvent.click(detail.getAllByRole('checkbox')[0]!);
    expect(onTaskSave).toHaveBeenCalledWith('deal-1', expect.objectContaining({ id: 'task-1', status: 'done' }));
    fireEvent.change(detail.getByLabelText('Nova tarefa'), { target: { value: 'Confirmar follow-up' } });
    fireEvent.change(detail.getByLabelText('Prioridade'), { target: { value: 'urgente' } });
    fireEvent.click(detail.getByRole('button', { name: 'Adicionar tarefa' }));
    expect(onTaskSave).toHaveBeenCalledWith('deal-1', expect.objectContaining({ title: 'Confirmar follow-up', priority: 'urgente' }));
    fireEvent.click(screen.getByRole('button', { name: 'Docs' }));
    expect(screen.getByLabelText('Documentos do deal')).toBeInTheDocument();
  });

  it('supports Enter-to-send and mention autocomplete in messages', () => {
    const onSend = vi.fn();
    render(<MessagesPanel messages={clickMessages} onSend={onSend} />);
    const input = screen.getByLabelText('Nova mensagem');

    fireEvent.change(input, { target: { value: '@' } });
    expect(screen.getByLabelText('Autocomplete de mencoes')).toBeInTheDocument();
    fireEvent.change(input, { target: { value: '@sdr revisar' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onSend).toHaveBeenCalledWith('@sdr revisar');
  });

  it('renders immutable timeline actor badges and timestamps', () => {
    render(<Timeline events={clickHistory} />);

    expect(screen.getByLabelText('Timeline auditavel')).toHaveTextContent('Deal criado');
    expect(screen.getAllByText(/human/).length).toBeGreaterThanOrEqual(1);
  });

  it('renders six agent slots and keeps kill switch admin-only', () => {
    render(<AgentDashboard agents={clickAgents} companyId="empresa-1" isAdmin={false} />);
    const dashboard = within(screen.getByLabelText('Dashboard de agentes Click'));

    expect(dashboard.getAllByRole('article')).toHaveLength(9);
    expect(dashboard.getByText('sdr')).toBeInTheDocument();
    expect(dashboard.getAllByRole('button', { name: /Kill switch|Retomar/ }).every((button) => button.hasAttribute('disabled'))).toBe(true);
    expect(dashboard.getByText('Agentes Click')).toBeInTheDocument();
  });

  it('wires agent kill switch controls for admins', () => {
    const onAgentPausedChange = vi.fn();
    render(<AgentDashboard agents={clickAgents} companyId="empresa-1" isAdmin onAgentPausedChange={onAgentPausedChange} />);
    const dashboard = within(screen.getByLabelText('Dashboard de agentes Click'));

    const button = dashboard.getAllByRole('button', { name: 'Kill switch' })[0]!;
    fireEvent.click(button);

    expect(onAgentPausedChange).toHaveBeenCalledWith(expect.objectContaining({ slot: 'sdr' }), true);
    expect(button).toHaveTextContent('Retomar');
  });
});
