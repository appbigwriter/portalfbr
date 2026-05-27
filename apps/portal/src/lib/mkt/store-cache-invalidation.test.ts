import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MktDiagnostico, MktEstrategiaVersao } from './types';

type FakeRow = Record<string, unknown>;
type FakeTable = 'mkt_chat_context_cache' | 'mkt_copywriting_variants' | 'mkt_diagnosticos' | 'mkt_estrategia_versoes' | 'mkt_estrategias';

const fakeDb = vi.hoisted(() => ({
  mkt_chat_context_cache: [] as FakeRow[],
  mkt_copywriting_variants: [] as FakeRow[],
  mkt_diagnosticos: [] as FakeRow[],
  mkt_estrategia_versoes: [] as FakeRow[],
  mkt_estrategias: [] as FakeRow[],
}));

class FakeQuery {
  private filters: Array<(row: FakeRow) => boolean> = [];
  private inserted: FakeRow[] | null = null;
  private updateData: FakeRow | null = null;
  private deleteMode = false;

  constructor(private table: FakeTable) {}

  select() {
    return this;
  }

  eq(field: string, value: unknown) {
    this.filters.push((row) => row[field] === value);
    return this;
  }

  insert(input: FakeRow | FakeRow[]) {
    const rows = (Array.isArray(input) ? input : [input]).map((row) => ({
      id: row.id ?? crypto.randomUUID(),
      ...row,
    }));
    fakeDb[this.table].push(...rows);
    this.inserted = rows;
    return this;
  }

  update(input: FakeRow) {
    this.updateData = input;
    return this;
  }

  delete() {
    this.deleteMode = true;
    return this;
  }

  async maybeSingle() {
    return { data: this.rows()[0] ?? null, error: null };
  }

  async single() {
    const rows = this.applyMutation();
    return { data: rows[0] ?? null, error: rows[0] ? null : { message: 'Not found' } };
  }

