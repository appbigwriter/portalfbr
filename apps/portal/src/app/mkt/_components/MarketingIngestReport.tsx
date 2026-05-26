'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import type {
  MktEstrategiaVersao,
  MktEstrategia,
  MIRReport,
} from '@/lib/mkt/types';

const priorityColors: Record<string, string> = {
  alta: '#EF4444',
  media: '#F59E0B',
  baixa: '#10B981',
};

const platformIcons: Record<string, string> = {
  google_ads: '🔍',
  meta_ads: '📘',
  linkedin_ads: '💼',
  tiktok_ads: '🎵',
  youtube_ads: '▶️',
};

const emailTipoLabels: Record<string, string> = {
  boas_vindas: 'Boas-vindas',
  nurture: 'Nurture',
  reativacao: 'Reativacao',
  promocional: 'Promocional',
  lancamento: 'Lancamento',
};

const formTipoLabels: Record<string, string> = {
  instantaneo: 'Formulario Instantaneo',
  redirecionamento: 'Redirecionamento',
  messenger: 'Messenger',
};

const parceriaTipoLabels: Record<string, string> = {
  indicacao: 'Indicacao',
  co_marketing: 'Co-Marketing',
  afiliado: 'Afiliado',
  conteudo_conjunto: 'Conteudo Conjunto',
  evento: 'Evento',
};

