import { createEstrategia, listEstrategias, parseEstrategiasQuery } from '@/lib/mkt/store-db';
import { contextOrResponse, jsonError } from '../_shared';
import { checkPersistentRateLimit, rateLimitHeaders, rateLimitResponse, withSecurityHeaders, MKT_RATE_LIMITS } from '@/lib/mkt/security';
import { enqueueJob } from '@/lib/mkt/queue';
import { createSupabaseServerClient } from '@/lib/supabase-admin';

export async function GET(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  try {
    const result = await listEstrategias(context, parseEstrategiasQuery(request.url));
    return withSecurityHeaders(Response.json({ estrategias: result.items, pagination: result.pagination }));
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  const context = await contextOrResponse(request);
  if (context instanceof Response) return context;

  const rl = await checkPersistentRateLimit(`estrategias:${context.companyId}`, MKT_RATE_LIMITS.estrategias ?? { windowMs: 60_000, maxRequests: 30 });
  if (!rl.allowed) return withSecurityHeaders(rateLimitResponse(rl));

  try {
    const contentType = request.headers.get('content-type') || '';
    let body: Record<string, unknown> = {};
    let fileToUpload: File | null = null;
    let ext = '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const rawNome = formData.get('nome');
      const rawNicho = formData.get('nicho');
      body.nome = typeof rawNome === 'string' ? rawNome.trim() : '';
      body.nicho = typeof rawNicho === 'string' ? rawNicho.trim() : undefined;
      
      const file = formData.get('file') as File | null;
      if (file && file.size > 0) {
        fileToUpload = file;
        ext = file.name.split('.').pop() || '';
      }

      if (process.env.NODE_ENV !== 'production') {
        console.log('[mkt/estrategias] multipart upload:', { nome: body.nome, nicho: body.nicho, fileName: fileToUpload?.name, ext, fileSize: fileToUpload?.size });
      }
    } else {
      body = await request.json();
    }

    // 1. Cria a estrategia primeiro para gerar o ID e garantir RLS
    const estrategia = await createEstrategia(context, body);

    // 2. Se houver arquivo, faz upload no path correto do PRD e atualiza
    if (fileToUpload) {
      const { buildStoragePath, MKT_STORAGE_BUCKETS } = await import('@/lib/mkt/storage');
      const supabase = createSupabaseServerClient();
      const filePath = buildStoragePath(context.companyId, estrategia.id!, `${crypto.randomUUID()}.${ext}`);
      
      const arrayBuffer = await fileToUpload.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      
      const { error: uploadError } = await supabase.storage.from(MKT_STORAGE_BUCKETS.uploads).upload(filePath, buffer, {
        contentType: fileToUpload.type,
        upsert: true,
      });
      
      if (uploadError) throw new Error(`Falha no upload: ${uploadError.message}`);
      
      // Atualiza o doc_path na estrategia recem criada
      await supabase.from('mkt_estrategias').update({ doc_path: filePath }).eq('id', estrategia.id);
      estrategia.doc_path = filePath;
    }

    await enqueueJob('extracao', estrategia.id!, context.companyId, {
      nome: estrategia.nome,
      nicho: estrategia.nicho,
      doc_path: estrategia.doc_path,
    });

    if (process.env.NODE_ENV !== 'production') {
      try {
        const { processExtraction } = await import('@/lib/mkt/workers/extrator');
        const sb = createSupabaseServerClient();
        const { data: job } = await sb.from('mkt_processing_jobs')
          .update({ status: 'processing', started_at: new Date().toISOString() })
          .eq('estrategia_id', estrategia.id)
          .eq('categoria', 'extracao')
          .eq('status', 'pending')
          .select()
          .single();
        if (job) {
          processExtraction(job as never, context).catch((e) =>
            console.error('[mkt/estrategias] inline extraction failed:', e instanceof Error ? e.message : e)
          );
        }
      } catch (workerError) {
        console.error('[mkt/estrategias] inline worker setup failed:', workerError instanceof Error ? workerError.message : workerError);
      }
    }

    const resp = Response.json({ estrategia }, { status: 201 });
    const headers = rateLimitHeaders(rl);
    for (const [k, v] of Object.entries(headers)) resp.headers.set(k, v);
    return withSecurityHeaders(resp);
  } catch (error) {
    console.error('[mkt/estrategias] POST error:', error instanceof Error ? { message: error.message, stack: error.stack?.split('\n').slice(0, 3) } : error);
    return jsonError(error);
  }
}
