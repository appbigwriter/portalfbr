'use client';

import { useState, useEffect } from 'react';
import { VideoFlowDashboard } from './_components/VideoFlowDashboard';
import { getVideoFlowDashboardFromPortal } from '@/lib/videoflow/portal-api';
import type { VideoFlowPortalDashboardPayload } from '@/lib/videoflow/portal-api';

export default function VideoFlowPage() {
  const [payload, setPayload] = useState<VideoFlowPortalDashboardPayload | null>(null);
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
        const data = await getVideoFlowDashboardFromPortal();
        setPayload(data);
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

  if (!payload) {
    return null;
  }

  const { concepts, kpis, productions, templates } = payload;

  return (
    <VideoFlowDashboard
      initialKpis={kpis}
      initialProductions={productions}
      initialTemplates={templates}
      initialConcepts={concepts}
    />
  );
}
