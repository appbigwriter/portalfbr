import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildSocialWebhookSignature, getSocialTestCompanyIds, resetSocialStoreForTests } from '@/lib/social/store';

function request(path: string, init: RequestInit = {}) {
  const ids = getSocialTestCompanyIds();
  return new Request(`http://localhost${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      'x-user-id': ids.user,
      'x-user-role': 'admin',
      'x-workspace-id': ids.alpha,
      ...init.headers,
    },
  });
}

describe('Social proxy routes', () => {
  beforeEach(() => resetSocialStoreForTests());

  it('returns a dashboard snapshot aligned to the social PRD', async () => {
    const { GET } = await import('./dashboard/route');
    const response = await GET(request('/api/proxy/social/dashboard'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.dashboard.kpis.formatos_suportados).toBeGreaterThan(40);
    expect(body.dashboard.network_matrix).toHaveLength(8);
  });

  it('creates jobs and exports ZIP manifests', async () => {
    const jobs = await import('./jobs/route');
    const zip = await import('./gallery/zip/route');

    const created = await jobs.POST(request('/api/proxy/social/jobs', {
      method: 'POST',
      body: JSON.stringify({
        product_name: 'Studio Nova',
        brand_kit_id: 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
        content_type: 'promo',
        tone: 'direto',
        headline: 'Studio Nova na palma da mao',
        subheadline: 'Variantes para feed e status.',
        cta_text: 'Ver agora',
        target_networks: ['instagram', 'whatsapp'],
        format_slugs: ['ig-feed-square', 'wa-status'],
      }),
    }));
    const createdBody = await created.json();
    const exported = await zip.POST(request('/api/proxy/social/gallery/zip', {
      method: 'POST',
      body: JSON.stringify({ job_id: 'ccccccc3-cccc-4ccc-8ccc-ccccccccccc3' }),
    }));
    const exportedBody = await exported.json();

    expect(created.status).toBe(201);
    expect(createdBody.job.queue_position).toBeGreaterThan(0);
    expect(exported.status).toBe(200);
    expect(exportedBody.zip_name).toMatch(/_social\.zip$/);
    expect(exportedBody.storage_path).toBe(`social/${getSocialTestCompanyIds().alpha}/ccccccc3-cccc-4ccc-8ccc-ccccccccccc3/packages/${exportedBody.zip_name}`);
    expect(exportedBody.manifest.total_files).toBe(3);
  });

  it('blocks ZIP delivery when quality checks reject a selected artefact', async () => {
    const zip = await import('./gallery/zip/route');

    const blocked = await zip.POST(request('/api/proxy/social/gallery/zip', {
      method: 'POST',
      body: JSON.stringify({ job_id: 'ccccccc2-cccc-4ccc-8ccc-ccccccccccc2' }),
    }));
    const body = await blocked.json();

    expect(blocked.status).toBe(409);
    expect(body.message).toBe('ZIP package blocked by missing or rejected quality checks.');
  });

  it('guards template mutation for admin and versions templates on update', async () => {
    const createRoute = await import('./templates/route');
    const updateRoute = await import('./templates/[id]/route');
    const versionsRoute = await import('./templates/[id]/versions/route');

    const forbidden = await createRoute.POST(request('/api/proxy/social/templates', {
      method: 'POST',
      headers: { 'x-user-role': 'operator' },
      body: JSON.stringify({
        brand_kit_id: 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
        name: 'Blocked template',
        network: 'instagram',
        format_slug: 'ig-feed-square',
        content_type: 'promo',
        config: { layers: [{ id: 'background', type: 'background', x: 0, y: 0, width: '100%', height: '100%', safe_zone: false }] },
      }),
    }));

    expect(forbidden.status).toBe(403);

    const updated = await updateRoute.PUT(request('/api/proxy/social/templates/bbbbbbb2-bbbb-4bbb-8bbb-bbbbbbbbbbb2', {
      method: 'PUT',
      body: JSON.stringify({
        name: 'IG Square Launch v3',
        config: {
          layers: [
            { id: 'background', type: 'background', x: 0, y: 0, width: '100%', height: '100%', safe_zone: false },
            { id: 'headline', type: 'text', x: 'center', y: 'center', width: 860, safe_zone: true },
          ],
        },
      }),
    }), { params: Promise.resolve({ id: 'bbbbbbb2-bbbb-4bbb-8bbb-bbbbbbbbbbb2' }) });
    const updatedBody = await updated.json();
    const versions = await versionsRoute.GET(request('/api/proxy/social/templates/bbbbbbb2-bbbb-4bbb-8bbb-bbbbbbbbbbb2/versions'), {
      params: Promise.resolve({ id: 'bbbbbbb2-bbbb-4bbb-8bbb-bbbbbbbbbbb2' }),
    });
    const versionsBody = await versions.json();

    expect(updatedBody.template.version).toBe(3);
    expect(versionsBody.versions[0].version).toBe(3);
  });

  it('validates HMAC signatures and invalidates brand kit cache via webhook', async () => {
    const { POST } = await import('./webhooks/brand-kit-updated/route');
    const payload = JSON.stringify({
      event: 'brand_kit.updated',
      data: { brand_kit_id: 'aaaaaaa2-aaaa-4aaa-8aaa-aaaaaaaaaaa2', versao: 3 },
    });
    const invalid = await POST(new Request('http://localhost/api/proxy/social/webhooks/brand-kit-updated', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-webhook-signature': 'bad-signature' },
      body: payload,
    }));
    const valid = await POST(new Request('http://localhost/api/proxy/social/webhooks/brand-kit-updated', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-webhook-signature': buildSocialWebhookSignature(payload) },
      body: payload,
    }));
    const body = await valid.json();

    expect(invalid.status).toBe(401);
    expect(valid.status).toBe(200);
    expect(body).toMatchObject({
      invalidated: true,
      brand_kit_id: 'aaaaaaa2-aaaa-4aaa-8aaa-aaaaaaaaaaa2',
      affected_jobs: 1,
      affected_templates: 1,
    });
  });

  it('streams agent status as SSE', async () => {
    const { GET } = await import('./agent/stream/route');
    const response = await GET(request('/api/proxy/social/agent/stream'));
    const text = await response.text();
    const agentStatusEvent = text.split('\n\n').find((event) => event.includes('event: agent_status')) ?? '';
    const dataLine = agentStatusEvent.split('\n').find((line) => line.startsWith('data: '));
    const data = JSON.parse(dataLine?.slice(6) ?? '{}') as {
      source?: string;
      reconnect?: { mode?: string; persistentBootstrap?: boolean; retryMs?: number };
      events?: unknown[];
    };

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    expect(response.headers.get('cache-control')).toBe('no-cache, no-transform');
    expect(response.headers.get('x-accel-buffering')).toBe('no');
    expect(text).toContain('retry: 5000');
    expect(text).toContain('event: agent_status');
    expect(text.trim().endsWith('event: done\ndata: {}')).toBe(true);
    expect(data).toEqual(expect.objectContaining({
      source: 'persisted-social-agent-logs',
      reconnect: { mode: 'polling', retryMs: 5000, persistentBootstrap: true },
    }));
    expect(data.events?.length ?? 0).toBeLessThanOrEqual(5);
  });

  it('keeps the production Social agent SSE bootstrap company-scoped', () => {
    const source = readFileSync(join(process.cwd(), 'src/lib/social/store-db.ts'), 'utf8');

    expect(source).toContain("from('social_agent_logs')");
    expect(source).toContain(".eq('company_id', context.companyId)");
  });

  it('keeps production ZIP packages persisted with storage metadata', () => {
    const source = readFileSync(join(process.cwd(), 'src/lib/social/store-db.ts'), 'utf8');

    expect(source).toContain("from('social_delivery_packages')");
    expect(source).toContain("from('social_quality_checks')");
    expect(source).toContain("storage.from('social').download");
    expect(source).toContain("storage.from('social').upload");
    expect(source).toContain("contentType: 'application/zip'");
    expect(source).toContain('buildSocialPackageZipBuffer');
    expect(source).toContain("check.outcome === 'rejected'");
    expect(source).toContain('storage_path: storagePath');
    expect(source).toContain('ZIP package requires at least one approved artefact.');
  });

  it('materializes persisted render artifacts before storage-ready Social job states', () => {
    const source = readFileSync(join(process.cwd(), 'src/lib/social/store-db.ts'), 'utf8');
    const renderIndex = source.indexOf('ensureRenderedSocialArtifacts(supabase, context, existingRow)');
    const statusUpdateIndex = source.indexOf(".update({ status, updated_at: now() })");

    expect(source).toContain('requiresRenderedArtifacts(status)');
    expect(source).toContain("status === 'render'");
    expect(source).toContain("status === 'quality_check'");
    expect(source).toContain('ensureRenderedSocialArtifacts(supabase, context, existingRow)');
    expect(renderIndex).toBeGreaterThan(-1);
    expect(statusUpdateIndex).toBeGreaterThan(-1);
    expect(renderIndex).toBeLessThan(statusUpdateIndex);
    expect(source).toContain("from('social_templates')");
    expect(source).toContain("from('social_artes')");
    expect(source).toContain("from('social_quality_checks')");
    expect(source).toContain("storage.from('social').upload(filePath, renderBuffer");
    expect(source).toContain("contentType: 'image/png'");
    expect(source).toContain("event_type: 'arte_generated'");
    expect(source).toContain('renderSocialArtefact(format, brandPayload, job, template)');
    expect(source).toContain('resolveSocialRenderProviderConfig');
    expect(source).toContain('HTMLCSSTOIMAGE_API_URL');
    expect(source).toContain('HTMLCSSTOIMAGE_API_KEY');
    expect(source).toContain('render_engine: renderResult.engine');
    expect(source).toContain('fallback_reason: renderResult.fallbackReason');
    expect(source).not.toContain('via.placeholder');
  });

  it('keeps the production dashboard backed by persisted Social runtime tables', () => {
    const source = readFileSync(join(process.cwd(), 'src/lib/social/store-db.ts'), 'utf8');

    expect(source).toContain('listQualityChecks(context)');
    expect(source).toContain('listTemplates(context)');
    expect(source).toContain('listBrandKits(context)');
    expect(source).toContain('getAgentPanel(context)');
    expect(source).toContain("from('social_quality_checks')");
    expect(source).not.toContain('quality_checks: []');
    expect(source).not.toContain('templates: []');
    expect(source).not.toContain('brand_kits: []');
    expect(source).not.toContain('agent_slots: []');
    expect(source).not.toContain('agent_events: []');
    expect(source).not.toContain('redes_ativas: 1');
    expect(source).not.toContain('aprovadas: 0');
  });

  it('keeps Design brand-kit webhooks connected to persisted Social refresh state', () => {
    const source = readFileSync(join(process.cwd(), 'src/lib/social/store-db.ts'), 'utf8');

    expect(source).toContain('brand_kit_id: input.brand_kit_id');
    expect(source).not.toContain("brand_kit_id: '00000000-0000-0000-0000-000000000000'");
    expect(source).toContain("from('social_brand_kit_cache')");
    expect(source).toContain("from('social_templates')");
    expect(source).toContain("from('social_jobs')");
    expect(source).toContain('needs_refresh: true');
    expect(source).toContain("refresh_reason: refreshReason");
    expect(source).toContain(".not('status', 'in', '(\"pronta\",\"erro\")')");
    expect(source).not.toContain('00000000-0000-0000-0000-000000000000');
  });
});
