import { PrismaClient } from '@prisma/client';
import { env } from './env';

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

export let prisma: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

/**
 * Allows automated tests to inject an isolated in-memory Prisma double.
 */
export function setPrismaClient(client: PrismaClient): void {
  prisma = client;
}

export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
}
