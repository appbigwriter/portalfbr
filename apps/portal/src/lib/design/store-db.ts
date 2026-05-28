import { createHmac } from 'node:crypto';
import { z } from 'zod';
import { createSupabaseServerClient } from '../supabase-admin';
import * as fixtureStore from './store';
import type { ArvaAgent } from '@fbr/arva-integration';
import { resolveDesignSocialWebhookSecret } from './webhook-secret';
import {
  BrandKitSchema,
  DesignJobSchema,
  DesignExportRequestSchema,
  DesignJobsQuerySchema,
} from './types';
import type {
  BrandKit,
  DesignActivityLog,
  DesignAgentSlot,
  DesignDashboardKpis,
  DesignExportRequest,
  DesignFormat,
  DesignJob,
  DesignJobsQuery,
  DesignModuleSnapshot,
  DesignReviewPack,
  DesignSalesApproval,
  DesignTemplate,
  DesignVariant,
  DesignWebhookPreview,
  Deliverable,
  ReviewRuleResult,
} from './types';

export interface DesignRequestContext {
  companyId: string;
  userId: string;
  moduleSource: string;
}

export class DesignValidationError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 401 | 403 | 404 | 409 | 422,
    readonly issues?: unknown,
  ) {
    super(message);
  }
}

function useFixtureStore() {
  return process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST_WORKER_ID);
}

function now() {
  return new Date().toISOString();
}

function throwDesignPersistenceError(error: { message: string } | null | undefined) {
  if (error) throw new DesignValidationError(error.message, 422);
}

function resolveDesignSalesWebhookSecret() {
  return process.env.DESIGN_SALES_WEBHOOK_SECRET || process.env.FBR_SALES_WEBHOOK_SECRET || resolveDesignSocialWebhookSecret();
}

async function recordSalesCreativeApprovalHandoff(
  context: DesignRequestContext,
  approval: Omit<DesignSalesApproval, 'sales_notification'>,
  job: DesignJob,
): Promise<DesignSalesApproval['sales_notification']> {
  const supabase = createSupabaseServerClient();
  const body = {
    event: 'criativo_aprovado' as const,
    data: {
      arte_id: approval.arte_id,
      empresa_id: context.companyId,
      job_id: job.id,
      brand_kit_id: job.brand_kit_id,
      formato: approval.formato,
      status: approval.status,
      approved_at: approval.approved_at,
    },
  };
  const signature = createHmac('sha256', resolveDesignSalesWebhookSecret()).update(JSON.stringify(body)).digest('hex');

  const { error: auditError } = await supabase.from('design_audit_log').insert({
    company_id: context.companyId,
    entity_type: 'job',
    entity_id: job.id ?? job.brand_kit_id,
    actor_type: 'system',
    actor_id: context.moduleSource || 'fbr-sales',
    action: 'criativo_consultado_por_sales',
    after_value: body,
    created_at: now(),
  });
  throwDesignPersistenceError(auditError);

  const webhookUrl = process.env.FBR_SALES_WEBHOOK_URL;
  if (!webhookUrl) {
    const { error: webhookError } = await supabase.from('design_webhook_log').insert({
      company_id: context.companyId,
      event: 'criativo_aprovado',
      target_system: 'fbr-sales',
      payload: body,
      signature,
      response_body: 'FBR_SALES_WEBHOOK_URL_NOT_CONFIGURED',
      attempts: 1,
      created_at: now(),
    });
    throwDesignPersistenceError(webhookError);
    return {
      event: 'criativo_aprovado',
      target_system: 'fbr-sales',
      delivery_status: 'skipped',
      attempts: 1,
      message: 'FBR_SALES_WEBHOOK_URL_NOT_CONFIGURED',
    };
  }

  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-webhook-signature': signature,
        'x-module-source': 'fbr-design',
      },
      body: JSON.stringify(body),
    });
    const responseBody = await response.text();

    const { error: webhookError } = await supabase.from('design_webhook_log').insert({
      company_id: context.companyId,
      event: 'criativo_aprovado',
      target_system: 'fbr-sales',
      payload: body,
      signature,
      response_status: response.status,
      response_body: responseBody,
      attempts: 1,
      created_at: now(),
      delivered_at: response.ok ? now() : null,
    });
    throwDesignPersistenceError(webhookError);

    if (response.ok) {
      return {
        event: 'criativo_aprovado',
        target_system: 'fbr-sales',
        delivery_status: 'sent',
        attempts: 1,
      };
    }

    return {
      event: 'criativo_aprovado',
      target_system: 'fbr-sales',
      delivery_status: 'failed',
      attempts: 1,
      retry_after_seconds: 300,
      message: `FBR-Sales webhook returned ${response.status}`,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'FBR-Sales webhook failed.';
    const { error: webhookError } = await supabase.from('design_webhook_log').insert({
      company_id: context.companyId,
      event: 'criativo_aprovado',
      target_system: 'fbr-sales',
      payload: body,
      signature,
      response_body: message,
      attempts: 1,
      created_at: now(),
    });
    throwDesignPersistenceError(webhookError);
    return {
      event: 'criativo_aprovado',
      target_system: 'fbr-sales',
      delivery_status: 'failed',
      attempts: 1,
      retry_after_seconds: 300,
      message,
    };
  }
}

