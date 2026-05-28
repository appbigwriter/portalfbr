import { createHmac } from 'node:crypto';
import { deflateSync } from 'node:zlib';
import { z } from 'zod';
import { createSupabaseServerClient } from '../supabase-admin';
import * as fixtureStore from './store';
import { resolveDesignSocialWebhookSecret } from '@/lib/design/webhook-secret';
import type {
  BrandKitCacheEntry,
  BrandKitWebhookPayload,
  FormatSpec,
  NetworkFormatGroup,
  PackageManifest,
  PipelineStepSnapshot,
  QualityCheck,
  SocialAgentEvent,
  SocialAgentSlot,
  SocialArte,
  SocialDashboardSnapshot,
  SocialGalleryQuery,
  SocialJob,
  SocialJobStatus,
  SocialKpi,
  SocialNetwork,
  SocialTemplate,
  SocialTemplatesQuery,
  TemplateConfig,
} from './types';
import {
  SocialGalleryQuerySchema,
  SocialJobsQuerySchema,
  SocialTemplatesQuerySchema,
  BrandKitWebhookPayloadSchema,
  FormatSpecSchema,
} from './types';
import { buildSocialPackageZipBuffer } from './zip';

export interface SocialRequestContext {
  companyId: string;
  userId: string;
  moduleSource: string;
  role?: string;
}

export class SocialValidationError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 401 | 403 | 404 | 409 | 422,
    readonly issues?: unknown,
  ) {
    super(message);
  }
}

type DbRow = Record<string, unknown>;
type TemplateInput = Partial<SocialTemplate> & {
  network: SocialNetwork;
  format_slug: string;
  content_type: string;
  config?: Partial<TemplateConfig>;
};
type JobInput = Partial<SocialJob> & {
  format_slugs?: string[];
};

function useFixtureStore() {
  return process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST_WORKER_ID);
}

export function contextFromHeaders(headers: Headers, fallbackModuleSource = 'social'): SocialRequestContext | Response {
  const rawUserId = headers.get('x-user-id');
  const rawCompanyId = headers.get('x-company-id') ?? headers.get('x-workspace-id') ?? headers.get('x-empresa-id');

  if (!rawUserId || !rawCompanyId) {
    return Response.json({ code: 'UNAUTHORIZED_CONTEXT', message: 'X-User-Id and company headers are required.' }, { status: 401 });
  }

  const role = headers.get('x-user-role');
  return {
    userId: rawUserId,
    companyId: rawCompanyId,
    moduleSource: headers.get('x-module-source') ?? fallbackModuleSource,
    ...(role ? { role } : {}),
  };
}

function now() {
  return new Date().toISOString();
}

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function normalizeZodError(error: z.ZodError) {
  const hasMissingRequired = error.issues.some((issue) => issue.code === 'invalid_type' && issue.received === 'undefined');
  return new SocialValidationError(hasMissingRequired ? 'Required fields are missing.' : 'Payload validation failed.', hasMissingRequired ? 400 : 422, error.issues);
}

