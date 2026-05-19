import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getServerEnv } from '@/lib/env.server';

export async function GET(request: NextRequest) {
  try {
    const url = new URL(request.url);
    const estagio = url.searchParams.get('estagio');
    const user_id = url.searchParams.get('user_id');
    
    const serverEnv = getServerEnv();
    // Using service role to bypass RLS for now in development or if needed. 
    // Usually we'd extract token from headers, but this is a simplified MVP API route
    const supabase = createClient(serverEnv.SUPABASE_URL, serverEnv.SUPABASE_SERVICE_ROLE_KEY || serverEnv.SUPABASE_ANON_KEY);

    let query = supabase.from('deals').select('*');

    if (estagio) {
      query = query.eq('estagio', estagio);
    }
    if (user_id) {
      query = query.eq('user_id', user_id);
    }

    const { data: deals, error } = await query.order('updated_at', { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ deals: deals || [], total: deals?.length || 0 });
  } catch (error) {
    console.error('Erro interno ao buscar deals:', error);
    return NextResponse.json({ error: 'Erro interno ao buscar deals.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    
    // Simplificado: ideal seria zod validation
    if (!body.titulo || !body.empresa_id || !body.empresa_nome || !body.user_id) {
      return NextResponse.json({ error: 'titulo, empresa_id, empresa_nome e user_id são obrigatórios' }, { status: 400 });
    }

    const serverEnv = getServerEnv();
    const supabase = createClient(serverEnv.SUPABASE_URL, serverEnv.SUPABASE_SERVICE_ROLE_KEY || serverEnv.SUPABASE_ANON_KEY);

    const { data: deal, error } = await supabase
      .from('deals')
      .insert({ 
        titulo: body.titulo,
        empresa_id: body.empresa_id,
        empresa_nome: body.empresa_nome,
        user_id: body.user_id, // Recebendo via payload no MVP
        contato_nome: body.contato_nome || null,
        contato_email: body.contato_email || null,
        score: body.score || 0,
        source: body.source || 'manual',
        estagio: body.estagio || 'contato_inicial'
      })
      .select('*')
      .single();

    if (error) {
      console.error('Erro ao criar deal:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Registra evento de criação
    await supabase.from('deal_events').insert({
      deal_id: deal.id,
      actor_type: 'human',
      actor_id: body.user_id,
      tipo: 'criacao_deal',
      descricao: 'Deal criado manualmente'
    });

    return NextResponse.json({ deal }, { status: 201 });
  } catch (error) {
    console.error('Erro interno ao criar deal:', error);
    return NextResponse.json({ error: 'Erro interno ao criar deal.' }, { status: 500 });
  }
}
