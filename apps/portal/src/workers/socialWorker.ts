import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(__dirname, '../../../.env.local') });

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY!;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

async function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function processJob(job: any) {
  console.log(`[Social Worker] Processando Job ${job.id} - ${job.headline}`);
  
  // Mudar para composicao
  await supabase.from('social_jobs').update({ status: 'composicao', updated_at: new Date().toISOString() }).eq('id', job.id);
  await sleep(1000);

  // Mudar para render
  await supabase.from('social_jobs').update({ status: 'render', updated_at: new Date().toISOString() }).eq('id', job.id);
  await sleep(1500);

  try {
    const formats = job.requested_formats || [];
    const networks = job.target_networks || [];

    // Gerar uma arte para cada formato
    for (const format of formats) {
      const network = networks[0] || 'instagram'; // Fallback se array nao alinhar
      
      const { error: arteError } = await supabase.from('social_artes').insert({
        company_id: job.company_id,
        job_id: job.id,
        template_id: '00000000-0000-0000-0000-000000000000', // Template Dummy
        network: network,
        format_slug: format,
        version: 1,
        status: 'ready',
        ext: 'jpg',
        width: 1080,
        height: 1080, // Simplificação
        size_bytes: 500000,
        file_name: `${format}_generated.jpg`,
        file_path: `social/${job.company_id}/${job.id}/${format}_generated.jpg`,
        preview_url: `https://via.placeholder.com/1080x1080?text=${encodeURIComponent(job.headline)}`,
        device_mockup: 'Mockup Genérico'
      });

      if (arteError) {
        console.error(`[Social Worker] Erro ao inserir arte ${format}:`, arteError);
      }
    }

    console.log(`[Social Worker] Rendering concluído para Job ${job.id}. Movendo para pronta.`);
    
    // Mudar para pronta
    await supabase.from('social_jobs')
      .update({ status: 'pronta', queue_position: 0, eta_minutes: 0, updated_at: new Date().toISOString() })
      .eq('id', job.id);

  } catch (error: any) {
    console.error(`[Social Worker] Erro no Job ${job.id}:`, error);
    await supabase.from('social_jobs').update({ status: 'erro', updated_at: new Date().toISOString() }).eq('id', job.id);
  }
}

async function startWorker() {
  console.log('[Social Worker] Monitorando social_jobs na fila...');
  while (true) {
    const { data: jobs, error } = await supabase
      .from('social_jobs')
      .select('*')
      .eq('status', 'fila')
      .order('created_at', { ascending: true })
      .limit(1);

    if (error) {
      console.error('[Social Worker] Erro ao buscar jobs:', error);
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
