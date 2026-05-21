import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as pipelineStagesRoute from './pipeline-stages/route';

describe('Leads pipeline runtime route', () => {
  it('serves the official PRD stages from the persisted runtime contract', async () => {
    const response = await pipelineStagesRoute.GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.stages.map((stage: { id: string }) => stage.id)).toEqual([
      'captado',
      'email_validado',
      'icp_matching',
      'scoring',
      'redacao',
      'cadencia',
      'sql_entregue',
      'descartado',
    ]);
    expect(body.stages.every((stage: { sistema: boolean }) => stage.sistema)).toBe(true);
  });

  it('blocks runtime mutation of source-defined lifecycle stages', async () => {
    const createResponse = await pipelineStagesRoute.POST();
    const updateResponse = await pipelineStagesRoute.PATCH();

    await expect(createResponse.json()).resolves.toMatchObject({ code: 'PIPELINE_STAGES_READ_ONLY' });
    await expect(updateResponse.json()).resolves.toMatchObject({ code: 'PIPELINE_STAGES_READ_ONLY' });
    expect(createResponse.status).toBe(405);
    expect(updateResponse.status).toBe(405);
  });

  it('does not import the legacy in-memory Leads store from pipeline surfaces', () => {
    const files = [
      'src/app/api/proxy/leads/pipeline-stages/route.ts',
      'src/app/api/proxy/leads/leads/route.ts',
      'src/app/leads/pipeline/page.tsx',
    ];

    for (const file of files) {
      const source = readFileSync(resolve(process.cwd(), file), 'utf8');
      expect(source).toContain('@/lib/leads/store-db');
      expect(source).not.toMatch(/from ['"]@\/lib\/leads\/store['"]/);
    }
  });
});
