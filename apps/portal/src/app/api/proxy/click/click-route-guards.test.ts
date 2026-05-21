import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const context = {
  userId: '6d25339f-b3df-4984-8ba5-d4d18d61d9c3',
  workspaceId: '11111111-1111-4111-8111-111111111111',
  role: 'admin' as const,
  moduleSource: 'click',
};

const contextMock = vi.hoisted(() => ({
  getClickRequestContext: vi.fn(),
}));

const storeMock = vi.hoisted(() => ({
  getDeal: vi.fn(),
  moveDealStage: vi.fn(),
  listMessages: vi.fn(),
  createMessage: vi.fn(),
  listTasks: vi.fn(),
  upsertTask: vi.fn(),
  listAudit: vi.fn(),
  exportAuditCsv: vi.fn(),
  listDealDocuments: vi.fn(),
  uploadDealDocument: vi.fn(),
  updateDealDisposition: vi.fn(),
}));

vi.mock('@/lib/click/context', () => ({
  getClickRequestContext: contextMock.getClickRequestContext,
}));

vi.mock('@/lib/click/store', () => ({
  getDeal: storeMock.getDeal,
  moveDealStage: storeMock.moveDealStage,
  listMessages: storeMock.listMessages,
  createMessage: storeMock.createMessage,
  listTasks: storeMock.listTasks,
  upsertTask: storeMock.upsertTask,
  listAudit: storeMock.listAudit,
  exportAuditCsv: storeMock.exportAuditCsv,
  listDealDocuments: storeMock.listDealDocuments,
  uploadDealDocument: storeMock.uploadDealDocument,
  updateDealDisposition: storeMock.updateDealDisposition,
}));

