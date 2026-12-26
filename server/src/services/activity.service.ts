import { prisma } from '../config/database';
import { logger } from '../utils/logger';

interface LogActivityInput {
  userId: string;
  projectId?: string | null;
  action: string;
  description: string;
}

export async function logActivity(input: LogActivityInput) {
  try {
    return await prisma.activity.create({
      data: {
        userId: input.userId,
        projectId: input.projectId ?? null,
        action: input.action,
        description: input.description,
      },
    });
  } catch (err) {
    logger.warn('Failed to write activity log', {
      action: input.action,
      reason: err instanceof Error ? err.message : String(err),
    });
    return null;
  }
}

export async function listUserActivity(userId: string, limit = 30) {
  return prisma.activity.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: limit,
    include: {
      project: {
        select: { id: true, name: true, slug: true },
      },
    },
  });
}
