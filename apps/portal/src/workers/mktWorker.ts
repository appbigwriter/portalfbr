import { createClient } from '@supabase/supabase-js';
import OpenAI from 'openai';
import { PDFDocument, rgb } from 'pdf-lib';
import dotenv from 'dotenv';
import path from 'path';

// Carrega as variáveis de ambiente base
dotenv.config({ path: path.resolve(__dirname, '../../../.env.local') });

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY!;
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY!;
const OPENROUTER_MODEL = process.env.MKT_LLM_MODEL || process.env.OPENROUTER_MODEL || 'google/gemini-3.1-flash-lite';

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
const openai = new OpenAI({ 
  baseURL: 'https://openrouter.ai/api/v1',
  apiKey: OPENROUTER_API_KEY,
  defaultHeaders: {
    'HTTP-Referer': 'https://fbrapps.com', // Necessário para OpenRouter
    'X-Title': 'FBR-Marketing Orchestrator',
  }
});

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function processJob(job: any) {
  console.log(`[MKT Worker] Processando Job ${job.id} Categoria: ${job.categoria}`);
  
  // Marca como processando
  await supabase.from('mkt_processing_jobs')
    .update({ status: 'processing', started_at: new Date().toISOString() })
    .eq('id', job.id);

  try {
    if (job.categoria === 'extracao') {
      await extracaoStrategy(job);
    } else if (job.categoria === 'geracao_estrategia') {
      await geracaoEstrategia(job);
    } else if (job.categoria === 'export') {
      await exportPDF(job);
    } else {
      console.log(`[MKT Worker] Job ignorado: ${job.categoria}`);
    }

    // Marca como concluído
    await supabase.from('mkt_processing_jobs')
      .update({ status: 'done', completed_at: new Date().toISOString() })
      .eq('id', job.id);
      
    console.log(`[MKT Worker] Job ${job.id} CONCLUÍDO com sucesso.`);

  } catch (error: any) {
    console.error(`[MKT Worker] Erro no Job ${job.id}:`, error);
    const tentativas = job.tentativas + 1;
    const maxTentativas = job.max_tentativas;
    const status = tentativas >= maxTentativas ? 'failed' : 'pending';
    
    await supabase.from('mkt_processing_jobs')
      .update({ 
        status, 
        tentativas,
        erro_mensagem: error.message || 'Erro desconhecido',
        failed_at: status === 'failed' ? new Date().toISOString() : null
      })
      .eq('id', job.id);
  }
}

async function extracaoStrategy(job: any) {
  const { nome, nicho } = job.payload;
  
  // Simula a leitura e geração via GPT-4
  const prompt = `Analise a empresa "${nome}" do nicho "${nicho}".
  Gere uma estrutura JSON contendo:
  {
    "swot": { "forcas": ["..."], "fraquezas": ["..."], "oportunidades": ["..."], "ameacas": ["..."] },
    "persona": { "nome": "...", "idade": "...", "dores": ["..."], "desejos": ["..."] },
    "uvp": "Sua Proposta Única de Valor",
    "score_viab": 85
  }`;

  const completion = await openai.chat.completions.create({
    model: OPENROUTER_MODEL, 
    response_format: { type: "json_object" },
    messages: [
      { role: 'system', content: 'Você é um estrategista de Marketing da Facebrasil. Sempre responda em JSON válido.' },
      { role: 'user', content: prompt }
    ]
  });

  const firstChoice = completion.choices?.[0];
  const content = JSON.parse(firstChoice?.message?.content || '{}');

  // Gravar em mkt_diagnosticos
  await supabase.from('mkt_diagnosticos').insert({
    estrategia_id: job.estrategia_id,
    swot: content.swot || {},
    persona: content.persona || {},
    uvp: content.uvp || 'Sem UVP',
    score_viab: content.score_viab || 50,
    justificativa: 'Gerado automaticamente via GPT-4o',
    nicho: nicho
  });

  // Atualiza status da estratégia
  await supabase.from('mkt_estrategias').update({ status: 'revisao' }).eq('id', job.estrategia_id);
  
  // Enfileira próxima etapa automaticamente se passar no score
  if ((content.score_viab || 0) > 60) {
     await supabase.from('mkt_processing_jobs').insert({
       empresa_id: job.empresa_id,
       estrategia_id: job.estrategia_id,
       categoria: 'geracao_estrategia',
       payload: { nome, nicho }
     });
  }
}

