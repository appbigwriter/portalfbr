import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { registerSchema } from '@/lib/validators/auth';
import { getServerEnv } from '@/lib/env.server';

export async function POST(request: NextRequest) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Payload invalido.' }, { status: 400 });
  }

  const parsed = registerSchema.safeParse(body);

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Payload invalido.';
    return NextResponse.json({ error: message }, { status: 400 });
  }

  try {
    const serverEnv = getServerEnv();
    const supabase = createClient(serverEnv.SUPABASE_URL, serverEnv.SUPABASE_ANON_KEY);

    const { error, data } = await supabase.auth.signUp({
      email: parsed.data.email,
      password: parsed.data.password,
    });

    if (error) {
      return NextResponse.json(
        { error: error.message ?? 'Nao foi possivel criar a conta.' },
        { status: 400 },
      );
    }

    if (!data.user) {
      return NextResponse.json(
        { error: 'Nao foi possivel criar a conta.' },
        { status: 400 },
      );
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: 'Erro interno ao criar conta.' },
      { status: 500 },
    );
  }
}
