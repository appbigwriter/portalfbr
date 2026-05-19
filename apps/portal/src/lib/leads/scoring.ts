import type { EmailCadencia, ICP, Lead } from './types';

export type LeadScoreRuleId =
  | 'aderencia_setor'
  | 'porte_empresa'
  | 'cargo_contato'
  | 'regiao'
  | 'tamanho_empresa'
  | 'qualidade_email'
  | 'presenca_digital'
  | 'atividade_recente'
  | 'engajamento_cadencia'
  | 'enriquecimento_completo'
  | 'fit_icp_keywords'
  | 'score_site';

export interface LeadScoreRuleResult {
  id: LeadScoreRuleId;
  label: string;
  max: number;
  points: number;
  source: string;
  explanation: string;
}

export interface LeadScoringOptions {
  cadencias?: EmailCadencia[];
  referenceDate?: Date;
}

export interface LeadIcpMatchResult {
  icp_id: string | null;
  icp_nome: string | null;
  confidence: number;
  matched: boolean;
  excluded: boolean;
  explanation: string;
}

export interface LeadScoreResult {
  score: number;
  score_detalhado: Record<LeadScoreRuleId | 'bonus_total' | 'penalidade_total', number>;
  rules: LeadScoreRuleResult[];
  bonus: Array<{ id: string; points: number; explanation: string }>;
  penalties: Array<{ id: string; points: number; explanation: string }>;
  icp_match: LeadIcpMatchResult;
  qualifies: boolean;
}

const RULES: Array<{ id: LeadScoreRuleId; label: string; max: number; source: string }> = [
  { id: 'aderencia_setor', label: 'Aderencia ao Setor', max: 15, source: 'CNPJ.biz / LinkedIn' },
  { id: 'porte_empresa', label: 'Porte da Empresa', max: 10, source: 'CNPJ.biz / LinkedIn' },
  { id: 'cargo_contato', label: 'Cargo do Contato', max: 12, source: 'LinkedIn' },
  { id: 'regiao', label: 'Regiao', max: 8, source: 'CNPJ.biz / Google Maps' },
  { id: 'tamanho_empresa', label: 'Tamanho da Empresa', max: 7, source: 'CNPJ.biz / LinkedIn' },
  { id: 'qualidade_email', label: 'Qualidade do Email', max: 10, source: 'ZeroBounce API' },
  { id: 'presenca_digital', label: 'Presenca Digital', max: 8, source: 'Sites / Google Maps' },
  { id: 'atividade_recente', label: 'Atividade Recente', max: 7, source: 'LinkedIn / Sites' },
  { id: 'engajamento_cadencia', label: 'Engajamento na Cadencia', max: 10, source: 'email_cadencia' },
  { id: 'enriquecimento_completo', label: 'Enriquecimento Completo', max: 5, source: 'Todas as fontes' },
  { id: 'fit_icp_keywords', label: 'Fit com ICP Keywords', max: 3, source: 'LinkedIn / Sites' },
  { id: 'score_site', label: 'Score do Site', max: 5, source: 'Sites' },
];

const FREE_EMAIL_DOMAINS = new Set(['gmail.com', 'hotmail.com', 'yahoo.com', 'outlook.com', 'icloud.com', 'bol.com.br', 'uol.com.br']);
const RELATED_SECTORS: Array<readonly [string, string]> = [
  ['desenvolvimento de software', 'consultoria em ti'],
  ['agencia de publicidade', 'marketing digital'],
  ['advertising', 'marketing digital'],
  ['e-commerce', 'varejo online'],
  ['retail', 'varejo online'],
];
const STATE_REGIONS: Record<string, string[]> = {
  sudeste: ['SP', 'RJ', 'MG', 'ES'],
  sul: ['PR', 'SC', 'RS'],
  nordeste: ['BA', 'PE', 'CE', 'RN', 'PB', 'AL', 'SE', 'PI', 'MA'],
  centro_oeste: ['DF', 'GO', 'MT', 'MS'],
  norte: ['AM', 'PA', 'AC', 'RO', 'RR', 'AP', 'TO'],
};
const PORTE_SCALE = ['mei', 'micro', 'pequeno', 'medio', 'médio', 'grande'];
const CARGO_SYNONYMS = [
  ['cmo', 'chief marketing officer', 'diretor de marketing'],
  ['head de growth', 'head of growth', 'diretor de growth'],
  ['gerente de marketing', 'marketing manager'],
  ['ceo', 'chief executive officer', 'socio diretor', 'sócio-diretor'],
];

