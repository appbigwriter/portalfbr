import { createClient } from '@supabase/supabase-js';
import OpenAI from 'openai';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../../.env.local') });

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY!;
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY!;
const OPENROUTER_MODEL = process.env.REDACAO_LLM_MODEL || process.env.OPENROUTER_MODEL || 'google/gemini-3.1-flash-lite';

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
const openai = new OpenAI({ 
  baseURL: 'https://openrouter.ai/api/v1',
  apiKey: OPENROUTER_API_KEY,
  defaultHeaders: {
    'HTTP-Referer': 'https://fbrapps.com',
    'X-Title': 'FBR-Redacao Editor',
  }
});

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function processJob(job: any) {
  console.log(`[Redação Worker] Processando Job ${job.id} - ${job.headline}`);
  
  await supabase.from('redacao_jobs')
    .update({ status: 'escrita', updated_at: new Date().toISOString() })
    .eq('id', job.id);

  try {
    const prompt = `Você é um Redator Especialista Sênior da Facebrasil.
Sua missão é escrever um conteúdo longo e de altíssima conversão baseado nas seguintes premissas:
Tipo de Conteúdo: ${job.content_type}
Título/Tema Principal: ${job.headline}
Descrição/Objetivo: ${job.description}
Público Alvo: ${job.target_audience || 'Geral'}
Tom de Voz: ${job.tone || 'Profissional'}

Formato de Saída: Forneça sua resposta em JSON válido contendo as seguintes chaves:
{
  "title": "O título matador do artigo/material",
  "body_markdown": "O corpo completo do texto formatado em Markdown com subtítulos, bullet points e CTAs.",
  "seo_keywords": ["palavra1", "palavra2"],
  "meta_description": "Resumo de 160 caracteres para SEO"
}`;

    const completion = await openai.chat.completions.create({
      model: OPENROUTER_MODEL, 
      response_format: { type: "json_object" },
      messages: [
        { role: 'system', content: 'Responda sempre em JSON válido, no formato requisitado, e mantenha a coesão sem cortar textos longos.' },
        { role: 'user', content: prompt }
      ]
    });

    const firstChoice = completion.choices?.[0];
    const content = JSON.parse(firstChoice?.message?.content || '{}');

    // Inserindo no Newsroom (redacao_artigos)
    const { error: insertError } = await supabase.from('redacao_artigos').insert({
      company_id: job.company_id,
      job_id: job.id,
      title: content.title || job.headline,
      body_markdown: content.body_markdown || 'Erro ao gerar corpo',
      seo_keywords: content.seo_keywords || [],
      meta_description: content.meta_description || '',
      status: 'aguardando_aprovacao'
    });

    if (insertError) {
       throw new Error(`Erro ao inserir no banco: ${insertError.message}`);
    }

    await supabase.from('redacao_jobs')
      .update({ status: 'pronto', updated_at: new Date().toISOString() })
      .eq('id', job.id);
      
    console.log(`[Redação Worker] Job ${job.id} concluído e enviado para aprovação!`);

  } catch (error: any) {
    console.error(`[Redação Worker] Erro no Job ${job.id}:`, error);
    
    await supabase.from('redacao_jobs')
      .update({ 
        status: 'erro', 
        updated_at: new Date().toISOString()
      })
      .eq('id', job.id);
  }
}

async function startWorker() {
  console.log('[Redação Worker] Monitorando redacao_jobs na fila...');
  while (true) {
    const { data: jobs, error } = await supabase
      .from('redacao_jobs')
      .select('*')
      .eq('status', 'fila')
      .order('created_at', { ascending: true })
      .limit(1);

    if (error) {
      console.error('[Redação Worker] Erro ao buscar jobs:', error);
      await sleep(5000);
      continue;
    }

    if (jobs && jobs.length > 0) {
      await processJob(jobs[0]);
    } else {
      await sleep(3000);
    }
  }
}

startWorker();
