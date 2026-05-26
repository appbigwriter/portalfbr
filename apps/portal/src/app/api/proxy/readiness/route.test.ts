import { beforeEach, describe, expect, it } from 'vitest';
import { GET } from './route';

function request(url = 'http://localhost/api/proxy/readiness?mode=conformant', headers: Record<string, string> = {}) {
  return new Request(url, {
    headers: {
      'x-user-id': 'user-1',
      'x-company-id': 'company-1',
      ...headers,
    },
  });
}

describe('integration readiness route', () => {
  beforeEach(() => {
    delete process.env.MKT_CLICK_BRIDGE_URL;
    delete process.env.NEXTAUTH_URL;
    delete process.env.CLICK_SALES_DEAL_CLOSED_URL;
    delete process.env.SALES_FBR_CLICK_WEBHOOK_SECRET;
    delete process.env.SALES_FINANCE_INTAKE_URL;
    delete process.env.DESIGN_SOCIAL_WEBHOOK_SECRET;
    delete process.env.REDACAO_WORDPRESS_API_URL;
    delete process.env.REDACAO_WORDPRESS_USERNAME;
    delete process.env.REDACAO_WORDPRESS_APP_PASSWORD;
    delete process.env.REDIS_URL;
    delete process.env.FBR_SOCIAL_API_URL;
    delete process.env.FBR_SOCIAL_API_KEY;
    delete process.env.ZAI_API_KEY;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  });

  it('requires portal context headers before exposing integration readiness', async () => {
    const response = await GET(request('http://localhost/api/proxy/readiness', {
      'x-user-id': '',
      'x-company-id': '',
    }));
    const body = await response.json();

    expect(response.status).toBe(401);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(body).toEqual({
      code: 'UNAUTHORIZED_CONTEXT',
      message: 'X-User-Id and company/workspace headers are required.',
    });
  });

  it('reports missing required integrations as blocked in conformant mode', async () => {
    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(body).toEqual(expect.objectContaining({
      mode: 'conformant',
      overall: 'blocked',
    }));
    expect(body.items).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'mkt-click-strategy-exported', status: 'missing' }),
      expect.objectContaining({ id: 'design-social-brand-kit', status: 'degraded' }),
      expect.objectContaining({ id: 'redacao-wordpress-publishing', status: 'missing' }),
      expect.objectContaining({ id: 'videoflow-production-runtime', status: 'missing' }),
    ]));
  });

  it('reports configured readiness when required env exists', async () => {
    process.env.MKT_CLICK_BRIDGE_URL = 'https://portal.example/api/proxy/click/events';
    process.env.CLICK_SALES_DEAL_CLOSED_URL = 'https://portal.example/api/proxy/sales/webhooks/fbr-click/deal-closed';
    process.env.SALES_FBR_CLICK_WEBHOOK_SECRET = 'sales-click-secret';
    process.env.SALES_FINANCE_INTAKE_URL = 'https://portal.example/api/proxy/finance/intake/sales';
    process.env.DESIGN_SOCIAL_WEBHOOK_SECRET = 'design-social-secret';
    process.env.REDACAO_WORDPRESS_API_URL = 'https://news.example/wp-json/wp/v2';
    process.env.REDACAO_WORDPRESS_USERNAME = 'publisher';
    process.env.REDACAO_WORDPRESS_APP_PASSWORD = 'application-password';
    process.env.REDIS_URL = 'redis://queue.example:6379';
    process.env.FBR_SOCIAL_API_URL = 'https://social.example/api/packages';
    process.env.FBR_SOCIAL_API_KEY = 'social-api-key';
    process.env.ZAI_API_KEY = 'zai-key';
    process.env.SUPABASE_URL = 'https://supabase.example';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role';

    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.overall).toBe('ready');
    expect(body.items.every((item: { status: string }) => item.status === 'configured')).toBe(true);
  });
});
