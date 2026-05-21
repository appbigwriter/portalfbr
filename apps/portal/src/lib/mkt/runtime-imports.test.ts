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

describe('MKT runtime persistent store imports', () => {
  it('keeps workers and importer on store-db instead of the legacy store module', () => {
    for (const file of runtimeFiles) {
      const source = readFileSync(join(process.cwd(), file), 'utf8');

      expect(source).not.toMatch(/from ['"]\.\.?\/store['"]/);
      expect(source).toMatch(/from ['"]\.\.?\/store-db['"]/);
    }
  });
});