function normalize(value: unknown) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function normalizedList(values: string[] | undefined) {
  return (values ?? []).map(normalize).filter(Boolean);
}

function includesAny(text: string, values: string[]) {
  return values.some((value) => value.length > 0 && text.includes(value));
}

function exactOrContains(value: string, accepted: string[]) {
  if (!value || accepted.length === 0) return 'none';
  if (accepted.includes(value)) return 'exact';
  if (accepted.some((item) => value.includes(item) || item.includes(value))) return 'contains';
  return 'none';
}

function sectorPoints(lead: Lead, icp: ICP) {
  const setor = normalize(lead.setor);
  const accepted = normalizedList(icp.setor);
  const match = exactOrContains(setor, accepted);
  if (match === 'exact') return { points: 15, explanation: `Setor "${lead.setor}" esta no ICP.` };
  if (match === 'contains') return { points: 8, explanation: `Setor "${lead.setor}" contem termo do ICP.` };

  const related = RELATED_SECTORS.some(([left, right]) =>
    (setor.includes(left) && accepted.some((item) => item.includes(right))) ||
    (setor.includes(right) && accepted.some((item) => item.includes(left))),
  );
  if (related) return { points: 4, explanation: `Setor "${lead.setor}" e relacionado ao ICP.` };
  return { points: 0, explanation: 'Setor nao aderente ao ICP.' };
}

function portePoints(lead: Lead, icp: ICP) {
  const porte = normalize(lead.porte);
  const accepted = normalizedList(icp.porte);
  if (!porte || accepted.length === 0) return { points: 0, explanation: 'Porte ausente ou ICP sem porte configurado.' };
  if (accepted.includes(porte)) return { points: 10, explanation: `Porte "${lead.porte}" aceito pelo ICP.` };

  const leadIndex = PORTE_SCALE.indexOf(porte);
  const adjacent = accepted.some((item) => Math.abs(PORTE_SCALE.indexOf(item) - leadIndex) === 1);
  if (leadIndex >= 0 && adjacent) return { points: 5, explanation: `Porte "${lead.porte}" e adjacente ao ICP.` };
  return { points: 0, explanation: `Porte "${lead.porte ?? 'ausente'}" incompativel com ICP.` };
}

function cargoPoints(lead: Lead, icp: ICP) {
  const cargo = normalize(lead.contato_cargo);
  const accepted = normalizedList(icp.cargo_alvo);
  if (!cargo || accepted.length === 0) return { points: 0, explanation: 'Cargo ausente ou ICP sem cargo alvo.' };
  if (accepted.includes(cargo)) return { points: 12, explanation: `Cargo "${lead.contato_cargo}" e match exato.` };
  if (accepted.some((item) => cargo.includes(item) || item.includes(cargo))) {
    return { points: 8, explanation: `Cargo "${lead.contato_cargo}" contem termo alvo do ICP.` };
  }

  const related = CARGO_SYNONYMS.some((group) => group.includes(cargo) && group.some((item) => accepted.includes(normalize(item))));
  if (related || includesAny(cargo, ['diretor', 'head', 'gerente', 'cmo', 'ceo'])) {
    return { points: 3, explanation: `Cargo "${lead.contato_cargo}" e relacionado a decisor.` };
  }
  return { points: 0, explanation: `Cargo "${lead.contato_cargo ?? 'ausente'}" nao aderente.` };
}

