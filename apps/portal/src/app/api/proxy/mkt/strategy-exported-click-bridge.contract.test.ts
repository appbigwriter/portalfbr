import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { emitStrategyExportedEvent, type StrategyExportedEvent } from '@/lib/mkt/export';

const clickStoreMock = vi.hoisted(() => ({
  audit: [] as Array<{
    dealId: string;
    type: string;
    metadata: Record<string, unknown>;
  }>,
}));

vi.mock('@/lib/click/store', () => ({
  contextFromHeaders: (headers: Headers, fallbackModuleSource = 'click') => ({
    moduleSource: headers.get('x-module-source') ?? fallbackModuleSource,
    role: (headers.get('x-user-role') ?? 'operator') === 'admin' ? 'admin' : 'operator',
    userId: headers.get('x-user-id') ?? 'test-user',
    workspaceId: headers.get('x-workspace-id') ?? headers.get('x-company-id') ?? 'test-company',
  }),
  listAudit: async (_context: unknown, dealId?: string | null) =>
    clickStoreMock.audit.filter((event) => !dealId || event.dealId === dealId),
  recordStrategyExportedEvent: async (context: { moduleSource: string }, input: StrategyExportedEvent) => {
    clickStoreMock.audit.push({
      dealId: input.data.estrategia_id,
      type: 'cross_module_event',
      metadata: {
        event: input.event,
        moduleSource: context.moduleSource,
        exportadoPor: input.data.exportado_por,
        canaisSugeridos: input.data.canais_sugeridos,
      },
    });
    return input;
  },
}));

const estrategiaId = '66666666-6666-4666-8666-666666666666';
const empresaId = '11111111-1111-4111-8111-111111111111';
const userId = '6d25339f-b3df-4984-8ba5-d4d18d61d9c3';
const endpoint = 'http://localhost/api/proxy/click/events';

describe('MKT strategy.exported to Click contract', () => {
  beforeEach(() => {
    clickStoreMock.audit = [];
    process.env.MKT_CLICK_BRIDGE_URL = endpoint;
  });

  afterEach(() => {
    delete process.env.MKT_CLICK_BRIDGE_URL;
    vi.restoreAllMocks();
  });

  it('round-trips the configured bridge through Click events and audit without returning skipped', async () => {
    const event: StrategyExportedEvent = {
      event: 'strategy.exported',
      data: {
        estrategia_id: estrategiaId,
        nome: 'Plano MKT',
        nicho: 'SaaS',
        documento_original: 'uploads/empresa/doc.pdf',
        score_viabilidade: 82,
        canais_sugeridos: ['linkedin', 'google_ads'],
        exportado_por: userId,
      },
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      expect(url).toBe(endpoint);

      const { POST } = await import('@/app/api/proxy/click/events/route');
      return POST(new Request(url, init));
    });

    const result = await emitStrategyExportedEvent(event, { userId, companyId: empresaId, moduleSource: 'fbr-mkt' });

    expect(result).toEqual({ status: 'sent', statusCode: 202 });
    expect(fetchSpy).toHaveBeenCalledWith(
      endpoint,
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(event),
      }),
    );

    const audit = await import('@/app/api/proxy/click/audit/route');
    const auditResponse = await audit.GET(
      new Request(`http://localhost/api/proxy/click/audit?deal_id=${estrategiaId}`, {
        headers: {
          'x-user-id': userId,
          'x-user-role': 'admin',
          'x-workspace-id': empresaId,
        },
      }),
    );
    const body = await auditResponse.json();

    expect(body.audit).toEqual([
      expect.objectContaining({
        dealId: estrategiaId,
        type: 'cross_module_event',
        metadata: expect.objectContaining({
          event: 'strategy.exported',
          moduleSource: 'fbr-mkt',
          exportadoPor: userId,
          canaisSugeridos: ['linkedin', 'google_ads'],
        }),
      }),
    ]);
  });
});
