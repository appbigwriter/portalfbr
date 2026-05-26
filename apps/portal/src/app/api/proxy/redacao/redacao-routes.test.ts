import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetRedacaoStoreForTests } from '@/lib/redacao/store-db';
import { resetPortalNotificationsForTests } from '@/lib/portal-notifications';

function listRouteFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return listRouteFiles(path);
    return entry.name === 'route.ts' ? [path] : [];
  });
}

function request(path: string, init: RequestInit = {}) {
  return new Request(`http://localhost${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      'x-user-id': '33333333-3333-4333-8333-333333333333',
      'x-workspace-id': '11111111-1111-4111-8111-111111111111',
      ...init.headers,
    },
  });
}

describe('Redacao proxy routes', () => {
  beforeEach(() => {
    resetRedacaoStoreForTests();
    resetPortalNotificationsForTests();
  });

  afterEach(() => {
    delete process.env.REDACAO_WORDPRESS_URL;
    delete process.env.REDACAO_WORDPRESS_USERNAME;
    delete process.env.REDACAO_WORDPRESS_APPLICATION_PASSWORD;
    vi.restoreAllMocks();
  });

  it('keeps production routes on the persistent Redacao store boundary', () => {
    const routeRoot = join(process.cwd(), 'src', 'app', 'api', 'proxy', 'redacao');
    const routeFiles = listRouteFiles(routeRoot);

    expect(routeFiles.length).toBeGreaterThan(0);
    for (const file of routeFiles) {
      const source = readFileSync(file, 'utf8');
      const label = relative(process.cwd(), file);

      expect(source, label).not.toMatch(/@\/lib\/redacao\/store(?!-db)/);
      expect(source, label).not.toContain('fixtureStore');
      expect(source, label).not.toContain('resetRedacaoStoreForTests');
    }
  });

  it('keeps WordPress publication state represented in migrations', () => {
    const migration = readFileSync(
      join(process.cwd(), '..', '..', 'supabase', 'migrations', '20260522000004_create_redacao_wordpress_publications.sql'),
      'utf8',
    );

    expect(migration).toContain('CREATE TABLE IF NOT EXISTS redacao_wordpress_publications');
    expect(migration).toContain('wordpress_post_id');
    expect(migration).toContain("wordpress_status IN ('pending', 'published', 'failed')");
    expect(migration).toContain('ENABLE ROW LEVEL SECURITY');
  });

  it('exposes published, detail and stage-intervention routes aligned to the PRD', async () => {
    const publicados = await import('./publicados/route');
    const artigo = await import('./artigos/[id]/route');
    const etapa = await import('./artigos/[id]/etapa/route');

    const publicadosResponse = await publicados.GET(request('/api/proxy/redacao/publicados'));
    const publicadosBody = await publicadosResponse.json();
    const artigoResponse = await artigo.GET(request('/api/proxy/redacao/artigos/aaaa1111-aaaa-4aaa-8aaa-aaaaaaaaaa04'), {
      params: Promise.resolve({ id: 'aaaa1111-aaaa-4aaa-8aaa-aaaaaaaaaa04' }),
    });
    const artigoBody = await artigoResponse.json();
    const invalidTransition = await etapa.PATCH(
      request('/api/proxy/redacao/artigos/aaaa1111-aaaa-4aaa-8aaa-aaaaaaaaaa01/etapa', {
        method: 'PATCH',
        body: JSON.stringify({ etapa: 'coletado' }),
      }),
      { params: Promise.resolve({ id: 'aaaa1111-aaaa-4aaa-8aaa-aaaaaaaaaa01' }) },
    );

    expect(publicadosResponse.status).toBe(200);
    expect(publicadosBody.publicados.every((entry: { etapa: string }) => entry.etapa === 'publicado')).toBe(true);
    expect(artigoResponse.status).toBe(200);
    expect(artigoBody.artigo.id).toBe('aaaa1111-aaaa-4aaa-8aaa-aaaaaaaaaa04');
    expect(invalidTransition.status).toBe(400);
  });

  it('supports explicit UGC moderation and scoped alert resolution routes', async () => {
    const aceitar = await import('./ugc/[id]/aceitar/route');
    const rejeitar = await import('./ugc/[id]/rejeitar/route');
    const resolver = await import('./alertas/[id]/resolver/route');
    const alertas = await import('./alertas/route');

    const accepted = await aceitar.POST(request('/api/proxy/redacao/ugc/uuuu1111-uuuu-4uuu-8uuu-uuuuuuuuuuu1/aceitar', { method: 'POST' }), {
      params: Promise.resolve({ id: 'uuuu1111-uuuu-4uuu-8uuu-uuuuuuuuuuu1' }),
    });
    const acceptedBody = await accepted.json();
    const rejected = await rejeitar.POST(
      request('/api/proxy/redacao/ugc/uuuu1111-uuuu-4uuu-8uuu-uuuuuuuuuuu5/rejeitar', {
        method: 'POST',
        body: JSON.stringify({ motivo: 'Baixa relevancia editorial' }),
      }),
      { params: Promise.resolve({ id: 'uuuu1111-uuuu-4uuu-8uuu-uuuuuuuuuuu5' }) },
    );
    const resolved = await resolver.PATCH(request('/api/proxy/redacao/alertas/allll1111-alll-4all-8all-allllllllll2/resolver', { method: 'PATCH' }), {
      params: Promise.resolve({ id: 'allll1111-alll-4all-8all-allllllllll2' }),
    });
    const unresolvedOnly = await alertas.GET(request('/api/proxy/redacao/alertas'));
    const unresolvedBody = await unresolvedOnly.json();

    expect(accepted.status).toBe(200);
    expect(acceptedBody.ugc.status).toBe('aceito');
    expect(acceptedBody.artigo.etapa).toBe('coletado');
    expect(rejected.status).toBe(200);
    expect((await rejected.json()).ugc.status).toBe('rejeitado');
    expect(resolved.status).toBe(200);
    expect(unresolvedBody.alertas.every((entry: { resolvido: boolean }) => entry.resolvido === false)).toBe(true);
  });

  it('streams persisted alert snapshots with reconnect metadata and terminal event', async () => {
    const stream = await import('./alertas/stream/route');

    const response = await stream.GET(request('/api/proxy/redacao/alertas/stream'));
    const body = await response.text();
    const dataLine = body.split('\n').find((line) => line.startsWith('data: {'));
    const payload = JSON.parse(dataLine!.slice('data: '.length)) as {
      source: string;
      reconnect: { retryMs: number; persistentBootstrap: boolean };
      total: number;
      unresolved: number;
      alertas: Array<{ resolvido: boolean }>;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    expect(body).toContain('retry: 5000');
    expect(body).toContain('event: alertas_snapshot');
    expect(body).toContain('event: done');
    expect(payload.source).toBe('persisted-redacao-alertas');
    expect(payload.reconnect).toEqual({ mode: 'polling', retryMs: 5000, persistentBootstrap: true });
    expect(payload.total).toBe(payload.alertas.length);
    expect(payload.unresolved).toBe(payload.alertas.filter((alerta) => !alerta.resolvido).length);
    expect(payload.alertas.every((alerta) => alerta.resolvido === false)).toBe(true);
  });

  it('streams persisted article/agent log snapshots with reconnect metadata and terminal event', async () => {
    const etapa = await import('./artigos/[id]/etapa/route');
    const stream = await import('./agent-logs/stream/route');
    const artigoId = 'aaaa1111-aaaa-4aaa-8aaa-aaaaaaaaaa10';

    const updated = await etapa.PATCH(
      request(`/api/proxy/redacao/artigos/${artigoId}/etapa`, {
        method: 'PATCH',
        body: JSON.stringify({ etapa: 'redigido' }),
      }),
      { params: Promise.resolve({ id: artigoId }) },
    );
    const response = await stream.GET(request(`/api/proxy/redacao/agent-logs/stream?artigo_id=${artigoId}&agent=redacao.monitor`));
    const body = await response.text();
    const dataLine = body.split('\n').find((line) => line.startsWith('data: {'));
    const payload = JSON.parse(dataLine!.slice('data: '.length)) as {
      source: string;
      reconnect: { retryMs: number; persistentBootstrap: boolean };
      filters: { artigo_id: string; agent: string };
      total: number;
      logs: Array<{ artigo_id: string; event_type: string; agent_slot: string; message: string }>;
    };

    expect(updated.status).toBe(200);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    expect(body).toContain('retry: 5000');
    expect(body).toContain('event: logs_snapshot');
    expect(body).toContain('event: done');
    expect(payload.source).toBe('persisted-redacao-article-history');
    expect(payload.reconnect).toEqual({ mode: 'polling', retryMs: 5000, persistentBootstrap: true });
    expect(payload.filters).toEqual({ artigo_id: artigoId, agent: 'redacao.monitor' });
    expect(payload.total).toBe(1);
    expect(payload.logs[0]).toMatchObject({
      artigo_id: artigoId,
      event_type: 'etapa_change',
      agent_slot: 'redacao.monitor',
      message: 'Etapa alterada de coletado para redigido.',
    });
  });

  it('publishes an edited article through WordPress REST and persists publication evidence', async () => {
    process.env.REDACAO_WORDPRESS_URL = 'https://wp.facebrasil.test';
    process.env.REDACAO_WORDPRESS_USERNAME = 'publisher';
    process.env.REDACAO_WORDPRESS_APPLICATION_PASSWORD = 'app-password';
    const publish = await import('./artigos/[id]/publicar-wordpress/route');
    const stream = await import('./agent-logs/stream/route');
    const artigoId = 'aaaa1111-aaaa-4aaa-8aaa-aaaaaaaaaa04';

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ id: 912, link: 'https://wp.facebrasil.test/noticias/florida-dmv' }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      }),
    );

    const response = await publish.POST(
      request(`/api/proxy/redacao/artigos/${artigoId}/publicar-wordpress`, {
        method: 'POST',
        body: JSON.stringify({ status: 'publish' }),
      }),
      { params: Promise.resolve({ id: artigoId }) },
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://wp.facebrasil.test/wp-json/wp/v2/posts',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          authorization: expect.stringContaining('Basic '),
          'content-type': 'application/json',
        }),
        body: expect.stringContaining('"status":"publish"'),
      }),
    );
    expect(body.artigo).toMatchObject({
      id: artigoId,
      etapa: 'publicado',
      agente_atual: 'redacao.publisher',
      url_publicado: 'https://wp.facebrasil.test/noticias/florida-dmv',
      wordpress_post_id: 912,
      wordpress_status: 'published',
    });
    expect(body.publication).toMatchObject({
      artigo_id: artigoId,
      wordpress_post_id: 912,
      wordpress_status: 'published',
      wordpress_url: 'https://wp.facebrasil.test/noticias/florida-dmv',
      attempt: 1,
    });

    const logs = await stream.GET(request(`/api/proxy/redacao/agent-logs/stream?artigo_id=${artigoId}&agent=redacao.publisher`));
    const logsBody = await logs.text();
    expect(logsBody).toContain('wordpress_published');
    expect(logsBody).toContain('Artigo publicado no WordPress.');
  });

  it('fans out terminal Redacao error alerts to portal notifications with one-hour dedupe', async () => {
    process.env.REDACAO_WORDPRESS_URL = 'https://wp.facebrasil.test';
    process.env.REDACAO_WORDPRESS_USERNAME = 'publisher';
    process.env.REDACAO_WORDPRESS_APPLICATION_PASSWORD = 'app-password';
    const publish = await import('./artigos/[id]/publicar-wordpress/route');
    const notifications = await import('../notificacoes/route');
    const alertas = await import('./alertas/route');
    const artigoId = 'aaaa1111-aaaa-4aaa-8aaa-aaaaaaaaaa04';

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ message: 'Application password revoked' }), {
        status: 503,
        headers: { 'content-type': 'application/json' },
      }),
    );

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await publish.POST(
        request(`/api/proxy/redacao/artigos/${artigoId}/publicar-wordpress`, {
          method: 'POST',
          body: JSON.stringify({ status: 'publish' }),
        }),
        { params: Promise.resolve({ id: artigoId }) },
      );
      expect(response.status).toBe(503);
    }

    const duplicate = await notifications.POST(request('/api/proxy/notificacoes', {
      method: 'POST',
      body: JSON.stringify({
        modulo: 'redacao',
        tipo: 'falha_agente',
        titulo: 'Alerta critico da Redacao',
        mensagem: 'Falha ao publicar artigo no WordPress: duplicado',
        link: '/redacao/alertas?nivel=error&tipo=falha_agente',
        referencia_id: artigoId,
      }),
    }));

    const alertaResponse = await alertas.GET(request('/api/proxy/redacao/alertas?nivel=error&tipo=falha_agente'));
    const alertaBody = await alertaResponse.json();
    const notificationsResponse = await notifications.GET(request('/api/proxy/notificacoes?modulo=redacao&unread=true'));
    const notificationsBody = await notificationsResponse.json();

    expect(duplicate.status).toBe(200);
    expect((await duplicate.json()).deduped).toBe(true);
    expect(alertaBody.alertas.filter((alerta: { artigo_id?: string }) => alerta.artigo_id === artigoId)).toHaveLength(1);
    expect(notificationsResponse.status).toBe(200);
    expect(notificationsBody.notifications).toHaveLength(1);
    expect(notificationsBody.notifications[0]).toMatchObject({
      modulo: 'redacao',
      tipo: 'falha_agente',
      titulo: 'Alerta critico da Redacao',
      referenciaId: artigoId,
      lida: false,
      deliveryStatus: 'sent',
      retryCount: 0,
      link: '/redacao/alertas?nivel=error&tipo=falha_agente',
    });
  });

  it('imports RSS items into collected article candidates and dedupes existing source URLs', async () => {
    const rssImport = await import('./rss/import/route');
    const stream = await import('./agent-logs/stream/route');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(`
        <rss><channel>
          <item>
            <title>Novos parques tematicos em Orlando atraem publico recorde de familias brasileiras</title>
            <link>https://www.orlandosentinel.com/2026/05/07/theme-parks-brazilian-visitors-record/</link>
            <description>Duplicado por URL ja coletada.</description>
          </item>
          <item>
            <title>Consulado brasileiro em Orlando amplia mutirao de atendimento</title>
            <link>https://www.orlandosentinel.com/2026/05/22/brazilian-consulate-orlando-mutirao/</link>
            <description><![CDATA[Mutirao consular amplia vagas para a comunidade brasileira.]]></description>
          </item>
        </channel></rss>
      `, { status: 200, headers: { 'content-type': 'application/rss+xml' } }),
    );

    const response = await rssImport.POST(request('/api/proxy/redacao/rss/import', {
      method: 'POST',
      body: JSON.stringify({
        fonte_id: 'ffff1111-ffff-4fff-8fff-fffffffffff1',
        limit_per_fonte: 2,
      }),
    }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://www.orlandosentinel.com/rss2.0.xml',
      expect.objectContaining({ headers: expect.objectContaining({ accept: expect.stringContaining('application/rss+xml') }) }),
    );
    expect(body.result).toMatchObject({
      fontes_processadas: 1,
      artigos_criados: 1,
      duplicados: 1,
      falhas: [],
    });
    expect(body.result.artigos[0]).toMatchObject({
      titulo: 'Consulado brasileiro em Orlando amplia mutirao de atendimento',
      cidade: 'Orlando',
      tipo: 'noticia',
      fonte_nome: 'Orlando Sentinel RSS',
      fonte_url: 'https://www.orlandosentinel.com/2026/05/22/brazilian-consulate-orlando-mutirao/',
      etapa: 'coletado',
      agente_atual: 'redacao.monitor',
    });

    const logs = await stream.GET(request(`/api/proxy/redacao/agent-logs/stream?artigo_id=${body.result.artigos[0].id}&agent=redacao.monitor`));
    const logsBody = await logs.text();
    expect(logsBody).toContain('rss_imported');
    expect(logsBody).toContain('Artigo coletado via RSS.');
  });
});
