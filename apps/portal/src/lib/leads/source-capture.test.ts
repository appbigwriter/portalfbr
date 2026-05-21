import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Lead, LeadSourceRecord, LeadSourceRun } from './types';

const state = vi.hoisted(() => ({
  context: {
    companyId: '11111111-1111-4111-8111-111111111111',
    userId: '33333333-3333-4333-8333-333333333333',
    moduleSource: 'leads',
  },
  run: {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    company_id: '11111111-1111-4111-8111-111111111111',
    fonte: 'site',
    query: {},
    status: 'pending',
    total_records: 0,
    leads_created: 0,
    duplicates: 0,
    failed_records: 0,
  } as LeadSourceRun,
  existingLead: null as Lead | null,
  createdLeads: [] as Lead[],
  createdRecords: [] as LeadSourceRecord[],
  updates: [] as Record<string, unknown>[],
}));

vi.mock('./store-db', () => ({
  createSourceRunDb: vi.fn(async (context, fonte, query) => ({
    ...state.run,
    company_id: context.companyId,
    fonte,
    query,
  })),
  updateSourceRunDb: vi.fn(async (_runId, updates) => {
    state.updates.push(updates);
    state.run = { ...state.run, ...updates };
    return state.run;
  }),
  createLeadDb: vi.fn(async (context, input) => {
    const lead = {
      id: `lead-${state.createdLeads.length + 1}`,
      company_id: context.companyId,
      ...(input as Record<string, unknown>),
    } as Lead;
    state.createdLeads.push(lead);
    return lead;
  }),
  scoreLeadAgainstActiveIcpsDb: vi.fn(async (_context, leadId) => {
    const lead = state.createdLeads.find((item) => item.id === leadId);
    if (!lead) throw new Error('Lead not found for scoring');
    return {
      ...lead,
      score: 78,
      icp_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa1111',
      score_detalhado: {
        aderencia_setor: 15,
        porte_empresa: 10,
        cargo_contato: 8,
        regiao: 8,
        tamanho_empresa: 7,
        qualidade_email: 0,
        presenca_digital: 8,
        atividade_recente: 0,
        engajamento_cadencia: 0,
        enriquecimento_completo: 5,
        fit_icp_keywords: 3,
        score_site: 5,
        bonus_total: 9,
        penalidade_total: 0,
      },
    } as Lead;
  }),
  findLeadByHashDb: vi.fn(async () => state.existingLead),
  createSourceRecordDb: vi.fn(async (context, sourceRunId, input) => {
    const record = {
      id: `record-${state.createdRecords.length + 1}`,
      company_id: context.companyId,
      source_run_id: sourceRunId,
      captured_at: '2026-05-19T10:00:00.000Z',
      ...(input as Record<string, unknown>),
    } as LeadSourceRecord;
    state.createdRecords.push(record);
    return record;
  }),
  getSourceRunDb: vi.fn(async () => state.run),
  listSourceRunsDb: vi.fn(async () => [state.run]),
  listSourceRecordsByRunDb: vi.fn(async () => state.createdRecords),
}));

import { captureLeadsFromSourceDb } from './source-capture';
import { createLeadDb, createSourceRecordDb, scoreLeadAgainstActiveIcpsDb, updateSourceRunDb } from './store-db';

