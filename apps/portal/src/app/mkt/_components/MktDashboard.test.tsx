import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MktDashboard } from './MktDashboard';

const estrategiaId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

describe('MKT dashboard', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/proxy/mkt/dashboard') {
        return Response.json({
          kpis: {
            estrategias_ativas: 1,
            estrategias_processando: 0,
            total_diagnosticos: 1,
            total_exportacoes: 2,
            taxa_aprovacao: 100,
            tempo_medio_geracao: 42,
            agentes_ativos: 6,
            jobs_falha: 0,
          },
        });
      }

      if (url === '/api/proxy/mkt/estrategias?page_size=5') {
        return Response.json({
          estrategias: [{
            id: estrategiaId,
            user_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
            empresa_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
            nome: 'Estrategia Persistida',
            nicho: 'SaaS B2B',
            status: 'ativa',
            doc_path: 'uploads/empresa/viabilidade.pdf',
            versao: 3,
          }],
        });
      }

      return Response.json({}, { status: 404 });
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders project tracking from persisted strategy data without random action counts', async () => {
    const randomSpy = vi.spyOn(Math, 'random');

    render(<MktDashboard />);

    expect(await screen.findByRole('link', { name: 'Estrategia Persistida' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Versoes' })).toBeInTheDocument();
    expect(screen.getByText('3 snapshots')).toBeInTheDocument();
    expect(screen.queryByText(/\d+ acoes$/i)).not.toBeInTheDocument();

    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(randomSpy).not.toHaveBeenCalled();
  });
});
