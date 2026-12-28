import { prisma } from '../config/database';
import { NotFoundError } from '../utils/errors';
import { logActivity } from './activity.service';
import { dockerService } from './docker.service';

async function assertContainerOwnership(userId: string, containerRecordOrDockerId: string) {
  const container = await prisma.container.findFirst({
    where: {
      OR: [{ id: containerRecordOrDockerId }, { containerId: containerRecordOrDockerId }],
      deployment: {
        project: { userId },
      },
    },
    include: {
      deployment: {
        include: {
          project: {
            select: { id: true, name: true, slug: true, userId: true, healthCheckPath: true },
          },
        },
      },
    },
  });

  if (!container) {
    throw new NotFoundError('Container not found');
  }
  return container;
}

export async function listUserContainers(userId: string, projectId?: string) {
  const containers = await prisma.container.findMany({
    where: {
      deployment: {
        ...(projectId ? { projectId } : {}),
        project: { userId },
      },
    },
    orderBy: { createdAt: 'desc' },
    include: {
      deployment: {
        select: {
          id: true,
          projectId: true,
          status: true,
          environment: true,
          deploymentUrl: true,
          commitHash: true,
          project: {
            select: { id: true, name: true, slug: true, framework: true, region: true },
          },
        },
      },
    },
  });

  return containers;
}

export async function getContainerDetails(userId: string, id: string) {
  const container = await assertContainerOwnership(userId, id);

  let liveInspection = null;
  let liveStats = null;
  try {
    liveInspection = await dockerService.inspectContainer(container.containerId);
    if (liveInspection.running) {
      liveStats = await dockerService.getContainerStats(container.containerId);
    }

    await prisma.container.update({
      where: { id: container.id },
      data: {
        status: liveInspection.status,
        healthStatus: liveInspection.healthStatus,
        ...(liveStats
          ? {
              cpuPercent: liveStats.cpuPercent,
              memoryUsageMb: liveStats.memoryUsageMb,
              memoryLimitMb: liveStats.memoryLimitMb,
            }
          : {}),
      },
    });
  } catch {
    // Docker daemon may be unavailable or test container mocked; return persisted state
  }

  return prisma.container.findFirst({
    where: { id: container.id },
    include: {
      deployment: {
        select: {
          id: true,
          projectId: true,
          status: true,
          environment: true,
          deploymentUrl: true,
          commitHash: true,
          project: {
            select: { id: true, name: true, slug: true, framework: true, region: true },
          },
        },
      },
    },
  });
}

export async function startUserContainer(userId: string, id: string) {
  const container = await assertContainerOwnership(userId, id);
  await dockerService.startExistingContainer(container.containerId);

  const updated = await prisma.container.update({
    where: { id: container.id },
    data: { status: 'Running', healthStatus: 'Healthy' },
  });

  await logActivity({
    userId,
    projectId: container.deployment.project.id,
    action: 'container.started',
    description: `Started container ${container.containerId} for "${container.deployment.project.name}"`,
  });

  return updated;
}

export async function stopUserContainer(userId: string, id: string) {
  const container = await assertContainerOwnership(userId, id);
  await dockerService.stopContainer(container.containerId);

  const updated = await prisma.container.update({
    where: { id: container.id },
    data: { status: 'Stopped', healthStatus: 'Unknown', cpuPercent: 0 },
  });

  await logActivity({
    userId,
    projectId: container.deployment.project.id,
    action: 'container.stopped',
    description: `Stopped container ${container.containerId} for "${container.deployment.project.name}"`,
  });

  return updated;
}

export async function restartUserContainer(userId: string, id: string) {
  const container = await assertContainerOwnership(userId, id);
  await dockerService.restartContainer(container.containerId);

  const updated = await prisma.container.update({
    where: { id: container.id },
    data: { status: 'Running', healthStatus: 'Healthy' },
  });

  await logActivity({
    userId,
    projectId: container.deployment.project.id,
    action: 'container.restarted',
    description: `Restarted container ${container.containerId} for "${container.deployment.project.name}"`,
  });

  return updated;
}

export async function getUserContainerLogs(userId: string, id: string, tail = 120) {
  const container = await assertContainerOwnership(userId, id);
  const lines = await dockerService.getContainerLogs(container.containerId, tail);
  return {
    containerId: container.containerId,
    status: container.status,
    lines,
  };
}

export async function removeUserContainer(userId: string, id: string) {
  const container = await assertContainerOwnership(userId, id);
  try {
    await dockerService.removeContainer(container.containerId);
  } catch {
    // Allow DB cleanup if container was already removed externally
  }

  await prisma.container.delete({ where: { id: container.id } });

  await logActivity({
    userId,
    projectId: container.deployment.project.id,
    action: 'container.removed',
    description: `Removed container ${container.containerId} for "${container.deployment.project.name}"`,
  });

  return { id: container.id, containerId: container.containerId, removed: true };
}