const formatCatalog: DesignFormat[] = [
  { slug: 'ig-feed-square', name: 'Instagram Feed Quadrado', category: 'social_media', width: 1080, height: 1080, aspect_ratio: '1:1', safe_zone_width: 1000, safe_zone_height: 1000, usage: 'Post de feed' },
  { slug: 'ig-feed-portrait', name: 'Instagram Feed Retrato', category: 'social_media', width: 1080, height: 1350, aspect_ratio: '4:5', safe_zone_width: 1000, safe_zone_height: 1250, usage: 'Post retrato' },
  { slug: 'ig-stories', name: 'Instagram Stories / Reels', category: 'social_media', width: 1080, height: 1920, aspect_ratio: '9:16', safe_zone_width: 1000, safe_zone_height: 1700, usage: 'Stories e Reels' },
  { slug: 'fb-post', name: 'Facebook Post', category: 'social_media', width: 1200, height: 630, aspect_ratio: '1.91:1', safe_zone_width: 1080, safe_zone_height: 530, usage: 'Feed Facebook' },
  { slug: 'li-post', name: 'LinkedIn Post', category: 'social_media', width: 1200, height: 627, aspect_ratio: '1.91:1', safe_zone_width: 1080, safe_zone_height: 527, usage: 'Feed LinkedIn' },
  { slug: 'li-banner', name: 'LinkedIn Banner', category: 'social_media', width: 1584, height: 396, aspect_ratio: '4:1', safe_zone_width: 1400, safe_zone_height: 300, usage: 'Capa de perfil' },
  { slug: 'tt-vertical', name: 'TikTok Vertical', category: 'social_media', width: 1080, height: 1920, aspect_ratio: '9:16', safe_zone_width: 960, safe_zone_height: 1700, usage: 'Video/thumbnail' },
  { slug: 'yt-thumb', name: 'YouTube Thumbnail', category: 'social_media', width: 1280, height: 720, aspect_ratio: '16:9', safe_zone_width: 1140, safe_zone_height: 620, usage: 'Thumbnail de video' },
  { slug: 'ads-300x250', name: 'Medium Rectangle', category: 'digital_ads', width: 300, height: 250, aspect_ratio: '1.2:1', usage: 'Google Ads padrao' },
  { slug: 'ads-728x90', name: 'Leaderboard', category: 'digital_ads', width: 728, height: 90, aspect_ratio: '8.09:1', usage: 'Topo de pagina' },
  { slug: 'ads-970x250', name: 'Billboard', category: 'digital_ads', width: 970, height: 250, aspect_ratio: '3.88:1', usage: 'Topo premium' },
  { slug: 'hero-desktop', name: 'Site Hero Desktop', category: 'digital_ads', width: 1920, height: 600, aspect_ratio: '3.2:1', usage: 'Hero banner desktop' },
  { slug: 'hero-mobile', name: 'Site Hero Mobile', category: 'digital_ads', width: 750, height: 1334, aspect_ratio: '1:1.78', usage: 'Hero mobile' },
  { slug: 'blog-cover', name: 'Blog Cover', category: 'digital_ads', width: 1200, height: 628, aspect_ratio: '1.91:1', usage: 'Capa de artigo' },
  { slug: 'newsletter-header', name: 'Newsletter Header', category: 'digital_ads', width: 600, height: 200, aspect_ratio: '3:1', usage: 'Cabecalho de email' },
  { slug: 'card-visit', name: 'Cartao de Visita', category: 'identidade_visual', width: 1039, height: 649, aspect_ratio: '1.6:1', usage: 'Cartao de visita impresso' },
  { slug: 'card-visit-back', name: 'Cartao de Visita Verso', category: 'identidade_visual', width: 1039, height: 649, aspect_ratio: '1.6:1', usage: 'Verso do cartao' },
  { slug: 'sig-email', name: 'Assinatura de Email', category: 'identidade_visual', width: 600, height: 200, aspect_ratio: '3:1', usage: 'Assinatura HTML' },
  { slug: 'avatar', name: 'Avatar Agente/Produto', category: 'identidade_visual', width: 512, height: 512, aspect_ratio: '1:1', usage: 'Avatar generico' },
  { slug: 'favicon', name: 'Favicon', category: 'identidade_visual', width: 512, height: 512, aspect_ratio: '1:1', usage: 'Pacote favicon' },
  { slug: 'badge', name: 'Selo de Qualidade', category: 'identidade_visual', width: 300, height: 300, aspect_ratio: '1:1', usage: 'Badge e selo' },
  { slug: 'pptx-widescreen', name: 'Apresentacao PPTX', category: 'documentos', width: 1280, height: 720, aspect_ratio: '16:9', usage: 'Apresentacao widescreen' },
  { slug: 'pptx-standard', name: 'Apresentacao PPTX 4:3', category: 'documentos', width: 1024, height: 768, aspect_ratio: '4:3', usage: 'Apresentacao legada' },
  { slug: 'pdf-a4', name: 'PDF Executivo A4', category: 'documentos', width: 2480, height: 3508, aspect_ratio: '0.707:1', usage: 'Relatorio A4' },
  { slug: 'pdf-a4-landscape', name: 'PDF Executivo A4 Paisagem', category: 'documentos', width: 3508, height: 2480, aspect_ratio: '1.414:1', usage: 'Relatorio paisagem' },
  { slug: 'media-kit', name: 'Media Kit', category: 'documentos', width: 2480, height: 3508, aspect_ratio: '0.707:1', usage: 'Documento para FBR-Sales' },
  { slug: 'pitch-deck', name: 'Pitch Deck', category: 'documentos', width: 1280, height: 720, aspect_ratio: '16:9', usage: 'Deck comercial' },
];