export function MarketingIngestReport() {
  const params = useParams();
  const id = params.id as string;
  const [estrategia, setEstrategia] = useState<MktEstrategia | null>(null);
  const [, setVersoes] = useState<MktEstrategiaVersao[]>([]);
  const [currentVersao, setCurrentVersao] = useState<MktEstrategiaVersao | null>(null);
  const [mir, setMir] = useState<MIRReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    resumo: true,
    fluxo: true,
    email: false,
    facebook: false,
    whatsapp: false,
    parcerias: false,
    trafego: false,
    kpis: false,
  });

  const fetchData = useCallback(async () => {
    try {
      const [estrRes, versRes] = await Promise.all([
        fetch(`/api/proxy/mkt/estrategias?page_size=100`),
        fetch(`/api/proxy/mkt/estrategias/${id}/versoes`),
      ]);

      if (estrRes.ok) {
        const data = await estrRes.json();
        const found = data.estrategias.find((e: MktEstrategia) => e.id === id);
        setEstrategia(found ?? null);
      }

      if (versRes.ok) {
        const data = await versRes.json();
        setVersoes(data.versoes);
        if (data.versoes.length > 0) {
          const latest = data.versoes[0];
          setCurrentVersao(latest);
          const content = latest.conteudo as Record<string, unknown>;
          if (content.mir_report) {
            setMir(content.mir_report as MIRReport);
          }
        }
      }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  }, [id]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const toggle = (key: string) => setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const res = await fetch(`/api/proxy/mkt/estrategias/${id}/mir`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ versao: currentVersao?.versao ?? 1 }),
      });
      if (res.status === 202) {
        setPolling(true);
        startPolling();
      } else if (res.ok) {
        const data = await res.json();
        if (data.mir) setMir(data.mir);
      }
    } catch { /* ignore */ }
    finally { setGenerating(false); }
  };

  const [polling, setPolling] = useState(false);

  const startPolling = useCallback(() => {
    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/proxy/mkt/estrategias/${id}/mir`);
        if (res.ok) {
          const data = await res.json();
          if (data.mir) {
            setMir(data.mir);
            setPolling(false);
            clearInterval(interval);
          }
        }
      } catch { /* ignore */ }
    }, 3000);

    setTimeout(() => {
      clearInterval(interval);
      setPolling(false);
    }, 120000);
  }, [id]);

  if (loading) return <main className="mkt-shell fbr-shared-theme"><p>Carregando...</p></main>;

  if (!currentVersao) {
    return (
      <main className="mkt-shell fbr-shared-theme">
        <nav className="mkt-breadcrumb">
          <Link href="/">Portal</Link><span>/</span>
          <Link href="/mkt">GE</Link><span>/</span>
          <span>MIR</span>
        </nav>
        <section className="mkt-section">
          <header><p>Aguardando</p><h2>Estrategia ainda nao gerada</h2></header>
          <p>O MIR sera gerado a partir de uma estrategia aprovada.</p>
          <Link href={`/mkt/diagnostico/${id}`}>Ver Diagnostico</Link>
        </section>
      </main>
    );
  }

  return (
    <main className="mkt-shell fbr-shared-theme">
      <nav className="mkt-breadcrumb">
        <Link href="/">Portal</Link><span>/</span>
        <Link href="/mkt">GE</Link><span>/</span>
        <Link href="/mkt/estrategias">Estrategias</Link><span>/</span>
        <Link href={`/mkt/estrategias/${id}`}>{estrategia?.nome ?? 'Estrategia'}</Link><span>/</span>
        <span>MIR</span>
      </nav>

      <section className="mkt-hero">
        <div>
          <p>FBR-GE / MIR</p>
          <h1>Marketing Ingest Report</h1>
          <span>Direcoes claras para o fluxo de captacao de leads frios via CRM</span>
        </div>
        {!mir && (
          <button
            className="mkt-cta-btn"
            onClick={handleGenerate}
            disabled={generating || polling}
          >
            {polling ? 'Gerando MIR... (aguardando worker)' : generating ? 'Enfileirando...' : 'Gerar MIR'}
          </button>
        )}
      </section>

      {!mir ? (
        <section className="mkt-section">
          <header>
            <p>MIR</p>
            <h2>{polling ? 'Gerando MIR...' : 'Nenhum MIR gerado ainda'}</h2>
          </header>
          {polling ? (
            <div className="mkt-progress">
              <div className="mkt-progress-bar">
                <div className="mkt-progress-fill" style={{ width: '60%' }} />
              </div>
              <p>O worker esta processando a geracao do MIR. Isso pode levar ate 2 minutos.</p>
            </div>
          ) : (
            <p>O Marketing Ingest Report sintetiza todas as direcoes de captacao de leads frios para alimentar o CRM. Clique em &quot;Gerar MIR&quot; para criar o relatorio a partir da estrategia atual.</p>
          )}
          <div className="mkt-mir-preview-grid">
            <div className="mkt-mir-preview-card">
              <span>📧</span>
              <strong>Sequencias de Email</strong>
              <small>Triggers, segmentos e cadencia</small>
            </div>
            <div className="mkt-mir-preview-card">
              <span>📘</span>
              <strong>Facebook Lead Ads</strong>
              <small>Campanhas, audiences e forms</small>
            </div>
            <div className="mkt-mir-preview-card">
              <span>💬</span>
              <strong>WhatsApp Captação</strong>
              <small>Grupos, scripts e automacao</small>
            </div>
            <div className="mkt-mir-preview-card">
              <span>🤝</span>
              <strong>Parcerias</strong>
              <small>Perfis, outreach e comissionamento</small>
            </div>
            <div className="mkt-mir-preview-card">
              <span>💰</span>
              <strong>Trafego Pago</strong>
              <small>Google, Meta, LinkedIn Ads</small>
            </div>
            <div className="mkt-mir-preview-card">
              <span>📊</span>
              <strong>KPIs Leads Frios</strong>
              <small>Metas mensais de captacao</small>
            </div>
          </div>
        </section>
      ) : (
        <>
          <section className="mkt-section">
            <button className="mkt-collapsible-header" onClick={() => toggle('resumo')}>
              <h2>{expanded.resumo ? '▼' : '▶'} Resumo Executivo</h2>
            </button>
            {expanded.resumo && (
              <div className="mkt-collapsible-content">
                <div className="mkt-mir-resumo">
                  <p>{mir.resumo_executivo}</p>
                </div>
              </div>
            )}
          </section>

          <section className="mkt-section">
            <button className="mkt-collapsible-header" onClick={() => toggle('fluxo')}>
              <h2>{expanded.fluxo ? '▼' : '▶'} Fluxo de Captacao</h2>
            </button>
            {expanded.fluxo && (
              <div className="mkt-collapsible-content">
                <div className="mkt-mir-fluxo">
                  {mir.fluxo_captacao.map((etapa, i) => (
                    <div key={i} className="mkt-mir-fluxo-etapa">
                      <div className="mkt-mir-fluxo-num">{String(etapa.etapa).padStart(2, '0')}</div>
                      <div className="mkt-mir-fluxo-conteudo">
                        <strong>{etapa.nome}</strong>
                        <div className="mkt-mir-fluxo-meta">
                          <span>📡 {etapa.canal}</span>
                          <span>🔧 {etapa.ferramenta}</span>
                        </div>
                        <p>{etapa.acao}</p>
                        <div className="mkt-mir-fluxo-metrica">
                          <span>🎯 {etapa.metrica_sucesso}</span>
                        </div>
                        {etapa.proxima_etapa_trigger && (
                          <div className="mkt-mir-fluxo-trigger">
                            <span>→ {etapa.proxima_etapa_trigger}</span>
                          </div>
                        )}
                      </div>
                      {i < mir.fluxo_captacao.length - 1 && (
                        <div className="mkt-mir-fluxo-arrow">↓</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="mkt-section">
            <button className="mkt-collapsible-header" onClick={() => toggle('email')}>
              <h2>{expanded.email ? '▼' : '▶'} Acoes de Email ({mir.email_acoes.length})</h2>
            </button>
            {expanded.email && (
              <div className="mkt-collapsible-content">
                <div className="mkt-mir-email-grid">
                  {mir.email_acoes.map((acao, i) => (
                    <div key={i} className="mkt-mir-card">
                      <div className="mkt-mir-card-header">
                        <h3>📧 {acao.nome}</h3>
                        <span className="mkt-mir-priority" style={{ borderColor: priorityColors[acao.prioridade], color: priorityColors[acao.prioridade] }}>
                          {acao.prioridade}
                        </span>
                      </div>
                      <div className="mkt-mir-card-meta">
                        <span className="mkt-mir-tag">{emailTipoLabels[acao.tipo_sequencia] ?? acao.tipo_sequencia}</span>
                        <span className="mkt-mir-tag">{acao.qtd_emails} emails</span>
                        <span className="mkt-mir-tag">{acao.frequencia}</span>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Trigger</label>
                        <p>{acao.trigger}</p>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Segmento Alvo</label>
                        <p>{acao.segmento_alvo}</p>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Objetivo de Conversao</label>
                        <p>{acao.objetivo_conversao}</p>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Assuntos Sugeridos</label>
                        <ul>
                          {acao.assuntos_sugeridos.map((s, j) => <li key={j}>{s}</li>)}
                        </ul>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="mkt-section">
            <button className="mkt-collapsible-header" onClick={() => toggle('facebook')}>
              <h2>{expanded.facebook ? '▼' : '▶'} Facebook Lead Ads ({mir.facebook_leads.length})</h2>
            </button>
            {expanded.facebook && (
              <div className="mkt-collapsible-content">
                <div className="mkt-mir-fb-grid">
                  {mir.facebook_leads.map((fb, i) => (
                    <div key={i} className="mkt-mir-card mkt-mir-card--fb">
                      <div className="mkt-mir-card-header">
                        <h3>📘 {fb.campanha_nome}</h3>
                        <span className="mkt-mir-priority" style={{ borderColor: priorityColors[fb.prioridade], color: priorityColors[fb.prioridade] }}>
                          {fb.prioridade}
                        </span>
                      </div>
                      <div className="mkt-mir-card-meta">
                        <span className="mkt-mir-tag">{fb.objetivo.replace(/_/g, ' ')}</span>
                        <span className="mkt-mir-tag">{formTipoLabels[fb.tipo_formulario] ?? fb.tipo_formulario}</span>
                        <span className="mkt-mir-tag">{fb.meta_leads_mes} leads/mes</span>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Audiencia</label>
                        <p><strong>{fb.audiencia.tipo}:</strong> {fb.audiencia.descricao}</p>
                        <div className="mkt-mir-tags">
                          {fb.audiencia.segmentos.map((s, j) => <span key={j} className="mkt-mir-tag">{s}</span>)}
                        </div>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Isca Digital</label>
                        <p>{fb.isca_digital}</p>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Campos do Formulario</label>
                        <div className="mkt-mir-tags">
                          {fb.campos_formulario.map((c, j) => <span key={j} className="mkt-mir-tag">{c}</span>)}
                        </div>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Budget Diario</label>
                        <p className="mkt-mir-budget">{fb.budget_diario_sugerido}</p>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Criativos Sugeridos</label>
                        <div className="mkt-mir-criativos">
                          {fb.criativos_sugeridos.map((cr, j) => (
                            <div key={j} className="mkt-mir-criativo">
                              <span className="mkt-mir-tag">{cr.formato}</span>
                              <p>{cr.descricao}</p>
                              <small>CTA: {cr.cta}</small>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="mkt-section">
            <button className="mkt-collapsible-header" onClick={() => toggle('whatsapp')}>
              <h2>{expanded.whatsapp ? '▼' : '▶'} WhatsApp Captacao ({mir.whatsapp_captacao.length})</h2>
            </button>
            {expanded.whatsapp && (
              <div className="mkt-collapsible-content">
                <div className="mkt-mir-wa-grid">
                  {mir.whatsapp_captacao.map((wa, i) => (
                    <div key={i} className="mkt-mir-card mkt-mir-card--wa">
                      <div className="mkt-mir-card-header">
                        <h3>💬 {wa.estrategia}</h3>
                        <span className="mkt-mir-priority" style={{ borderColor: priorityColors[wa.prioridade], color: priorityColors[wa.prioridade] }}>
                          {wa.prioridade}
                        </span>
                      </div>
                      <div className="mkt-mir-card-meta">
                        <span className="mkt-mir-tag">{wa.tipo_grupo.replace(/_/g, ' ')}</span>
                        <span className="mkt-mir-tag">{wa.nicho_grupo}</span>
                        <span className="mkt-mir-tag">{wa.meta_membros_mes} membros/mes</span>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Script de Abertura</label>
                        <p className="mkt-mir-script">{wa.script_abertura}</p>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Script de Apresentacao</label>
                        <p className="mkt-mir-script">{wa.script_apresentacao}</p>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Isca Digital do Grupo</label>
                        <p>{wa.isca_digital_grupo}</p>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Frequencia de Conteudo</label>
                        <p>{wa.frequencia_conteudo}</p>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Regras de Engajamento</label>
                        <ul>
                          {wa.regras_engajamento.map((r, j) => <li key={j}>{r}</li>)}
                        </ul>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Integracao CRM</label>
                        <p>{wa.integracao_crm}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="mkt-section">
            <button className="mkt-collapsible-header" onClick={() => toggle('parcerias')}>
              <h2>{expanded.parcerias ? '▼' : '▶'} Parcerias ({mir.parcerias_sugestoes.length})</h2>
            </button>
            {expanded.parcerias && (
              <div className="mkt-collapsible-content">
                <div className="mkt-mir-parcerias-grid">
                  {mir.parcerias_sugestoes.map((p, i) => (
                    <div key={i} className="mkt-mir-card mkt-mir-card--parceria">
                      <div className="mkt-mir-card-header">
                        <h3>🤝 {p.perfil_parceiro}</h3>
                        <span className="mkt-mir-priority" style={{ borderColor: priorityColors[p.prioridade], color: priorityColors[p.prioridade] }}>
                          {p.prioridade}
                        </span>
                      </div>
                      <div className="mkt-mir-card-meta">
                        <span className="mkt-mir-tag">{parceriaTipoLabels[p.tipo_parceria] ?? p.tipo_parceria}</span>
                        <span className="mkt-mir-tag">{p.meta_parcerias_mes} parcerias/mes</span>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Proposito de Valor</label>
                        <p>{p.proposito_valor}</p>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Beneficio Mutuo</label>
                        <p>{p.beneficio_mutuo}</p>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Modelo de Comissionamento</label>
                        <p>{p.modelo_comissionamento}</p>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Canais de Contato</label>
                        <div className="mkt-mir-tags">
                          {p.canais_contato.map((c, j) => <span key={j} className="mkt-mir-tag">{c}</span>)}
                        </div>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Script de Outreach</label>
                        <p className="mkt-mir-script">{p.script_outreach}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="mkt-section">
            <button className="mkt-collapsible-header" onClick={() => toggle('trafego')}>
              <h2>{expanded.trafego ? '▼' : '▶'} Trafego Pago ({mir.trafego_pago.length})</h2>
            </button>
            {expanded.trafego && (
              <div className="mkt-collapsible-content">
                <div className="mkt-mir-trafego-grid">
                  {mir.trafego_pago.map((t, i) => (
                    <div key={i} className="mkt-mir-card mkt-mir-card--trafego">
                      <div className="mkt-mir-card-header">
                        <h3>{platformIcons[t.plataforma] ?? '💰'} {t.plataforma.replace(/_/g, ' ')}</h3>
                        <span className="mkt-mir-priority" style={{ borderColor: priorityColors[t.prioridade], color: priorityColors[t.prioridade] }}>
                          {t.prioridade}
                        </span>
                      </div>
                      <div className="mkt-mir-card-meta">
                        <span className="mkt-mir-tag">{t.tipo_campanha}</span>
                        <span className="mkt-mir-tag">{t.objetivo}</span>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Segmentacao</label>
                        <p>{t.segmentacao.detalhamento}</p>
                        {t.segmentacao.palavras_chave && t.segmentacao.palavras_chave.length > 0 && (
                          <div className="mkt-mir-tags">
                            {t.segmentacao.palavras_chave.map((k, j) => <span key={j} className="mkt-mir-tag mkt-mir-tag--kw">{k}</span>)}
                          </div>
                        )}
                        {t.segmentacao.negative_keywords && t.segmentacao.negative_keywords.length > 0 && (
                          <div className="mkt-mir-tags">
                            <small>Negativas: </small>
                            {t.segmentacao.negative_keywords.map((k, j) => <span key={j} className="mkt-mir-tag mkt-mir-tag--neg">{k}</span>)}
                          </div>
                        )}
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Budget</label>
                        <p className="mkt-mir-budget">Diario: {t.budget_diario} | Mensal: {t.budget_mensal}</p>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Criativos</label>
                        <div className="mkt-mir-criativos">
                          {t.criativos.map((cr, j) => (
                            <div key={j} className="mkt-mir-criativo">
                              <span className="mkt-mir-tag">{cr.tipo}</span>
                              <p>{cr.descricao}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="mkt-mir-card-field">
                        <label>Landing Page</label>
                        <p>{t.landing_page_sugerida}</p>
                      </div>
                      <div className="mkt-mir-card-metrics">
                        <div>
                          <small>Cliques/mes</small>
                          <strong>{t.meta_cliques_mes}</strong>
                        </div>
                        <div>
                          <small>CPL Meta</small>
                          <strong>{t.meta_cpl}</strong>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="mkt-section">
            <button className="mkt-collapsible-header" onClick={() => toggle('kpis')}>
              <h2>{expanded.kpis ? '▼' : '▶'} KPIs de Leads Frios</h2>
            </button>
            {expanded.kpis && (
              <div className="mkt-collapsible-content">
                <div className="mkt-mir-kpis-grid">
                  <div className="mkt-mir-kpi-card">
                    <span className="mkt-mir-kpi-icon">🎯</span>
                    <strong>{mir.kpis_frio.meta_leads_frios_mes}</strong>
                    <small>Leads Frios / Mes</small>
                  </div>
                  <div className="mkt-mir-kpi-card">
                    <span className="mkt-mir-kpi-icon">💰</span>
                    <strong>{mir.kpis_frio.meta_cpl_frio}</strong>
                    <small>CPL Medio</small>
                  </div>
                  <div className="mkt-mir-kpi-card">
                    <span className="mkt-mir-kpi-icon">📊</span>
                    <strong>{mir.kpis_frio.meta_mql_rate}</strong>
                    <small>MQL Rate</small>
                  </div>
                  <div className="mkt-mir-kpi-card">
                    <span className="mkt-mir-kpi-icon">🤝</span>
                    <strong>{mir.kpis_frio.meta_parcerias_ativas}</strong>
                    <small>Parcerias Ativas</small>
                  </div>
                  <div className="mkt-mir-kpi-card">
                    <span className="mkt-mir-kpi-icon">💬</span>
                    <strong>{mir.kpis_frio.meta_grupos_whatsapp}</strong>
                    <small>Grupos WhatsApp</small>
                  </div>
                  <div className="mkt-mir-kpi-card">
                    <span className="mkt-mir-kpi-icon">💵</span>
                    <strong>{mir.kpis_frio.budget_total_mensal}</strong>
                    <small>Budget Total / Mes</small>
                  </div>
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
