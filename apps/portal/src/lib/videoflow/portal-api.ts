import { getInternalApiUrl } from '../api-utils';
import type { Concept, Production, TemplatePreset, VideoFlowDashboardKpis } from './types';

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

export interface VideoFlowPortalDashboardPayload {
  kpis: VideoFlowDashboardKpis;
  productions: Production[];
  templates: TemplatePreset[];
  concepts: Concept[];
}

export async function getVideoFlowDashboardFromPortal(): Promise<VideoFlowPortalDashboardPayload> {
  const url = await getInternalApiUrl('/api/proxy/videoflow/dashboard');
  const headers = await buildProxyHeaders();
  const response = await fetch(url, { headers });
  return readJson<VideoFlowPortalDashboardPayload>(response);
}
