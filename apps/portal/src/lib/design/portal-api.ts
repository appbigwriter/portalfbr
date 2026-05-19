import { getInternalApiUrl } from '../api-utils';
import type { DesignModuleSnapshot, DesignWebhookPreview } from './types';
import type { ArvaAgent } from '@fbr/arva-integration';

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

export interface DesignPortalDashboardPayload {
  snapshot: DesignModuleSnapshot;
  available_agents: ArvaAgent[];
  webhook_previews: Record<string, DesignWebhookPreview>;
}

export async function getDesignDashboardFromPortal(): Promise<DesignPortalDashboardPayload> {
  const url = await getInternalApiUrl('/api/proxy/design/dashboard');
  const headers = await buildProxyHeaders();
  const response = await fetch(url, { headers });
  return readJson<DesignPortalDashboardPayload>(response);
}
