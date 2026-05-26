import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase-admin';
import { forgotPasswordSchema } from '@/lib/validators/auth';
import { consumePersistentRateLimit } from '@/lib/persistent-rate-limit';

function getClientIp(request: NextRequest): string {
  return (
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip') ||
    'unknown'
  );
}

export async function POST(request: NextRequest) {
  const rateLimit = await consumePersistentRateLimit(`auth:forgot:${getClientIp(request)}`, {
    windowMs: 600_000,
    maxRequests: 3,
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: 'Muitas tentativas. Aguarde alguns minutos.' },
      { status: rateLimit.unavailable ? 503 : 429 },
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: true });
  }

  const parsed = forgotPasswordSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ success: true });
  }

  try {
    const supabase = createSupabaseServerClient();
    const origin = request.headers.get('origin') || process.env.NEXTAUTH_URL || 'http://localhost:3000';

    await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${origin}/reset-password`,
    });
  } catch {
    // Silently fail — never reveal if the email exists
  }

  return NextResponse.json({ success: true });
}
