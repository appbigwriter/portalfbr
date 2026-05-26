import { describe, expect, it } from 'vitest';
import { buildIntegrationReadinessReport } from './integration-readiness';

const fixedNow = () => new Date('2026-05-21T19:30:00.000Z');

describe('integration readiness report', () => {
  it('blocks conformant mode when required bridge, webhook, storage, or provider env is missing', () => {
    const report = buildIntegrationReadinessReport({}, { conformantMode: true, now: fixedNow });

    expect(report).toMatchObject({
      mode: 'conformant',
      overall: 'blocked',
      generatedAt: '2026-05-21T19:30:00.000Z',
    });
    expect(report.items).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: 'mkt-click-strategy-exported',
        status: 'missing',
        missingEnv: ['MKT_CLICK_BRIDGE_URL or NEXTAUTH_URL/APP_URL/NEXT_PUBLIC_APP_URL/VERCEL_URL'],
      }),
      expect.objectContaining({
        id: 'design-social-brand-kit',
        status: 'degraded',
        missingEnv: ['DESIGN_SOCIAL_WEBHOOK_SECRET'],
      }),
      expect.objectContaining({
        id: 'redacao-wordpress-publishing',
        status: 'missing',
        missingEnv: [
          'REDACAO_WORDPRESS_API_URL or WORDPRESS_API_URL/WP_API_URL',
          'REDACAO_WORDPRESS_USERNAME or WORDPRESS_USERNAME/WP_USERNAME',
          'REDACAO_WORDPRESS_APP_PASSWORD or WORDPRESS_APP_PASSWORD/WP_APP_PASSWORD',
        ],
      }),
      expect.objectContaining({
        id: 'videoflow-production-runtime',
        status: 'missing',
        missingEnv: ['REDIS_URL', 'FBR_SOCIAL_API_URL', 'FBR_SOCIAL_API_KEY'],
      }),
      expect.objectContaining({
        id: 'supabase-runtime-storage',
        status: 'missing',
      }),
    ]));
  });

  it('marks required integrations configured when env can resolve the documented runtime contracts', () => {
    const report = buildIntegrationReadinessReport({
      MKT_CLICK_BRIDGE_URL: 'https://portal.example/api/proxy/click/events',
      CLICK_SALES_DEAL_CLOSED_URL: 'https://portal.example/api/proxy/sales/webhooks/fbr-click/deal-closed',
      SALES_FBR_CLICK_WEBHOOK_SECRET: 'sales-click-secret',
      SALES_FINANCE_INTAKE_URL: 'https://portal.example/api/proxy/finance/intake/sales',
      DESIGN_SOCIAL_WEBHOOK_SECRET: 'design-social-secret',
      REDACAO_WORDPRESS_API_URL: 'https://news.example/wp-json/wp/v2',
      REDACAO_WORDPRESS_USERNAME: 'publisher',
      REDACAO_WORDPRESS_APP_PASSWORD: 'application-password',
      REDIS_URL: 'redis://queue.example:6379',
      FBR_SOCIAL_API_URL: 'https://social.example/api/packages',
      FBR_SOCIAL_API_KEY: 'social-api-key',
      ZAI_API_KEY: 'zai-key',
      SUPABASE_URL: 'https://supabase.example',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role',
    }, { conformantMode: true, now: fixedNow });

    expect(report.overall).toBe('ready');
    expect(report.items.every((item) => item.status === 'configured')).toBe(true);
    expect(report.items.find((item) => item.id === 'mkt-llm-provider')?.evidence).toContain('ZAI_API_KEY');
  });

  it('accepts app base URL fallback for internal MKT and Click bridge endpoints', () => {
    const report = buildIntegrationReadinessReport({
      NEXTAUTH_URL: 'https://portal.example',
      SALES_FBR_CLICK_WEBHOOK_SECRET: 'sales-click-secret',
      SALES_FINANCE_INTAKE_URL: 'https://portal.example/api/proxy/finance/intake/sales',
      DESIGN_SOCIAL_WEBHOOK_SECRET: 'design-social-secret',
      WORDPRESS_API_URL: 'https://news.example/wp-json/wp/v2',
      WORDPRESS_USERNAME: 'publisher',
      WORDPRESS_APP_PASSWORD: 'application-password',
      REDIS_URL: 'redis://queue.example:6379',
      FBR_SOCIAL_API_URL: 'https://social.example/api/packages',
      FBR_SOCIAL_API_KEY: 'social-api-key',
      OPENAI_API_KEY: 'openai-key',
      SUPABASE_URL: 'https://supabase.example',
      SUPABASE_ANON_KEY: 'anon-key',
    }, { conformantMode: true, now: fixedNow });

    expect(report.overall).toBe('ready');
    expect(report.items.find((item) => item.id === 'mkt-click-strategy-exported')).toEqual(expect.objectContaining({
      status: 'configured',
      evidence: 'Bridge endpoint resolves from NEXTAUTH_URL.',
    }));
    expect(report.items.find((item) => item.id === 'click-sales-deal-closed')).toEqual(expect.objectContaining({
      status: 'configured',
    }));
  });
});
