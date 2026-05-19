'use client';

import { useState, useEffect } from 'react';
import { RedacaoShell } from './_components/RedacaoShell';
import { getRedacaoDashboardFromPortal } from '@/lib/redacao/portal-api';
import type { DashboardKpis } from '@/lib/redacao/types';
import './redacao.css';

export default function RedacaoPage() {
  const [kpis, setKpis] = useState<DashboardKpis | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    
    async function loadData() {
      try {
        const data = await getRedacaoDashboardFromPortal();
        setKpis(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao carregar dashboard');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [mounted]);

  if (!mounted || loading) {
    return (
      <div className="page-loading-container">
        <div className="page-loading-spinner"></div>
        <p>Carregando dashboard...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="page-error-container">
        <p>{error}</p>
        <button onClick={() => window.location.reload()}>Tentar novamente</button>
      </div>
    );
  }

  if (!kpis) {
    return (
      <div className="page-error-container">
        <p>Erro ao carregar dashboard</p>
        <button onClick={() => window.location.reload()}>Tentar novamente</button>
      </div>
    );
  }

  return <RedacaoShell kpis={kpis} />;
}