function regionPoints(lead: Lead, icp: ICP) {
  const state = String(lead.estado ?? lead.regiao ?? '').toUpperCase().slice(0, 2);
  const accepted = (icp.regiao ?? []).map((item) => item.toUpperCase());
  const normalizedAccepted = normalizedList(icp.regiao);
  if (!state || accepted.length === 0) return { points: 0, explanation: 'Regiao ausente ou ICP sem regiao configurada.' };
  if (accepted.includes(state)) return { points: 8, explanation: `Estado/regiao "${state}" aceito pelo ICP.` };

  const regionName = Object.entries(STATE_REGIONS).find(([, states]) => states.includes(state))?.[0];
  if (regionName && normalizedAccepted.includes(regionName)) {
    return { points: 8, explanation: `Estado "${state}" pertence a regiao "${regionName}" do ICP.` };
  }

  const adjacent = regionName === 'sudeste' && normalizedAccepted.includes('sul');
  if (adjacent) return { points: 4, explanation: `Estado "${state}" e regiao adjacente ao ICP.` };
  return { points: 0, explanation: `Regiao "${lead.regiao ?? lead.estado ?? 'ausente'}" fora do ICP.` };
}

function employeePoints(lead: Lead, icp: ICP) {
  const employees = lead.funcionarios;
  if (typeof employees !== 'number') return { points: 0, explanation: 'Quantidade de funcionarios ausente.' };
  const min = icp.porte_funcionarios_min;
  const max = icp.porte_funcionarios_max;
  if (typeof min === 'number' && employees < min) {
    return employees >= min * 0.7
      ? { points: 4, explanation: `${employees} funcionarios esta abaixo, mas adjacente ao minimo ${min}.` }
      : { points: 0, explanation: `${employees} funcionarios abaixo do minimo ${min}.` };
  }
  if (typeof max === 'number' && employees > max) {
    return employees <= max * 1.3
      ? { points: 4, explanation: `${employees} funcionarios esta acima, mas adjacente ao maximo ${max}.` }
      : { points: 0, explanation: `${employees} funcionarios acima do maximo ${max}.` };
  }
  return { points: 7, explanation: `${employees} funcionarios dentro da faixa do ICP.` };
}

function emailPoints(lead: Lead) {
  if (lead.email_valido === 'safe') return { points: 10, explanation: 'Email validado como safe.' };
  if (lead.email_valido === 'catch_all') return { points: 5, explanation: 'Email catch-all recebe pontos parciais e penalidade de risco.' };
  return { points: 0, explanation: `Email ${lead.email_valido ?? 'nao_verificado'} nao pontua.` };
}

function digitalPresencePoints(lead: Lead) {
  if (lead.presenca_digital === 'forte' || (lead.site_url && lead.site_blog_ativo && (lead.site_tecnologias ?? []).length > 0)) {
    return { points: 8, explanation: 'Site ativo com blog/redes/tecnologias indica presenca digital forte.' };
  }
  if (lead.site_url || lead.presenca_digital === 'media') return { points: 5, explanation: 'Site ativo sem sinais completos.' };
  if (lead.fonte === 'google_maps' || lead.presenca_digital === 'fraca') return { points: 2, explanation: 'Presenca limitada via Google Maps.' };
  return { points: 0, explanation: 'Sem presenca digital observavel.' };
}

function activityPoints(lead: Lead, referenceDate: Date) {
  if (!lead.ultima_atividade) return { points: 0, explanation: 'Atividade recente ausente.' };
  const activity = new Date(lead.ultima_atividade);
  if (Number.isNaN(activity.getTime())) return { points: 0, explanation: 'Data de atividade invalida.' };
  const days = Math.floor((referenceDate.getTime() - activity.getTime()) / 86_400_000);
  if (days < 30) return { points: 7, explanation: `Ultima atividade ha ${days} dias.` };
  if (days < 90) return { points: 4, explanation: `Ultima atividade ha ${days} dias.` };
  if (days < 180) return { points: 2, explanation: `Ultima atividade ha ${days} dias.` };
  return { points: 0, explanation: `Ultima atividade ha ${days} dias.` };
}