describe('Leads persistent source capture', () => {
  beforeEach(() => {
    state.run = {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      company_id: state.context.companyId,
      fonte: 'site',
      query: {},
      status: 'pending',
      total_records: 0,
      leads_created: 0,
      duplicates: 0,
      failed_records: 0,
    } as LeadSourceRun;
    state.existingLead = null;
    state.createdLeads = [];
    state.createdRecords = [];
    state.updates = [];
    vi.clearAllMocks();
  });

  it('persists new source records with stable keys, dedupe hash, and origin metadata', async () => {
    const result = await captureLeadsFromSourceDb(state.context, {
      fonte: 'site',
      records: [{
        url_site: 'https://persisted.example.com',
        empresa_nome: 'Persisted Example',
        contato_email: 'lead@persisted.example.com',
        tecnologias: ['Next.js'],
      }],
    });

    expect(result.run).toMatchObject({ status: 'done', total_records: 1, leads_created: 1 });
    expect(scoreLeadAgainstActiveIcpsDb).toHaveBeenCalledWith(state.context, 'lead-1');
    expect(result.leads[0]).toMatchObject({
      id: 'lead-1',
      score: 78,
      icp_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa1111',
      score_detalhado: expect.objectContaining({
        aderencia_setor: 15,
        bonus_total: 9,
      }),
    });
    expect(createLeadDb).toHaveBeenCalledWith(
      state.context,
      expect.objectContaining({
        hash_deduplicacao: 'email:lead@persisted.example.com',
        fontes_origem: ['site'],
        site_url: 'https://persisted.example.com',
      }),
    );
    expect(result.records[0]).toMatchObject({
      source_key: 'site:https://persisted.example.com',
      duplicate_status: 'new',
      normalized_lead_id: 'lead-1',
    });
  });

  it('uses company-scoped persisted duplicate lookup before creating a lead', async () => {
    state.existingLead = {
      id: 'existing-lead',
      company_id: state.context.companyId,
      empresa_nome: 'Existing',
      contato_nome: 'Ana',
      contato_email: 'ana@example.com',
      fonte: 'site',
      etapa: 'captado',
      score: 0,
      email_valido: 'nao_verificado',
      site_tecnologias: [],
      fontes_origem: ['site'],
    };

    const result = await captureLeadsFromSourceDb(state.context, {
      fonte: 'linkedin',
      records: [{
        linkedin_url: 'https://linkedin.com/in/ana-existing',
        empresa_nome: 'Existing',
        contato_nome: 'Ana',
        email: 'ana@example.com',
      }],
    });

    expect(createLeadDb).not.toHaveBeenCalled();
    expect(scoreLeadAgainstActiveIcpsDb).not.toHaveBeenCalled();
    expect(result).toMatchObject({ leads_created: 0, duplicates: 1 });
    expect(result.records[0]).toMatchObject({
      duplicate_status: 'duplicate',
      duplicate_of_lead_id: 'existing-lead',
      normalized_lead_id: 'existing-lead',
    });
  });

  it('persists a terminal failed run for external source blockers without process memory', async () => {
    const result = await captureLeadsFromSourceDb(state.context, {
      fonte: 'google_maps',
      query: { cidade: 'Sao Paulo' },
      fail_reason: 'GOOGLE_MAPS_API_KEY_NOT_CONFIGURED',
    });

    expect(result).toMatchObject({ leads_created: 0, duplicates: 0, failed: 0, records: [] });
    expect(updateSourceRunDb).toHaveBeenCalledWith(
      state.run.id,
      expect.objectContaining({
        status: 'failed',
        error: 'GOOGLE_MAPS_API_KEY_NOT_CONFIGURED',
        total_records: 0,
      }),
    );
  });

  it('records invalid rows as failed source records instead of inventing unstable keys', async () => {
    const result = await captureLeadsFromSourceDb(state.context, {
      fonte: 'site',
      records: [{ tecnologias: ['Unknown'] }],
    });
    const firstFailedKey = state.createdRecords[0]?.source_key;

    await captureLeadsFromSourceDb(state.context, {
      fonte: 'site',
      records: [{ tecnologias: ['Unknown'] }],
    });

    expect(result.run).toMatchObject({ status: 'failed', failed_records: 1 });
    expect(result.records).toEqual([
      expect.objectContaining({
        source_key: firstFailedKey,
        error: 'Captured record must include a stable source key or company name.',
      }),
    ]);
    expect(firstFailedKey).toMatch(/^site:invalid:[0-9a-f]{8}$/);
    expect(state.createdRecords[1]?.source_key).toBe(firstFailedKey);
    expect(createSourceRecordDb).toHaveBeenCalledWith(
      state.context,
      state.run.id,
      expect.objectContaining({
        source_key: firstFailedKey,
        error: 'Captured record must include a stable source key or company name.',
      }),
    );
  });
});
