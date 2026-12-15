import { env } from './config/env.js';
import { prisma } from './config/prisma.js';
import { ensureMasterDefaultsSeededForAllShops } from './modules/masters/masters.service.js';
import { localStorageService } from './services/storage/local.storage.js';
import { createApp } from './app.js';

async function startServer(): Promise<void> {
  await localStorageService.ensureBaseDirectories();
  await prisma.$connect();
  await ensureMasterDefaultsSeededForAllShops();

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    console.info(
      `Optical Shop API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`
    );
  });

  const shutdown = (signal: string): void => {
    console.info(`Received ${signal}, shutting down gracefully...`);
    server.close(async (closeErr) => {
      if (closeErr) {
        console.error('Error closing HTTP server:', closeErr);
        process.exit(1);
      }
      await prisma.$disconnect();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch(async (error: unknown) => {
  console.error('Failed to start server:', error);
  await prisma.$disconnect();
  process.exit(1);
});
