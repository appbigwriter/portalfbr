import { beforeEach, describe, expect, it } from 'vitest';
import type { NextRequest } from 'next/server';
import { resetSalesStoreForTests } from '@/lib/sales/store';

const companyId = '11111111-1111-4111-8111-111111111111';
const userId = '33333333-3333-4333-8333-333333333333';

function request(path: string, init: RequestInit = {}) {
  return new Request(`http://localhost${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      'x-user-id': userId,
      'x-workspace-id': companyId,
      ...init.headers,
    },
  });
}

async function patchStage(route: typeof import('./[id]/estagio/route'), partnerId: string, body: unknown) {
  return route.PATCH(
    request(`/api/proxy/sales/parceiros/${partnerId}/estagio`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }) as NextRequest,
    { params: Promise.resolve({ id: partnerId }) },
  );
}

describe('Sales partner stage lifecycle route', () => {
  beforeEach(async () => {
    await resetSalesStoreForTests();
  });

  it('enforces PRD lifecycle gates and records auditable stage transitions', async () => {
    const partners = await import('./route');
    const stage = await import('./[id]/estagio/route');
    const events = await import('./[id]/eventos/route');

    const createdResponse = await partners.POST(
      request('/api/proxy/sales/parceiros', {
        method: 'POST',
        body: JSON.stringify({
          nome: 'Parceiro Lifecycle',
          tipo: 'patrocinio_direto',
          contato_nome: 'Maia Mendes',
          contato_email: 'maia.lifecycle@example.com',
          valor_estimado: 15000,
          data_contrato: '2026-05-27T12:00:00.000Z',
        }),
      }),
    );
    const createdBody = await createdResponse.json();
    const partnerId = createdBody.data.id;

    const missingProposal = await patchStage(stage, partnerId, { para: 'negociacao' });
    expect(missingProposal.status).toBe(400);
    await expect(missingProposal.json()).resolves.toEqual(expect.objectContaining({
      error: expect.objectContaining({
        message: 'Cannot transition to NEGOTIATION without contact name, contact email, and attached proposal.',
      }),
    }));

    await expect((await patchStage(stage, partnerId, {
      para: 'negociacao',
      descricao: 'Proposta enviada.',
      metadata: { proposta_anexada: true },
    })).json()).resolves.toEqual(expect.objectContaining({
      data: expect.objectContaining({ estagio: 'negociacao' }),
    }));

    const missingAcceptedProposal = await patchStage(stage, partnerId, { para: 'contract' });
    expect(missingAcceptedProposal.status).toBe(400);

    await expect((await patchStage(stage, partnerId, {
      para: 'contract',
      descricao: 'Proposta aceita.',
      metadata: { proposta_status: 'aceita' },
    })).json()).resolves.toEqual(expect.objectContaining({
      data: expect.objectContaining({ estagio: 'contract' }),
    }));

    await expect((await patchStage(stage, partnerId, {
      para: 'onboarding',
      descricao: 'Contrato assinado.',
      metadata: { contrato_assinado_path: 'sales/contracts/parceiro-lifecycle.pdf' },
    })).json()).resolves.toEqual(expect.objectContaining({
      data: expect.objectContaining({ estagio: 'onboarding' }),
    }));

    const missingChecklist = await patchStage(stage, partnerId, { para: 'active' });
    expect(missingChecklist.status).toBe(400);

    await expect((await patchStage(stage, partnerId, {
      para: 'active',
      descricao: 'Onboarding concluido.',
      metadata: { checklist_concluido: true },
    })).json()).resolves.toEqual(expect.objectContaining({
      data: expect.objectContaining({ estagio: 'active' }),
    }));

    const missingPauseReason = await patchStage(stage, partnerId, { para: 'paused' });
    expect(missingPauseReason.status).toBe(400);

    await patchStage(stage, partnerId, { para: 'paused', descricao: 'Pausa comercial aprovada.' });
    await patchStage(stage, partnerId, { para: 'active', descricao: 'Reativacao aprovada.' });

    const missingHumanApproval = await patchStage(stage, partnerId, { para: 'encerrado', descricao: 'Encerrar parceria.' });
    expect(missingHumanApproval.status).toBe(403);

    await expect((await patchStage(stage, partnerId, {
      para: 'encerrado',
      descricao: 'Contrato encerrado com aprovacao humana.',
      metadata: { aprovado_humano: true },
    })).json()).resolves.toEqual(expect.objectContaining({
      data: expect.objectContaining({ estagio: 'encerrado' }),
    }));

    const eventsBody = await (
      await events.GET(request(`/api/proxy/sales/parceiros/${partnerId}/eventos`) as NextRequest, {
        params: Promise.resolve({ id: partnerId }),
      })
    ).json();

    expect(eventsBody.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ tipo: 'transicao_estagio', para: 'negociacao' }),
      expect.objectContaining({ tipo: 'transicao_estagio', para: 'contract' }),
      expect.objectContaining({ tipo: 'transicao_estagio', para: 'onboarding' }),
      expect.objectContaining({ tipo: 'transicao_estagio', para: 'active' }),
      expect.objectContaining({ tipo: 'transicao_estagio', para: 'paused' }),
      expect.objectContaining({ tipo: 'transicao_estagio', para: 'encerrado' }),
    ]));
  });
});