function cadencePoints(cadencias: EmailCadencia[] | undefined) {
  const items = cadencias ?? [];
  if (items.some((item) => item.status === 'respondido')) return { points: 10, explanation: 'Lead respondeu a cadencia.' };
  const opens = items.filter((item) => item.status === 'aberto' || item.aberto_em).length;
  if (opens >= 3) return { points: 7, explanation: 'Lead abriu 3 ou mais emails.' };
  if (opens >= 1) return { points: 4, explanation: 'Lead abriu 1-2 emails.' };
  return { points: 0, explanation: 'Sem engajamento de cadencia registrado.' };
}

function enrichmentPoints(lead: Lead) {
  const fields = [
    lead.empresa_nome,
    lead.contato_nome,
    lead.contato_email,
    lead.contato_cargo,
    lead.setor,
    lead.porte,
    lead.estado ?? lead.regiao,
    lead.funcionarios,
    lead.site_url,
    lead.fonte,
  ];
  const filled = fields.filter((value) => value !== undefined && value !== null && String(value).trim() !== '').length;
  const ratio = filled / fields.length;
  if (ratio >= 0.95) return { points: 5, explanation: `${filled}/${fields.length} campos chave preenchidos.` };
  if (ratio >= 0.75) return { points: 3, explanation: `${filled}/${fields.length} campos chave preenchidos.` };
  if (ratio >= 0.5) return { points: 1, explanation: `${filled}/${fields.length} campos chave preenchidos.` };
  return { points: 0, explanation: `${filled}/${fields.length} campos chave preenchidos.` };
}

function keywordPoints(lead: Lead, icp: ICP) {
  const text = normalize([
    lead.headline,
    lead.notas,
    lead.setor,
    (lead.site_tecnologias ?? []).join(' '),
    lead.empresa_nome,
  ].filter(Boolean).join(' '));
  const hits = normalizedList(icp.keywords).filter((keyword) => text.includes(keyword)).length;
  if (hits >= 2) return { points: 3, explanation: `${hits} keywords do ICP encontradas.` };
  if (hits === 1) return { points: 1, explanation: '1 keyword do ICP encontrada.' };
  return { points: 0, explanation: 'Nenhuma keyword do ICP encontrada.' };
}

function siteScorePoints(lead: Lead) {
  const score = lead.site_pagespeed;
  const https = lead.site_https === true || lead.site_url?.startsWith('https://') === true;
  if (typeof score === 'number' && score > 70 && https) return { points: 5, explanation: `PageSpeed ${score} com HTTPS.` };
  if ((typeof score === 'number' && score > 50) || https) return { points: 3, explanation: `PageSpeed ${score ?? 'ausente'} ou HTTPS adequado.` };
  if (typeof score === 'number' && score > 30) return { points: 1, explanation: `PageSpeed ${score} baixo, mas observavel.` };
  return { points: 0, explanation: 'Sem score de site adequado.' };
}

function buildIcpMatch(lead: Lead, icp: ICP, baseScore: number): LeadIcpMatchResult {
  const searchable = normalize([
    lead.empresa_nome,
    lead.setor,
    lead.porte,
    lead.contato_cargo,
    lead.headline,
    lead.notas,
  ].filter(Boolean).join(' '));
  const exclusions = normalizedList(icp.exclusoes).filter((item) => searchable.includes(item));
  const minimum = icp.score_minimo ?? 60;
  const matched = exclusions.length === 0 && baseScore >= minimum;

  return {
    icp_id: matched ? icp.id ?? null : null,
    icp_nome: matched ? icp.nome : null,
    confidence: Number((baseScore / 100).toFixed(2)),
    matched,
    excluded: exclusions.length > 0,
    explanation: exclusions.length > 0
      ? `Lead bloqueado por exclusao do ICP: ${exclusions.join(', ')}.`
      : matched
        ? `Score ${baseScore} atingiu minimo ${minimum} do ICP "${icp.nome}".`
        : `Score ${baseScore} abaixo do minimo ${minimum} do ICP "${icp.nome}".`,
  };
}

