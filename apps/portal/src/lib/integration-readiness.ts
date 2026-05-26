import { isDesignSocialWebhookSecretConfigured } from '@/lib/design/webhook-secret';

export type IntegrationReadinessStatus = 'configured' | 'degraded' | 'missing';
export type IntegrationReadinessOverall = 'ready' | 'degraded' | 'blocked';

export interface IntegrationReadinessItem {
  id: string;
  module: string;
  label: string;
  status: IntegrationReadinessStatus;
  requiredInConformantMode: boolean;
  evidence: string;
  missingEnv: string[];
}

export interface IntegrationReadinessReport {
  mode: 'local' | 'conformant';
  overall: IntegrationReadinessOverall;
  generatedAt: string;
  items: IntegrationReadinessItem[];
}

type EnvLike = Record<string, string | undefined>;

export function buildIntegrationReadinessReport(
  env: EnvLike = process.env,
  options: { conformantMode?: boolean; now?: () => Date } = {},
): IntegrationReadinessReport {
  const conformantMode = options.conformantMode ?? isConformantMode(env);
  const items: IntegrationReadinessItem[] = [
    mktClickBridgeReadiness(env),
    clickSalesWebhookReadiness(env),
    salesFinanceIntakeReadiness(env),
    designSocialWebhookReadiness(env),
    redacaoWordPressReadiness(env),
    videoFlowProductionRuntimeReadiness(env),
    mktLlmReadiness(env),
    supabaseRuntimeReadiness(env),
  ];
  const blockingItems = items.filter((item) =>
    item.requiredInConformantMode && (item.status === 'missing' || item.status === 'degraded'),
  );
  const degradedItems = items.filter((item) => item.status !== 'configured');

  return {
    mode: conformantMode ? 'conformant' : 'local',
    overall: conformantMode && blockingItems.length > 0 ? 'blocked' : degradedItems.length > 0 ? 'degraded' : 'ready',
    generatedAt: (options.now?.() ?? new Date()).toISOString(),
    items,
  };
}

function isConformantMode(env: EnvLike): boolean {
  return env.FBR_CONFORMANT_MODE === 'true' || env.NODE_ENV === 'production';
}

function mktClickBridgeReadiness(env: EnvLike): IntegrationReadinessItem {
  const baseUrlEnv = firstConfiguredEnv(env, ['NEXTAUTH_URL', 'APP_URL', 'NEXT_PUBLIC_APP_URL', 'VERCEL_URL']);
  const hasBridgeEndpoint = Boolean(env.MKT_CLICK_BRIDGE_URL?.trim() || baseUrlEnv);
  return {
    id: 'mkt-click-strategy-exported',
    module: 'mkt',
    label: 'MKT strategy.exported -> Click',
    status: hasBridgeEndpoint ? 'configured' : 'missing',
    requiredInConformantMode: true,
    evidence: hasBridgeEndpoint
      ? `Bridge endpoint resolves from ${env.MKT_CLICK_BRIDGE_URL?.trim() ? 'MKT_CLICK_BRIDGE_URL' : baseUrlEnv}.`
      : 'No explicit bridge endpoint or app base URL is configured.',
    missingEnv: hasBridgeEndpoint ? [] : ['MKT_CLICK_BRIDGE_URL or NEXTAUTH_URL/APP_URL/NEXT_PUBLIC_APP_URL/VERCEL_URL'],
  };
}

function clickSalesWebhookReadiness(env: EnvLike): IntegrationReadinessItem {
  const baseUrlEnv = firstConfiguredEnv(env, ['NEXTAUTH_URL', 'APP_URL', 'NEXT_PUBLIC_APP_URL', 'VERCEL_URL']);
  const missingEnv = [
    ...(env.CLICK_SALES_DEAL_CLOSED_URL?.trim() || baseUrlEnv ? [] : ['CLICK_SALES_DEAL_CLOSED_URL or app base URL']),
    ...(env.SALES_FBR_CLICK_WEBHOOK_SECRET?.trim() ? [] : ['SALES_FBR_CLICK_WEBHOOK_SECRET']),
  ];
  return {
    id: 'click-sales-deal-closed',
    module: 'click',
    label: 'Click deal.closed -> Sales',
    status: missingEnv.length === 0 ? 'configured' : 'missing',
    requiredInConformantMode: true,
    evidence: missingEnv.length === 0
      ? 'Sales endpoint and webhook secret are configured.'
      : 'Click can only record skipped delivery until endpoint and secret are configured.',
    missingEnv,
  };
}

function salesFinanceIntakeReadiness(env: EnvLike): IntegrationReadinessItem {
  const configured = Boolean(env.SALES_FINANCE_INTAKE_URL?.trim());
  return {
    id: 'sales-finance-intake',
    module: 'sales',
    label: 'Sales revenue -> Finance intake',
    status: configured ? 'configured' : 'missing',
    requiredInConformantMode: true,
    evidence: configured
      ? 'Finance intake endpoint is configured.'
      : 'Sales Finance bridge can only report skipped intake while endpoint is absent.',
    missingEnv: configured ? [] : ['SALES_FINANCE_INTAKE_URL'],
  };
}

