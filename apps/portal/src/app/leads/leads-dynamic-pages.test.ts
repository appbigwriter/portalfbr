import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const serverDataPages = [
  'page.tsx',
  'agents/page.tsx',
  'campaigns/page.tsx',
  'domains/page.tsx',
  'icp/page.tsx',
  'pipeline/page.tsx',
  'reports/page.tsx',
];

describe('Leads server data pages', () => {
  it('keeps Supabase-backed pages out of static prerender', () => {
    for (const page of serverDataPages) {
      const source = readFileSync(join(process.cwd(), 'src/app/leads', page), 'utf8');
      expect(source).toContain("export const dynamic = 'force-dynamic';");
    }
  });
});
