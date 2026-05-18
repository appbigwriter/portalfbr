'use client';

import { useState, useEffect } from 'react';
import { DesignDashboard } from './_components/DesignDashboard';
import { getDesignDashboardFromPortal } from '@/lib/design/portal-api';
import type { DesignPortalDashboardPayload } from '@/lib/design/portal-api';

export default function DesignPage() {
  const [payload, setPayload] = useState<DesignPortalDashboardPayload | null>(null);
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
        const data = await getDesignDashboardFromPortal();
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

  const { available_agents: availableAgents, snapshot, webhook_previews: webhookPreviews } = payload;

  return (
    <DesignDashboard
      availableAgents={availableAgents}
      initialAgentSlots={snapshot.agent_slots}
      initialBrandKits={snapshot.brand_kits}
      initialDeliverables={snapshot.deliverables}
      initialFormats={snapshot.formats}
      initialJobs={snapshot.jobs}
      initialKpis={snapshot.kpis}
      initialReviewPacks={snapshot.review_packs}
      initialTemplates={snapshot.templates}
      webhookPreviews={webhookPreviews}
    />
  );
}