function clickRequest(path: string, init: RequestInit = {}) {
  return new Request(`http://localhost${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      'x-user-id': context.userId,
      'x-user-role': context.role,
      'x-workspace-id': context.workspaceId,
      ...init.headers,
    },
  });
}

function collectRouteFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const fullPath = join(directory, entry);
    if (statSync(fullPath).isDirectory()) return collectRouteFiles(fullPath);
    return entry === 'route.ts' ? [fullPath] : [];
  });
}

describe('Click route workspace guards', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('keeps production Click proxy routes on shared context and persistent store boundaries', () => {
    const root = join(process.cwd(), 'src/app/api/proxy/click');
    const routes = collectRouteFiles(root);

    expect(routes.length).toBeGreaterThan(0);

    for (const route of routes) {
      const source = readFileSync(route, 'utf8');
      const routeName = relative(root, route).replaceAll('\\', '/');

      expect(source, routeName).toContain('contextOrResponse');
      expect(source, routeName).not.toMatch(/@\/lib\/click\/fixtures|\/fixtures|clickDeals|clickAgents|clickKpis/);
      expect(source, routeName).not.toContain('@supabase/supabase-js');
      expect(source, routeName).not.toContain('contextFromHeaders');
      expect(source, routeName).not.toContain('resetClickStoreForTests');
    }
  });

  it('returns a route-level 404 when direct deal access is denied by the scoped store', async () => {
    contextMock.getClickRequestContext.mockResolvedValue(context);
    storeMock.getDeal.mockResolvedValue(null);

    const deal = await import('./deals/[id]/route');
    const params = { params: Promise.resolve({ id: '22222222-2222-4222-8222-222222222222' }) };
    const response = await deal.GET(clickRequest('/api/proxy/click/deals/22222222-2222-4222-8222-222222222222'), params);

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: 'DEAL_NOT_FOUND' });
    expect(storeMock.getDeal).toHaveBeenCalledWith(context, '22222222-2222-4222-8222-222222222222');
  });

  it('returns a route-level 404 when stage movement is denied by the scoped store', async () => {
    contextMock.getClickRequestContext.mockResolvedValue(context);
    storeMock.moveDealStage.mockResolvedValue(null);

    const stage = await import('./deals/[id]/stage/route');
    const params = { params: Promise.resolve({ id: '22222222-2222-4222-8222-222222222222' }) };
    const response = await stage.PATCH(clickRequest('/api/proxy/click/deals/22222222-2222-4222-8222-222222222222/stage', {
      body: JSON.stringify({ stage: 'proposta', motivo: 'Tentativa fora do workspace' }),
      method: 'PATCH',
    }), params);

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: 'DEAL_NOT_FOUND' });
    expect(storeMock.moveDealStage).toHaveBeenCalledWith(
      context,
      '22222222-2222-4222-8222-222222222222',
      { stage: 'proposta', motivo: 'Tentativa fora do workspace' },
    );
  });

  it('returns route-level 404s when message access is denied by the scoped store', async () => {
    contextMock.getClickRequestContext.mockResolvedValue(context);
    storeMock.listMessages.mockResolvedValue(null);
    storeMock.createMessage.mockResolvedValue(null);

    const messages = await import('./deals/[id]/messages/route');
    const params = { params: Promise.resolve({ id: '22222222-2222-4222-8222-222222222222' }) };
    const getResponse = await messages.GET(clickRequest('/api/proxy/click/deals/22222222-2222-4222-8222-222222222222/messages'), params);
    const postResponse = await messages.POST(clickRequest('/api/proxy/click/deals/22222222-2222-4222-8222-222222222222/messages', {
      body: JSON.stringify({ body: 'Mensagem fora do workspace' }),
      method: 'POST',
    }), params);

    expect(getResponse.status).toBe(404);
    expect(await getResponse.json()).toMatchObject({ code: 'DEAL_NOT_FOUND' });
    expect(postResponse.status).toBe(404);
    expect(await postResponse.json()).toMatchObject({ code: 'DEAL_NOT_FOUND' });
    expect(storeMock.listMessages).toHaveBeenCalledWith(context, '22222222-2222-4222-8222-222222222222');
    expect(storeMock.createMessage).toHaveBeenCalledWith(
      context,
      '22222222-2222-4222-8222-222222222222',
      { body: 'Mensagem fora do workspace' },
    );
  });

  it('returns route-level 404s when task access is denied by the scoped store', async () => {
    contextMock.getClickRequestContext.mockResolvedValue(context);
    storeMock.listTasks.mockResolvedValue(null);
    storeMock.upsertTask.mockResolvedValue(null);

    const tasks = await import('./deals/[id]/tasks/route');
    const params = { params: Promise.resolve({ id: '22222222-2222-4222-8222-222222222222' }) };
    const getResponse = await tasks.GET(clickRequest('/api/proxy/click/deals/22222222-2222-4222-8222-222222222222/tasks'), params);
    const postResponse = await tasks.POST(clickRequest('/api/proxy/click/deals/22222222-2222-4222-8222-222222222222/tasks', {
      body: JSON.stringify({ title: 'Tarefa fora do workspace', status: 'open' }),
      method: 'POST',
    }), params);

    expect(getResponse.status).toBe(404);
    expect(await getResponse.json()).toMatchObject({ code: 'DEAL_NOT_FOUND' });
    expect(postResponse.status).toBe(404);
    expect(await postResponse.json()).toMatchObject({ code: 'DEAL_NOT_FOUND' });
    expect(storeMock.listTasks).toHaveBeenCalledWith(context, '22222222-2222-4222-8222-222222222222');
    expect(storeMock.upsertTask).toHaveBeenCalledWith(
      context,
      '22222222-2222-4222-8222-222222222222',
      { title: 'Tarefa fora do workspace', status: 'open' },
    );
  });

  it('keeps audit route output empty when the scoped store rejects the deal id', async () => {
    contextMock.getClickRequestContext.mockResolvedValue(context);
    storeMock.listAudit.mockResolvedValue([]);

    const audit = await import('./audit/route');
    const response = await audit.GET(clickRequest('/api/proxy/click/audit?deal_id=22222222-2222-4222-8222-222222222222'));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ audit: [] });
    expect(storeMock.listAudit).toHaveBeenCalledWith(context, '22222222-2222-4222-8222-222222222222');
  });

  it('exports audit through the scoped persistent store instead of route-local data', async () => {
    contextMock.getClickRequestContext.mockResolvedValue(context);
    storeMock.exportAuditCsv.mockResolvedValue('id,deal_id,type\n');

    const auditExport = await import('./audit/export/route');
    const response = await auditExport.GET(clickRequest('/api/proxy/click/audit/export'));

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(await response.text()).toBe('id,deal_id,type\n');
    expect(storeMock.exportAuditCsv).toHaveBeenCalledWith(context);
  });

  it('returns route-level 404s when document access is denied by the scoped store', async () => {
    contextMock.getClickRequestContext.mockResolvedValue(context);
    storeMock.listDealDocuments.mockResolvedValue(null);
    storeMock.uploadDealDocument.mockResolvedValue(null);

    const documents = await import('./deals/[id]/documents/route');
    const params = { params: Promise.resolve({ id: '22222222-2222-4222-8222-222222222222' }) };
    const getResponse = await documents.GET(clickRequest('/api/proxy/click/deals/22222222-2222-4222-8222-222222222222/documents'), params);
    const postResponse = await documents.POST(clickRequest('/api/proxy/click/deals/22222222-2222-4222-8222-222222222222/documents', {
      body: JSON.stringify({ name: 'contrato.pdf', mimeType: 'application/pdf', size: 10 }),
      method: 'POST',
    }), params);

    expect(getResponse.status).toBe(404);
    expect(await getResponse.json()).toMatchObject({ code: 'DEAL_NOT_FOUND' });
    expect(postResponse.status).toBe(404);
    expect(await postResponse.json()).toMatchObject({ code: 'DEAL_NOT_FOUND' });
    expect(storeMock.listDealDocuments).toHaveBeenCalledWith(context, '22222222-2222-4222-8222-222222222222');
    expect(storeMock.uploadDealDocument).toHaveBeenCalledWith(
      context,
      '22222222-2222-4222-8222-222222222222',
      { name: 'contrato.pdf', mimeType: 'application/pdf', size: 10 },
    );
  });

  it('returns a route-level 404 when disposition access is denied by the scoped store', async () => {
    contextMock.getClickRequestContext.mockResolvedValue(context);
    storeMock.updateDealDisposition.mockResolvedValue(null);

    const disposition = await import('./deals/[id]/disposition/route');
    const params = { params: Promise.resolve({ id: '22222222-2222-4222-8222-222222222222' }) };
    const response = await disposition.POST(clickRequest('/api/proxy/click/deals/22222222-2222-4222-8222-222222222222/disposition', {
      body: JSON.stringify({ status: 'discarded', reason: 'Sem fit' }),
      method: 'POST',
    }), params);

    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ code: 'DEAL_NOT_FOUND' });
    expect(storeMock.updateDealDisposition).toHaveBeenCalledWith(
      context,
      '22222222-2222-4222-8222-222222222222',
      { status: 'discarded', reason: 'Sem fit' },
    );
  });
});
