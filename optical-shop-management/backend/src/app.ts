import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { prisma } from './config/prisma.js';
import { requireAllowedOriginInProduction } from './middleware/csrfOrigin.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { attachmentsRouter } from './modules/attachments/attachments.routes.js';
import { globalApiRateLimiter } from './modules/auth/auth.rateLimit.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { billingRouter } from './modules/billing/billing.routes.js';
import { counterRouter } from './modules/counter/counter.routes.js';
import { customersRouter } from './modules/customers/customers.routes.js';
import { dashboardRouter } from './modules/dashboard/dashboard.routes.js';
import { mastersRouter } from './modules/masters/masters.routes.js';
import { prescriptionsRouter } from './modules/prescriptions/prescriptions.routes.js';
import { settingsRouter } from './modules/settings/settings.routes.js';
import { staffRouter } from './modules/staff/staff.routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp(): express.Express {
  const app = express();

  if (env.isProduction) {
    app.set('trust proxy', 1);
  }

  app.use(
    helmet({
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    })
  );
  app.use(
    cors({
      origin: env.corsOrigins,
      credentials: true,
    })
  );
  app.use(cookieParser(env.SESSION_SECRET));
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', globalApiRateLimiter);
  app.use('/api', requireAllowedOriginInProduction);

  app.get('/api/ping', (_req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.get('/api/health', async (_req, res) => {
    const uptimeSeconds = Math.floor(process.uptime());
    const timestamp = new Date().toISOString();
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.status(200).json({
        status: 'ok',
        database: 'connected',
        uptimeSeconds,
        timestamp,
      });
    } catch {
      res.status(503).json({
        status: 'error',
        database: 'disconnected',
        uptimeSeconds,
        timestamp,
      });
    }
  });

  app.use('/api/auth', authRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/customers', customersRouter);
  app.use('/api/prescriptions', prescriptionsRouter);
  app.use('/api/attachments', attachmentsRouter);
  app.use('/api/invoices', billingRouter);
  app.use('/api/counter', counterRouter);
  app.use('/api/masters', mastersRouter);
  app.use('/api/staff', staffRouter);
  app.use('/api/settings', settingsRouter);

  if (env.SERVE_FRONTEND) {
    const frontendDistPath = path.resolve(__dirname, '../../..', 'frontend/dist');
    const indexHtmlPath = path.join(frontendDistPath, 'index.html');
    if (fs.existsSync(indexHtmlPath)) {
      app.use(express.static(frontendDistPath));
      app.get('*', (req, res, next) => {
        if (req.path.startsWith('/api')) {
          next();
          return;
        }
        res.sendFile(indexHtmlPath);
      });
    }
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