function bonusRules(lead: Lead) {
  const bonus: LeadScoreResult['bonus'] = [];
  if ((lead.funcionarios ?? 0) > 10 && (lead.faturamento ?? 0) > 1_000_000) {
    bonus.push({ id: 'company_scale_revenue', points: 5, explanation: 'Empresa com mais de 10 funcionarios e faturamento acima de R$ 1M.' });
  }
  if ((lead.conexoes_comum ?? 0) >= 500) {
    bonus.push({ id: 'linkedin_connections', points: 3, explanation: 'Contato com 500+ conexoes no LinkedIn.' });
  }
  return bonus;
}

function penaltyRules(lead: Lead, icp: ICP) {
  const penalties: LeadScoreResult['penalties'] = [];
  if (lead.email_valido === 'catch_all') {
    penalties.push({ id: 'catch_all_email', points: -10, explanation: 'Email catch-all tem risco elevado.' });
  }
  if (normalize(lead.notas).includes('situacao cadastral: inapta') || normalize(lead.notas).includes('situacao cadastral: baixada')) {
    penalties.push({ id: 'inactive_company_registry', points: -15, explanation: 'Situacao cadastral inapta ou baixada.' });
  }
  const domain = lead.contato_email?.split('@')[1]?.toLowerCase();
  if (domain && FREE_EMAIL_DOMAINS.has(domain) && icp.dominio_email_permitido.includes('corporativo')) {
    penalties.push({ id: 'free_email_domain', points: -20, explanation: `Dominio ${domain} e gratuito e ICP exige email corporativo.` });
  }
  return penalties;
}

export function calculateLeadScore(lead: Lead, icp: ICP, options: LeadScoringOptions = {}): LeadScoreResult {
  const referenceDate = options.referenceDate ?? new Date();
  const pointResults = {
    aderencia_setor: sectorPoints(lead, icp),
    porte_empresa: portePoints(lead, icp),
    cargo_contato: cargoPoints(lead, icp),
    regiao: regionPoints(lead, icp),
    tamanho_empresa: employeePoints(lead, icp),
    qualidade_email: emailPoints(lead),
    presenca_digital: digitalPresencePoints(lead),
    atividade_recente: activityPoints(lead, referenceDate),
    engajamento_cadencia: cadencePoints(options.cadencias),
    enriquecimento_completo: enrichmentPoints(lead),
    fit_icp_keywords: keywordPoints(lead, icp),
    score_site: siteScorePoints(lead),
  } satisfies Record<LeadScoreRuleId, { points: number; explanation: string }>;

  const rules = RULES.map((rule) => ({
    ...rule,
    points: pointResults[rule.id].points,
    explanation: pointResults[rule.id].explanation,
  }));
  const bonus = bonusRules(lead);
  const penalties = penaltyRules(lead, icp);
  const rawScore =
    rules.reduce((sum, rule) => sum + rule.points, 0) +
    bonus.reduce((sum, item) => sum + item.points, 0) +
    penalties.reduce((sum, item) => sum + item.points, 0);
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));
  const icpMatch = buildIcpMatch(lead, icp, score);
  const scoreDetalhado = Object.fromEntries(rules.map((rule) => [rule.id, rule.points])) as LeadScoreResult['score_detalhado'];
  scoreDetalhado.bonus_total = bonus.reduce((sum, item) => sum + item.points, 0);
  scoreDetalhado.penalidade_total = penalties.reduce((sum, item) => sum + item.points, 0);

  return {
    score,
    score_detalhado: scoreDetalhado,
    rules,
    bonus,
    penalties,
    icp_match: icpMatch,
    qualifies: icpMatch.matched,
  };
}

export function calculateBestLeadScore(lead: Lead, icps: ICP[], options: LeadScoringOptions = {}) {
  const activeIcps = icps.filter((icp) => icp.ativo !== false);
  if (activeIcps.length === 0) return null;

  return activeIcps
    .map((icp) => ({ icp, result: calculateLeadScore(lead, icp, options) }))
    .sort((left, right) => {
      if (left.result.qualifies !== right.result.qualifies) return left.result.qualifies ? -1 : 1;
      return right.result.score - left.result.score;
    })[0]!;
}
