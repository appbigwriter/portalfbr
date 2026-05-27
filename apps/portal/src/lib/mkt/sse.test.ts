import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSseStream, deriveSseEventFromJobs, publishSse, resetSseForTests } from './sse';
import type { MktProcessingJob, MktSseEvent } from './types';

const baseJob: MktProcessingJob = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  empresa_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  estrategia_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  categoria: 'geracao_estrategia',
  status: 'processing',
  tentativas: 1,
  max_tentativas: 3,
  payload: {},
  created_at: '2026-05-13T10:00:00.000Z',
  updated_at: '2026-05-13T10:01:00.000Z',
};

describe('MKT SSE fallbacks', () => {
  afterEach(() => {
    vi.useRealTimers();
    resetSseForTests();
  });

  it('derives a bootstrap SSE event from persisted jobs when memory state is empty', () => {
    const event = deriveSseEventFromJobs([baseJob]);

    expect(event).toEqual(
      expect.objectContaining({
        stage: 'analise',
        progress: 55,
        agent: 'estrategista_bot',
      }),
    );
  });

  it('derives FBR-Click delivery jobs as Exportador Bot operational state', () => {
    const event = deriveSseEventFromJobs([
      {
        ...baseJob,
        categoria: 'fbr_click_delivery',
        status: 'processing',
        updated_at: '2026-05-13T10:02:00.000Z',
      },
    ]);

    expect(event).toEqual(
      expect.objectContaining({
        stage: 'geracao',
        progress: 95,
        agent: 'exportador_bot',
        message: 'Enviando exportacao ao FBR-Click.',
      }),
    );
  });

  it('derives report output jobs as persisted Estrategista Bot operational state', () => {
    const event = deriveSseEventFromJobs([
      {
        ...baseJob,
        categoria: 'report_outputs',
        status: 'processing',
        updated_at: '2026-05-13T10:03:00.000Z',
      },
    ]);

    expect(event).toEqual(
      expect.objectContaining({
        stage: 'geracao',
        progress: 85,
        agent: 'estrategista_bot',
        message: 'Gerando outputs operacionais do report.',
      }),
    );
  });

  it('derives MIR jobs as observable persisted operational state', () => {
    const event = deriveSseEventFromJobs([
      {
        ...baseJob,
        categoria: 'mir_generation',
        status: 'processing',
        updated_at: '2026-05-13T10:04:00.000Z',
      },
    ]);

    expect(event).toEqual(
      expect.objectContaining({
        stage: 'geracao',
        progress: 75,
        agent: 'mir_bot',
        message: 'Gerando Marketing Ingest Report operacional.',
      }),
    );
  });

  it('uses terminal lifecycle timestamps when persisted updated_at is stale', () => {
    const event = deriveSseEventFromJobs([
      {
        ...baseJob,
        categoria: 'copy',
        status: 'processing',
        updated_at: '2026-05-13T10:05:00.000Z',
      },
      {
        ...baseJob,
        categoria: 'export',
        status: 'done',
        updated_at: '2026-05-13T10:00:30.000Z',
        completed_at: '2026-05-13T10:06:00.000Z',
      },
    ]);

    expect(event).toEqual(
      expect.objectContaining({
        stage: 'pronto',
        progress: 100,
        agent: 'exportador_bot',
        timestamp: '2026-05-13T10:06:00.000Z',
      }),
    );
  });

  it('serializes the bootstrap event into the SSE stream when no live event exists', async () => {
    const bootstrap: MktSseEvent = {
      stage: 'geracao',
      progress: 80,
      message: 'Gerando artefatos taticos.',
      agent: 'redator_bot',
      timestamp: '2026-05-13T10:05:00.000Z',
      error: null,
    };

    const reader = createSseStream('estrategia-bootstrap', bootstrap).getReader();
    const decoder = new TextDecoder();
    const { value } = await reader.read();
    const output = decoder.decode(value);

    expect(output).toContain('retry: 5000');
    expect(output).toContain('id: 2026-05-13T10:05:00.000Z');
    expect(output).toContain('"stage":"geracao"');
    expect(output).toContain('"progress":80');
  });

  it('sends a reconnect retry hint even before a persisted or live event exists', async () => {
    const reader = createSseStream('estrategia-empty').getReader();
    const decoder = new TextDecoder();
    const { value } = await reader.read();
    await reader.cancel();

    expect(decoder.decode(value)).toBe('retry: 5000\n\n');
  });

  it('uses persisted bootstrap state instead of replaying stale process-local live events', async () => {
    const persisted: MktSseEvent = {
      stage: 'pronto',
      progress: 100,
      message: 'Persisted terminal state.',
      agent: 'workflow_bot',
      timestamp: '2026-05-13T10:10:00.000Z',
      error: null,
    };
    publishSse('estrategia-stale', {
      stage: 'geracao',
      progress: 65,
      message: 'Older in-memory state.',
      agent: 'redator_bot',
      timestamp: '2026-05-13T10:05:00.000Z',
      error: null,
    });

    const reader = createSseStream('estrategia-stale', persisted).getReader();
    const decoder = new TextDecoder();
    const { value } = await reader.read();
    const output = decoder.decode(value);

    expect(output).toContain('"stage":"pronto"');
    expect(output).toContain('"progress":100');
  });

  it('keeps live SSE fanout transient for already-open streams', async () => {
    vi.useFakeTimers();
    const reader = createSseStream('estrategia-live', null, { heartbeatIntervalMs: 60_000 }).getReader();
    const decoder = new TextDecoder();

    const first = await reader.read();
    expect(decoder.decode(first.value)).toBe('retry: 5000\n\n');

    const next = reader.read();
    publishSse('estrategia-live', {
      stage: 'geracao',
      progress: 65,
      message: 'Live transient update.',
      agent: 'redator_bot',
      timestamp: '2026-05-13T10:05:00.000Z',
      error: null,
    });
    const live = await next;
    await reader.cancel();

    const output = decoder.decode(live.value);
    expect(output).toContain('id: 2026-05-13T10:05:00.000Z');
    expect(output).toContain('"progress":65');
    expect(output).toContain('Live transient update');
  });

  it('polls persisted job state after bootstrap so SSE does not depend only on memory events', async () => {
    vi.useFakeTimers();
    let persistedEvent: MktSseEvent | null = null;

    const reader = createSseStream('estrategia-persisted-poll', null, {
      persistedEventProvider: async () => persistedEvent,
      pollIntervalMs: 1000,
      heartbeatIntervalMs: 60_000,
    }).getReader();
    const decoder = new TextDecoder();

    const first = await reader.read();
    expect(decoder.decode(first.value)).toBe('retry: 5000\n\n');

    persistedEvent = {
      stage: 'geracao',
      progress: 95,
      message: 'Enviando exportacao ao FBR-Click.',
      agent: 'exportador_bot',
      timestamp: '2026-05-13T10:15:00.000Z',
      error: null,
    };

    const next = reader.read();
    await vi.advanceTimersByTimeAsync(1000);
    const polled = await next;
    await reader.cancel();

    const output = decoder.decode(polled.value);
    expect(output).toContain('id: 2026-05-13T10:15:00.000Z');
    expect(output).toContain('"stage":"geracao"');
    expect(output).toContain('"progress":95');
    expect(output).toContain('FBR-Click');
  });

  it('does not overlap persisted SSE polls when storage is slower than the polling interval', async () => {
    vi.useFakeTimers();
    let calls = 0;
    let resolvePoll!: (value: MktSseEvent | null) => void;
    const pendingPoll = new Promise<MktSseEvent | null>((resolve) => {
      resolvePoll = resolve;
    });

    const reader = createSseStream('estrategia-persisted-slow-poll', null, {
      persistedEventProvider: async () => {
        calls += 1;
        return pendingPoll;
      },
      pollIntervalMs: 1000,
      heartbeatIntervalMs: 60_000,
    }).getReader();
    const decoder = new TextDecoder();

    const first = await reader.read();
    expect(decoder.decode(first.value)).toBe('retry: 5000\n\n');

    await vi.advanceTimersByTimeAsync(3000);
    expect(calls).toBe(1);

    const next = reader.read();
    resolvePoll({
      stage: 'geracao',
      progress: 85,
      message: 'Gerando outputs operacionais do report.',
      agent: 'estrategista_bot',
      timestamp: '2026-05-13T10:20:00.000Z',
      error: null,
    });

    const polled = await next;
    await reader.cancel();

    const output = decoder.decode(polled.value);
    expect(output).toContain('id: 2026-05-13T10:20:00.000Z');
    expect(output).toContain('"progress":85');
  });
});
