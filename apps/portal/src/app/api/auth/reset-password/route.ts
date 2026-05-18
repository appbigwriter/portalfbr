import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { resetPasswordSchema } from '@/lib/validators/auth';
import { getServerEnv } from '@/lib/env.server';

export async function POST(request: NextRequest) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Payload invalido.' }, { status: 400 });
  }

  const parsed = resetPasswordSchema.safeParse(body);

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Payload invalido.';
    return NextResponse.json({ error: message }, { status: 400 });
  }

  try {
    const serverEnv = getServerEnv();
    const supabase = createClient(serverEnv.SUPABASE_URL, serverEnv.SUPABASE_ANON_KEY);

    const { error: sessionError } = await supabase.auth.setSession({
      access_token: parsed.data.accessToken,
      refresh_token: parsed.data.refreshToken,
    });

    if (sessionError) {
      return NextResponse.json(
        { error: 'Link de redefinicao invalido ou expirado. Solicite um novo link.' },
        { status: 401 },
      );
    }

    const { error: updateError } = await supabase.auth.updateUser({
      password: parsed.data.newPassword,
    });

    if (updateError) {
      return NextResponse.json(
        { error: updateError.message ?? 'Nao foi possivel atualizar a senha.' },
        { status: 400 },
      );
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { error: 'Erro interno ao redefinir senha.' },
      { status: 500 },
    );
  }
}
