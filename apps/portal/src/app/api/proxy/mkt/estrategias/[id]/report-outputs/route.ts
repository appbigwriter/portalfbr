import { NextRequest, NextResponse } from 'next/server';
import { getMktRequestContext } from '@/lib/mkt/context';
import { createSupabaseServerClient } from '@/lib/supabase-admin';
import { enqueueJob } from '@/lib/mkt/queue';
import { getEstrategia } from '@/lib/mkt/store-db';
import { checkPersistentRateLimit, MKT_RATE_LIMITS, rateLimitHeaders, rateLimitResponse, withSecurityHeaders } from '@/lib/mkt/security';
import { jsonError } from '../../../_shared';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const context = await getMktRequestContext(request);
  if (context instanceof Response) return context;

  const { id: estrategiaId } = await params;
  await getEstrategia(estrategiaId, context);
  const rl = await checkPersistentRateLimit(
    `report_outputs:${context.userId}:${context.companyId}:${estrategiaId}`,
    MKT_RATE_LIMITS.generacao ?? { windowMs: 60_000, maxRequests: 5 },
  );
  if (!rl.allowed) return withSecurityHeaders(rateLimitResponse(rl));

  const body = await request.json().catch(() => ({}));
  const projectId = body.project_id as string | undefined;
  const versao = Number(body.versao ?? 1);

  if (!projectId) {
    return NextResponse.json(
      { error: { code: 'MISSING_PROJECT_ID', message: 'project_id is required to generate report outputs.' } },
      { status: 400 },
    );
  }

  if (!Number.isInteger(versao) || versao < 1) {
    return NextResponse.json(
      { error: { code: 'INVALID_VERSION', message: 'versao must be a positive integer.' } },
      { status: 400 },
    );
  }

  const job = await enqueueJob(
    'report_outputs',
    estrategiaId,
    context.companyId,
    { project_id: projectId, versao },
  );

  const response = NextResponse.json(
    {
      status: 'pending',
      job_id: job.id,
      message: 'Report outputs job queued. Follow progress via MKT status SSE.',
    },
    { status: 202 },
  );
  const headers = rateLimitHeaders(rl);
  for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
  return withSecurityHeaders(response);
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const context = await getMktRequestContext(request);
  if (context instanceof Response) return context;

  try {
    const { id: estrategiaId } = await params;
    await getEstrategia(estrategiaId, context);

    const supabase = createSupabaseServerClient();
    const url = new URL(request.url);
    const versao = Number.parseInt(url.searchParams.get('versao') || '1', 10);

    const { data, error } = await supabase
      .from('mkt_estrategia_versoes')
      .select('conteudo')
      .eq('estrategia_id', estrategiaId)
      .eq('versao', versao)
      .single();

    if (error || !data) {
      return withSecurityHeaders(NextResponse.json(
        { error: { code: 'NOT_FOUND', message: 'Strategy version not found.' } },
        { status: 404 },
      ));
    }

    const conteudo = data.conteudo as Record<string, unknown>;
    if (!conteudo.report_outputs) {
      return withSecurityHeaders(NextResponse.json(
        { error: { code: 'NO_OUTPUTS', message: 'Report outputs have not been generated for this version yet.' } },
        { status: 404 },
      ));
  }

    return withSecurityHeaders(NextResponse.json({ outputs: conteudo.report_outputs }));
  } catch (error) {
    return withSecurityHeaders(jsonError(error) as Response);
  }
}
