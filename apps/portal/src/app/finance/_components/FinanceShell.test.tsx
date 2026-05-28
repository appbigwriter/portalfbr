import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { buildFinanceShellKpis, FinanceShell } from './FinanceShell';
import type { DashboardKpis } from '@/lib/finance/types';

const companyId = '11111111-1111-4111-8111-111111111111';
const kpis: DashboardKpis = {
  receita_total: 8500,
  a_receber: 16200,
  atrasados: 2,
  divergencias: 1,
  projecao_30d: 15000,
  delta_percentual: 12.5,
  receita_por_parceiro: [{ name: 'Apple Services', value: 8500 }],
  receita_por_empresa: [{ name: companyId, value: 8500 }],
};

function renderFinanceShell() {
  return render(<FinanceShell companyId={companyId} kpis={kpis} />);
}

describe('FinanceShell', () => {
  it('renders finance hero KPIs and module navigation links', () => {
    renderFinanceShell();

    expect(screen.getByRole('heading', { name: 'Operacao financeira governada por agentes' })).toBeInTheDocument();
    expect(screen.getByText('R$ 8.500')).toBeInTheDocument();
    expect(screen.getByText('R$ 16.200')).toBeInTheDocument();
    expect(screen.getByText('R$ 15.000')).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByText('2 atrasados em aberto')).toBeInTheDocument();
    expect(screen.getByText('+12.5% vs. periodo anterior')).toBeInTheDocument();

    const modules = screen.getByLabelText('Modulos Finance');
    ['Recebimentos', 'Pagamentos', 'Centro de Custo', 'Conciliacao', 'Forecasting', 'Auditoria'].forEach((name) => {
      expect(within(modules).getByRole('link', { name: new RegExp(name) })).toHaveAttribute(
        'href',
        `/finance/${name === 'Centro de Custo' ? 'centro-custo' : name.toLowerCase()}`,
      );
    });
  });

  it('renders seven finance agent slots and wires AgentPicker finance filters', () => {
    renderFinanceShell();

    const agentSection = screen.getByLabelText('Slots de agentes Finance');
    ['Vault', 'Intake', 'Payout', 'Ledger', 'Reconcile', 'Oracle', 'Sentinel'].forEach((name) => {
      expect(within(agentSection).getByText(name)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Incluir Agente' }));
    const dialog = screen.getByRole('dialog', { name: 'Incluir Agente' });

    expect(within(dialog).getByRole('button', { name: 'financeiro' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'contabilidade' })).toBeInTheDocument();
    expect(within(dialog).getByText('Vault')).toBeInTheDocument();
    expect(within(dialog).queryByText('Suporte IA')).not.toBeInTheDocument();
  });

  it('renders integrations and governance display rows', () => {
    renderFinanceShell();

    const integrations = screen.getByLabelText('Integracoes Finance');
    ['FBR-Sales', 'Click', 'Dev', 'Suporte', 'Leads', 'Players Externos', 'Bancos/Fintechs'].forEach((source) => {
      expect(within(integrations).getByRole('row', { name: new RegExp(source) })).toBeInTheDocument();
    });

    const governance = screen.getByLabelText('Governanca Finance');
    ['<= R$500', 'R$500-5k', '> R$5k', 'CFO', 'Gestor', 'Analista', 'Auditor', 'Owner'].forEach((item) => {
      expect(within(governance).getAllByText(item).length).toBeGreaterThan(0);
    });
  });

  it('derives shell KPIs from persisted dashboard values instead of static fixture copy', () => {
    const shellKpis = buildFinanceShellKpis(kpis).map((item) => ({
      ...item,
      value: item.value.replace(/\u00a0/g, ' '),
    }));

    expect(shellKpis).toEqual([
      expect.objectContaining({ id: 'receita-total', value: 'R$ 8.500' }),
      expect.objectContaining({ id: 'a-receber', value: 'R$ 16.200', detail: '2 atrasados em aberto' }),
      expect.objectContaining({ id: 'projecao-30d', value: 'R$ 15.000', detail: '+12.5% vs. periodo anterior' }),
      expect.objectContaining({ id: 'divergencias', value: '1' }),
    ]);
  });
});