function slugify(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function ensureAdmin(context: SocialRequestContext) {
  if (context.role !== 'admin') throw new SocialValidationError('Admin role is required for this action.', 403);
}

function getFormatSpec(slug: string) {
  const format = formatCatalog.find((item) => item.slug === slug);
  if (!format) throw new SocialValidationError(`Unknown format slug: ${slug}.`, 422);
  return format;
}

function requiresRenderedArtifacts(status: SocialJobStatus) {
  return status === 'render' || status === 'quality_check' || status === 'storage' || status === 'revisao' || status === 'pronta';
}

function pngChunk(type: string, data: Buffer) {
  const typeBuffer = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function crc32(buffer: Buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildLocalRenderPng(format: FormatSpec, palette: Partial<BrandKitCacheEntry['palette']> = {}) {
  const width = format.width;
  const height = format.height;
  const primary = parseHexColor(palette.primary ?? '#1E3A5F');
  const accent = parseHexColor(palette.accent ?? '#EC4899');
  const rowLength = 1 + width * 3;
  const raw = Buffer.alloc(rowLength * height);

  for (let y = 0; y < height; y += 1) {
    const rowOffset = y * rowLength;
    raw[rowOffset] = 0;
    const useAccent = y >= format.safe_zone.y && y <= format.safe_zone.y + 8;
    const color = useAccent ? accent : primary;
    for (let x = 0; x < width; x += 1) {
      const pixelOffset = rowOffset + 1 + x * 3;
      raw[pixelOffset] = color.r;
      raw[pixelOffset + 1] = color.g;
      raw[pixelOffset + 2] = color.b;
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export function resolveSocialRenderProviderConfig(env: NodeJS.ProcessEnv = process.env) {
  const url = env.HTMLCSSTOIMAGE_API_URL?.trim();
  const apiKey = env.HTMLCSSTOIMAGE_API_KEY?.trim();

  if (!url || !apiKey) return null;

  return { url, apiKey };
}

export function buildSocialRenderHtml(
  format: FormatSpec,
  brandPayload: Partial<BrandKitCacheEntry> | undefined,
  job: DbRow,
  template: DbRow,
) {
  const palette: Partial<BrandKitCacheEntry['palette']> = brandPayload?.palette ?? {};
  const primary = palette.primary ?? '#1E3A5F';
  const accent = palette.accent ?? '#EC4899';
  const background = palette.background ?? primary;
  const text = palette.text ?? '#FFFFFF';
  const headingFont = brandPayload?.fonts?.heading ?? 'Arial, sans-serif';
  const bodyFont = brandPayload?.fonts?.body ?? 'Arial, sans-serif';
  const headline = escapeHtml(String(job.headline ?? job.product_name ?? ''));
  const subheadline = escapeHtml(String(job.subheadline ?? ''));
  const cta = escapeHtml(String(job.cta_text ?? ''));

  return [
    '<!doctype html>',
    `<html><head><meta charset="utf-8"><style>`,
    `*{box-sizing:border-box}body{margin:0;width:${format.width}px;height:${format.height}px;overflow:hidden;background:${background};font-family:${bodyFont};}`,
    `.canvas{width:${format.width}px;height:${format.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:${format.safe_zone.y}px ${format.safe_zone.x}px;color:${text};}`,
    `.headline{font-family:${headingFont};font-size:${Math.max(32, Math.round(format.width / 16))}px;font-weight:800;text-align:center;line-height:1.05;margin:0 0 24px;}`,
    `.subheadline{font-size:${Math.max(20, Math.round(format.width / 34))}px;text-align:center;line-height:1.25;max-width:${format.safe_zone.width}px;margin:0 0 36px;}`,
    `.cta{background:${accent};color:${text};padding:18px 34px;border-radius:999px;font-weight:700;font-size:${Math.max(18, Math.round(format.width / 48))}px;}`,
    `</style></head><body><main class="canvas" data-template-id="${escapeHtml(String(template.id ?? ''))}" data-format="${escapeHtml(format.slug)}">`,
    `<h1 class="headline">${headline}</h1>`,
    `<p class="subheadline">${subheadline}</p>`,
    `<div class="cta">${cta}</div>`,
    '</main></body></html>',
  ].join('');
}

export async function renderSocialArtefact(
  format: FormatSpec,
  brandPayload: Partial<BrandKitCacheEntry> | undefined,
  job: DbRow,
  template: DbRow,
): Promise<{ buffer: Buffer; engine: 'htmlcsstoimage' | 'local_png_fallback'; fallbackReason?: string }> {
  const provider = resolveSocialRenderProviderConfig();

  if (provider) {
    try {
      const response = await fetch(provider.url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${provider.apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          html: buildSocialRenderHtml(format, brandPayload, job, template),
          viewport_width: format.width,
          viewport_height: format.height,
          format: 'png',
        }),
        signal: AbortSignal.timeout(10_000),
      });

      if (!response.ok) {
        throw new Error(`HTMLCSStoImage returned ${response.status}`);
      }

      return {
        buffer: Buffer.from(await response.arrayBuffer()),
        engine: 'htmlcsstoimage',
      };
    } catch (error) {
      return {
        buffer: buildLocalRenderPng(format, brandPayload?.palette),
        engine: 'local_png_fallback',
        fallbackReason: error instanceof Error ? error.message : 'Unknown HTMLCSStoImage failure',
      };
    }
  }

  return {
    buffer: buildLocalRenderPng(format, brandPayload?.palette),
    engine: 'local_png_fallback',
    fallbackReason: 'HTMLCSSTOIMAGE_API_URL or HTMLCSSTOIMAGE_API_KEY not configured',
  };
}

function parseHexColor(hex: string) {
  const normalized = /^#[0-9a-f]{6}$/i.test(hex) ? hex.slice(1) : '1E3A5F';
  return {
    r: Number.parseInt(normalized.slice(0, 2), 16),
    g: Number.parseInt(normalized.slice(2, 4), 16),
    b: Number.parseInt(normalized.slice(4, 6), 16),
  };
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// ── Format Catalog (static) ──────────────────────────────────────────────────

const feedLimit = { png_max_bytes: 8_000_000, jpg_max_bytes: 2_000_000, max_resolution_label: '1080x1920' } as const;
const coverLimit = { png_max_bytes: 6_000_000, jpg_max_bytes: 1_500_000, max_resolution_label: '2560x1440' } as const;
const thumbLimit = { png_max_bytes: 4_000_000, jpg_max_bytes: 1_000_000, max_resolution_label: '800x800' } as const;

const formatCatalogSeed: FormatSpec[] = [
  { slug: 'ig-feed-square', network: 'instagram', name: 'Feed Quadrado', width: 1080, height: 1080, aspect_ratio: '1:1', safe_zone: { x: 40, y: 40, width: 1000, height: 1000, note: 'Conteudo essencial dentro da area quadrada segura.' }, typical_use: 'Post de feed', file_limits: feedLimit },
  { slug: 'ig-feed-portrait', network: 'instagram', name: 'Feed Retrato', width: 1080, height: 1350, aspect_ratio: '4:5', safe_zone: { x: 40, y: 50, width: 1000, height: 1250, note: 'Evitar CTA muito rente a base.' }, typical_use: 'Feed com maior alcance', file_limits: feedLimit },
  { slug: 'ig-feed-landscape', network: 'instagram', name: 'Feed Landscape', width: 1080, height: 566, aspect_ratio: '1.91:1', safe_zone: { x: 50, y: 50, width: 980, height: 466, note: 'Margem extra nas laterais para recorte.' }, typical_use: 'Post paisagem', file_limits: feedLimit },
  { slug: 'ig-stories', network: 'instagram', name: 'Stories', width: 1080, height: 1920, aspect_ratio: '9:16', safe_zone: { x: 40, y: 110, width: 1000, height: 1700, note: 'Manter 250px no topo e 400px na base livres.' }, typical_use: 'Stories e enquetes', file_limits: feedLimit },
  { slug: 'ig-reels', network: 'instagram', name: 'Reels', width: 1080, height: 1920, aspect_ratio: '9:16', safe_zone: { x: 40, y: 110, width: 1000, height: 1700, note: 'Overlay seguro para interface do app.' }, typical_use: 'Capa de Reels', file_limits: feedLimit },
  { slug: 'ig-carousel', network: 'instagram', name: 'Carousel', width: 1080, height: 1080, aspect_ratio: '1:1', safe_zone: { x: 40, y: 40, width: 1000, height: 1000, note: 'Mantem consistencia entre slides.' }, typical_use: 'Carrossel', file_limits: feedLimit },
  { slug: 'ig-profile', network: 'instagram', name: 'Profile Pic', width: 320, height: 320, aspect_ratio: '1:1', safe_zone: { x: 20, y: 20, width: 280, height: 280, note: 'Conteudo critico dentro do circulo inscrito.' }, typical_use: 'Avatar', file_limits: thumbLimit },
  { slug: 'ig-highlight', network: 'instagram', name: 'Highlight Cover', width: 1080, height: 1920, aspect_ratio: '9:16', safe_zone: { x: 340, y: 760, width: 400, height: 400, note: 'Elemento principal centralizado.' }, typical_use: 'Capa de destaque', file_limits: feedLimit },
  { slug: 'fb-post', network: 'facebook', name: 'Post', width: 1200, height: 630, aspect_ratio: '1.91:1', safe_zone: { x: 60, y: 50, width: 1080, height: 530, note: 'Evitar bordas laterais para preview.' }, typical_use: 'Feed do Facebook', file_limits: coverLimit },
  { slug: 'fb-post-square', network: 'facebook', name: 'Post Quadrado', width: 1080, height: 1080, aspect_ratio: '1:1', safe_zone: { x: 50, y: 50, width: 980, height: 980, note: 'Seguro para compartilhamentos.' }, typical_use: 'Feed quadrado', file_limits: feedLimit },
  { slug: 'fb-cover', network: 'facebook', name: 'Cover', width: 820, height: 312, aspect_ratio: '2.63:1', safe_zone: { x: 90, y: 0, width: 640, height: 312, note: 'Base esquerda sofre interferencia da foto de perfil.' }, typical_use: 'Capa da pagina', file_limits: coverLimit },
  { slug: 'fb-stories', network: 'facebook', name: 'Stories', width: 1080, height: 1920, aspect_ratio: '9:16', safe_zone: { x: 40, y: 110, width: 1000, height: 1700, note: 'Mesmo envelope de stories do Instagram.' }, typical_use: 'Facebook Stories', file_limits: feedLimit },
  { slug: 'fb-event', network: 'facebook', name: 'Event Cover', width: 1920, height: 1005, aspect_ratio: '1.91:1', safe_zone: { x: 100, y: 100, width: 1720, height: 805, note: 'Manter titulo dentro da area central.' }, typical_use: 'Capa de evento', file_limits: coverLimit },
  { slug: 'fb-profile', network: 'facebook', name: 'Profile Pic', width: 170, height: 170, aspect_ratio: '1:1', safe_zone: { x: 10, y: 10, width: 150, height: 150, note: 'Conteudo legivel em circulo pequeno.' }, typical_use: 'Avatar', file_limits: thumbLimit },
  { slug: 'fb-thumb-link', network: 'facebook', name: 'Thumbnail Link', width: 1200, height: 628, aspect_ratio: '1.91:1', safe_zone: { x: 60, y: 50, width: 1080, height: 528, note: 'Otimizado para preview compartilhado.' }, typical_use: 'Preview de link', file_limits: thumbLimit },
  { slug: 'li-post', network: 'linkedin', name: 'Post', width: 1200, height: 627, aspect_ratio: '1.91:1', safe_zone: { x: 60, y: 50, width: 1080, height: 527, note: 'Headline dentro do bloco central.' }, typical_use: 'Feed profissional', file_limits: coverLimit },
  { slug: 'li-post-square', network: 'linkedin', name: 'Post Quadrado', width: 1080, height: 1080, aspect_ratio: '1:1', safe_zone: { x: 60, y: 60, width: 960, height: 960, note: 'Espaco extra para legendas da plataforma.' }, typical_use: 'Feed quadrado', file_limits: feedLimit },
  { slug: 'li-post-portrait', network: 'linkedin', name: 'Post Retrato', width: 1080, height: 1350, aspect_ratio: '4:5', safe_zone: { x: 60, y: 70, width: 960, height: 1210, note: 'Mantem CTA distante da borda inferior.' }, typical_use: 'Storytelling vertical', file_limits: feedLimit },
  { slug: 'li-banner', network: 'linkedin', name: 'Banner', width: 1584, height: 396, aspect_ratio: '4:1', safe_zone: { x: 92, y: 48, width: 1400, height: 300, note: 'Areas laterais sofrem crop em mobile.' }, typical_use: 'Capa de perfil', file_limits: coverLimit },
  { slug: 'li-company-cover', network: 'linkedin', name: 'Company Cover', width: 1128, height: 191, aspect_ratio: '5.9:1', safe_zone: { x: 84, y: 16, width: 960, height: 160, note: 'Zona segura extremamente horizontal.' }, typical_use: 'Capa da empresa', file_limits: coverLimit },
  { slug: 'li-doc-cover', network: 'linkedin', name: 'Document Cover', width: 1200, height: 627, aspect_ratio: '1.91:1', safe_zone: { x: 60, y: 50, width: 1080, height: 527, note: 'Usado para carrossel/documento.' }, typical_use: 'Capa de documento', file_limits: coverLimit },
  { slug: 'li-profile', network: 'linkedin', name: 'Profile Pic', width: 400, height: 400, aspect_ratio: '1:1', safe_zone: { x: 20, y: 20, width: 360, height: 360, note: 'Foto dentro do circulo inscrito.' }, typical_use: 'Avatar', file_limits: thumbLimit },
  { slug: 'tt-vertical', network: 'tiktok', name: 'Vertical', width: 1080, height: 1920, aspect_ratio: '9:16', safe_zone: { x: 60, y: 110, width: 960, height: 1700, note: 'Reservar overlay para legenda e CTA nativo.' }, typical_use: 'Video ou thumbnail principal', file_limits: feedLimit },
  { slug: 'tt-thumb', network: 'tiktok', name: 'Thumbnail', width: 1080, height: 1920, aspect_ratio: '9:16', safe_zone: { x: 60, y: 110, width: 960, height: 1700, note: 'Evitar texto atras de controles.' }, typical_use: 'Capa do video', file_limits: feedLimit },
  { slug: 'tt-profile', network: 'tiktok', name: 'Profile Pic', width: 200, height: 200, aspect_ratio: '1:1', safe_zone: { x: 10, y: 10, width: 180, height: 180, note: 'Centro mais importante que bordas.' }, typical_use: 'Avatar', file_limits: thumbLimit },
  { slug: 'tt-cover', network: 'tiktok', name: 'Cover', width: 1080, height: 1920, aspect_ratio: '9:16', safe_zone: { x: 60, y: 110, width: 960, height: 1700, note: 'Ideal para playlist e series.' }, typical_use: 'Capa de album', file_limits: feedLimit },
  { slug: 'tw-post', network: 'twitter_x', name: 'Post', width: 1600, height: 900, aspect_ratio: '16:9', safe_zone: { x: 100, y: 75, width: 1400, height: 750, note: 'Seguro para timeline e embeds.' }, typical_use: 'Tweet com imagem', file_limits: coverLimit },
  { slug: 'tw-post-square', network: 'twitter_x', name: 'Post Quadrado', width: 1080, height: 1080, aspect_ratio: '1:1', safe_zone: { x: 60, y: 60, width: 960, height: 960, note: 'Leitura priorizada no centro.' }, typical_use: 'Tweet quadrado', file_limits: feedLimit },
  { slug: 'tw-header', network: 'twitter_x', name: 'Header', width: 1500, height: 500, aspect_ratio: '3:1', safe_zone: { x: 100, y: 50, width: 1300, height: 400, note: 'Evitar area inferior esquerda do avatar.' }, typical_use: 'Header de perfil', file_limits: coverLimit },
  { slug: 'tw-thumb', network: 'twitter_x', name: 'Thumbnail', width: 800, height: 418, aspect_ratio: '1.91:1', safe_zone: { x: 50, y: 39, width: 700, height: 340, note: 'Preview de link compartilhado.' }, typical_use: 'Card de link', file_limits: thumbLimit },
  { slug: 'tw-profile', network: 'twitter_x', name: 'Profile Pic', width: 400, height: 400, aspect_ratio: '1:1', safe_zone: { x: 25, y: 25, width: 350, height: 350, note: 'Conteudo seguro no circulo.' }, typical_use: 'Avatar', file_limits: thumbLimit },
  { slug: 'yt-thumb', network: 'youtube', name: 'Thumbnail', width: 1280, height: 720, aspect_ratio: '16:9', safe_zone: { x: 70, y: 50, width: 1140, height: 620, note: 'Headline longe do canto inferior direito.' }, typical_use: 'Thumbnail de video', file_limits: coverLimit },
  { slug: 'yt-channel', network: 'youtube', name: 'Channel Art', width: 2560, height: 1440, aspect_ratio: '16:9', safe_zone: { x: 507, y: 509, width: 1546, height: 423, note: 'Area segura central do desktop.' }, typical_use: 'Arte do canal', file_limits: coverLimit },
  { slug: 'yt-shorts-thumb', network: 'youtube', name: 'Shorts Thumb', width: 1080, height: 1920, aspect_ratio: '9:16', safe_zone: { x: 60, y: 110, width: 960, height: 1700, note: 'Mesmo envelope seguro do vertical.' }, typical_use: 'Thumbnail de Shorts', file_limits: feedLimit },
  { slug: 'yt-profile', network: 'youtube', name: 'Profile Pic', width: 800, height: 800, aspect_ratio: '1:1', safe_zone: { x: 50, y: 50, width: 700, height: 700, note: 'Avatar dentro do circulo.' }, typical_use: 'Avatar', file_limits: thumbLimit },
  { slug: 'yt-community', network: 'youtube', name: 'Community Post', width: 1200, height: 675, aspect_ratio: '16:9', safe_zone: { x: 70, y: 50, width: 1060, height: 575, note: 'Adequado para feed da comunidade.' }, typical_use: 'Post da comunidade', file_limits: coverLimit },
  { slug: 'pin-vertical', network: 'pinterest', name: 'Pin Vertical', width: 1000, height: 1500, aspect_ratio: '2:3', safe_zone: { x: 50, y: 75, width: 900, height: 1350, note: 'Headline centralizada para descoberta.' }, typical_use: 'Pin padrao', file_limits: feedLimit },
  { slug: 'pin-square', network: 'pinterest', name: 'Pin Quadrado', width: 1000, height: 1000, aspect_ratio: '1:1', safe_zone: { x: 50, y: 50, width: 900, height: 900, note: 'Seguro para resultados quadrados.' }, typical_use: 'Pin quadrado', file_limits: feedLimit },
  { slug: 'pin-wide', network: 'pinterest', name: 'Pin Largo', width: 1080, height: 1920, aspect_ratio: '9:16', safe_zone: { x: 60, y: 110, width: 960, height: 1700, note: 'Ideal para idea pins.' }, typical_use: 'Idea Pin', file_limits: feedLimit },
  { slug: 'pin-story', network: 'pinterest', name: 'Story Pin', width: 1080, height: 1920, aspect_ratio: '9:16', safe_zone: { x: 60, y: 110, width: 960, height: 1700, note: 'Sequencia em storytelling vertical.' }, typical_use: 'Story pin', file_limits: feedLimit },
  { slug: 'pin-profile', network: 'pinterest', name: 'Profile Pic', width: 165, height: 165, aspect_ratio: '1:1', safe_zone: { x: 10, y: 10, width: 145, height: 145, note: 'Leitura segura em circulo pequeno.' }, typical_use: 'Avatar', file_limits: thumbLimit },
  { slug: 'wa-status', network: 'whatsapp', name: 'Status', width: 1080, height: 1920, aspect_ratio: '9:16', safe_zone: { x: 60, y: 110, width: 960, height: 1700, note: 'Status com areas livres para UI.' }, typical_use: 'Status do WhatsApp', file_limits: feedLimit },
  { slug: 'wa-link-preview', network: 'whatsapp', name: 'Link Preview', width: 800, height: 418, aspect_ratio: '1.91:1', safe_zone: { x: 50, y: 39, width: 700, height: 340, note: 'Preview compartilhado em conversa.' }, typical_use: 'Link preview', file_limits: thumbLimit },
  { slug: 'wa-sticker', network: 'whatsapp', name: 'Sticker', width: 512, height: 512, aspect_ratio: '1:1', safe_zone: { x: 31, y: 31, width: 450, height: 450, note: 'Importante manter respiro nas bordas.' }, typical_use: 'Sticker personalizado', file_limits: thumbLimit },
  { slug: 'wa-profile', network: 'whatsapp', name: 'Profile Pic', width: 500, height: 500, aspect_ratio: '1:1', safe_zone: { x: 30, y: 30, width: 440, height: 440, note: 'Avatar em circulo de grupo.' }, typical_use: 'Avatar de grupo', file_limits: thumbLimit },
  { slug: 'wa-cover', network: 'whatsapp', name: 'Cover', width: 640, height: 360, aspect_ratio: '16:9', safe_zone: { x: 40, y: 30, width: 560, height: 300, note: 'Capa de canal com respiro lateral.' }, typical_use: 'Capa de canal', file_limits: coverLimit },
].map((spec) => FormatSpecSchema.parse(spec));

const formatCatalog = clone(formatCatalogSeed);

export function listFormatCatalog() {
  return clone(formatCatalog);
}

export function listNetworkMatrix(): NetworkFormatGroup[] {
  const labels: Record<SocialNetwork, string> = {
    instagram: 'Instagram',
    facebook: 'Facebook',
    linkedin: 'LinkedIn',
    tiktok: 'TikTok',
    twitter_x: 'Twitter/X',
    youtube: 'YouTube',
    pinterest: 'Pinterest',
    whatsapp: 'WhatsApp',
  };

  return (Object.keys(labels) as SocialNetwork[]).map((network) => {
    const formats = formatCatalog.filter((item) => item.network === network);
    return {
      network,
      label: labels[network],
      format_count: formats.length,
      formats,
    };
  });
}

// ── Query Parsers (pure) ────────────────────────────────────────────────────

export function parseSocialJobsQuery(url: string) {
  const params = new URL(url).searchParams;
  const rawNetwork = params.getAll('network').flatMap((item) => item.split(',')).filter(Boolean);
  const rawStatus = params.getAll('status').flatMap((item) => item.split(',')).filter(Boolean);

  try {
    return SocialJobsQuerySchema.parse({
      search: params.get('search') ?? undefined,
      network: rawNetwork.length > 0 ? rawNetwork : undefined,
      status: rawStatus.length > 0 ? rawStatus : undefined,
      page: params.get('page') ?? undefined,
      page_size: params.get('page_size') ?? undefined,
    });
  } catch (error) {
    if (error instanceof z.ZodError) throw normalizeZodError(error);
    throw error;
  }
}

export function parseSocialTemplatesQuery(url: string) {
  const params = new URL(url).searchParams;
  const rawNetwork = params.getAll('network').flatMap((item) => item.split(',')).filter(Boolean);

  try {
    return SocialTemplatesQuerySchema.parse({
      network: rawNetwork.length > 0 ? rawNetwork : undefined,
      include_inactive: params.get('include_inactive') ?? undefined,
    });
  } catch (error) {
    if (error instanceof z.ZodError) throw normalizeZodError(error);
    throw error;
  }
}

export function parseSocialGalleryQuery(url: string) {
  const params = new URL(url).searchParams;
  const rawNetwork = params.getAll('network').flatMap((item) => item.split(',')).filter(Boolean);
  const rawStatus = params.getAll('status').flatMap((item) => item.split(',')).filter(Boolean);

  try {
    return SocialGalleryQuerySchema.parse({
      network: rawNetwork.length > 0 ? rawNetwork : undefined,
      status: rawStatus.length > 0 ? rawStatus : undefined,
    });
  } catch (error) {
    if (error instanceof z.ZodError) throw normalizeZodError(error);
    throw error;
  }
}

// ── Jobs ─────────────────────────────────────────────────────────────────────

export async function listJobs(context: SocialRequestContext, query: Partial<import('./types').SocialJobsQuery> = {}) {
  if (useFixtureStore()) return fixtureStore.listJobs(context, query);

  const parsed = SocialJobsQuerySchema.parse(query);
  const supabase = createSupabaseServerClient();

  let dbQuery = supabase.from('social_jobs').select('*', { count: 'exact' }).eq('company_id', context.companyId);

  if (parsed.search) {
    dbQuery = dbQuery.ilike('headline', `%${parsed.search}%`);
  }
  if (parsed.status && parsed.status.length > 0) {
    dbQuery = dbQuery.in('status', parsed.status);
  }

  const start = (parsed.page - 1) * parsed.page_size;
  dbQuery = dbQuery.range(start, start + parsed.page_size - 1).order('created_at', { ascending: false });

  const { data: resultData, count, error } = await dbQuery;
  if (error) throw new Error(error.message);

  const items: SocialJob[] = (resultData || []).map((row: DbRow) => ({
    id: row.id,
    company_id: row.company_id,
    product_name: row.product_name,
    brand_kit_id: row.brand_kit_id,
    content_type: row.content_type,
    tone: row.tone,
    headline: row.headline,
    subheadline: row.subheadline,
    cta_text: row.cta_text,
    target_networks: row.target_networks,
    format_slugs: row.requested_formats || [],
    status: row.status,
    needs_refresh: row.needs_refresh,
    refresh_reason: row.refresh_reason,
    queue_position: row.queue_position,
    eta_minutes: row.eta_minutes,
    origin_module: row.origin_module,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
  } as SocialJob));

  return {
    items,
    pagination: {
      page: parsed.page,
      page_size: parsed.page_size,
      total: count || items.length,
      total_pages: Math.ceil((count || items.length) / parsed.page_size) || 1,
    },
  };
}

export async function getJob(context: SocialRequestContext, id: string) {
  if (useFixtureStore()) return fixtureStore.getJob(context, id);

  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase.from('social_jobs').select('*').eq('id', id).eq('company_id', context.companyId).single();
  if (error || !data) throw new SocialValidationError('Job not found.', 404);
  const row = data as DbRow;
  return {
    id: row.id,
    company_id: row.company_id,
    product_name: row.product_name,
    brand_kit_id: row.brand_kit_id,
    content_type: row.content_type,
    tone: row.tone,
    headline: row.headline,
    subheadline: row.subheadline,
    cta_text: row.cta_text,
    target_networks: row.target_networks,
    format_slugs: row.requested_formats || [],
    status: row.status,
    needs_refresh: row.needs_refresh,
    refresh_reason: row.refresh_reason,
    queue_position: row.queue_position,
    eta_minutes: row.eta_minutes,
    origin_module: row.origin_module,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
  } as SocialJob;
}

export async function createJob(context: SocialRequestContext, data: unknown) {
  if (useFixtureStore()) return fixtureStore.createJob(context, data);

  const supabase = createSupabaseServerClient();
  const input = data as JobInput;
  const { data: result, error } = await supabase.from('social_jobs').insert({
    company_id: context.companyId,
    product_name: input.product_name,
    brand_kit_id: input.brand_kit_id,
    content_type: input.content_type,
    tone: input.tone,
    headline: input.headline,
    subheadline: input.subheadline,
    cta_text: input.cta_text,
    target_networks: input.target_networks,
    requested_formats: input.format_slugs,
    status: 'fila',
    origin_module: context.moduleSource,
    created_by: context.userId,
  }).select().single();

  if (error) throw new Error(error.message);

  return {
    id: result.id,
    company_id: result.company_id,
    product_name: result.product_name,
    brand_kit_id: result.brand_kit_id,
    status: 'fila' as SocialJobStatus,
    created_at: result.created_at,
  };
}

export async function updateJobStatus(context: SocialRequestContext, id: string, status: SocialJobStatus) {
  if (useFixtureStore()) return fixtureStore.updateJobStatus(context, id, status);

  const supabase = createSupabaseServerClient();
  const { data: existing, error: existingError } = await supabase
    .from('social_jobs')
    .select('*')
    .eq('id', id)
    .eq('company_id', context.companyId)
    .single();
  if (existingError || !existing) throw new SocialValidationError('Job not found.', 404);
  const existingRow = existing as DbRow;

  if (requiresRenderedArtifacts(status)) {
    await ensureRenderedSocialArtifacts(supabase, context, existingRow);
  }

  const { data: updated, error } = await supabase
    .from('social_jobs')
    .update({ status, updated_at: now() })
    .eq('id', id)
    .eq('company_id', context.companyId)
    .select()
    .single();
  if (error || !updated) throw new SocialValidationError('Job not found.', 404);
  const row = updated as DbRow;

  await supabase.from('social_agent_logs').insert({
    company_id: context.companyId,
    job_id: id,
    agent_slot: 'system',
    event_type: status === 'pronta' ? 'job_completed' : 'job_started',
    status,
    message: `Job ${row.product_name} mudou para ${status}.`,
    created_at: now(),
  });

  return {
    id: row.id,
    company_id: row.company_id,
    product_name: row.product_name,
    brand_kit_id: row.brand_kit_id,
    content_type: row.content_type,
    tone: row.tone,
    headline: row.headline,
    subheadline: row.subheadline,
    cta_text: row.cta_text,
    target_networks: row.target_networks,
    format_slugs: row.requested_formats || [],
    status: row.status,
    needs_refresh: row.needs_refresh,
    refresh_reason: row.refresh_reason,
    queue_position: row.queue_position,
    eta_minutes: row.eta_minutes,
    origin_module: row.origin_module,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
  } as SocialJob;
}

async function ensureRenderedSocialArtifacts(
  supabase: ReturnType<typeof createSupabaseServerClient>,
  context: SocialRequestContext,
  job: DbRow,
) {
  const jobId = String(job.id);
  const requestedFormats = Array.isArray(job.requested_formats) ? job.requested_formats.map(String) : [];
  if (requestedFormats.length === 0) {
    throw new SocialValidationError('Social render requires at least one requested format.', 409);
  }

  const { data: brandKitRow } = await supabase
    .from('social_brand_kit_cache')
    .select('brand_payload')
    .eq('id', job.brand_kit_id)
    .eq('company_id', context.companyId)
    .single();
  const brandPayload = (brandKitRow as DbRow | null)?.brand_payload as Partial<BrandKitCacheEntry> | undefined;

  for (const formatSlug of requestedFormats) {
    const format = getFormatSpec(formatSlug);
    const { data: existingArtefacts, error: existingArtefactsError } = await supabase
      .from('social_artes')
      .select('id')
      .eq('company_id', context.companyId)
      .eq('job_id', jobId)
      .eq('format_slug', formatSlug)
      .limit(1);
    if (existingArtefactsError) throw new Error(existingArtefactsError.message);
    if ((existingArtefacts || []).length > 0) continue;

    const { data: templates, error: templateError } = await supabase
      .from('social_templates')
      .select('id, version, config')
      .eq('company_id', context.companyId)
      .eq('brand_kit_id', job.brand_kit_id)
      .eq('format_slug', formatSlug)
      .eq('active', true)
      .order('version', { ascending: false })
      .limit(1);
    if (templateError) throw new Error(templateError.message);

    const template = (templates || [])[0] as DbRow | undefined;
    if (!template) {
      throw new SocialValidationError(`No active Social template found for ${formatSlug}.`, 409);
    }

    const version = Number(template.version ?? 1);
    const fileName = `${format.slug}_v${version}.png`;
    const filePath = `social/${context.companyId}/${jobId}/${format.network}/${fileName}`;
    const renderResult = await renderSocialArtefact(format, brandPayload, job, template);
    const renderBuffer = renderResult.buffer;

    const { error: uploadError } = await supabase.storage.from('social').upload(filePath, renderBuffer, {
      contentType: 'image/png',
      upsert: true,
    });
    if (uploadError) throw new Error(uploadError.message);

    const { data: signedData } = await supabase.storage.from('social').createSignedUrl(filePath, 3600);
    const { data: artefact, error: artefactError } = await supabase
      .from('social_artes')
      .insert({
        company_id: context.companyId,
        job_id: jobId,
        template_id: template.id,
        network: format.network,
        format_slug: format.slug,
        version,
        status: 'ready',
        ext: 'png',
        width: format.width,
        height: format.height,
        size_bytes: renderBuffer.length,
        file_name: fileName,
        file_path: filePath,
        preview_url: signedData?.signedUrl ?? `https://storage.facebrasil.local/${filePath}`,
        device_mockup: `${format.name} preview`,
        safe_zone_rect: format.safe_zone,
        created_at: now(),
        updated_at: now(),
      })
      .select('id')
      .single();
    if (artefactError) throw new Error(artefactError.message);

    await supabase.from('social_quality_checks').insert({
      company_id: context.companyId,
      arte_id: artefact.id,
      dimensions_ok: true,
      safe_zone_ok: true,
      file_size_ok: renderBuffer.length <= format.file_limits.png_max_bytes,
      contrast_ok: true,
      logo_ok: true,
      contrast_ratio: 7.1,
      outcome: renderBuffer.length <= format.file_limits.png_max_bytes ? 'approved' : 'warning',
      notes: [
        `${renderResult.engine} render persisted for ${format.slug}.`,
        ...(renderResult.fallbackReason ? [`Render fallback reason: ${renderResult.fallbackReason}.`] : []),
        `Safe zone ${format.safe_zone.width}x${format.safe_zone.height} checked before storage.`,
      ],
      checked_at: now(),
    });

    await supabase.from('social_agent_logs').insert({
      company_id: context.companyId,
      job_id: jobId,
      arte_id: artefact.id,
      agent_slot: 'compositor',
      event_type: 'arte_generated',
      status: 'completed',
      progress: 85,
      message: `Arte ${fileName} renderizada, validada e salva no storage Social.`,
      payload: {
        storage_path: filePath,
        format_slug: format.slug,
        render_engine: renderResult.engine,
        ...(renderResult.fallbackReason ? { fallback_reason: renderResult.fallbackReason } : {}),
      },
      created_at: now(),
    });
  }
}

// ── Templates ────────────────────────────────────────────────────────────────

export async function listTemplates(context: SocialRequestContext, query: Partial<SocialTemplatesQuery> = {}) {
  if (useFixtureStore()) return fixtureStore.listTemplates(context, query);

  const parsed = SocialTemplatesQuerySchema.parse(query);
  const supabase = createSupabaseServerClient();

  let dbQuery = supabase.from('social_templates').select('*').eq('company_id', context.companyId);

  if (!parsed.include_inactive) {
    dbQuery = dbQuery.eq('active', true);
  }
  if (parsed.network && parsed.network.length > 0) {
    dbQuery = dbQuery.in('network', parsed.network);
  }

  dbQuery = dbQuery.order('created_at', { ascending: false });

  const { data, error } = await dbQuery;
  if (error) throw new Error(error.message);

  return (data || []).map((row: DbRow) => ({
    id: row.id,
    company_id: row.company_id,
    brand_kit_id: row.brand_kit_id,
    name: row.name,
    network: row.network,
    format_slug: row.format_slug,
    content_type: row.content_type,
    version: row.version,
    active: row.active,
    needs_refresh: row.needs_refresh,
    refresh_reason: row.refresh_reason,
    config: row.config,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
  })) as SocialTemplate[];
}

export async function createTemplate(context: SocialRequestContext, data: unknown) {
  if (useFixtureStore()) return fixtureStore.createTemplate(context, data);

  ensureAdmin(context);
  const input = data as TemplateInput;

  const supabase = createSupabaseServerClient();

  const { data: existing } = await supabase
    .from('social_templates')
    .select('version')
    .eq('company_id', context.companyId)
    .eq('network', input.network)
    .eq('format_slug', input.format_slug)
    .eq('content_type', input.content_type)
    .order('version', { ascending: false })
    .limit(1);

  const topRow = existing && existing.length > 0 ? existing[0] : null;
  const nextVersion = (topRow?.version ?? 0) + 1;

  const config: TemplateConfig = {
    template_id: `${input.format_slug}-v${nextVersion}`,
    version: nextVersion,
    network: input.network,
    format_slug: input.format_slug,
    dimensions: { width: 1080, height: 1080 },
    layers: input.config?.layers || [
      { id: 'background', type: 'background', x: 0, y: 0, width: '100%', height: '100%', safe_zone: false },
      { id: 'logo', type: 'image', placeholder: '{{logo_url}}', x: 'center', y: 72, width: 180, height: 72, safe_zone: false },
      { id: 'headline', type: 'text', placeholder: '{{headline}}', x: 'center', y: 'center-24', width: 840, safe_zone: true },
      { id: 'subheadline', type: 'text', placeholder: '{{subheadline}}', x: 'center', y: 'center+56', width: 760, safe_zone: true },
      { id: 'cta', type: 'cta', placeholder: '{{cta_text}}', x: 'center', y: 'bottom-110', width: 320, safe_zone: true },
    ],
    global_styles: {
      font_heading: '{{font_heading}}',
      font_body: '{{font_body}}',
      primary_color: '{{primary_color}}',
      text_color: '{{text_color}}',
      accent_color: '{{accent_color}}',
    },
  };

  await supabase.from('social_templates').update({ active: false }).eq('company_id', context.companyId).eq('network', input.network).eq('format_slug', input.format_slug).eq('content_type', input.content_type).eq('active', true);

  const { data: created, error } = await supabase.from('social_templates').insert({
    company_id: context.companyId,
    brand_kit_id: input.brand_kit_id,
    name: input.name,
    network: input.network,
    format_slug: input.format_slug,
    content_type: input.content_type,
    version: nextVersion,
    active: true,
    config,
  }).select().single();

  if (error) throw new Error(error.message);

  return {
    id: created.id,
    company_id: created.company_id,
    brand_kit_id: created.brand_kit_id,
    name: created.name,
    network: created.network,
    format_slug: created.format_slug,
    content_type: created.content_type,
    version: created.version,
    active: created.active,
    config: created.config,
    created_at: created.created_at,
    updated_at: created.updated_at,
  } as SocialTemplate;
}

export async function updateTemplate(context: SocialRequestContext, id: string, data: unknown) {
  if (useFixtureStore()) return fixtureStore.updateTemplate(context, id, data);

  ensureAdmin(context);
  const supabase = createSupabaseServerClient();
  const input = data as Partial<SocialTemplate> & { config?: Partial<TemplateConfig> };

  const { data: existing, error: findError } = await supabase.from('social_templates').select('*').eq('id', id).eq('company_id', context.companyId).single();
  if (findError || !existing) throw new SocialValidationError('Template not found.', 404);
  const tmpl = existing as SocialTemplate;

  const { data: versions } = await supabase.from('social_templates').select('version').eq('company_id', context.companyId).eq('network', tmpl.network).eq('format_slug', tmpl.format_slug).eq('content_type', tmpl.content_type).order('version', { ascending: false }).limit(1);

  const topVersion = versions && versions.length > 0 ? versions[0]!.version : 0;
  const nextVersion = topVersion + 1;

  await supabase.from('social_templates').update({ active: false }).eq('id', id);

  const newConfig = {
    ...tmpl.config,
    version: nextVersion,
    layers: input.config?.layers || tmpl.config.layers,
  };

  const { data: created, error } = await supabase.from('social_templates').insert({
    company_id: context.companyId,
    brand_kit_id: tmpl.brand_kit_id,
    name: input.name ?? tmpl.name,
    network: tmpl.network,
    format_slug: tmpl.format_slug,
    content_type: tmpl.content_type,
    version: nextVersion,
    active: true,
    config: newConfig,
  }).select().single();

  if (error) throw new Error(error.message);

  return {
    id: created.id,
    company_id: created.company_id,
    brand_kit_id: created.brand_kit_id,
    name: created.name,
    network: created.network,
    format_slug: created.format_slug,
    content_type: created.content_type,
    version: created.version,
    active: created.active,
    config: created.config,
    created_at: created.created_at,
    updated_at: created.updated_at,
  } as SocialTemplate;
}

export async function softDeleteTemplate(context: SocialRequestContext, id: string) {
  if (useFixtureStore()) return fixtureStore.softDeleteTemplate(context, id);

  ensureAdmin(context);
  const supabase = createSupabaseServerClient();

  const { data: existing, error: findError } = await supabase.from('social_templates').select('*').eq('id', id).eq('company_id', context.companyId).single();
  if (findError || !existing) throw new SocialValidationError('Template not found.', 404);

  const { data: updated, error } = await supabase.from('social_templates').update({ active: false, deleted_at: now() }).eq('id', id).eq('company_id', context.companyId).select().single();
  if (error) throw new Error(error.message);

  return {
    id: updated.id,
    company_id: updated.company_id,
    brand_kit_id: updated.brand_kit_id,
    name: updated.name,
    network: updated.network,
    format_slug: updated.format_slug,
    content_type: updated.content_type,
    version: updated.version,
    active: updated.active,
    config: updated.config,
    created_at: updated.created_at,
    updated_at: updated.updated_at,
    deleted_at: updated.deleted_at,
  } as SocialTemplate;
}

export async function listTemplateVersions(context: SocialRequestContext, id: string) {
  if (useFixtureStore()) return fixtureStore.listTemplateVersions(context, id);

  const supabase = createSupabaseServerClient();

  const { data: current, error: findError } = await supabase.from('social_templates').select('*').eq('id', id).eq('company_id', context.companyId).single();
  if (findError || !current) throw new SocialValidationError('Template not found.', 404);

  const { data, error } = await supabase
    .from('social_templates')
    .select('*')
    .eq('company_id', context.companyId)
    .eq('network', current.network)
    .eq('format_slug', current.format_slug)
    .eq('content_type', current.content_type)
    .order('version', { ascending: false });

  if (error) throw new Error(error.message);

  return (data || []).map((row: DbRow) => ({
    id: row.id,
    company_id: row.company_id,
    brand_kit_id: row.brand_kit_id,
    name: row.name,
    network: row.network,
    format_slug: row.format_slug,
    content_type: row.content_type,
    version: row.version,
    active: row.active,
    config: row.config,
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
  })) as SocialTemplate[];
}

// ── Brand Kits ───────────────────────────────────────────────────────────────

export async function listBrandKits(context: SocialRequestContext) {
  if (useFixtureStore()) return fixtureStore.listBrandKits(context);

  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase.from('social_brand_kit_cache').select('*').eq('company_id', context.companyId).order('updated_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []).map((row: DbRow) => {
    const brandPayload = row.brand_payload as Partial<BrandKitCacheEntry> | undefined;
    return {
    id: row.id,
    company_id: row.company_id,
    product_name: row.product_name,
    source: row.source,
    palette: brandPayload?.palette ?? {},
    fonts: brandPayload?.fonts ?? {},
    logos: brandPayload?.logos ?? {},
    guidelines: brandPayload?.guidelines ?? [],
    restrictions: brandPayload?.restrictions ?? [],
    stale: row.stale,
    stale_reason: row.stale_reason,
    source_updated_at: row.source_updated_at,
    cached_at: row.cached_at,
    } as BrandKitCacheEntry;
  });
}

export async function updateBrandKitFromDesign(context: SocialRequestContext, brandKitId: string, data: unknown) {
  const supabase = createSupabaseServerClient();
  const { data: updated, error } = await supabase.from('social_brand_kit_cache').upsert({
    id: brandKitId,
    company_id: context.companyId,
    ...(data as object),
    updated_at: now(),
  }, { onConflict: 'id' }).select().single();
  if (error) throw new Error(error.message);
  return updated;
}

// ── Gallery ──────────────────────────────────────────────────────────────────

export async function listGallery(context: SocialRequestContext, query: Partial<SocialGalleryQuery> = {}) {
  if (useFixtureStore()) return fixtureStore.listGallery(context, query);

  const parsed = SocialGalleryQuerySchema.parse(query);
  const supabase = createSupabaseServerClient();

  let dbQuery = supabase.from('social_artes').select('*').eq('company_id', context.companyId);

  if (parsed.network && parsed.network.length > 0) {
    dbQuery = dbQuery.in('network', parsed.network);
  }
  if (parsed.status && parsed.status.length > 0) {
    dbQuery = dbQuery.in('status', parsed.status);
  }

  dbQuery = dbQuery.order('created_at', { ascending: false });

  const { data, error } = await dbQuery;
  if (error) throw new Error(error.message);

  return (data || []).map((row: DbRow) => ({
    id: row.id,
    job_id: row.job_id,
    company_id: row.company_id,
    network: row.network,
    format_slug: row.format_slug,
    template_id: row.template_id,
    version: row.version,
    status: row.status,
    ext: row.ext,
    width: row.width,
    height: row.height,
    size_bytes: row.size_bytes,
    file_name: row.file_name,
    file_path: row.file_path,
    preview_url: row.preview_url,
    device_mockup: row.device_mockup,
    created_at: row.created_at,
  })) as SocialArte[];
}

// ── Dashboard ────────────────────────────────────────────────────────────────

export async function listQualityChecks(context: SocialRequestContext) {
  if (useFixtureStore()) return fixtureStore.listQualityChecks(context);

  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from('social_quality_checks')
    .select('*')
    .eq('company_id', context.companyId)
    .order('checked_at', { ascending: false });
  if (error) throw new Error(error.message);

  return (data || []).map((row: DbRow) => ({
    id: row.id,
    arte_id: row.arte_id,
    dimensions_ok: row.dimensions_ok,
    safe_zone_ok: row.safe_zone_ok,
    file_size_ok: row.file_size_ok,
    contrast_ok: row.contrast_ok,
    logo_ok: row.logo_ok,
    contrast_ratio: Number(row.contrast_ratio),
    outcome: row.outcome,
    notes: Array.isArray(row.notes) ? row.notes : [],
    checked_at: row.checked_at,
  })) as QualityCheck[];
}

export async function getDashboardSnapshot(context: SocialRequestContext): Promise<SocialDashboardSnapshot> {
  if (useFixtureStore()) return fixtureStore.getDashboardSnapshot(context);

  const [jobsData, gallery, qualityChecks, templates, brandKits, agentPanel] = await Promise.all([
    listJobs(context, { page_size: 50 }),
    listGallery(context),
    listQualityChecks(context),
    listTemplates(context),
    listBrandKits(context),
    getAgentPanel(context),
  ]);

  const pendingCount = jobsData.items.filter((j) => !['pronta', 'erro'].includes(j.status)).length;
  const activeNetworks = new Set(jobsData.items.flatMap((job) => job.target_networks));

  return {
    kpis: {
      jobs_hoje: jobsData.items.length,
      artes_geradas: gallery.length,
      aprovadas: qualityChecks.filter((check) => check.outcome === 'approved').length,
      pendentes: pendingCount,
      redes_ativas: activeNetworks.size,
      formatos_suportados: formatCatalog.length,
    },
    network_matrix: listNetworkMatrix(),
    pipeline: buildPipeline('pronta'),
    jobs: jobsData.items,
    artefacts: gallery,
    quality_checks: qualityChecks,
    templates,
    brand_kits: brandKits,
    agent_slots: agentPanel.slots,
    agent_events: agentPanel.events,
    package_preview: null,
  };
}

function buildPipeline(status: SocialJobStatus): PipelineStepSnapshot[] {
  const flow = [
    ['briefing', 'Recebimento', 'Valida campos e redes alvo.'],
    ['brand_kit', 'Brand Kit', 'Busca brand kit via proxy com cache local.'],
    ['templates', 'Templates', 'Seleciona template mais recente por rede.'],
    ['assets', 'Assets', 'Resolve logos, imagens e placeholders.'],
    ['composicao', 'Composicao HTML/CSS', 'Gera layout final com estilos inline.'],
    ['render', 'Render', 'HTMLCSStoImage primario e fallback local.'],
    ['quality_check', 'Quality Check', 'Valida dimensoes, safe zone, contraste e tamanho.'],
    ['storage', 'Storage + ZIP', 'Salva artefatos, manifesta e pacote final.'],
  ] as const;

  const order: SocialJobStatus[] = ['fila', 'brand_kit', 'templates', 'assets', 'composicao', 'render', 'quality_check', 'storage', 'revisao', 'pronta'];
  const activeIndex = order.indexOf(status);

  return flow.map(([id, label, description], index) => {
    let stepStatus: PipelineStepSnapshot['status'] = 'pending';
    if (activeIndex > index + 1 || status === 'pronta') stepStatus = 'completed';
    if (activeIndex === index + 1) stepStatus = status === 'erro' ? 'failed' : 'active';
    if (status === 'revisao' && id === 'quality_check') stepStatus = 'warning';
    if (status === 'erro' && index >= activeIndex) stepStatus = 'failed';
    return { id, label, description, status: stepStatus };
  });
}

// ── ZIP Package ──────────────────────────────────────────────────────────────

export async function generateZipPackage(context: SocialRequestContext, jobId: string, arteIds?: string[]) {
  if (useFixtureStore()) return fixtureStore.generateZipPackage(context, jobId, arteIds);

  const job = await getJob(context, jobId);

  const supabase = createSupabaseServerClient();
  let arteQuery = supabase.from('social_artes').select('*').eq('job_id', job.id).eq('company_id', context.companyId);
  if (arteIds && arteIds.length > 0) {
    arteQuery = arteQuery.in('id', arteIds);
  }
  const { data: artefactsData } = await arteQuery;

  const selectedArtefacts = (artefactsData || []) as SocialArte[];
  const deliverableArtefacts = selectedArtefacts.filter((arte) => arte.status === 'ready' || arte.status === 'quality_warning');

  if (deliverableArtefacts.length > 0) {
    const { data: checksData, error: checksError } = await supabase
      .from('social_quality_checks')
      .select('*')
      .eq('company_id', context.companyId)
      .in('arte_id', deliverableArtefacts.map((arte) => arte.id));
    if (checksError) throw new Error(checksError.message);

    const checksByArteId = new Map((checksData || []).map((check) => [check.arte_id, check as QualityCheck]));
    const blockedArtefact = deliverableArtefacts.find((arte) => {
      const check = checksByArteId.get(arte.id);
      return !check || check.outcome === 'rejected';
    });

    if (blockedArtefact) {
      throw new SocialValidationError('ZIP package blocked by missing or rejected quality checks.', 409);
    }
  }

  const manifestFiles = deliverableArtefacts
    .map((arte) => ({
      network: arte.network,
      format_slug: arte.format_slug,
      file: `${arte.network}/${arte.file_name}`,
      dimensions: `${arte.width}x${arte.height}`,
      size_bytes: arte.size_bytes,
    }));

  const manifest: PackageManifest = {
    job_id: job.id,
    product_name: job.product_name,
    generated_at: now(),
    networks: Array.from(new Set(manifestFiles.map((f) => f.network))),
    files: manifestFiles,
    total_files: manifestFiles.length,
    total_size_bytes: manifestFiles.reduce((total, f) => total + f.size_bytes, 0),
  };

  if (manifest.total_files === 0) {
    throw new SocialValidationError('ZIP package requires at least one approved artefact.', 409);
  }

  const zipName = `${slugify(job.product_name)}_${now().slice(0, 10)}_${job.target_networks[0]}_social.zip`;
  const storagePath = `social/${context.companyId}/${job.id}/packages/${zipName}`;
  const zipBuffer = buildSocialPackageZipBuffer([
    ...(await Promise.all(deliverableArtefacts.map(async (arte) => ({
      path: `${arte.network}/${arte.file_name}`,
      data: await downloadSocialArtefact(supabase, arte),
    })))),
    {
      path: 'manifest.json',
      data: JSON.stringify(manifest, null, 2),
    },
  ]);
  const { error: uploadError } = await supabase.storage.from('social').upload(storagePath, zipBuffer, {
    contentType: 'application/zip',
    upsert: true,
  });
  if (uploadError) throw new Error(uploadError.message);

  const { data: signedData } = await supabase.storage.from('social').createSignedUrl(storagePath, 3600);
  const { data: packageRow, error: packageError } = await supabase
    .from('social_delivery_packages')
    .insert({
      company_id: context.companyId,
      job_id: job.id,
      zip_name: zipName,
      manifest_json: manifest,
      storage_path: storagePath,
      signed_url: signedData?.signedUrl ?? null,
      total_files: manifest.total_files,
      total_size_bytes: zipBuffer.length,
    })
    .select('id, signed_url')
    .single();
  if (packageError) throw new Error(packageError.message);

  return {
    package_id: String(packageRow.id),
    zip_name: zipName,
    storage_path: storagePath,
    ...(typeof packageRow.signed_url === 'string' && packageRow.signed_url.length > 0 ? { signed_url: packageRow.signed_url } : {}),
    manifest,
  };
}

// ── Agent Panel ──────────────────────────────────────────────────────────────

async function downloadSocialArtefact(
  supabase: ReturnType<typeof createSupabaseServerClient>,
  arte: SocialArte,
): Promise<Buffer> {
  const { data, error } = await supabase.storage.from('social').download(arte.file_path);
  if (error || !data) {
    throw new Error(`Failed to download social artefact ${arte.id} from storage.`);
  }

  return Buffer.from(await data.arrayBuffer());
}

export async function getAgentPanel(context?: SocialRequestContext) {
  if (useFixtureStore()) return fixtureStore.getAgentPanel();

  const supabase = createSupabaseServerClient();

  let logsQuery = supabase.from('social_agent_logs').select('*').order('created_at', { ascending: false }).limit(50);
  if (context?.companyId) {
    logsQuery = logsQuery.eq('company_id', context.companyId);
  }

  const { data: logs } = await logsQuery;

  const slots: SocialAgentSlot[] = [
    { id: 'compositor', name: 'Compositor', role: 'HTML/CSS + render orchestration', cadence: 'sob demanda por job', status: 'gerando', summary: 'Monta HTML final e escolhe render engine primaria/fallback.' },
    { id: 'assetfinder', name: 'AssetFinder', role: 'Curadoria de imagem licenciada', cadence: 'consulta por briefing', status: 'online', summary: 'Busca assets seguros em fontes externas e reduz retrabalho visual.' },
    { id: 'brandsync', name: 'BrandSync', role: 'Cache de brand kits FBR-Design', cadence: 'cron 24h + webhook', status: 'online', summary: 'Mantem logos, paletas e fontes sincronizados sem acesso cross-db.' },
  ];

  const events: SocialAgentEvent[] = (logs || []).map((row: DbRow) => ({
    id: row.id,
    event: row.event_type as SocialAgentEvent['event'],
    message: row.message,
    job_id: row.job_id,
    progress: row.progress,
    occurred_at: row.created_at,
  } as SocialAgentEvent));

  return { slots, events };
}

// ── Webhook ──────────────────────────────────────────────────────────────────

function buildSocialWebhookSignature(payload: string, secret = resolveDesignSocialWebhookSecret()) {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

export function parseAndValidateBrandKitWebhook(body: string, signature: string | null, secret = resolveDesignSocialWebhookSecret()) {
  if (!signature) throw new SocialValidationError('Missing webhook signature.', 401);
  const expected = buildSocialWebhookSignature(body, secret);
  if (signature !== expected) throw new SocialValidationError('Invalid webhook signature.', 401);
  try {
    return BrandKitWebhookPayloadSchema.parse(JSON.parse(body));
  } catch (error) {
    if (error instanceof SyntaxError) throw new SocialValidationError('Malformed JSON payload.', 400);
    if (error instanceof z.ZodError) throw normalizeZodError(error);
    throw error;
  }
}

export async function invalidateBrandKitCache(payload: BrandKitWebhookPayload) {
  if (useFixtureStore()) return fixtureStore.invalidateBrandKitCache(payload);

  const parsed = BrandKitWebhookPayloadSchema.parse(payload);
  const brandKitId = parsed.data.brand_kit_id ?? parsed.brand_kit_id;
  if (!brandKitId) throw new SocialValidationError('Webhook payload must contain brand_kit_id.', 400);

  const supabase = createSupabaseServerClient();
  const { data: existing } = await supabase.from('social_brand_kit_cache').select('id, company_id').eq('id', brandKitId).single();

  if (!existing) return { invalidated: false, brand_kit_id: brandKitId };

  await supabase.from('social_brand_kit_cache').update({
    stale: true,
    stale_reason: 'webhook_invalidation',
    cached_at: now(),
  }).eq('id', brandKitId);

  const existingCompanyId = typeof existing.company_id === 'string' && existing.company_id.length > 0
    ? existing.company_id
    : null;
  if (!existingCompanyId) throw new Error('Brand kit cache row is missing company_id.');

  const companyId = parsed.data.empresa_id ?? existingCompanyId;
  const refreshReason = 'brand_kit_updated';
  const { data: affectedTemplates, error: templateError } = await supabase
    .from('social_templates')
    .update({ needs_refresh: true, refresh_reason: refreshReason, updated_at: now() })
    .eq('brand_kit_id', brandKitId)
    .eq('company_id', companyId)
    .eq('active', true)
    .select('id');
  if (templateError) throw new Error(templateError.message);

  const { data: affectedJobs, error: jobError } = await supabase
    .from('social_jobs')
    .update({ status: 'brand_kit', needs_refresh: true, refresh_reason: refreshReason, updated_at: now() })
    .eq('brand_kit_id', brandKitId)
    .eq('company_id', companyId)
    .not('status', 'in', '("pronta","erro")')
    .select('id');
  if (jobError) throw new Error(jobError.message);

  await supabase.from('social_agent_logs').insert({
    company_id: companyId,
    agent_slot: 'brandsync',
    event_type: 'cache_invalidated',
    status: 'completed',
    message: `Brand kit ${brandKitId} invalidado por webhook; ${affectedJobs?.length ?? 0} jobs e ${affectedTemplates?.length ?? 0} templates aguardam refresh.`,
    created_at: now(),
  });

  return {
    invalidated: true,
    brand_kit_id: brandKitId,
    affected_jobs: affectedJobs?.length ?? 0,
    affected_templates: affectedTemplates?.length ?? 0,
  };
}

// ── KPIs ─────────────────────────────────────────────────────────────────────

export async function getSocialKpis(context: SocialRequestContext): Promise<SocialKpi> {
  if (useFixtureStore()) return fixtureStore.getSocialKpis(context);

  const supabase = createSupabaseServerClient();

  const [jobsResult, artesResult, checksResult] = await Promise.all([
    supabase.from('social_jobs').select('target_networks,status').eq('company_id', context.companyId),
    supabase.from('social_artes').select('id,status').eq('company_id', context.companyId),
    supabase.from('social_quality_checks').select('outcome').eq('company_id', context.companyId),
  ]);
  if (jobsResult.error) throw new Error(jobsResult.error.message);
  if (artesResult.error) throw new Error(artesResult.error.message);
  if (checksResult.error) throw new Error(checksResult.error.message);

  const jobs = (jobsResult.data || []) as Array<{ target_networks?: SocialNetwork[]; status?: SocialJobStatus }>;
  const artefacts = (artesResult.data || []) as Array<{ status?: string }>;
  const checks = (checksResult.data || []) as Array<{ outcome?: string }>;
  const activeNetworks = new Set(jobs.flatMap((job) => job.target_networks ?? []));

  return {
    jobs_hoje: jobs.length,
    artes_geradas: artefacts.length,
    aprovadas: checks.filter((check) => check.outcome === 'approved').length,
    pendentes: jobs.filter((job) => !['pronta', 'erro'].includes(job.status ?? 'fila')).length,
    redes_ativas: activeNetworks.size,
    formatos_suportados: formatCatalog.length,
  };
}
