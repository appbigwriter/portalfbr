import { fileURLToPath } from 'node:url';
import { GET as listRedacaoArtigos } from '../app/api/proxy/redacao/artigos/route';
import { PATCH as updateRedacaoArtigoEtapa } from '../app/api/proxy/redacao/artigos/[id]/etapa/route';
import { POST as importRedacaoRss } from '../app/api/proxy/redacao/rss/import/route';
import type { EtapaArtigo } from '../lib/redacao/types';

const DEFAULT_IDLE_POLL_MS = 3000;
const DEFAULT_ERROR_POLL_MS = 5000;

const NEXT_ETAPA: Partial<Record<EtapaArtigo, EtapaArtigo>> = {
  coletado: 'redigido',
  redigido: 'com_midia',
  com_midia: 'editado',
};

export type RedacaoWorkerBatchOptions = {
  limit?: number;
  origin?: string;
  companyId?: string;
  userId?: string;
};

export type RedacaoWorkerBatchResult = {
  processed: number;
  results: Array<{ id: string; from: EtapaArtigo; to: EtapaArtigo }>;
};

export type RedacaoRssWorkerBatchResult = {
  fontes_processadas: number;
  artigos_criados: number;
  duplicados: number;
  falhas: Array<{ fonte_id?: string; url: string; message: string }>;
};

export async function runRedacaoWorkerBatch(options: RedacaoWorkerBatchOptions = {}): Promise<RedacaoWorkerBatchResult> {
  const origin = resolveWorkerOrigin(options.origin);
  const headers = buildWorkerHeaders(options);
  const pageSize = Math.max(1, options.limit ?? 5);
  const pendingEtapas = Object.keys(NEXT_ETAPA).join(',');

  const listResponse = await listRedacaoArtigos(new Request(
    new URL(`/api/proxy/redacao/artigos?etapa=${pendingEtapas}&page_size=${pageSize}`, origin),
    { headers },
  ));
  const listBody = await readJsonResponse(listResponse) as {
    artigos?: Array<{ id?: string; etapa?: EtapaArtigo }>;
  };
  if (!listResponse.ok) {
    throw new Error(responseMessage(listBody, `Redacao article batch failed with status ${listResponse.status}`));
  }

  const results: RedacaoWorkerBatchResult['results'] = [];
  for (const artigo of listBody.artigos ?? []) {
    if (!artigo.id || !artigo.etapa) continue;
    const nextEtapa = NEXT_ETAPA[artigo.etapa];
    if (!nextEtapa) continue;

    const updateResponse = await updateRedacaoArtigoEtapa(
      new Request(
        new URL(`/api/proxy/redacao/artigos/${artigo.id}/etapa`, origin),
        {
          body: JSON.stringify({ etapa: nextEtapa }),
          headers,
          method: 'PATCH',
        },
      ),
      { params: Promise.resolve({ id: artigo.id }) },
    );
    const updateBody = await readJsonResponse(updateResponse);
    if (!updateResponse.ok) {
      throw new Error(responseMessage(updateBody, `Redacao article ${artigo.id} stage update failed with status ${updateResponse.status}`));
    }
    results.push({ id: artigo.id, from: artigo.etapa, to: nextEtapa });
  }

  return { processed: results.length, results };
}

export async function runRedacaoRssImportBatch(
  options: RedacaoWorkerBatchOptions & { fonteId?: string; limitPerFonte?: number } = {},
): Promise<RedacaoRssWorkerBatchResult> {
  const origin = resolveWorkerOrigin(options.origin);
  const response = await importRedacaoRss(new Request(
    new URL('/api/proxy/redacao/rss/import', origin),
    {
      body: JSON.stringify({
        ...(options.fonteId ? { fonte_id: options.fonteId } : {}),
        ...(options.limitPerFonte ? { limit_per_fonte: options.limitPerFonte } : {}),
      }),
      headers: buildWorkerHeaders(options),
      method: 'POST',
    },
  ));
  const body = await readJsonResponse(response) as { result?: RedacaoRssWorkerBatchResult };
  if (!response.ok) {
    throw new Error(responseMessage(body, `Redacao RSS import failed with status ${response.status}`));
  }

  return body.result ?? { fontes_processadas: 0, artigos_criados: 0, duplicados: 0, falhas: [] };
}

export async function startRedacaoWorkerLoop(options: RedacaoWorkerBatchOptions & {
  idlePollMs?: number;
  errorPollMs?: number;
  shouldContinue?: () => boolean;
} = {}) {
  const idlePollMs = options.idlePollMs ?? DEFAULT_IDLE_POLL_MS;
  const errorPollMs = options.errorPollMs ?? DEFAULT_ERROR_POLL_MS;
  const shouldContinue = options.shouldContinue ?? (() => true);

  while (shouldContinue()) {
    try {
      const result = await runRedacaoWorkerBatch(options);
      if (result.processed === 0) {
        await sleep(idlePollMs);
      }
    } catch (error) {
      console.error('[FBR-Redacao Worker] Batch failed:', error);
      await sleep(errorPollMs);
    }
  }
}

function buildWorkerHeaders(options: RedacaoWorkerBatchOptions) {
  const companyId = options.companyId ?? process.env.REDACAO_WORKER_COMPANY_ID;
  const userId = options.userId ?? process.env.REDACAO_WORKER_USER_ID;

  if (!companyId || !userId) {
    throw new Error('REDACAO_WORKER_COMPANY_ID and REDACAO_WORKER_USER_ID are required for the Redacao worker context.');
  }

  return new Headers({
    'content-type': 'application/json',
    'x-company-id': companyId,
    'x-module-source': 'redacao-worker',
    'x-user-id': userId,
  });
}

function resolveWorkerOrigin(origin?: string) {
  const resolved = origin ?? process.env.REDACAO_WORKER_ORIGIN ?? process.env.APP_URL ?? process.env.NEXTAUTH_URL;
  if (!resolved) {
    throw new Error('REDACAO_WORKER_ORIGIN, APP_URL, or NEXTAUTH_URL is required for the Redacao worker route origin.');
  }

  return resolved;
}

async function readJsonResponse(response: Response) {
  return await response.json().catch(() => ({}));
}

function responseMessage(body: unknown, fallback: string) {
  if (!body || typeof body !== 'object') return fallback;
  const value = body as { message?: unknown; code?: unknown };
  return String(value.message ?? value.code ?? fallback);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isMainModule() {
  return Boolean(process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]);
}

if (isMainModule()) {
  void startRedacaoWorkerLoop();
}
