import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import { getServerEnv } from './env.server';

const env = getServerEnv();

// Usa a URL do redis ou uma local para dev
const redisConnection = new Redis(env.REDIS_URL || 'redis://localhost:6379', {
  maxRetriesPerRequest: null,
});

export const leadsQueue = new Queue('fbr-leads-prospect', {
  connection: redisConnection,
});
