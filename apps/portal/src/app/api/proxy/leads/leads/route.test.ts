import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = vi.hoisted(() => ({
  companyId: '11111111-1111-4111-8111-111111111111',
  userId: '33333333-3333-4333-8333-333333333333',
  leadId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
}));

vi.mock('@/lib/leads/context', () => ({
  getLeadsRequestContext: vi.fn(async (request: Request) => {
    const userId = request.headers.get('x-user-id');
    const companyId = request.headers.get('x-company-id') ?? request.headers.get('x-workspace-id');
    if (!userId || !companyId) {
      return Response.json({ code: 'UNAUTHORIZED_CONTEXT' }, { status: 401 });
    }

    return {
      companyId,
      userId,
      moduleSource: request.headers.get('x-module-source') ?? 'leads',
    };
  }),
}));

vi.mock('@/lib/leads/store-db', () => ({
  createLeadDb: vi.fn(async (_context, input: { empresa_nome: string }) => ({
    id: mockState.leadId,
    empresa_id: mockState.companyId,
    empresa_nome: input.empresa_nome,
    etapa: 'captado',
  })),
  listLeadsDb: vi.fn(async () => ({
    items: [{ id: mockState.leadId, empresa_nome: 'Lead Persistido', etapa: 'captado' }],
    pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 },
  })),
  parseLeadsQueryDb: vi.fn(() => ({ page: 1, page_size: 20, sort_by: 'created_at', sort_dir: 'desc' })),
  updateLeadDb: vi.fn(async (_context, leadId: string, input: { contato_nome?: string }) => ({
    id: leadId,
    empresa_id: mockState.companyId,
    contato_nome: input.contato_nome,
    etapa: 'captado',
  })),
  updateLeadStageDb: vi.fn(async (_context, leadId: string, etapa: string, options: { reason?: string }) => ({
    id: leadId,
    empresa_id: mockState.companyId,
    etapa,
    motivo_descarte: etapa === 'descartado' ? options.reason : undefined,
  })),
}));

import { createLeadDb, listLeadsDb, parseLeadsQueryDb, updateLeadDb, updateLeadStageDb } from '@/lib/leads/store-db';
import { GET, PATCH, POST } from './route';

function request(body?: unknown, init: RequestInit = {}) {
  const requestInit: RequestInit = {
    ...init,
    method: init.method ?? (body ? 'POST' : 'GET'),
    headers: {
      'content-type': 'application/json',
      'x-company-id': mockState.companyId,
      'x-user-id': mockState.userId,
      'x-module-source': 'leads',
      ...(init.headers ?? {}),
    },
  };
  if (body) requestInit.body = JSON.stringify(body);
  return new Request('http://localhost/api/proxy/leads/leads?busca=Persistido', requestInit);
}

describe('Leads route persistent runtime', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists leads through the persisted store and parsed query contract', async () => {
    const response = await GET(request());
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(parseLeadsQueryDb).toHaveBeenCalledWith('http://localhost/api/proxy/leads/leads?busca=Persistido');
    expect(listLeadsDb).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: mockState.companyId, userId: mockState.userId }),
      { page: 1, page_size: 20, sort_by: 'created_at', sort_dir: 'desc' },
    );
    expect(body.leads).toEqual([expect.objectContaining({ empresa_nome: 'Lead Persistido' })]);
  });

  it('creates leads through the persisted store', async () => {
    const response = await POST(request({ empresa_nome: 'Novo Lead' }, { method: 'POST' }));
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(createLeadDb).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: mockState.companyId, userId: mockState.userId }),
      { empresa_nome: 'Novo Lead' },
    );
    expect(body.lead).toEqual(expect.objectContaining({ empresa_nome: 'Novo Lead' }));
  });

  it('updates editable lead fields through the persisted store', async () => {
    const response = await PATCH(request({
      id: mockState.leadId,
      contato_nome: 'Contato Atualizado',
    }, { method: 'PATCH' }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(updateLeadDb).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: mockState.companyId, userId: mockState.userId }),
      mockState.leadId,
      { contato_nome: 'Contato Atualizado' },
    );
    expect(body.lead).toEqual(expect.objectContaining({ contato_nome: 'Contato Atualizado' }));
  });

  it('routes stage changes through the persistent stage-history contract with a reason', async () => {
    const response = await PATCH(request({
      id: mockState.leadId,
      etapa: 'descartado',
      motivo: 'opt-out confirmado',
    }, { method: 'PATCH' }));

    expect(response.status).toBe(200);
    expect(updateLeadStageDb).toHaveBeenCalledWith(
      expect.objectContaining({ companyId: mockState.companyId, userId: mockState.userId }),
      mockState.leadId,
      'descartado',
      { reason: 'opt-out confirmado' },
    );
    await expect(response.json()).resolves.toEqual({
      lead: expect.objectContaining({
        id: mockState.leadId,
        etapa: 'descartado',
        motivo_descarte: 'opt-out confirmado',
      }),
    });
  });
});
