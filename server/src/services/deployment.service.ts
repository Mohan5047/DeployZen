import type { DeploymentStatus, EnvScope } from '@prisma/client';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { NotFoundError } from '../utils/errors';
import { randomCommitHash } from '../utils/format';
import { logActivity } from './activity.service';
import { cancelActiveDeployment, launchDeploymentPipeline } from './deploymentEngine.service';
import { appendDeploymentLog, getDeploymentLogs } from './logStream.service';
import { assertProjectOwnership } from './project.service';

interface CreateDeploymentInput {
  projectId: string;
  environment?: EnvScope;
  branch?: string;
  commitHash?: string;
  commitMessage?: string;
  healthCheckPath?: string;
  trigger?: string;
  runEngine?: boolean;
  simulate?: boolean;
  simulateOutcome?: 'Success' | 'Failed';
}

interface UpdateDeploymentStatusInput {
  status: DeploymentStatus;
  buildDuration?: number;
  deploymentUrl?: string | null;
  errorSummary?: string | null;
}

interface ListDeploymentsFilter {
  projectId?: string;
  status?: DeploymentStatus;
  environment?: EnvScope;
  search?: string;
  limit?: number;
}

export function clearSimulationTimers() {
  // Maintained for clean server shutdown compatibility
}

export async function listDeployments(userId: string, filters: ListDeploymentsFilter) {
  const where: Record<string, unknown> = {
    project: { userId },
  };

  if (filters.projectId) {
    where.projectId = filters.projectId;
  }
  if (filters.status) {
    where.status = filters.status;
  }
  if (filters.environment) {
    where.environment = filters.environment;
  }
  if (filters.search) {
    where.OR = [
      { id: { contains: filters.search, mode: 'insensitive' } },
      { commitHash: { contains: filters.search, mode: 'insensitive' } },
      { commitMessage: { contains: filters.search, mode: 'insensitive' } },
      { branch: { contains: filters.search, mode: 'insensitive' } },
      { project: { name: { contains: filters.search, mode: 'insensitive' } } },
    ];
  }

  return prisma.deployment.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: filters.limit ?? 50,
    include: {
      project: {
        select: {
          id: true,
          name: true,
          slug: true,
          framework: true,
          region: true,
          repositoryUrl: true,
        },
      },
      dockerImage: {
        select: {
          id: true,
          imageName: true,
          imageTag: true,
          sizeBytes: true,
          buildStatus: true,
        },
      },
      container: {
        select: {
          id: true,
          containerId: true,
          imageName: true,
          status: true,
          healthStatus: true,
          internalPort: true,
          hostPort: true,
          cpuPercent: true,
          memoryUsageMb: true,
          memoryLimitMb: true,
          createdAt: true,
        },
      },
      deploymentLogs: {
        orderBy: { timestamp: 'asc' },
      },
    },
  });
}

export async function getDeploymentById(userId: string, deploymentId: string) {
  const deployment = await prisma.deployment.findFirst({
    where: {
      id: deploymentId,
      project: { userId },
    },
    include: {
      project: {
        select: {
          id: true,
          name: true,
          slug: true,
          framework: true,
          region: true,
          repositoryUrl: true,
          branch: true,
        },
      },
      dockerImage: true,
      container: true,
      deploymentLogs: {
        orderBy: { timestamp: 'asc' },
      },
    },
  });

  if (!deployment) {
    throw new NotFoundError('Deployment not found');
  }

  return deployment;
}

export async function getDeploymentLogsForUser(userId: string, deploymentId: string) {
  await getDeploymentById(userId, deploymentId);
  return getDeploymentLogs(deploymentId);
}

export async function createDeployment(
  userId: string,
  authorName: string,
  input: CreateDeploymentInput
) {
  const project = await assertProjectOwnership(userId, input.projectId);
  const environment = input.environment ?? 'production';
  const branch = input.branch ?? project.branch;
  const commitHash = input.commitHash ?? randomCommitHash();
  const commitMessage =
    input.commitMessage ?? `chore(deploy): build ${project.name} (${environment})`;
  const deploymentUrl = `${env.PROXY_BASE_URL.replace(/\/$/, '')}/apps/${project.slug}`;

  const deployment = await prisma.deployment.create({
    data: {
      projectId: project.id,
      status: 'Queued',
      environment,
      branch,
      commitHash,
      commitMessage,
      trigger: input.trigger ?? 'Manual',
      author: authorName,
      buildDuration: 0,
      healthCheckPath: input.healthCheckPath ?? project.healthCheckPath ?? '/',
      deploymentUrl,
      logs: [],
    },
    include: {
      project: {
        select: {
          id: true,
          name: true,
          slug: true,
          framework: true,
          region: true,
          repositoryUrl: true,
        },
      },
      dockerImage: true,
      container: true,
      deploymentLogs: true,
    },
  });

  await appendDeploymentLog(
    deployment.id,
    'Queued',
    'info',
    `Deployment ${deployment.id} queued for ${project.name} (${environment})`
  );

  await logActivity({
    userId,
    projectId: project.id,
    action: 'deployment.queued',
    description: `Queued ${environment} deployment for "${project.name}" (${commitHash.slice(0, 7)})`,
  });

  // Run the real Docker Deployment Engine unless explicitly disabled in non-engine unit test
  const shouldRunEngine = input.runEngine ?? !env.isTest;
  if (shouldRunEngine) {
    launchDeploymentPipeline({
      userId,
      deploymentId: deployment.id,
      project,
      environment,
      branch,
      commitHash: input.commitHash,
      healthCheckPath: input.healthCheckPath ?? project.healthCheckPath,
    });
  }

  return deployment;
}

export async function updateDeploymentStatus(
  userId: string,
  deploymentId: string,
  input: UpdateDeploymentStatusInput
) {
  const existing = await getDeploymentById(userId, deploymentId);

  const updated = await prisma.deployment.update({
    where: { id: existing.id },
    data: {
      status: input.status,
      ...(input.buildDuration !== undefined ? { buildDuration: input.buildDuration } : {}),
      ...(input.deploymentUrl !== undefined ? { deploymentUrl: input.deploymentUrl } : {}),
      ...(input.errorSummary !== undefined ? { errorSummary: input.errorSummary } : {}),
      ...(input.status === 'Success' || input.status === 'Failed' || input.status === 'Canceled'
        ? { completedAt: new Date() }
        : {}),
    },
    include: {
      project: {
        select: {
          id: true,
          name: true,
          slug: true,
          framework: true,
          region: true,
          repositoryUrl: true,
        },
      },
      dockerImage: true,
      container: true,
      deploymentLogs: {
        orderBy: { timestamp: 'asc' },
      },
    },
  });

  await logActivity({
    userId,
    projectId: existing.projectId,
    action: `deployment.${input.status.toLowerCase()}`,
    description: `Updated deployment ${existing.id.slice(0, 10)} status to ${input.status}`,
  });

  return updated;
}

export async function cancelDeployment(userId: string, deploymentId: string) {
  return cancelActiveDeployment(userId, deploymentId);
}

export async function listProjectImages(userId: string, projectId: string) {
  await assertProjectOwnership(userId, projectId);
  return prisma.dockerImage.findMany({
    where: { projectId },
    orderBy: { createdAt: 'desc' },
    take: 25,
  });
}
