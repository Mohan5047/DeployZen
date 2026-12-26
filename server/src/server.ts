import { createApp } from './app';
import { disconnectDatabase, prisma } from './config/database';
import { env } from './config/env';
import { clearSimulationTimers } from './services/deployment.service';
import { logger } from './utils/logger';

async function bootstrap() {
  const app = createApp();

  // Check DB connectivity on startup without crashing the error diagnostics
  try {
    await prisma.$connect();
    logger.info('Connected to PostgreSQL database');
  } catch (err) {
    logger.warn('Could not connect to PostgreSQL on startup. Verify DATABASE_URL and run migrations.', {
      reason: err instanceof Error ? err.message : String(err),
    });
  }

  const server = app.listen(env.PORT, () => {
    logger.info(`DeployZen API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });

  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}, shutting down gracefully...`);
    clearSimulationTimers();
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error('Fatal startup error', { message: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
