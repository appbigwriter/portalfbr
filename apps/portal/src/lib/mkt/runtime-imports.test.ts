import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const runtimeFiles = [
  'src/lib/mkt/importer.ts',
  'src/lib/mkt/workers/extrator.ts',
  'src/lib/mkt/workers/estrategista.ts',
  'src/lib/mkt/workers/copy.ts',
  'src/lib/mkt/workers/calendario.ts',
];

const legacyWorkerEntryPoints = [
  'src/workers/mktWorker.ts',
];

describe('MKT runtime persistent store imports', () => {
  it('keeps workers and importer on store-db instead of the legacy store module', () => {
    for (const file of runtimeFiles) {
      const source = readFileSync(join(process.cwd(), file), 'utf8');

      expect(source).not.toMatch(/from ['"]\.\.?\/store['"]/);
      expect(source).toMatch(/from ['"]\.\.?\/store-db['"]/);
    }
  });

  it('keeps the legacy worker entrypoint as a thin adapter to the persisted worker route', () => {
    for (const file of legacyWorkerEntryPoints) {
      const source = readFileSync(join(process.cwd(), file), 'utf8');

      expect(source).toMatch(/processMktWorkerBatch/);
      expect(source).toMatch(/api\/proxy\/mkt\/worker\/route/);
      expect(source).not.toMatch(/@supabase\/supabase-js|openai|pdf-lib/);
      expect(source).not.toContain('00000000-0000-0000-0000-000000000000');
      expect(source).not.toMatch(/from ['"]\.\.?\/lib\/mkt\/store['"]/);
    }
  });
});
