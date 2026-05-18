import { headers } from 'next/headers';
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
  const incoming = await headers();
  const forwarded = new Headers();

  ['x-user-id', 'x-company-id', 'x-workspace-id', 'x-empresa-id', 'x-module-source'].forEach((key) => {
    const value = incoming.get(key);
    if (value) forwarded.set(key, value);
  });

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
  const response = await fetch(url, { headers: await buildProxyHeaders() });
  return readJson<VideoFlowPortalDashboardPayload>(response);
}
