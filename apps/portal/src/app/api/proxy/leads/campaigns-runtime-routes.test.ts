import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as campaignsRoute from './campaigns/route';
import { createCampaignDb, deleteCampaignDb, listCampaignsDb, updateCampaignDb } from '@/lib/leads/store-db';

const mockState = vi.hoisted(() => ({
  context: {
    companyId: '11111111-1111-4111-8111-111111111111',
    userId: '33333333-3333-4333-8333-333333333333',
    moduleSource: 'leads',
  },
}));

vi.mock('@/lib/leads/context', () => ({
  getLeadsRequestContext: vi.fn(async () => mockState.context),
}));

vi.mock('@/lib/leads/store-db', () => ({
  createCampaignDb: vi.fn(async () => ({
    id: 'campaign-1',
    company_id: mockState.context.companyId,
    nome: 'Campanha Persistida',
    status: 'ativa',
    cadencia_config: [],
  })),
  deleteCampaignDb: vi.fn(async () => ({
    id: 'campaign-1',
    company_id: mockState.context.companyId,
    nome: 'Campanha Persistida',
    status: 'ativa',
    cadencia_config: [],
  })),
  listCampaignsDb: vi.fn(async () => [
    {
      id: 'campaign-1',
      company_id: mockState.context.companyId,
      nome: 'Campanha Persistida',
      status: 'ativa',
      cadencia_config: [],
    },
  ]),
  updateCampaignDb: vi.fn(async () => ({
    id: 'campaign-1',
    company_id: mockState.context.companyId,
    nome: 'Campanha Persistida',
    status: 'pausada',
    cadencia_config: [],
  })),
}));

describe('Leads campaigns runtime routes', () => {
  beforeEach(() => {
    vi.mocked(createCampaignDb).mockClear();
    vi.mocked(deleteCampaignDb).mockClear();
    vi.mocked(listCampaignsDb).mockClear();
    vi.mocked(updateCampaignDb).mockClear();
  });

  it('serves campaigns from the persisted store and creates new campaigns', async () => {
    const listResponse = await campaignsRoute.GET(new Request('http://localhost/api/proxy/leads/campaigns'));
    const listBody = await listResponse.json();

    expect(listCampaignsDb).toHaveBeenCalledWith(mockState.context);
    expect(listBody.campaigns).toHaveLength(1);

    const response = await campaignsRoute.POST(new Request('http://localhost/api/proxy/leads/campaigns', {
      body: JSON.stringify({ nome: 'Campanha Persistida', status: 'ativa' }),
      method: 'POST',
    }));
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(createCampaignDb).toHaveBeenCalledWith(mockState.context, {
      nome: 'Campanha Persistida',
      status: 'ativa',
    });
    expect(body.campaign).toMatchObject({ company_id: mockState.context.companyId });
  });

  it('updates and deletes campaigns through the persisted store', async () => {
    const patchResponse = await campaignsRoute.PATCH(new Request('http://localhost/api/proxy/leads/campaigns', {
      body: JSON.stringify({ id: 'campaign-1', status: 'pausada' }),
      method: 'PATCH',
    }));
    const patchBody = await patchResponse.json();

    expect(updateCampaignDb).toHaveBeenCalledWith(mockState.context, 'campaign-1', { status: 'pausada' });
    expect(patchBody.campaign).toMatchObject({ status: 'pausada' });

    const deleteResponse = await campaignsRoute.DELETE(new Request('http://localhost/api/proxy/leads/campaigns', {
      body: JSON.stringify({ id: 'campaign-1' }),
      method: 'DELETE',
    }));

    expect(deleteResponse.status).toBe(200);
    expect(deleteCampaignDb).toHaveBeenCalledWith(mockState.context, 'campaign-1');
  });

  it('does not import legacy in-memory Leads or MKT stores from remaining runtime pages', () => {
    const routeSource = readFileSync(resolve(process.cwd(), 'src/app/api/proxy/leads/campaigns/route.ts'), 'utf8');
    const campaignPageSource = readFileSync(resolve(process.cwd(), 'src/app/leads/campaigns/page.tsx'), 'utf8');
    const domainsPageSource = readFileSync(resolve(process.cwd(), 'src/app/leads/domains/page.tsx'), 'utf8');
    const icpPageSource = readFileSync(resolve(process.cwd(), 'src/app/leads/icp/page.tsx'), 'utf8');

    expect(routeSource).toContain('@/lib/leads/store-db');
    expect(campaignPageSource).toContain('@/lib/leads/store-db');
    expect(campaignPageSource).toContain('@/lib/mkt/store-db');
    expect(domainsPageSource).toContain('@/lib/leads/store-db');
    expect(icpPageSource).toContain('@/lib/leads/store-db');
    expect(routeSource).not.toMatch(/from ['"]@\/lib\/leads\/store['"]/);
    expect(campaignPageSource).not.toMatch(/from ['"]@\/lib\/leads\/store['"]/);
    expect(campaignPageSource).not.toMatch(/from ['"]@\/lib\/mkt\/store['"]/);
    expect(domainsPageSource).not.toMatch(/from ['"]@\/lib\/leads\/store['"]/);
    expect(icpPageSource).not.toMatch(/from ['"]@\/lib\/leads\/store['"]/);
  });
});