const availableArvaAgents: ArvaAgent[] = [
  { id: 'design-agent-1', name: 'Helena Compositor', role: 'direction + composition', tags: ['design', 'criativo', 'branding'], status: 'active' },
  { id: 'design-agent-2', name: 'Caio Asset Finder', role: 'stock intelligence', tags: ['design', 'criativo'], status: 'active' },
  { id: 'design-agent-3', name: 'Lia Review Ops', role: 'brand safety reviewer', tags: ['branding', 'design'], status: 'active' },
  { id: 'design-agent-4', name: 'Mika Motion Lab', role: 'motion graphics', tags: ['motion', 'criativo'], status: 'inactive' },
  { id: 'design-agent-5', name: 'Nora Pitch Deck', role: 'presentation designer', tags: ['design', 'pitch'], status: 'active' },
];

/* ------------------------------------------------------------------ */
/*  Column mappers (DB snake_case Portuguese -> TypeScript types)      */
/* ------------------------------------------------------------------ */

function mapBrandKit(row: Record<string, unknown>): BrandKit {
  return {
    ...row,
    company_id: (row.empresa_id ?? row.company_id) as string,
    client_id: (row.cliente_id ?? row.client_id) as string,
  } as unknown as BrandKit;
}

function brandKitToDb(data: Record<string, unknown>): Record<string, unknown> {
  const { company_id, client_id, ...rest } = data;
  return { ...rest, empresa_id: company_id, cliente_id: client_id };
}

function mapJob(row: Record<string, unknown>): DesignJob {
  return {
    ...row,
    company_id: (row.empresa_id ?? row.company_id) as string,
  } as unknown as DesignJob;
}

function jobToDb(data: Record<string, unknown>): Record<string, unknown> {
  const { company_id, ...rest } = data;
  return { ...rest, empresa_id: company_id };
}

/* ------------------------------------------------------------------ */
/*  Pure helpers                                                        */
/* ------------------------------------------------------------------ */

function formatBySlug(slug: string) {
  const format = formatCatalog.find((item) => item.slug === slug);
  if (!format) {
    throw new DesignValidationError(`Unknown format slug: ${slug}.`, 422);
  }
  return format;
}

function parseJsonObject(input: unknown) {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new DesignValidationError('JSON object payload is required.', 400);
  }
  return input;
}

function normalizeZodError(error: z.ZodError) {
  const hasMissingRequired = error.issues.some((issue) => issue.code === 'invalid_type' && issue.received === 'undefined');
  return new DesignValidationError(
    hasMissingRequired ? 'Required fields are missing.' : 'Payload validation failed.',
    hasMissingRequired ? 400 : 422,
    error.issues,
  );
}

