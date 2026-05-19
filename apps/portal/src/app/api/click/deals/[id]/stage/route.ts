import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getServerEnv } from '@/lib/env.server';

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const deal_id = params.id;
    const body = await request.json();
    
    if (!body.estagio) {
      return NextResponse.json({ error: 'O campo estagio é obrigatório' }, { status: 400 });
    }

    // Para o MVP, aceitamos o user_id vindo do body ou de um header simulado
    const user_id = body.user_id || request.headers.get('x-user-id');
    
    if (!user_id) {
       return NextResponse.json({ error: 'user_id é obrigatório para registrar a mudança' }, { status: 400 });
    }

    const serverEnv = getServerEnv();
    const supabase = createClient(serverEnv.SUPABASE_URL, serverEnv.SUPABASE_SERVICE_ROLE_KEY || serverEnv.SUPABASE_ANON_KEY);

    // 1. Busca o deal atual para saber o estágio antigo
    const { data: dealAtual, error: errBusca } = await supabase
      .from('deals')
      .select('estagio')
      .eq('id', deal_id)
      .single();

    if (errBusca || !dealAtual) {
      return NextResponse.json({ error: 'Deal não encontrado' }, { status: 404 });
    }

    // 2. Atualiza o deal
    const { data: updatedDeal, error: errUpdate } = await supabase
      .from('deals')
      .update({ estagio: body.estagio })
      .eq('id', deal_id)
      .select('*')
      .single();

    if (errUpdate) {
      console.error('Erro ao atualizar deal:', errUpdate);
      return NextResponse.json({ error: errUpdate.message }, { status: 500 });
    }

    // 3. Registra no audit log (deal_events)
    const { data: event, error: errEvent } = await supabase.from('deal_events').insert({
      deal_id: deal_id,
      actor_type: 'human',
      actor_id: user_id,
      tipo: 'mudanca_estagio',
      descricao: `Estágio alterado de '${dealAtual.estagio}' para '${body.estagio}'`,
      metadata: { 
        estagio_anterior: dealAtual.estagio, 
        estagio_novo: body.estagio,
        motivo: body.motivo || null
      }
    }).select('id').single();

    if (errEvent) {
      console.error('Erro ao registrar deal_event:', errEvent);
      // Não falhamos a request se apenas o log falhar, mas idealmente seria uma transaction
    }

    return NextResponse.json({ 
      deal: updatedDeal, 
      event_id: event?.id 
    });
  } catch (error) {
    console.error('Erro interno ao atualizar deal:', error);
    return NextResponse.json({ error: 'Erro interno ao atualizar deal.' }, { status: 500 });
  }
}
