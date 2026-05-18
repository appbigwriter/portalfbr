import { headers } from 'next/headers';

/**
 * Constrói a URL absoluta para chamadas internas (self-proxy) 
 * detectando automaticamente o host e a porta atual.
 */
export async function getInternalApiUrl(path: string): Promise<string> {
  let host: string;
  let protocol: 'http' | 'https';

  try {
    // Try to get headers (server-side)
    const headerHeaders = await headers();
    host = headerHeaders.get('host') || 'localhost:3000';
  } catch {
    // If headers are not available (client-side), use window.location
    if (typeof window !== 'undefined') {
      host = window.location.host;
      protocol = window.location.protocol.replace(':', '') as 'http' | 'https';
    } else {
      host = 'localhost:3000';
      protocol = 'http';
    }
  }

  if (!protocol) {
    protocol = host.includes('localhost') ? 'http' : 'https';
  }
  
  // Garante que o path comece com /
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  
  return `${protocol}://${host}${normalizedPath}`;
}
