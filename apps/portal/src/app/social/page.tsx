'use client';

import { useState, useEffect } from 'react';
import { SocialDashboard } from './_components/SocialDashboard';
import './social.css';
import { getSocialDashboardFromPortal } from '@/lib/social/portal-api';
import type { SocialDashboardSnapshot } from '@/lib/social/types';

export default function SocialPage() {
  const [dashboard, setDashboard] = useState<SocialDashboardSnapshot | null>(null);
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
        const data = await getSocialDashboardFromPortal();
        setDashboard(data);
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

  if (!dashboard) {
    return (
      <div className="page-error-container">
        <p>Erro ao carregar dashboard</p>
        <button onClick={() => window.location.reload()}>Tentar novamente</button>
      </div>
    );
  }

  return <SocialDashboard initialDashboard={dashboard} />;
}
