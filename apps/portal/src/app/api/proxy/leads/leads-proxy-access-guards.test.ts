import { readdirSync, readFileSync, statSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const routeRoot = resolve(process.cwd(), 'src/app/api/proxy/leads');
const publicReadOnlyRoutes = new Set(['pipeline-stages/route.ts']);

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

describe('Leads proxy access guards', () => {
  const routeFiles = collectRouteFiles(routeRoot);

  it('keeps every protected Leads proxy route behind the shared request context', () => {
    const protectedRoutes = routeFiles.filter((file) => !publicReadOnlyRoutes.has(routeKey(file)));

    expect(protectedRoutes.length).toBeGreaterThan(0);

    for (const file of protectedRoutes) {
      const source = readFileSync(file, 'utf8');
      expect(source, routeKey(file)).toContain('contextOrResponse');
      expect(source, routeKey(file)).not.toContain('contextFromHeaders');
    }
  });

  it('blocks legacy stores and direct Supabase access from Leads proxy routes', () => {
    for (const file of routeFiles) {
      const source = readFileSync(file, 'utf8');

      expect(source, routeKey(file)).not.toMatch(/from ['"]@\/lib\/leads\/store['"]/);
      expect(source, routeKey(file)).not.toMatch(/from ['"]@\/lib\/mkt\/store['"]/);
      expect(source, routeKey(file)).not.toContain('createSupabaseServerClient');
      expect(source, routeKey(file)).not.toMatch(/from ['"]@\/supabase\/supabase-js['"]/);
      expect(source, routeKey(file)).not.toMatch(/from ['"]@supabase\/supabase-js['"]/);
    }
  });
});
