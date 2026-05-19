import { getInternalApiUrl } from '../api-utils';
import type { Alerta, Artigo, DashboardKpis, FonteRSS, UGCSubmission } from './types';

async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) {
    throw new Error(`Proxy request failed: ${response.status}`);
  }

  const contentType = response.headers.get('content-type');
  if (!contentType?.includes('application/json')) {
    throw new Error(`Expected JSON response, got ${contentType}`);
  }

  return await response.json() as T;
}

async function buildProxyHeaders() {
  const forwarded = new Headers();
  
  // For client-side requests, we don't have access to headers
  // So we'll use default headers or pass minimal ones
  forwarded.set('content-type', 'application/json');
  
  return forwarded;
}

export async function getRedacaoDashboardFromPortal(): Promise<DashboardKpis> {
  const url = await getInternalApiUrl('/api/proxy/redacao/dashboard');
  const headers = await buildProxyHeaders();
  const response = await fetch(url, { headers });
  const body = await readJson<{ kpis: DashboardKpis }>(response);
  return body.kpis;
}

export async function getRedacaoArtigosFromPortal(query = ''): Promise<Artigo[]> {
  const url = await getInternalApiUrl(`/api/proxy/redacao/artigos${query}`);
  const headers = await buildProxyHeaders();
  const response = await fetch(url, { headers });
  const body = await readJson<{ artigos: Artigo[] }>(response);
  return body.artigos;
}

export async function getRedacaoPublicadosFromPortal(): Promise<Artigo[]> {
  const url = await getInternalApiUrl('/api/proxy/redacao/publicados');
  const headers = await buildProxyHeaders();
  const response = await fetch(url, { headers });
  const body = await readJson<{ publicados: Artigo[] }>(response);
  return body.publicados;
}

export async function getRedacaoFontesFromPortal(): Promise<FonteRSS[]> {
  const url = await getInternalApiUrl('/api/proxy/redacao/fontes');
  const headers = await buildProxyHeaders();
  const response = await fetch(url, { headers });
  const body = await readJson<{ fontes: FonteRSS[] }>(response);
  return body.fontes;
}

export async function getRedacaoUGCFromPortal(): Promise<UGCSubmission[]> {
  const url = await getInternalApiUrl('/api/proxy/redacao/ugc');
  const headers = await buildProxyHeaders();
  const response = await fetch(url, { headers });
  const body = await readJson<{ ugc: UGCSubmission[] }>(response);
  return body.ugc;
}

export async function getRedacaoAlertasFromPortal(): Promise<Alerta[]> {
  const url = await getInternalApiUrl('/api/proxy/redacao/alertas');
  const headers = await buildProxyHeaders();
  const response = await fetch(url, { headers });
  const body = await readJson<{ alertas: Alerta[] }>(response);
  return body.alertas;
}