function hexToRgb(hex: string) {
  const clean = hex.replace('#', '');
  return {
    r: Number.parseInt(clean.slice(0, 2), 16),
    g: Number.parseInt(clean.slice(2, 4), 16),
    b: Number.parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToXyz({ r, g, b }: { r: number; g: number; b: number }) {
  const normalize = (value: number) => {
    const normalized = value / 255;
    return normalized > 0.04045 ? ((normalized + 0.055) / 1.055) ** 2.4 : normalized / 12.92;
  };
  const rr = normalize(r);
  const gg = normalize(g);
  const bb = normalize(b);

  return {
    x: rr * 0.4124 + gg * 0.3576 + bb * 0.1805,
    y: rr * 0.2126 + gg * 0.7152 + bb * 0.0722,
    z: rr * 0.0193 + gg * 0.1192 + bb * 0.9505,
  };
}

function xyzToLab({ x, y, z }: { x: number; y: number; z: number }) {
  const ref = { x: 0.95047, y: 1, z: 1.08883 };
  const transform = (value: number) => (value > 0.008856 ? value ** (1 / 3) : 7.787 * value + 16 / 116);
  const fx = transform(x / ref.x);
  const fy = transform(y / ref.y);
  const fz = transform(z / ref.z);
  return {
    l: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  };
}

function deltaE(left: string, right: string) {
  const a = xyzToLab(rgbToXyz(hexToRgb(left)));
  const b = xyzToLab(rgbToXyz(hexToRgb(right)));
  return Math.sqrt((b.l - a.l) ** 2 + (b.a - a.a) ** 2 + (b.b - a.b) ** 2);
}

function hasLinks(text: string) {
  return /(https?:\/\/|www\.|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i.test(text);
}

function buildRuleResults(brandKit: BrandKit, variant: DesignVariant): { results: ReviewRuleResult[]; overall: DesignReviewPack['overall_status']; deltaEValue: number } {
  const format = formatBySlug(variant.format_slug);
  const copy = `${variant.headline} ${variant.body} ${variant.cta ?? ''}`.trim();
  const bannedWords = [...brandKit.guidelines.banned_words, 'gratis', 'clique aqui', 'oferta imperdivel', 'compra agora'].map((item) => item.toLowerCase());
  const spamHit = bannedWords.find((item) => copy.toLowerCase().includes(item));
  const ratioExpected = format.width / format.height;
  const ratioActual = variant.width / variant.height;
  const ratioDiffPercent = Math.abs((ratioActual - ratioExpected) / ratioExpected) * 100;
  const palette = Object.values(brandKit.cores).filter(Boolean) as string[];
  const deltaEValue = Math.min(
    ...variant.dominant_colors.map((candidate) => Math.min(...palette.map((color) => deltaE(candidate, color)))),
  );
  const rules: ReviewRuleResult[] = [
    {
      key: 'no_links',
      status: hasLinks(copy) ? 'fail' : 'pass',
      detail: hasLinks(copy) ? 'Text contains URL/email markers.' : 'Copy is clean from links.',
    },
    {
      key: 'no_spam_words',
      status: spamHit ? 'fail' : 'pass',
      detail: spamHit ? `Blocked by banned/spam word: "${spamHit}".` : 'No banned marketing expressions found.',
    },
    {
      key: 'correct_proportions',
      status: ratioDiffPercent > 2 ? 'fail' : 'pass',
      detail: ratioDiffPercent > 2 ? 'Rendered dimensions drift from requested format.' : 'Aspect ratio matches format contract.',
      metric_label: 'Aspect drift',
      metric_value: `${ratioDiffPercent.toFixed(1)}%`,
    },
    {
      key: 'safe_zone',
      status: variant.safe_zone_ok ? 'pass' : 'fail',
      detail: variant.safe_zone_ok ? 'Critical elements are inside safe zone.' : 'Logo or text escaped safe zone bounds.',
    },
    {
      key: 'brand_colors',
      status: deltaEValue < 30 ? 'pass' : 'warn',
      detail: deltaEValue < 30 ? 'Dominant colors stay inside brand tolerance.' : 'Dominant colors drift from the palette tolerance.',
      metric_label: 'Delta E',
      metric_value: deltaEValue.toFixed(1),
    },
    {
      key: 'logo_visibility',
      status: variant.logo_size_px >= brandKit.guidelines.logo_min_size_px && variant.logo_contrast_ratio >= 4 ? 'pass' : 'fail',
      detail:
        variant.logo_size_px >= brandKit.guidelines.logo_min_size_px && variant.logo_contrast_ratio >= 4
          ? 'Logo size and contrast are compliant.'
          : 'Logo is too small or lacks contrast.',
      metric_label: 'Logo',
      metric_value: `${variant.logo_size_px}px / ${variant.logo_contrast_ratio.toFixed(1)}:1`,
    },
    {
      key: 'text_legibility',
      status: variant.min_text_size_pt >= 12 ? 'pass' : 'warn',
      detail: variant.min_text_size_pt >= 12 ? 'Minimum text size is readable.' : 'Text drops below 12pt equivalent.',
      metric_label: 'Min text',
      metric_value: `${variant.min_text_size_pt.toFixed(0)}pt`,
    },
    {
      key: 'spam_ratio',
      status: variant.text_area_percent <= brandKit.guidelines.max_text_area_percent ? 'pass' : 'warn',
      detail:
        variant.text_area_percent <= brandKit.guidelines.max_text_area_percent
          ? 'Text occupancy is within policy.'
          : 'Text occupancy is above policy threshold.',
      metric_label: 'Text area',
      metric_value: `${variant.text_area_percent.toFixed(0)}%`,
    },
  ];
  const hasFail = rules.some((rule) => rule.status === 'fail');
  const hasWarn = rules.some((rule) => rule.status === 'warn');
  return { results: rules, overall: hasFail ? 'blocked' : hasWarn ? 'warn' : 'approved', deltaEValue };
}

function matchesSearch(job: DesignJob, search?: string) {
  if (!search) return true;
  const haystack = `${job.nome} ${job.cliente_nome} ${job.briefing_text}`.toLowerCase();
  return haystack.includes(search.toLowerCase());
}

/* ------------------------------------------------------------------ */
/*  Exported: simple / static-data functions                            */
/* ------------------------------------------------------------------ */

export function listFormats(): DesignFormat[] {
  return JSON.parse(JSON.stringify(formatCatalog));
}

export function getDesignArvaAgents(): ArvaAgent[] {
  return JSON.parse(JSON.stringify(availableArvaAgents));
}

export function parseDesignJobsQuery(url: string): DesignJobsQuery {
  const params = new URL(url).searchParams;
  const rawStatus = params.getAll('status').flatMap((item) => item.split(',')).filter(Boolean);

  try {
    return DesignJobsQuerySchema.parse({
      busca: params.get('busca') ?? undefined,
      status: rawStatus.length > 0 ? rawStatus : undefined,
      brand_kit_id: params.get('brand_kit_id') ?? undefined,
      page: params.get('page') ?? undefined,
      page_size: params.get('page_size') ?? undefined,
    });
  } catch (error) {
    if (error instanceof z.ZodError) throw normalizeZodError(error);
    throw error;
  }
}

/* ------------------------------------------------------------------ */
/*  Exported: Static / constant agent & activity data (no DB table)    */
/* ------------------------------------------------------------------ */

export function listAgentSlots(): DesignAgentSlot[] {
  return [
    { slot: 'compositor', title: 'Compositor', description: 'Pillow + brand kit application', status: 'processing', model: 'claude-sonnet-4-20250514' },
    { slot: 'asset_finder', title: 'Asset Finder', description: 'Cascade Unsplash -> Pexels -> Pixabay -> MidJourney', status: 'processing', model: 'claude-haiku-4-20250507' },
    { slot: 'revisor', title: 'Revisor', description: 'Auto-review rules + export gate', status: 'idle', model: 'claude-sonnet-4-20250514' },
  ];
}

export function listActivityLog(): DesignActivityLog[] {
  return [
    { id: 'cccccccc-cccc-4ccc-8ccc-cccccccc0001', agent: 'Asset Finder', level: 'info', message: 'Unsplash cache hit for "executive healthcare" (24h TTL).', timestamp: '2026-05-08T11:00:10.000Z' },
    { id: 'cccccccc-cccc-4ccc-8ccc-cccccccc0002', agent: 'Compositor', level: 'info', message: 'Applied Aurora Premium kit v4 to IG story variant.', timestamp: '2026-05-08T11:00:18.000Z' },
    { id: 'cccccccc-cccc-4ccc-8ccc-cccccccc0003', agent: 'Revisor', level: 'warn', message: 'Billboard variant blocked: spam words + safe zone overflow.', timestamp: '2026-05-08T11:00:29.000Z' },
    { id: 'cccccccc-cccc-4ccc-8ccc-cccccccc0004', agent: 'Exporter', level: 'info', message: 'Queued PDF + PPTX export for Viva Travel media kit.', timestamp: '2026-05-08T11:00:44.000Z' },
  ];
}

/* ------------------------------------------------------------------ */
/*  Exported: Brand Kits                                               */
/* ------------------------------------------------------------------ */

export async function listBrandKits(context: DesignRequestContext): Promise<BrandKit[]> {
  if (useFixtureStore()) return fixtureStore.listBrandKits(context);

  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from('design_brand_kits')
    .select('*')
    .eq('empresa_id', context.companyId)
    .order('created_at', { ascending: false });
  if (error) throw new DesignValidationError(error.message, 422);
  return (data || []).map(mapBrandKit);
}

export async function getBrandKit(context: DesignRequestContext, id: string): Promise<BrandKit> {
  if (useFixtureStore()) return fixtureStore.getBrandKit(context, id);

  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from('design_brand_kits')
    .select('*')
    .eq('id', id)
    .eq('empresa_id', context.companyId)
    .single();
  if (error || !data) throw new DesignValidationError('Brand kit not found.', 404);
  return mapBrandKit(data);
}

export async function createBrandKit(context: DesignRequestContext, data: unknown): Promise<BrandKit> {
  if (useFixtureStore()) return fixtureStore.createBrandKit(context, data);

  const input = parseJsonObject(data);
  try {
    const validated = BrandKitSchema.parse({
      ...input,
      id: crypto.randomUUID(),
      company_id: context.companyId,
      created_at: now(),
      updated_at: now(),
    });
    const supabase = createSupabaseServerClient();
    const { data: created, error } = await supabase
      .from('design_brand_kits')
      .insert(brandKitToDb(validated as unknown as Record<string, unknown>))
      .select()
      .single();
    if (error) throw new DesignValidationError(error.message, 422);
    return mapBrandKit(created!);
  } catch (error) {
    if (error instanceof z.ZodError) throw normalizeZodError(error);
    throw error;
  }
}

export async function updateBrandKit(context: DesignRequestContext, id: string, data: unknown): Promise<BrandKit> {
  if (useFixtureStore()) return fixtureStore.updateBrandKit(context, id, data);

  const current = await getBrandKit(context, id);
  const input = parseJsonObject(data);

  try {
    const validated = BrandKitSchema.parse({
      ...current,
      ...input,
      cores: { ...current.cores, ...((input as { cores?: object }).cores ?? {}) },
      fontes: {
        ...current.fontes,
        ...((input as { fontes?: object }).fontes ?? {}),
      },
      guidelines: {
        ...current.guidelines,
        ...((input as { guidelines?: object }).guidelines ?? {}),
      },
      logo_variants: {
        ...current.logo_variants,
        ...((input as { logo_variants?: object }).logo_variants ?? {}),
      },
      updated_at: now(),
      versao: current.versao + 1,
    });
    const supabase = createSupabaseServerClient();
    const { data: updated, error } = await supabase
      .from('design_brand_kits')
      .update(brandKitToDb(validated as unknown as Record<string, unknown>))
      .eq('id', id)
      .eq('empresa_id', context.companyId)
      .select()
      .single();
    if (error || !updated) throw new DesignValidationError('Brand kit not found.', 404);
    return mapBrandKit(updated);
  } catch (error) {
    if (error instanceof z.ZodError) throw normalizeZodError(error);
    throw error;
  }
}

/* ------------------------------------------------------------------ */
/*  Exported: Design Jobs                                              */
/* ------------------------------------------------------------------ */

export async function listDesignJobs(context: DesignRequestContext, query: Partial<DesignJobsQuery> = {}): Promise<{ items: DesignJob[]; pagination: { page: number; page_size: number; total: number; total_pages: number } }> {
  if (useFixtureStore()) return fixtureStore.listDesignJobs(context, query);

  const parsed = DesignJobsQuerySchema.parse(query);
  const supabase = createSupabaseServerClient();

  let dbQuery = supabase
    .from('design_jobs')
    .select('*')
    .eq('empresa_id', context.companyId);

  if (parsed.status && parsed.status.length > 0) {
    dbQuery = dbQuery.in('status', parsed.status);
  }
  if (parsed.brand_kit_id) {
    dbQuery = dbQuery.eq('brand_kit_id', parsed.brand_kit_id);
  }

  dbQuery = dbQuery.order('created_at', { ascending: false });

  const { data, error } = await dbQuery;
  if (error) throw new DesignValidationError(error.message, 422);

  const allJobs = (data || []).map(mapJob);
  const filtered = parsed.busca ? allJobs.filter((job) => matchesSearch(job, parsed.busca)) : allJobs;

  const start = (parsed.page - 1) * parsed.page_size;
  const items = filtered.slice(start, start + parsed.page_size);

  return {
    items,
    pagination: {
      page: parsed.page,
      page_size: parsed.page_size,
      total: filtered.length,
      total_pages: Math.max(1, Math.ceil(filtered.length / parsed.page_size)),
    },
  };
}

export async function getDesignJob(context: DesignRequestContext, id: string): Promise<DesignJob> {
  if (useFixtureStore()) return fixtureStore.getDesignJob(context, id);

  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from('design_jobs')
    .select('*')
    .eq('id', id)
    .eq('empresa_id', context.companyId)
    .single();
  if (error || !data) throw new DesignValidationError('Design job not found.', 404);
  return mapJob(data);
}

export async function createDesignJob(context: DesignRequestContext, data: unknown): Promise<DesignJob> {
  if (useFixtureStore()) return fixtureStore.createDesignJob(context, data);

  const input = parseJsonObject(data);

  try {
    const requestedFormats = Array.isArray((input as { requested_formats?: unknown[] }).requested_formats)
      ? ((input as { requested_formats: string[] }).requested_formats)
      : [];
    const validatedVariants = requestedFormats.map((slug, index) => {
      const format = formatBySlug(slug);
      return {
        id: crypto.randomUUID(),
        label: `Variant ${index + 1}`,
        format_slug: slug,
        status: 'queued' as const,
        progress: 12,
        headline: (input as { headline?: string }).headline ?? 'New design request',
        body: (input as { body?: string }).body ?? 'Awaiting composition pipeline.',
        cta: (input as { cta?: string }).cta ?? 'Review creative',
        background_tone: 'dark' as const,
        dominant_colors: [((input as { dominant_color?: string }).dominant_color ?? '#F97316')],
        width: format.width,
        height: format.height,
        safe_zone_ok: true,
        logo_size_px: 80,
        logo_contrast_ratio: 4.5,
        min_text_size_pt: 14,
        text_area_percent: 24,
        output_formats: ['png', 'jpg'],
      };
    });

    const validated = DesignJobSchema.parse({
      ...input,
      id: crypto.randomUUID(),
      company_id: context.companyId,
      created_by: context.userId,
      created_at: now(),
      updated_at: now(),
      variants: validatedVariants,
    });
    const supabase = createSupabaseServerClient();
    const { data: created, error } = await supabase
      .from('design_jobs')
      .insert(jobToDb(validated as unknown as Record<string, unknown>))
      .select()
      .single();
    if (error) throw new DesignValidationError(error.message, 422);
    return mapJob(created!);
  } catch (error) {
    if (error instanceof z.ZodError) throw normalizeZodError(error);
    throw error;
  }
}

export async function updateDesignJob(context: DesignRequestContext, id: string, data: unknown): Promise<DesignJob> {
  if (useFixtureStore()) return fixtureStore.updateDesignJob(context, id, data);

  const current = await getDesignJob(context, id);
  const input = parseJsonObject(data);

  try {
    const next = DesignJobSchema.parse({
      ...current,
      ...input,
      updated_at: now(),
    });
    const supabase = createSupabaseServerClient();
    const { data: updated, error } = await supabase
      .from('design_jobs')
      .update(jobToDb(next as unknown as Record<string, unknown>))
      .eq('id', id)
      .eq('empresa_id', context.companyId)
      .select()
      .single();
    if (error || !updated) throw new DesignValidationError('Design job not found.', 404);
    return mapJob(updated);
  } catch (error) {
    if (error instanceof z.ZodError) throw normalizeZodError(error);
    throw error;
  }
}

/* ------------------------------------------------------------------ */
/*  Exported: Templates                                                */
/* ------------------------------------------------------------------ */

export async function listTemplates(): Promise<DesignTemplate[]> {
  if (useFixtureStore()) return fixtureStore.listTemplates();

  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase.from('design_templates').select('*');
  if (error) throw new DesignValidationError(error.message, 422);
  return data || [];
}

/* ------------------------------------------------------------------ */
/*  Exported: Review                                                   */
/* ------------------------------------------------------------------ */

export async function getReviewPack(context: DesignRequestContext, jobId: string, variantId?: string): Promise<DesignReviewPack> {
  if (useFixtureStore()) return fixtureStore.getReviewPack(context, jobId, variantId);

  const job = await getDesignJob(context, jobId);
  const brandKit = await getBrandKit(context, job.brand_kit_id);

  const packs: DesignReviewPack[] = job.variants.map((variant) => {
    const { results, overall, deltaEValue } = buildRuleResults(brandKit, variant);
    return {
      job_id: job.id!,
      variant_id: variant.id!,
      overall_status: overall,
      delta_e: Number(deltaEValue.toFixed(2)),
      rules: results,
    };
  });

  if (packs.length === 0) {
    throw new DesignValidationError('Review pack not found.', 404);
  }
  if (!variantId) return packs[0]!;
  const pack = packs.find((item) => item.variant_id === variantId);
  if (!pack) throw new DesignValidationError('Variant review not found.', 404);
  return pack;
}

/* ------------------------------------------------------------------ */
/*  Exported: Webhook preview                                          */
/* ------------------------------------------------------------------ */

export async function previewBrandKitWebhook(context: DesignRequestContext, brandKitId: string): Promise<DesignWebhookPreview> {
  if (useFixtureStore()) return fixtureStore.previewBrandKitWebhook(context, brandKitId);

  const brandKit = await getBrandKit(context, brandKitId);
  const payload = {
    brand_kit_id: brandKit.id!,
    empresa_id: brandKit.company_id,
    cliente_nome: brandKit.empresa,
    versao: brandKit.versao,
    updated_at: brandKit.updated_at ?? now(),
    changed_fields: ['cores', 'fontes', 'guidelines'],
    alterado_por: context.userId,
  };
  const body = {
    event: 'brand_kit.updated' as const,
    data: payload,
  };

  return {
    event: 'brand_kit.updated',
    signature: createHmac('sha256', resolveDesignSocialWebhookSecret()).update(JSON.stringify(body)).digest('hex'),
    payload,
    body,
  };
}

/* ------------------------------------------------------------------ */
/*  Exported: Sales approval                                           */
/* ------------------------------------------------------------------ */

export async function approveCreativeForCampaign(context: DesignRequestContext, arteId: string): Promise<DesignSalesApproval> {
  if (useFixtureStore()) return fixtureStore.approveCreativeForCampaign(context, arteId);

  const deliverables = await listDeliverables(context);
  const deliverable = deliverables.find((item) => item.id === arteId);
  if (!deliverable) {
    throw new DesignValidationError('Creative not found.', 404);
  }

  const job = await getDesignJob(context, deliverable.job_id);
  const variant = job.variants.find((item) => item.id === deliverable.variant_id);
  if (!variant) throw new DesignValidationError('Creative variant not found.', 404);

  if (variant.status === 'processing' || variant.status === 'queued') {
    throw new DesignValidationError('Creative is still being generated.', 400);
  }
  if (variant.status === 'review_blocked') {
    throw new DesignValidationError('Creative requires approval before campaign handoff.', 400);
  }

  const approval: Omit<DesignSalesApproval, 'sales_notification'> = {
    arte_id: arteId,
    status: variant.status === 'published' ? 'publicado' : 'aprovado',
    approved_at: job.approved_at ?? now(),
    approved_by: 'design.supervisor@fbr.com',
    urls: {
      png: variant.rendered_url?.replace(/\.[a-z]+$/i, '.png'),
      jpg: variant.rendered_url?.replace(/\.[a-z]+$/i, '.jpg'),
      pdf: variant.output_formats.includes('pdf') ? variant.rendered_url?.replace(/\.[a-z]+$/i, '.pdf') : undefined,
    },
    dimensoes: { width: variant.width, height: variant.height },
    formato: variant.format_slug,
  };
  return {
    ...approval,
    sales_notification: await recordSalesCreativeApprovalHandoff(context, approval, job),
  };
}

/* ------------------------------------------------------------------ */
/*  Exported: Export                                                   */
/* ------------------------------------------------------------------ */

export async function exportCreative(context: DesignRequestContext, jobId: string, requestData: unknown): Promise<{ format: string; url: string; job_id: string }> {
  if (useFixtureStore()) return fixtureStore.exportCreative(context, jobId, requestData);

  const job = await getDesignJob(context, jobId);
  try {
    const request = DesignExportRequestSchema.parse(requestData) as DesignExportRequest;
    const variant = job.variants[0];
    if (!variant) {
      throw new DesignValidationError('No creative variants are available for export.', 409);
    }
    return {
      format: request.format,
      url: `https://storage.fbr.com/design/${context.companyId}/exports/${job.id ?? jobId}/${variant.id}.${request.format}`,
      job_id: job.id ?? jobId,
    };
  } catch (error) {
    if (error instanceof z.ZodError) throw normalizeZodError(error);
    throw error;
  }
}

/* ------------------------------------------------------------------ */
/*  Exported: Dashboard / Snapshot                                     */
/* ------------------------------------------------------------------ */

export async function listDeliverables(context: DesignRequestContext, jobId?: string): Promise<Deliverable[]> {
  if (useFixtureStore()) return fixtureStore.listDeliverables(context, jobId);

  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from('design_jobs')
    .select('*')
    .eq('empresa_id', context.companyId);
  if (error) throw new DesignValidationError(error.message, 422);

  const allJobs = (data || []).map(mapJob);
  return allJobs.flatMap((job) =>
    job.variants.flatMap((variant) =>
      variant.output_formats.map((fmt) => ({
        id: `${variant.id}-${fmt}` as `${string}-${string}`,
        job_id: job.id!,
        variant_id: variant.id!,
        format: fmt,
        width: variant.width,
        height: variant.height,
        status: variant.status === 'published' ? 'publicado' : variant.status === 'approved' ? 'aprovado' : variant.rendered_url ? 'pronto' : 'rascunho',
        file_url:
          variant.rendered_url?.replace(/\.[a-z]+$/i, `.${fmt === 'jpg' ? 'jpg' : fmt}`) ??
          `https://storage.fbr.com/design/${job.brand_kit_id}/${job.id}/${variant.id}.${fmt}`,
      }) as Deliverable),
    ),
  ).filter((item) => !jobId || item.job_id === jobId);
}

export async function getDesignDashboardKpis(context: DesignRequestContext): Promise<DesignDashboardKpis> {
  if (useFixtureStore()) return fixtureStore.getDesignDashboardKpis(context);

  const [allKits, { items: allJobs }, templates, reviewPacks] = await Promise.all([
    listBrandKits(context),
    listDesignJobs(context, { page_size: 999 }),
    listTemplates(),
    allReviewPacks(context),
  ]);

  const approvedVariants = allJobs.flatMap((job) => job.variants).filter((v) => ['approved', 'published'].includes(v.status)).length;

  return {
    clientes_ativos: new Set(allKits.map((item) => item.client_id)).size,
    brand_kits_ativos: allKits.filter((item) => item.ativo).length,
    jobs_ativos: allJobs.filter((item) => !['approved', 'published'].includes(item.status)).length,
    artes_prontas: approvedVariants,
    taxa_aprovacao:
      reviewPacks.length === 0
        ? 0
        : Number(
            ((reviewPacks.filter((item) => item.overall_status === 'approved').length / reviewPacks.length) * 100).toFixed(1),
          ),
    formatos_catalogados: formatCatalog.length,
    templates_ativos: templates.length,
  };
}

async function allReviewPacks(context: DesignRequestContext): Promise<DesignReviewPack[]> {
  if (useFixtureStore()) return fixtureStore.getDesignModuleSnapshot(context).review_packs;

  const supabase = createSupabaseServerClient();
  const { data, error } = await supabase
    .from('design_jobs')
    .select('*')
    .eq('empresa_id', context.companyId);
  if (error) throw new DesignValidationError(error.message, 422);

  const allJobs = (data || []).map(mapJob);

  const packs: DesignReviewPack[] = [];
  for (const job of allJobs) {
    try {
      const brandKit = await getBrandKit(context, job.brand_kit_id);
      for (const variant of job.variants) {
        const { results, overall, deltaEValue } = buildRuleResults(brandKit, variant);
        packs.push({
          job_id: job.id!,
          variant_id: variant.id!,
          overall_status: overall,
          delta_e: Number(deltaEValue.toFixed(2)),
          rules: results,
        });
      }
    } catch {
      // skip jobs whose brand kit was deleted
    }
  }
  return packs;
}

/**
 * No-op: in-memory state not applicable for DB-backed store.
 * Kept so tests that import it continue to compile.
 */
export function resetDesignStoreForTests() {
  if (useFixtureStore()) fixtureStore.resetDesignStoreForTests();
}

export async function getDesignModuleSnapshot(context: DesignRequestContext): Promise<DesignModuleSnapshot> {
  if (useFixtureStore()) return fixtureStore.getDesignModuleSnapshot(context);

  const [kpis, formats, brandKits, jobResult, tpls, agentSlots, activity, deliverables, reviewPacks] = await Promise.all([
    getDesignDashboardKpis(context),
    Promise.resolve(listFormats()),
    listBrandKits(context),
    listDesignJobs(context, { page_size: 50 }),
    listTemplates(),
    Promise.resolve(listAgentSlots()),
    Promise.resolve(listActivityLog()),
    listDeliverables(context),
    allReviewPacks(context),
  ]);

  return {
    kpis,
    formats,
    brand_kits: brandKits,
    jobs: jobResult.items,
    templates: tpls,
    agent_slots: agentSlots,
    activity_log: activity,
    deliverables,
    review_packs: reviewPacks,
  };
}
