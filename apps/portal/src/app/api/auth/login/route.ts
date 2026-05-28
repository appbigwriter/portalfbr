import { getIronSession } from 'iron-session';
import { NextResponse, type NextRequest } from 'next/server';
import { createSessionOptions } from '@fbr/auth';
import type { SessionData } from '@fbr/auth';
import { consumePersistentRateLimit } from '@/lib/persistent-rate-limit';
import { createSupabaseServerClient } from '@/lib/supabase-admin';
import { loginSchema } from '@/lib/validators/auth';

const genericError = 'Credenciais invalidas.';

function shouldLogAuthDebug(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.VITEST !== 'true';
}

function getClientIp(request: NextRequest): string {
  return (
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    'unknown'
  );
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function resolveEmpresaId(supabase: ReturnType<typeof createSupabaseServerClient>, userId: string): Promise<string> {
  const { data: portalUser } = await supabase
    .from('portal_users')
    .select('empresa_id')
    .eq('id', userId)
    .single();

  if (portalUser?.empresa_id && UUID_RE.test(portalUser.empresa_id)) {
    return portalUser.empresa_id;
  }

  const { data: existingEmpresa } = await supabase
    .from('empresas')
    .select('id')
    .limit(1)
    .single();

  if (existingEmpresa?.id) {
    await supabase.from('portal_users').upsert({
      id: userId,
      empresa_id: existingEmpresa.id,
      nome: 'Operador',
      ativo: true,
    }, { onConflict: 'id' });
    return existingEmpresa.id;
  }

  const { data: newEmpresa, error: empError } = await supabase
    .from('empresas')
    .insert({ nome: 'Empresa Padrão', slug: 'default' })
    .select('id')
    .single();

  if (empError || !newEmpresa) {
    throw new Error(`Falha ao criar empresa padrao: ${empError?.message}`);
  }

  await supabase.from('portal_users').upsert({
    id: userId,
    empresa_id: newEmpresa.id,
    nome: 'Operador',
    ativo: true,
  }, { onConflict: 'id' });

  return newEmpresa.id;
}

export async function POST(request: NextRequest) {
  const rateLimit = await consumePersistentRateLimit(`auth:login:${getClientIp(request)}`, {
    windowMs: 60_000,
    maxRequests: 5,
  });

  if (!rateLimit.allowed) {
    return NextResponse.json({ error: genericError }, { status: rateLimit.unavailable ? 503 : 429 });
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: genericError }, { status: 400 });
  }

  const parsed = loginSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: genericError }, { status: 400 });
  }

  try {
    const supabase = createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword(parsed.data);

    if (error || !data.user) {
      if (shouldLogAuthDebug()) {
        console.warn('[auth/login] Supabase sign-in failed', {
          code: error?.code,
          status: error?.status,
          message: error?.message,
        });
      }

      return NextResponse.json({ error: genericError }, { status: 401 });
    }

    const role =
      typeof data.user.user_metadata.role === 'string'
        ? data.user.user_metadata.role
        : 'operator';

    let empresaId: string;
    try {
      empresaId = await resolveEmpresaId(supabase, data.user.id);
    } catch (resolveError) {
      if (shouldLogAuthDebug()) {
        console.warn('[auth/login] resolveEmpresaId failed, using fallback', resolveError);
      }
      const rawEmpresaId = data.user.user_metadata.empresaId;
      empresaId = typeof rawEmpresaId === 'string' && UUID_RE.test(rawEmpresaId) ? rawEmpresaId : data.user.id;
    }

    const sessionUser: SessionData = {
      userId: data.user.id,
      email: data.user.email ?? parsed.data.email,
      role,
      empresaId,
    };

    const response = NextResponse.json({ success: true });
    const session = await getIronSession<{ user?: SessionData }>(
      request,
      response,
      createSessionOptions(),
    );
    session.user = sessionUser;
    await session.save();

    return response;
  } catch (error) {
    console.error('[auth/login] Unexpected sign-in failure', {
      message: error instanceof Error ? error.message : 'unknown error',
    });

    return NextResponse.json({ error: genericError }, { status: 401 });
  }
}
