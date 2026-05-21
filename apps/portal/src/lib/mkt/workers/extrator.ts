import { createSupabaseServerClient } from '../../supabase-admin';
import type { MktRequestContext } from '../store-db';
import { PDFParse } from 'pdf-parse';
import { generateObject } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
import { z } from 'zod';
import { saveDiagnostico, updateEstrategiaStatus } from '../store-db';
import { emitExtracao } from '../sse';
import type { MktProcessingJob, MktSwot, MktPersona } from '../types';
import { bucketForStoragePath } from '../storage';

// Configuração para silenciar avisos de canvas em ambiente sem suporte a desenho nativo
if (typeof process !== 'undefined') {
  process.env.PDFJS_NO_CANVAS = 'true';
  
  // Polyfills mínimos para silenciar PDF.js no Node
  if (typeof global !== 'undefined') {
    const nodeGlobal = global as Record<string, unknown>;
    nodeGlobal.DOMMatrix = class {};
    nodeGlobal.Path2D = class {};
    nodeGlobal.ImageData = class {
      constructor(width: number, height: number) { return { width, height, data: new Uint8ClampedArray(width * height * 4) }; }
    };
  }
}

const openai = createOpenAI({
  apiKey: process.env.ZAI_API_KEY || process.env.OPENAI_API_KEY || 'dummy',
  baseURL: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
});

export async function processExtraction(job: MktProcessingJob, context: MktRequestContext) {
  const supabase = createSupabaseServerClient();
  const payload = (job as MktProcessingJob).payload as {
    doc_path?: string;
    nome?: string;
    nicho?: string;
  };
  const { doc_path, nome, nicho } = payload;
  
  emitExtracao(job.estrategia_id, 10, 'Iniciando extração do documento');
  
  let extractedText = '';
  
  if (doc_path) {
    const { data, error } = await supabase.storage.from(bucketForStoragePath(doc_path)).download(doc_path);
    if (error) throw new Error(`Falha ao baixar documento: ${error.message}`);
    
    if (doc_path.endsWith('.pdf')) {
      const buffer = Buffer.from(await data.arrayBuffer());
      const parser = new PDFParse({ data: new Uint8Array(buffer) });
      const parsed = await parser.getText();
      await parser.destroy();
      extractedText = parsed.text.substring(0, 15000); // Limit context
    } else {
      // Basic text extraction for other files
      extractedText = await data.text();
      extractedText = extractedText.substring(0, 15000);
    }
  }

  // LLM Call
  const { object } = await generateObject({
    model: openai(process.env.LLM_MODEL || 'gpt-4o'),
    schema: z.object({
      swot: z.object({
        forcas: z.array(z.string()),
        fraquezas: z.array(z.string()),
        oportunidades: z.array(z.string()),
        ameacas: z.array(z.string())
      }),
      uvp: z.string(),
      persona: z.object({
        nome: z.string(),
        dores: z.array(z.string()),
        desejos: z.array(z.string()),
        comportamento: z.string(),
        idade: z.string(),
        profissao: z.string(),
        canais_preferidos: z.array(z.string())
      }),
      score: z.number().min(0).max(100)
    }),
    prompt: `Extraia o diagnóstico de marketing para a estratégia "${nome}" (Nicho: ${nicho}).
Baseie-se no documento de intake:
${extractedText || 'Nenhum documento fornecido. Gere um diagnóstico inferido baseado no nome e nicho.'}`
  });

  await saveDiagnostico({
    estrategia_id: job.estrategia_id,
    swot: object.swot as MktSwot,
    uvp: object.uvp,
    persona: {
      nome: object.persona.nome,
      idade: object.persona.idade,
      profissao: object.persona.profissao,
      dores: object.persona.dores,
      desejos: object.persona.desejos,
      comportamento_digital: object.persona.comportamento,
      canais_preferidos: object.persona.canais_preferidos,
    } as MktPersona,
    score_viab: object.score,
    justificativa: `Diagnostico inicial inferido para ${nome || 'a estrategia'} com base no intake e no nicho ${nicho || 'informado'}.`,
    nicho,
    aprovado: false,
  });

  await updateEstrategiaStatus(job.estrategia_id, 'revisao', context);
  emitExtracao(job.estrategia_id, 100, 'Diagnóstico gerado com sucesso');
}