  then<TResult1 = unknown, TResult2 = never>(
    onfulfilled?: ((value: { data: FakeRow[] | null; error: null }) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ) {
    return Promise.resolve({ data: this.applyMutation(), error: null }).then(onfulfilled, onrejected);
  }

  private rows() {
    return fakeDb[this.table].filter((row) => this.filters.every((filter) => filter(row)));
  }

  private applyMutation() {
    if (this.inserted) return this.inserted;

    if (this.updateData) {
      const rows = this.rows();
      for (const row of rows) {
        Object.assign(row, this.updateData);
      }
      return rows;
    }

    if (this.deleteMode) {
      const deleted = this.rows();
      fakeDb[this.table] = fakeDb[this.table].filter((row) => !this.filters.every((filter) => filter(row)));
      return deleted;
    }

    return this.rows();
  }
}

vi.mock('../supabase-admin', () => ({
  createSupabaseServerClient: () => ({
    from: (table: FakeTable) => new FakeQuery(table),
  }),
}));

import { approveDiagnostico, saveCopyVariants, saveDiagnostico, saveVersao } from './store-db';

const estrategiaId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const empresaId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function staleCacheRow() {
  return {
    estrategia_id: estrategiaId,
    empresa_id: empresaId,
    payload: { copy: [], calendario: [], roadmap: [] },
    expires_at: '2026-05-21T12:00:00.000Z',
  };
}

describe('MKT chat context cache invalidation', () => {
  beforeEach(() => {
    fakeDb.mkt_chat_context_cache = [staleCacheRow()];
    fakeDb.mkt_copywriting_variants = [];
    fakeDb.mkt_diagnosticos = [];
    fakeDb.mkt_estrategia_versoes = [];
    fakeDb.mkt_estrategias = [{ id: estrategiaId, empresa_id: empresaId, versao: 1, status: 'ativa' }];
  });

  it('invalidates the persisted chat context cache when copy artifacts are saved', async () => {
    await saveCopyVariants([
      {
        estrategia_id: estrategiaId,
        versao: 1,
        campanha_nome: 'Campanha',
        tipo: 'headline',
        canal: 'linkedin',
        conteudo: 'Nova copy contextual.',
      },
    ]);

    expect(fakeDb.mkt_copywriting_variants).toHaveLength(1);
    expect(fakeDb.mkt_chat_context_cache).toHaveLength(0);
  });

  it('invalidates cached diagnostic context on update and strategy version creation', async () => {
    const diagnostico: Omit<MktDiagnostico, 'id' | 'created_at'> = {
      estrategia_id: estrategiaId,
      swot: { forcas: ['Autoridade'], fraquezas: ['Baixa cadencia'], oportunidades: ['Demanda'], ameacas: ['Concorrencia'] },
      persona: {
        nome: 'Diretor',
        idade: '35-50',
        profissao: 'Executivo',
        dores: ['Pipeline instavel'],
        desejos: ['Previsibilidade'],
        comportamento_digital: 'LinkedIn',
        canais_preferidos: ['linkedin'],
      },
      uvp: 'Crescimento previsivel',
      score_viab: 82,
      justificativa: 'Mercado validado.',
      aprovado: true,
    };
    fakeDb.mkt_diagnosticos = [{ id: 'diag-1', ...diagnostico, aprovado: false }];

    await saveDiagnostico(diagnostico);
    expect(fakeDb.mkt_chat_context_cache).toHaveLength(0);

    fakeDb.mkt_chat_context_cache = [staleCacheRow()];
    const versao: Omit<MktEstrategiaVersao, 'id' | 'created_at'> = {
      estrategia_id: estrategiaId,
      versao: 2,
      gerado_por: 'estrategista_bot',
      conteudo: {
        posicionamento: {
          brand_archetype: 'Sage',
          tom_de_voz: 'Consultivo',
          uvp: 'Crescimento previsivel',
          posicionamento_mercado: 'B2B',
        },
        mix_canais: [{ nome: 'linkedin', percentual_alocacao: 60, justificativa: 'Persona ativa.' }],
        kpis: [{ canal: 'linkedin', cac: 'R$ 400' }],
        campanhas: [
          {
            nome: 'Diagnostico Executivo',
            objetivo_smart: 'Gerar SQLs.',
            mensagens_chave: ['Pipeline'],
            budget: 'R$ 12.000',
            timeline: '30 dias',
            formatos: ['ebook'],
            audiencias_segmentadas: ['Diretores'],
            canal: 'linkedin',
            prioridade: 1,
          },
        ],
      },
    };

    await saveVersao(versao);

    expect(fakeDb.mkt_estrategia_versoes).toHaveLength(1);
    expect(fakeDb.mkt_chat_context_cache).toHaveLength(0);
  });

  it('invalidates cached chat context when a diagnostic is approved', async () => {
    fakeDb.mkt_diagnosticos = [{
      id: 'diag-1',
      estrategia_id: estrategiaId,
      swot: { forcas: ['Autoridade'], fraquezas: ['Baixa cadencia'], oportunidades: ['Demanda'], ameacas: ['Concorrencia'] },
      persona: {
        nome: 'Diretor',
        idade: '35-50',
        profissao: 'Executivo',
        dores: ['Pipeline instavel'],
        desejos: ['Previsibilidade'],
        comportamento_digital: 'LinkedIn',
        canais_preferidos: ['linkedin'],
      },
      uvp: 'Crescimento previsivel',
      score_viab: 82,
      justificativa: 'Mercado validado.',
      aprovado: false,
    }];

    await approveDiagnostico(estrategiaId, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', {
      companyId: empresaId,
      userId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      moduleSource: 'fbr-portal',
    });

    expect(fakeDb.mkt_diagnosticos[0]).toEqual(expect.objectContaining({
      aprovado: true,
      aprovado_por: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    }));
    expect(fakeDb.mkt_chat_context_cache).toHaveLength(0);
  });
});
