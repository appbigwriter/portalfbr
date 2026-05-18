import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getServerEnv } from '@/lib/env.server';

export async function GET(request: Request) {
  try {
    const serverEnv = getServerEnv();
    const supabase = createClient(serverEnv.SUPABASE_URL, serverEnv.SUPABASE_ANON_KEY);

    const { data: companies, error } = await supabase
      .from('companies')
      .select('id, nome, logo, created_at')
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

export async function PUT(request: NextRequest) {
  try {
    const { id } = await request.json();
    const body = await request.json();
    
    if (!id || !body.nome || typeof body.nome !== 'string' || body.nome.trim().length === 0) {
      return NextResponse.json({ error: 'ID e nome da empresa são obrigatórios' }, { status: 400 });
    }

    const serverEnv = getServerEnv();
    const supabase = createClient(serverEnv.SUPABASE_URL, serverEnv.SUPABASE_ANON_KEY);

    const { data: company, error } = await supabase
      .from('companies')
      .update({ nome: body.nome.trim() })
      .eq('id', id)
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ company });
  } catch {
    return NextResponse.json({ error: 'Erro interno ao atualizar empresa.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const url = new URL(request.url);
    const id = url.searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'ID da empresa é obrigatório' }, { status: 400 });
    }

    const serverEnv = getServerEnv();
    const supabase = createClient(serverEnv.SUPABASE_URL, serverEnv.SUPABASE_ANON_KEY);

    const { error } = await supabase
      .from('companies')
      .delete()
      .eq('id', id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: 'Erro interno ao excluir empresa.' }, { status: 500 });
  }
}
