import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getServerEnv } from '@/lib/env.server';

export async function GET(request: Request) {
  try {
    const serverEnv = getServerEnv();
    const supabase = createClient(serverEnv.SUPABASE_URL, serverEnv.SUPABASE_ANON_KEY);

    const { data: companies, error } = await supabase
      .from('companies')
      .select('id, nome, logo')
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ companies: companies || [] });
  } catch {
    return NextResponse.json({ error: 'Erro interno ao buscar empresas.' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as { nome?: string };
    
    if (!body.nome || typeof body.nome !== 'string' || body.nome.trim().length === 0) {
      return NextResponse.json({ error: 'Nome da empresa é obrigatório' }, { status: 400 });
    }

    const serverEnv = getServerEnv();
    const supabase = createClient(serverEnv.SUPABASE_URL, serverEnv.SUPABASE_ANON_KEY);

    const { data: company, error } = await supabase
      .from('companies')
      .insert({ nome: body.nome.trim() })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ company });
  } catch {
    return NextResponse.json({ error: 'Erro interno ao criar empresa.' }, { status: 500 });
  }
}
