import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getServerEnv } from '@/lib/env.server';

function generateSlug(nome: string): string {
  return nome
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function GET(request: Request) {
  try {
    const serverEnv = getServerEnv();
    const supabase = createClient(serverEnv.SUPABASE_URL, serverEnv.SUPABASE_ANON_KEY);

    const { data: companies, error } = await supabase
      .from('empresas')
      .select('id, nome, logo_url, criado_em')
      .order('criado_em', { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const formattedCompanies = (companies || []).map(company => ({
      id: company.id,
      nome: company.nome,
      logo: company.logo_url,
      created_at: company.criado_em
    }));

    return NextResponse.json({ companies: formattedCompanies });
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
    const supabase = createClient(serverEnv.SUPABASE_URL, serverEnv.SUPABASE_SERVICE_ROLE_KEY || serverEnv.SUPABASE_ANON_KEY);

    const slug = generateSlug(body.nome.trim());

    const { data: company, error } = await supabase
      .from('empresas')
      .insert({ 
        nome: body.nome.trim(),
        slug,
        ativo: true
      })
      .select('id, nome, logo_url, criado_em')
      .single();

    if (error) {
      console.error('Erro ao criar empresa:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ 
      company: {
        id: company.id,
        nome: company.nome,
        logo: company.logo_url,
        created_at: company.criado_em
      }
    });
  } catch (error) {
    console.error('Erro interno ao criar empresa:', error);
    return NextResponse.json({ error: 'Erro interno ao criar empresa.' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    const body = await request.json();
    
    if (!id || !body.nome || typeof body.nome !== 'string' || body.nome.trim().length === 0) {
      return NextResponse.json({ error: 'ID e nome da empresa são obrigatórios' }, { status: 400 });
    }

    const serverEnv = getServerEnv();
    const supabase = createClient(serverEnv.SUPABASE_URL, serverEnv.SUPABASE_SERVICE_ROLE_KEY || serverEnv.SUPABASE_ANON_KEY);

    const slug = generateSlug(body.nome.trim());

    const { data: company, error } = await supabase
      .from('empresas')
      .update({ 
        nome: body.nome.trim(),
        slug,
        atualizado_em: new Date().toISOString()
      })
      .eq('id', id)
      .select('id, nome, logo_url, criado_em')
      .single();

    if (error) {
      console.error('Erro ao atualizar empresa:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ 
      company: {
        id: company.id,
        nome: company.nome,
        logo: company.logo_url,
        created_at: company.criado_em
      }
    });
  } catch (error) {
    console.error('Erro interno ao atualizar empresa:', error);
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
    const supabase = createClient(serverEnv.SUPABASE_URL, serverEnv.SUPABASE_SERVICE_ROLE_KEY || serverEnv.SUPABASE_ANON_KEY);

    const { error } = await supabase
      .from('empresas')
      .delete()
      .eq('id', id);

    if (error) {
      console.error('Erro ao excluir empresa:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Erro interno ao excluir empresa:', error);
    return NextResponse.json({ error: 'Erro interno ao excluir empresa.' }, { status: 500 });
  }
}
