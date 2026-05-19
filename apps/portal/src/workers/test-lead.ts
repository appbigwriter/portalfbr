import { Queue } from 'bullmq';
import Redis from 'ioredis';

const redisConnection = new Redis('redis://localhost:6379', {
  maxRetriesPerRequest: null,
});

const leadsQueue = new Queue('fbr-leads-prospect', { connection: redisConnection });

async function run() {
  console.log('Adicionando novo lead à fila...');
  await leadsQueue.add('scrape-lead', { url: 'https://exemplo-cliente.com', source_id: '123' });
  console.log('Lead adicionado. Verifique os logs do worker.');
  process.exit(0);
}

run();
