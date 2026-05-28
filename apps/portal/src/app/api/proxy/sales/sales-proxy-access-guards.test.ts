import { readdirSync, readFileSync, statSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const routeRoot = resolve(process.cwd(), 'src/app/api/proxy/sales');
const payloadScopedWebhookRoutes = new Set(['webhooks/fbr-design/criativo-aprovado/route.ts']);

function collectRouteFiles(dir: string): string[] {
  const files: string[] = [];

  for (const entry of readdirSync(dir)) {
    const fullPath = resolve(dir, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      files.push(...collectRouteFiles(fullPath));
      continue;
    }

    if (entry === 'route.ts') {
      files.push(fullPath);
    }
  }

  return files;
}

function routeKey(file: string) {
  return relative(routeRoot, file).split(sep).join('/');
}

describe('Sales proxy access guards', () => {
  const routeFiles = collectRouteFiles(routeRoot);

  it('keeps protected Sales proxy routes behind the shared request context', () => {
    const protectedRoutes = routeFiles.filter((file) => !payloadScopedWebhookRoutes.has(routeKey(file)));

    expect(protectedRoutes.length).toBeGreaterThan(0);

    for (const file of protectedRoutes) {
      const source = readFileSync(file, 'utf8');
      expect(source, routeKey(file)).toContain('contextOrResponse');
      expect(source, routeKey(file)).not.toContain('contextFromHeaders');
    }
  });

  it('keeps Sales proxy routes on facade boundaries without route-local runtime bypasses', () => {
    for (const file of routeFiles) {
      const source = readFileSync(file, 'utf8');

      expect(source, routeKey(file)).not.toContain('createSupabaseServerClient');
      expect(source, routeKey(file)).not.toMatch(/from ['"]@supabase\/supabase-js['"]/);
      expect(source, routeKey(file)).not.toMatch(/from ['"]@\/lib\/sales\/store-db['"]/);
      expect(source, routeKey(file)).not.toContain('resetSalesStoreForTests');
      expect(source, routeKey(file)).not.toContain('useFixtureStore');
      expect(source, routeKey(file)).not.toContain('testPartners');
      expect(source, routeKey(file)).not.toContain('testReceitas');
      expect(source, routeKey(file)).not.toContain('Math.random');
    }
  });

  it('keeps payload-scoped Sales webhooks signed and source constrained', () => {
    for (const key of payloadScopedWebhookRoutes) {
      const source = readFileSync(resolve(routeRoot, ...key.split('/')), 'utf8');

      expect(source, key).toContain('validateSales');
      expect(source, key).toContain('x-webhook-signature');
      expect(source, key).toContain('x-module-source');
      expect(source, key).toContain('WEBHOOK_SECRET_NOT_CONFIGURED');
    }
  });
});
