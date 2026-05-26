import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const routeMocks = vi.hoisted(() => ({
  listRequest: null as Request | null,
  rssImportRequest: null as Request | null,
  updateRequests: [] as Request[],
  listRedacaoArtigos: vi.fn(async (request: Request) => {
    routeMocks.listRequest = request;
    return Response.json({
      artigos: [
        { id: 'aaaa1111-aaaa-4aaa-8aaa-aaaaaaaaaa01', etapa: 'coletado' },
        { id: 'aaaa1111-aaaa-4aaa-8aaa-aaaaaaaaaa02', etapa: 'redigido' },
      ],
    });
  }),
  updateRedacaoArtigoEtapa: vi.fn(async (request: Request) => {
    routeMocks.updateRequests.push(request);
    return Response.json({ artigo: { id: request.url.split('/').at(-2), etapa: 'redigido' } });
  }),
  importRedacaoRss: vi.fn(async (request: Request) => {
    routeMocks.rssImportRequest = request;
    return Response.json({ result: { fontes_processadas: 1, artigos_criados: 2, duplicados: 1, falhas: [] } });
  }),
}));

vi.mock('../app/api/proxy/redacao/artigos/route', () => ({
  GET: routeMocks.listRedacaoArtigos,
}));

vi.mock('../app/api/proxy/redacao/artigos/[id]/etapa/route', () => ({
  PATCH: routeMocks.updateRedacaoArtigoEtapa,
}));

vi.mock('../app/api/proxy/redacao/rss/import/route', () => ({
  POST: routeMocks.importRedacaoRss,
}));

import { runRedacaoRssImportBatch, runRedacaoWorkerBatch } from './redacaoWorker';

describe('Redacao standalone worker adapter', () => {
  beforeEach(() => {
    routeMocks.listRequest = null;
    routeMocks.rssImportRequest = null;
    routeMocks.updateRequests = [];
    routeMocks.listRedacaoArtigos.mockClear();
    routeMocks.updateRedacaoArtigoEtapa.mockClear();
    routeMocks.importRedacaoRss.mockClear();
    process.env.REDACAO_WORKER_COMPANY_ID = '11111111-1111-4111-8111-111111111111';
    process.env.REDACAO_WORKER_USER_ID = '33333333-3333-4333-8333-333333333333';
    process.env.REDACAO_WORKER_ORIGIN = 'https://portal.test';
  });

  it('delegates editorial stage work to persisted Redacao route contracts', async () => {
    const result = await runRedacaoWorkerBatch({ limit: 2 });

    expect(result).toEqual({
      processed: 2,
      results: [
        { id: 'aaaa1111-aaaa-4aaa-8aaa-aaaaaaaaaa01', from: 'coletado', to: 'redigido' },
        { id: 'aaaa1111-aaaa-4aaa-8aaa-aaaaaaaaaa02', from: 'redigido', to: 'com_midia' },
      ],
    });
    expect(routeMocks.listRedacaoArtigos).toHaveBeenCalledOnce();
    expect(routeMocks.updateRedacaoArtigoEtapa).toHaveBeenCalledTimes(2);
    expect(routeMocks.listRequest?.url).toBe('https://portal.test/api/proxy/redacao/artigos?etapa=coletado,redigido,com_midia&page_size=2');
    expect(routeMocks.listRequest?.headers.get('x-company-id')).toBe(process.env.REDACAO_WORKER_COMPANY_ID);
    expect(routeMocks.listRequest?.headers.get('x-user-id')).toBe(process.env.REDACAO_WORKER_USER_ID);
    expect(routeMocks.listRequest?.headers.get('x-module-source')).toBe('redacao-worker');
    await expect(routeMocks.updateRequests[0]?.json()).resolves.toEqual({ etapa: 'redigido' });
    await expect(routeMocks.updateRequests[1]?.json()).resolves.toEqual({ etapa: 'com_midia' });
  });

  it('delegates RSS intake to the persisted Redacao import route', async () => {
    const result = await runRedacaoRssImportBatch({
      fonteId: 'ffff1111-ffff-4fff-8fff-fffffffffff1',
      limitPerFonte: 3,
    });

    expect(result).toEqual({ fontes_processadas: 1, artigos_criados: 2, duplicados: 1, falhas: [] });
    expect(routeMocks.importRedacaoRss).toHaveBeenCalledOnce();
    expect(routeMocks.rssImportRequest?.url).toBe('https://portal.test/api/proxy/redacao/rss/import');
    expect(routeMocks.rssImportRequest?.headers.get('x-module-source')).toBe('redacao-worker');
    await expect(routeMocks.rssImportRequest?.json()).resolves.toEqual({
      fonte_id: 'ffff1111-ffff-4fff-8fff-fffffffffff1',
      limit_per_fonte: 3,
    });
  });

  it('blocks reintroducing the standalone OpenRouter/Supabase writer worker path', () => {
    const source = readFileSync(join(process.cwd(), 'src/workers/redacaoWorker.ts'), 'utf8');

    expect(source).toMatch(/api\/proxy\/redacao\/artigos\/route/);
    expect(source).toMatch(/api\/proxy\/redacao\/artigos\/\[id\]\/etapa\/route/);
    expect(source).toMatch(/api\/proxy\/redacao\/rss\/import\/route/);
    expect(source).not.toMatch(/@supabase\/supabase-js|new OpenAI|openrouter|redacao_jobs|redacao_artigos|supabase\.from/);
    expect(source).not.toContain('00000000-0000-0000-0000-000000000000');
  });
});
