import { Worker, Job } from 'bullmq';
import Redis from 'ioredis';

// Em produção, isso seria carregado das variáves de ambiente (dotenv)
const redisConnection = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
  maxRetriesPerRequest: null,
});

async function processLead(job: Job) {
  const { url, source_id } = job.data;
  console.log(`[FBR-Leads] Processando domínio: ${url}`);

  // Simulando Tempo de Scraping (Time 2 - Garimpeiros)
  await new Promise(res => setTimeout(res, 2000));
  console.log(`[FBR-Leads] Scraping concluído para ${url}`);

  // Simulando Validação (Time 3 - Analistas)
  const isHealthy = Math.random() > 0.1; // 90% chance de aprovação
  if (!isHealthy) {
    console.log(`[FBR-Leads] Domínio ${url} REJEITADO (Fora do ICP ou Email inválido)`);
    return { status: 'rejected', reason: 'Failed ICP Validation' };
  }

  // Simulando Score de IA
  const score = Math.floor(Math.random() * 40) + 60; // 60 a 100
  console.log(`[FBR-Leads] Lead avaliado com Score: ${score}`);

  // Webhook Handoff para o CRM FBR-Click!
  try {
    const response = await fetch('http://localhost:3000/api/proxy/click/deals', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        titulo: `Oportunidade - ${url}`,
        empresa_id: "00000000-0000-0000-0000-000000000000", // Simulando UUID válido para empresa desconhecida
        empresa_nome: url.replace('www.', '').split('.')[0].toUpperCase(),
        user_id: "00000000-0000-0000-0000-000000000000",
        score: score,
        source: 'fbr_leads',
        estagio: 'contato_inicial'
      })
    });

    if (response.ok) {
      console.log(`[FBR-Leads] ✅ Handoff concluído com sucesso para o FBR-Click!`);
    } else {
      console.error(`[FBR-Leads] ❌ Falha no Handoff:`, await response.text());
    }
  } catch (error) {
    console.error(`[FBR-Leads] ❌ Falha de rede ao contatar FBR-Click:`, error);
  }

  return { status: 'approved', score };
}

const worker = new Worker('fbr-leads-prospect', processLead, {
  connection: redisConnection,
});

worker.on('completed', job => {
  console.log(`[Worker] Job ${job.id} finalizado.`);
});

worker.on('failed', (job, err) => {
  console.error(`[Worker] Job ${job?.id} falhou com erro: ${err.message}`);
});

console.log('[FBR-Leads] Worker iniciado e aguardando leads...');