async function fatiarMarketingReport(job: any) {
  const { report_json } = job.payload;
  console.log(`[MKT Orchestrator] Fatiando Report Estratégico...`);

  // 1. Delegação para FBR-Social (Canais -> Posts/Anúncios)
  if (report_json.marketing_strategy?.channels) {
    for (const channel of report_json.marketing_strategy.channels) {
      await supabase.from('social_jobs').insert({
        company_id: job.empresa_id,
        product_name: report_json.marketing_strategy.value_proposition.substring(0, 50),
        brand_kit_id: '00000000-0000-0000-0000-000000000000', // Será preenchido futuramente pelo Brand Kit Real
        content_type: 'social_post',
        tone: 'profissional',
        headline: `Campanha: ${channel.name}`,
        subheadline: channel.description,
        cta_text: 'Saiba Mais',
        target_networks: [channel.name.toLowerCase().includes('google') ? 'google_ads' : 'instagram'],
        requested_formats: ['1080x1080', '1080x1920'],
        origin_module: 'fbr-mkt'
      });
      console.log(`[MKT Orchestrator] -> Handoff Social_Job criado para o canal: ${channel.name}`);
    }
  }

  // 2. Delegação para FBR-Redação (Lead Magnets / Táticas)
  if (report_json.lead_generation_strategy?.lead_magnets) {
    for (const magnet of report_json.lead_generation_strategy.lead_magnets) {
      await supabase.from('redacao_jobs').insert({
        company_id: job.empresa_id,
        origin_module: 'fbr-mkt',
        content_type: 'lead_magnet',
        headline: magnet.name,
        description: magnet.description,
        target_audience: report_json.marketing_strategy?.target_audience?.primary || 'Público Geral',
        tone: 'Autoridade e Educação',
        expected_length: 'Médio (5 a 10 páginas)'
      });
      console.log(`[MKT Orchestrator] -> Handoff Redacao_Job criado para isca: ${magnet.name}`);
    }
  }

  // 3. FBR-Click (Conversões -> Deals automáticos já feitos pelo leadsWorker)
  // O pipeline do Leads já foi criado no FBR-Leads com handoff para o CRM.

  console.log(`[MKT Orchestrator] Fatiamento concluído com sucesso!`);
}

async function geracaoEstrategia(job: any) {
  const { nome, nicho, report_json } = job.payload;
  
  if (report_json) {
    await fatiarMarketingReport(job);
  }

  // Simula geração da estratégia tática 
  await sleep(1000);
  
  await supabase.from('mkt_estrategia_versoes').insert({
    estrategia_id: job.estrategia_id,
    versao: 1,
    conteudo: {
      mix_canais: ["Instagram", "LinkedIn Ads", "SEO"],
      kpis: ["CAC", "LTV"],
      campanhas: [
        { nome: "Campanha Topo de Funil", orcamento: "R$ 5.000" }
      ]
    }
  });

  await supabase.from('mkt_estrategias').update({ status: 'ativa', versao: 1 }).eq('id', job.estrategia_id);

  // Manda para export PDF
  await supabase.from('mkt_processing_jobs').insert({
    empresa_id: job.empresa_id,
    estrategia_id: job.estrategia_id,
    categoria: 'export',
    payload: { nome }
  });
}

async function exportPDF(job: any) {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage();
  page.drawText(`Estrategia Executiva: ${job.payload.nome}`, { x: 50, y: 700, size: 24, color: rgb(0, 0.53, 0.71) });
  page.drawText(`Gerado por FBR-Marketing AI`, { x: 50, y: 650, size: 14 });

  const pdfBytes = await pdfDoc.save();
  const fileName = `exports/estrategia_${job.estrategia_id}.pdf`;
  
  // Upload to Supabase Storage
  const { data, error } = await supabase.storage.from('mkt_assets').upload(fileName, pdfBytes, {
    contentType: 'application/pdf',
    upsert: true
  });

  if (error) {
    throw new Error('Falha no upload do PDF: ' + error.message);
  }

  const { data: urlData } = await supabase.storage.from('mkt_assets').getPublicUrl(fileName);

  await supabase.from('mkt_exports')
    .update({
      status: 'done',
      file_path: fileName,
      signed_url: urlData.publicUrl,
      file_size_bytes: pdfBytes.byteLength,
      completed_at: new Date().toISOString()
    })
    .eq('estrategia_id', job.estrategia_id)
    .eq('status', 'pending');
}

async function startWorker() {
  console.log('[MKT Worker] Inicializado e monitorando mkt_processing_jobs...');
  while (true) {
    const { data: jobs, error } = await supabase
      .from('mkt_processing_jobs')
      .select('*')
      .eq('status', 'pending')
      .lte('next_attempt_at', new Date().toISOString())
      .order('created_at', { ascending: true })
      .limit(1);

    if (error) {
      console.error('[MKT Worker] Erro ao buscar jobs:', error);
      await sleep(5000);
      continue;
    }

    if (jobs && jobs.length > 0) {
      await processJob(jobs[0]);
    } else {
      await sleep(3000); // Polling delay
    }
  }
}

startWorker();
