import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as cadenciasRoute from './email-cadencias/route';
import * as templatesRoute from './email-templates/route';
import * as n8nCadenciaRoute from './webhooks/n8n/cadencia/route';
import {
  createEmailCadenciaDb,
  createEmailTemplateDb,
  listEmailCadenciasDb,
  listEmailTemplatesDb,
  processLeadCadenceBatchDb,
} from '@/lib/leads/store-db';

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
  createEmailCadenciaDb: vi.fn(async () => ({
    id: 'cadencia-1',
    lead_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    company_id: mockState.context.companyId,
    toque: 1,
    status: 'enviado',
  })),
  createEmailTemplateDb: vi.fn(async () => ({
    id: 'template-1',
    company_id: mockState.context.companyId,
    nome: 'Toque 1',
    toque: 1,
    subject_template: 'Assunto',
    body_template: 'Corpo',
  })),
  listEmailCadenciasDb: vi.fn(async () => []),
  listEmailTemplatesDb: vi.fn(async () => []),
  processLeadCadenceBatchDb: vi.fn(async () => ({
    processed: 1,
    sent: [{ lead_id: 'lead-1', toque: 1, due_at: '2026-05-21T09:00:00.000Z' }],
    skipped: [],
    reference_time: '2026-05-21T10:00:00.000Z',
  })),
}));

describe('Leads cadence runtime routes', () => {
  beforeEach(() => {
    vi.mocked(createEmailCadenciaDb).mockClear();
    vi.mocked(createEmailTemplateDb).mockClear();
    vi.mocked(listEmailCadenciasDb).mockClear();
    vi.mocked(listEmailTemplatesDb).mockClear();
    vi.mocked(processLeadCadenceBatchDb).mockClear();
    delete process.env.N8N_WEBHOOK_SECRET;
  });

  it('serves cadence touches from the persisted store and records new touches', async () => {
    await cadenciasRoute.GET(new Request('http://localhost/api/proxy/leads/email-cadencias?lead_id=lead-1'));
    expect(listEmailCadenciasDb).toHaveBeenCalledWith(mockState.context, 'lead-1');

    const response = await cadenciasRoute.POST(new Request('http://localhost/api/proxy/leads/email-cadencias', {
      body: JSON.stringify({ lead_id: 'lead-1', toque: 1, subject: 'Assunto' }),
      method: 'POST',
    }));
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(createEmailCadenciaDb).toHaveBeenCalledWith(mockState.context, {
      lead_id: 'lead-1',
      toque: 1,
      subject: 'Assunto',
    });
    expect(body.cadencia).toMatchObject({ status: 'enviado' });
  });

  it('serves email templates from the persisted store and creates templates', async () => {
    await templatesRoute.GET(new Request('http://localhost/api/proxy/leads/email-templates?icp_id=icp-1'));
    expect(listEmailTemplatesDb).toHaveBeenCalledWith(mockState.context, 'icp-1');

    const response = await templatesRoute.POST(new Request('http://localhost/api/proxy/leads/email-templates', {
      body: JSON.stringify({ nome: 'Toque 1', toque: 1, subject_template: 'Assunto', body_template: 'Corpo' }),
      method: 'POST',
    }));

    expect(response.status).toBe(201);
    expect(createEmailTemplateDb).toHaveBeenCalledWith(mockState.context, {
      nome: 'Toque 1',
      toque: 1,
      subject_template: 'Assunto',
      body_template: 'Corpo',
    });
  });

  it('does not import the legacy in-memory Leads store from cadence runtime routes', () => {
    const cadenciasSource = readFileSync(resolve(process.cwd(), 'src/app/api/proxy/leads/email-cadencias/route.ts'), 'utf8');
    const templatesSource = readFileSync(resolve(process.cwd(), 'src/app/api/proxy/leads/email-templates/route.ts'), 'utf8');
    const n8nCadenciaSource = readFileSync(resolve(process.cwd(), 'src/app/api/proxy/leads/webhooks/n8n/cadencia/route.ts'), 'utf8');

    expect(cadenciasSource).toContain('@/lib/leads/store-db');
    expect(templatesSource).toContain('@/lib/leads/store-db');
    expect(n8nCadenciaSource).toContain('@/lib/leads/store-db');
    expect(cadenciasSource).not.toMatch(/from ['"]@\/lib\/leads\/store['"]/);
    expect(templatesSource).not.toMatch(/from ['"]@\/lib\/leads\/store['"]/);
    expect(n8nCadenciaSource).not.toMatch(/from ['"]@\/lib\/leads\/store['"]/);
  });

  it('executes the n8n cadence webhook through the persisted scheduler with secret validation', async () => {
    process.env.N8N_WEBHOOK_SECRET = 'secret-32-chars-for-test';

    const denied = await n8nCadenciaRoute.POST(new Request('http://localhost/api/proxy/leads/webhooks/n8n/cadencia', {
      body: JSON.stringify({ limit: 2 }),
      method: 'POST',
    }));
    expect(denied.status).toBe(401);
    expect(processLeadCadenceBatchDb).not.toHaveBeenCalled();

    const response = await n8nCadenciaRoute.POST(new Request('http://localhost/api/proxy/leads/webhooks/n8n/cadencia', {
      body: JSON.stringify({ limit: 2, nowIso: '2026-05-21T10:00:00.000Z' }),
      headers: { 'x-n8n-secret': 'secret-32-chars-for-test' },
      method: 'POST',
    }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(processLeadCadenceBatchDb).toHaveBeenCalledWith(mockState.context, {
      limit: 2,
      nowIso: '2026-05-21T10:00:00.000Z',
    });
    expect(body.result.sent).toEqual([
      { lead_id: 'lead-1', toque: 1, due_at: '2026-05-21T09:00:00.000Z' },
    ]);
  });
});
