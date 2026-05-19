import { beforeEach, describe, expect, it } from 'vitest';
import { resetClickStoreForTests } from '@/lib/click/store';
import { getLeadsTestCompanyIds, resetLeadsStoreForTests } from '@/lib/leads/store';
import { createClient } from '@supabase/supabase-js';

const ids = getLeadsTestCompanyIds();

function getServiceSupabase() {
  const supabaseUrl = process.env.SUPABASE_URL!;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY!;
  return createClient(supabaseUrl, supabaseKey);
}

function leadsRequest(body: unknown) {
  return new Request('http://localhost/api/proxy/leads/handoff', {
    body: JSON.stringify(body),
    headers: {
      'content-type': 'application/json',
      'x-company-id': ids.alpha,
      'x-module-source': 'leads',
      'x-user-id': ids.user,
    },
    method: 'POST',
  });
}

function clickRequest(path: string) {
  return new Request(`http://localhost${path}`, {
    headers: {
      'content-type': 'application/json',
      'x-company-id': ids.alpha,
      'x-module-source': 'leads',
      'x-user-id': ids.user,
    },
  });
}

describe('Leads handoff proxy route', () => {
  beforeEach(async () => {
    await resetLeadsStoreForTests();
    await resetClickStoreForTests();
  });

  it('sends a complete lead.qualified handoff to Click and preserves the payload in audit', async () => {
    const { POST } = await import('./route');
    const clickAudit = await import('@/app/api/proxy/click/audit/route');

    const supabase = getServiceSupabase();
    const { data: baseLead } = await supabase.from('leads_leads').select('*').eq('id', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa02').single();
    
    const testLeadId = crypto.randomUUID();
    await supabase.from('leads_leads').insert({
      ...baseLead,
      id: testLeadId,
    });

    // Duplicate related email cadences
    const { data: cadences } = await supabase.from('leads_email_cadencias').select('*').eq('lead_id', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa02');
    if (cadences && cadences.length > 0) {
      await supabase.from('leads_email_cadencias').insert(
        cadences.map(c => ({
          ...c,
          id: crypto.randomUUID(),
          lead_id: testLeadId
        }))
      );
    }

    // Duplicate related agent logs
    const { data: logs } = await supabase.from('leads_agent_logs').select('*').eq('lead_id', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa02');
    if (logs && logs.length > 0) {
      await supabase.from('leads_agent_logs').insert(
        logs.map(l => ({
          ...l,
          id: crypto.randomUUID(),
          lead_id: testLeadId
        }))
      );
    }

    const response = await POST(leadsRequest({ lead_id: testLeadId }));
    const body = await response.json();
    console.log("LEADS HANDOFF ROUTE ERROR BODY:", JSON.stringify(body, null, 2));

    expect(response.status).toBe(201);
    expect(body.deal_id).toEqual(expect.any(String));
    expect(body.click).toMatchObject({
      leadId: testLeadId,
      source: 'fbr_leads',
      stage: 'contato_inicial',
    });
    expect(body.handoff).toMatchObject({
      event: 'lead.qualified',
      module_source: 'fbr-leads',
      data: {
        lead_id: testLeadId,
        empresa_id: ids.alpha,
        etapa_final: 'sql_entregue',
        cadencia: {
          total_toques: 4,
          toques_enviados: 2,
        },
        deduplicacao: {
          fontes_origem: expect.arrayContaining(['google_maps']),
        },
        prioridade: 'alta',
      },
    });
    expect(body.handoff.data.cadencia.total_aberturas).toBeGreaterThanOrEqual(1);
    expect(body.handoff.data.historico_interacoes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          tipo: 'email_respondido',
          metadata: expect.objectContaining({ toque_numero: 1 }),
        }),
      ]),
    );

    const auditBody = await (await clickAudit.GET(clickRequest('/api/proxy/click/audit'))).json();
    expect(auditBody.audit).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          dealId: body.deal_id,
          type: 'lead_received',
          metadata: expect.objectContaining({
            moduleSource: 'leads',
            payload: expect.objectContaining({
              module_source: 'fbr-leads',
              data: expect.objectContaining({
                lead_id: testLeadId,
                cadencia: expect.objectContaining({ toques_enviados: 2 }),
                deduplicacao: expect.objectContaining({ fontes_origem: expect.arrayContaining(['google_maps']) }),
              }),
            }),
          }),
        }),
      ]),
    );
  });
});
