import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildSalesMediaKitPdfBuffer, buildSalesMediaKitStoragePath } from './store';

describe('Sales production store runtime guards', () => {
  it('does not use random values for fallback company identifiers', () => {
    const source = readFileSync(join(process.cwd(), 'src/lib/sales/store.ts'), 'utf8');

    expect(source).not.toContain('Math.random');
    expect(source).toContain('empresa-alpha-${dummyId.slice(0, 8)}');
  });

  it('builds media kit artifacts from the PRD Supabase storage path instead of example domains', async () => {
    const source = readFileSync(join(process.cwd(), 'src/lib/sales/store.ts'), 'utf8');
    const companyId = '11111111-1111-4111-8111-111111111111';
    const mediaKitId = '22222222-2222-4222-8222-222222222222';
    const pdf = await buildSalesMediaKitPdfBuffer({
      kitId: mediaKitId,
      produtoId: '33333333-3333-4333-8333-333333333333',
      periodoInicio: '2026-05-01',
      periodoFim: '2026-06-15',
    });

    expect(source).not.toContain('storage.example.com');
    expect(source).not.toContain('share.example.com');
    expect(source).toContain("from(SALES_MEDIA_KITS_BUCKET)");
    expect(source).toContain('createSignedUrl');
    expect(buildSalesMediaKitStoragePath(companyId, mediaKitId)).toBe(`${companyId}/${mediaKitId}.pdf`);
    expect(pdf.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });
});
