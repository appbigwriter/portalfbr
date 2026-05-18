/**
 * Constrói a URL absoluta para chamadas internas (self-proxy) 
 * detectando automaticamente o host e a porta atual.
 */
export async function getInternalApiUrl(path: string): Promise<string> {
  let host: string;
  let protocol: 'http' | 'https';

  // Client-side only implementation
  if (typeof window !== 'undefined') {
    host = window.location.host;
    protocol = window.location.protocol.replace(':', '') as 'http' | 'https';
  } else {
    // Server-side fallback
    host = 'localhost:3000';
    protocol = 'http';
  }
  
  // Garante que o path começa com /
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  
  return `${protocol}://${host}${normalizedPath}`;
}
