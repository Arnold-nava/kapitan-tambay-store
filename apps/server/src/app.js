import express from 'express';
import cors from 'cors';
import helmet from 'helmet';

import { getWorkerStatus } from './services/delivery-worker.js';

const app = express();

app.use(helmet());
app.use(cors({
  origin: process.env.STOREFRONT_ORIGIN || 'http://localhost:5173',
}));
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req, res) => {
  const worker = getWorkerStatus();

  // Uptime monitors can watch this: 503 means deliveries have stopped.
  res.status(worker.healthy ? 200 : 503).json({
    status: worker.healthy ? 'ok' : 'degraded',
    service: 'kapitan-tambay-api',
    delivery_worker: worker,
    timestamp: new Date().toISOString(),
  });
});

export default app;
