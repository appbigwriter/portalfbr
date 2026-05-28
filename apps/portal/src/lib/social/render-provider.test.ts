import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildSocialRenderHtml,
  listFormatCatalog,
  renderSocialArtefact,
  resolveSocialRenderProviderConfig,
} from './store-db';

const format = listFormatCatalog().find((item) => item.slug === 'ig-feed-square')!;
const brandPayload = {
  palette: {
    primary: '#123456',
    secondary: '#234567',
    accent: '#EC4899',
    background: '#123456',
    text: '#FFFFFF',
  },
  fonts: {
    heading: 'Inter',
    body: 'Inter',
  },
};
const job = {
  id: 'ccccccc3-cccc-4ccc-8ccc-ccccccccccc3',
  product_name: 'Portal Premium',
  headline: 'Cresca com consistencia',
  subheadline: 'Arte social pronta para cada formato.',
  cta_text: 'Conhecer',
};
const template = {
  id: 'bbbbbbb2-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
  version: 2,
};

describe('Social render provider', () => {
  afterEach(() => {
    delete process.env.HTMLCSSTOIMAGE_API_URL;
    delete process.env.HTMLCSSTOIMAGE_API_KEY;
    vi.restoreAllMocks();
  });

  it('uses configured HTMLCSStoImage before local PNG fallback', async () => {
    process.env.HTMLCSSTOIMAGE_API_URL = 'https://render.example/v1/image';
    process.env.HTMLCSSTOIMAGE_API_KEY = 'render-key';
    const providerPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(providerPng, { status: 200, headers: { 'content-type': 'image/png' } }),
    );

    const result = await renderSocialArtefact(format, brandPayload, job, template);
    const requestBody = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body)) as {
      html: string;
      viewport_width: number;
      viewport_height: number;
      format: string;
    };

    expect(resolveSocialRenderProviderConfig()).toEqual({
      url: 'https://render.example/v1/image',
      apiKey: 'render-key',
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      'https://render.example/v1/image',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          authorization: 'Bearer render-key',
          'content-type': 'application/json',
        }),
      }),
    );
    expect(requestBody).toEqual(expect.objectContaining({
      viewport_width: 1080,
      viewport_height: 1080,
      format: 'png',
    }));
    expect(requestBody.html).toContain('Cresca com consistencia');
    expect(requestBody.html).toContain('data-template-id="bbbbbbb2-bbbb-4bbb-8bbb-bbbbbbbbbbb2"');
    expect(result).toEqual({ buffer: providerPng, engine: 'htmlcsstoimage' });
  });

  it('falls back to deterministic local PNG when the provider is missing or fails', async () => {
    const missingConfig = await renderSocialArtefact(format, brandPayload, job, template);

    expect(missingConfig.engine).toBe('local_png_fallback');
    expect(missingConfig.fallbackReason).toContain('HTMLCSSTOIMAGE_API_URL');
    expect(missingConfig.buffer.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

    process.env.HTMLCSSTOIMAGE_API_URL = 'https://render.example/v1/image';
    process.env.HTMLCSSTOIMAGE_API_KEY = 'render-key';
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('unavailable', { status: 503 }));

    const failedProvider = await renderSocialArtefact(format, brandPayload, job, template);

    expect(failedProvider.engine).toBe('local_png_fallback');
    expect(failedProvider.fallbackReason).toBe('HTMLCSStoImage returned 503');
    expect(failedProvider.buffer.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  });

  it('escapes dynamic job text in provider HTML payloads', () => {
    const html = buildSocialRenderHtml(format, brandPayload, {
      ...job,
      headline: '<script>alert("x")</script>',
      cta_text: "Let's go",
    }, template);

    expect(html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
    expect(html).toContain('Let&#39;s go');
    expect(html).not.toContain('<script>');
  });
});