function designSocialWebhookReadiness(env: EnvLike): IntegrationReadinessItem {
  const configured = isDesignSocialWebhookSecretConfigured(env);
  return {
    id: 'design-social-brand-kit',
    module: 'design',
    label: 'Design brand_kit.updated -> Social',
    status: configured ? 'configured' : 'degraded',
    requiredInConformantMode: true,
    evidence: configured
      ? 'Design Social webhook signatures use DESIGN_SOCIAL_WEBHOOK_SECRET.'
      : 'Design Social webhook signatures use local-dev fallback until the secret is configured.',
    missingEnv: configured ? [] : ['DESIGN_SOCIAL_WEBHOOK_SECRET'],
  };
}

function redacaoWordPressReadiness(env: EnvLike): IntegrationReadinessItem {
  const apiUrlEnv = firstConfiguredEnv(env, ['REDACAO_WORDPRESS_API_URL', 'WORDPRESS_API_URL', 'WP_API_URL']);
  const userEnv = firstConfiguredEnv(env, ['REDACAO_WORDPRESS_USERNAME', 'WORDPRESS_USERNAME', 'WP_USERNAME']);
  const appPasswordEnv = firstConfiguredEnv(env, [
    'REDACAO_WORDPRESS_APP_PASSWORD',
    'WORDPRESS_APP_PASSWORD',
    'WP_APP_PASSWORD',
  ]);
  const missingEnv = [
    ...(apiUrlEnv ? [] : ['REDACAO_WORDPRESS_API_URL or WORDPRESS_API_URL/WP_API_URL']),
    ...(userEnv ? [] : ['REDACAO_WORDPRESS_USERNAME or WORDPRESS_USERNAME/WP_USERNAME']),
    ...(appPasswordEnv ? [] : ['REDACAO_WORDPRESS_APP_PASSWORD or WORDPRESS_APP_PASSWORD/WP_APP_PASSWORD']),
  ];

  return {
    id: 'redacao-wordpress-publishing',
    module: 'redacao',
    label: 'Redacao WordPress publishing',
    status: missingEnv.length === 0 ? 'configured' : 'missing',
    requiredInConformantMode: true,
    evidence: missingEnv.length === 0
      ? `WordPress REST publishing can authenticate with ${apiUrlEnv}, ${userEnv}, and ${appPasswordEnv}.`
      : 'Redacao cannot claim PRD publishing readiness until WordPress REST URL, username, and application password are configured.',
    missingEnv,
  };
}

function videoFlowProductionRuntimeReadiness(env: EnvLike): IntegrationReadinessItem {
  const missingEnv = [
    ...(env.REDIS_URL?.trim() ? [] : ['REDIS_URL']),
    ...(env.FBR_SOCIAL_API_URL?.trim() ? [] : ['FBR_SOCIAL_API_URL']),
    ...(env.FBR_SOCIAL_API_KEY?.trim() ? [] : ['FBR_SOCIAL_API_KEY']),
  ];

  return {
    id: 'videoflow-production-runtime',
    module: 'videoflow',
    label: 'VideoFlow production queue and Social handoff',
    status: missingEnv.length === 0 ? 'configured' : 'missing',
    requiredInConformantMode: true,
    evidence: missingEnv.length === 0
      ? 'VideoFlow can use Redis production queues and send publication packages to FBR-Social.'
      : 'VideoFlow cannot claim PRD production runtime readiness until Redis queue and FBR-Social handoff env are configured.',
    missingEnv,
  };
}

function mktLlmReadiness(env: EnvLike): IntegrationReadinessItem {
  const configuredEnv = firstConfiguredEnv(env, ['OPENROUTER_API_KEY', 'ZAI_API_KEY', 'OPENAI_API_KEY']);
  return {
    id: 'mkt-llm-provider',
    module: 'mkt',
    label: 'MKT LLM provider',
    status: configuredEnv ? 'configured' : 'degraded',
    requiredInConformantMode: true,
    evidence: configuredEnv
      ? `MKT chat/workers can use ${configuredEnv}.`
      : 'MKT chat/workers fall back locally when no LLM provider key is configured.',
    missingEnv: configuredEnv ? [] : ['OPENROUTER_API_KEY or ZAI_API_KEY or OPENAI_API_KEY'],
  };
}

function supabaseRuntimeReadiness(env: EnvLike): IntegrationReadinessItem {
  const missingEnv = [
    ...(env.SUPABASE_URL?.trim() ? [] : ['SUPABASE_URL']),
    ...(env.SUPABASE_SERVICE_ROLE_KEY?.trim() || env.SUPABASE_ANON_KEY?.trim()
      ? []
      : ['SUPABASE_SERVICE_ROLE_KEY or SUPABASE_ANON_KEY']),
  ];
  return {
    id: 'supabase-runtime-storage',
    module: 'platform',
    label: 'Supabase data/storage runtime',
    status: missingEnv.length === 0 ? 'configured' : 'missing',
    requiredInConformantMode: true,
    evidence: missingEnv.length === 0
      ? 'Supabase URL and server key are configured for persisted runtime paths.'
      : 'Persisted runtime, storage, audit, and rate-limit helpers cannot operate without Supabase env.',
    missingEnv,
  };
}

function firstConfiguredEnv(env: EnvLike, keys: string[]): string | null {
  return keys.find((key) => Boolean(env[key]?.trim())) ?? null;
}
