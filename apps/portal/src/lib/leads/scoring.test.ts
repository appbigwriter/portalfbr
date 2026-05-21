import { describe, expect, it } from 'vitest';
import { calculateBestLeadScore, calculateLeadScore } from './scoring';
import type { EmailCadencia, ICP, Lead } from './types';

const companyId = '11111111-1111-4111-8111-111111111111';
const icpId = '22222222-2222-4222-8222-222222222222';

const baseLead: Lead = {
  company_id: companyId,
  empresa_nome: 'Acme Growth',
  contato_nome: 'Ana Silva',
  contato_email: 'ana@acmegrowth.example',
  contato_cargo: 'Diretor de Marketing',
  setor: 'marketing digital',
  porte: 'medio',
  regiao: 'SP',
  estado: 'SP',
  funcionarios: 52,
  faturamento: 2_500_000,
  fonte: 'linkedin',
  etapa: 'captado',
  score: 0,
  email_valido: 'safe',
  presenca_digital: 'forte',
  site_url: 'https://acmegrowth.example',
  site_tecnologias: ['HubSpot', 'Shopify'],
  site_pagespeed: 86,
  site_https: true,
  site_blog_ativo: true,
  headline: 'Growth e performance para e-commerce',
  ultima_atividade: '2026-05-01',
  conexoes_comum: 800,
  notas: 'Cliente com demanda de performance e automacao.',
  fontes_origem: ['linkedin'],
};

const baseIcp: ICP = {
  id: icpId,
  company_id: companyId,
  nome: 'ICP Marketing SP',
  setor: ['marketing digital'],
  porte: ['medio'],
  cargo_alvo: ['diretor de marketing'],
  regiao: ['SP'],
  score_minimo: 70,
  keywords: ['growth', 'performance'],
  exclusoes: [],
  porte_funcionarios_min: 20,
  porte_funcionarios_max: 100,
  faturamento_minimo: 1_000_000,
  dominio_email_permitido: ['corporativo'],
  ativo: true,
  total_leads: 0,
  total_sqls: 0,
  taxa_conversao: 0,
};

const positiveReply: EmailCadencia = {
  lead_id: '33333333-3333-4333-8333-333333333333',
  company_id: companyId,
  toque: 1,
  status: 'respondido',
  resposta_tipo: 'positiva',
};

describe('Leads PRD scoring engine', () => {
  it('calculates all 12 PRD variables, bonus rules, ICP match, and explainable breakdown', () => {
    const result = calculateLeadScore(baseLead, baseIcp, {
      cadencias: [positiveReply],
      referenceDate: new Date('2026-05-20T12:00:00.000Z'),
    });

    expect(result.rules).toHaveLength(12);
    expect(result.rules.map((rule) => rule.id)).toEqual([
      'aderencia_setor',
      'porte_empresa',
      'cargo_contato',
      'regiao',
      'tamanho_empresa',
      'qualidade_email',
      'presenca_digital',
      'atividade_recente',
      'engajamento_cadencia',
      'enriquecimento_completo',
      'fit_icp_keywords',
      'score_site',
    ]);
    expect(result.score).toBe(100);
    expect(result.score_detalhado).toMatchObject({
      aderencia_setor: 15,
      porte_empresa: 10,
      cargo_contato: 12,
      regiao: 8,
      tamanho_empresa: 7,
      qualidade_email: 10,
      presenca_digital: 8,
      atividade_recente: 7,
      engajamento_cadencia: 10,
      enriquecimento_completo: 5,
      fit_icp_keywords: 3,
      score_site: 5,
      bonus_total: 8,
      penalidade_total: 0,
    });
    expect(result.bonus.map((item) => item.id)).toEqual(['company_scale_revenue', 'linkedin_connections']);
    expect(result.icp_match).toMatchObject({
      icp_id: icpId,
      icp_nome: 'ICP Marketing SP',
      matched: true,
      excluded: false,
    });
    expect(result.qualifies).toBe(true);
  });

  it('records explicit no-match and penalties when a lead violates ICP exclusions', () => {
    const result = calculateLeadScore(
      {
        ...baseLead,
        contato_email: 'ana@gmail.com',
        setor: 'importacao',
        notas: 'Situacao cadastral: inapta',
      },
      {
        ...baseIcp,
        exclusoes: ['importacao'],
      },
      { referenceDate: new Date('2026-05-20T12:00:00.000Z') },
    );

    expect(result.qualifies).toBe(false);
    expect(result.icp_match).toMatchObject({
      icp_id: null,
      matched: false,
      excluded: true,
    });
    expect(result.icp_match.explanation).toContain('Lead bloqueado por exclusao do ICP');
    expect(result.penalties.map((item) => item.id)).toEqual([
      'inactive_company_registry',
      'free_email_domain',
    ]);
    expect(result.score_detalhado.penalidade_total).toBe(-35);
  });

  it('selects the best active ICP and ignores inactive definitions', () => {
    const best = calculateBestLeadScore(baseLead, [
      { ...baseIcp, id: '44444444-4444-4444-8444-444444444444', ativo: false },
      baseIcp,
    ], {
      cadencias: [positiveReply],
      referenceDate: new Date('2026-05-20T12:00:00.000Z'),
    });

    expect(best?.icp.id).toBe(icpId);
    expect(best?.result.qualifies).toBe(true);
  });
});
