import { headers } from 'next/headers';
import { getInternalApiUrl } from '../api-utils';
import type { SocialDashboardSnapshot } from './types';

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

  ['x-user-id', 'x-user-role', 'x-company-id', 'x-workspace-id', 'x-empresa-id', 'x-module-source'].forEach((key) => {
    const value = incoming.get(key);
    if (value) forwarded.set(key, value);
  });

  return forwarded;
}

export async function getSocialDashboardFromPortal(): Promise<SocialDashboardSnapshot> {
  const url = await getInternalApiUrl('/api/proxy/social/dashboard');
  const response = await fetch(url, { headers: await buildProxyHeaders() });
  const body = readJson<{ dashboard: SocialDashboardSnapshot }>(response);
  return body.then(data => data.dashboard);
}
