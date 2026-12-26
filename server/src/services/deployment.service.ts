import type { DeploymentStatus, EnvScope } from '@prisma/client';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { NotFoundError } from '../utils/errors';
import { randomCommitHash } from '../utils/format';
import { logger } from '../utils/logger';
import { logActivity } from './activity.service';
import { assertProjectOwnership } from './project.service';

export interface DeploymentLogEntry {
  id: string;
  timestamp: string;
  stage: 'Clone' | 'Install' | 'Build' | 'Test' | 'Containerize' | 'Deploy';
  level: 'info' | 'success' | 'warn' | 'error' | 'cmd';
  message: string;
}

interface CreateDeploymentInput {
  projectId: string;
  environment?: EnvScope;
  branch?: string;
  commitHash?: string;
  commitMessage?: string;
  trigger?: string;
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

function makeTime(): string {
  const d = new Date();
  return [d.getHours(), d.getMinutes(), d.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':') + `.${String(d.getMilliseconds()).padStart(3, '0')}`;
}

function makeLog(
  stage: DeploymentLogEntry['stage'],
  level: DeploymentLogEntry['level'],
  message: string
): DeploymentLogEntry {
  return {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: makeTime(),
    stage,
    level,
    message,
  };
}

const activeTimers = new Set<NodeJS.Timeout>();

function scheduleDeploymentSimulation(
  userId: string,
  deploymentId: string,
  project: { id: string; name: string; slug: string; framework: string; repositoryUrl: string; branch: string; region: string; buildCommand: string; outputDir: string },
  commitHash: string,
  branch: string,
  environment: EnvScope,
  deploymentUrl: string,
  forcedOutcome?: 'Success' | 'Failed'
) {
  const initialLogs: DeploymentLogEntry[] = [
    makeLog('Clone', 'info', `Runner assigned in ${project.region} (ubuntu-24.04 · 4 vCPU / 8 GB RAM)`),
    makeLog('Clone', 'cmd', `$ git clone --depth=1 --branch ${branch} ${project.repositoryUrl}`),
    makeLog('Clone', 'success', `Checked out commit ${commitHash} cleanly`),
  ];

  const shouldFail = forcedOutcome === 'Failed';

  const stages: Array<{
    delayMs: number;
    status: DeploymentStatus;
    duration: number;
    logs: DeploymentLogEntry[];
    errorSummary?: string;
    finalize?: boolean;
  }> = [
    {
      delayMs: 1200,
      status: 'Building',
      duration: 12,
      logs: [
        makeLog('Install', 'info', `Restoring build cache for ${project.framework} (${project.region})... HIT`),
        makeLog('Install', 'cmd', '$ npm ci --prefer-offline --no-audit'),
        makeLog('Install', 'success', 'Dependencies installed in 9.1s'),
        makeLog('Build', 'cmd', `$ ${project.buildCommand}`),
      ],
    },
    ...(shouldFail
      ? [
          {
            delayMs: 3200,
            status: 'Failed' as DeploymentStatus,
            duration: 28,
            errorSummary: 'Build exited with non-zero status code 1 during verification check.',
            finalize: true,
            logs: [
              makeLog('Test', 'cmd', '$ npm run test:smoke'),
              makeLog('Test', 'error', 'ERR! Smoke assertion failed: unexpected 500 on /api/health'),
              makeLog('Test', 'error', 'Simulated build failure. Previous healthy deployment remains active.'),
            ],
          },
        ]
      : [
          {
            delayMs: 3200,
            status: 'Deploying' as DeploymentStatus,
            duration: 31,
            logs: [
              makeLog('Build', 'success', `Output emitted cleanly to ${project.outputDir}/`),
              makeLog('Test', 'cmd', '$ npm run test:smoke'),
              makeLog('Test', 'success', 'PASS 18/18 smoke assertions'),
              makeLog('Containerize', 'cmd', `$ docker buildx build -t registry.deployzen.io/${project.slug}:${commitHash} .`),
              makeLog('Containerize', 'success', 'OCI image pushed & signed'),
            ],
          },
          {
            delayMs: 5200,
            status: 'Success' as DeploymentStatus,
            duration: 42,
            finalize: true,
            logs: [
              makeLog('Deploy', 'info', `Rolling out zero-downtime update to ${project.region}...`),
              makeLog('Deploy', 'success', `Deployment ${deploymentId} is LIVE at ${deploymentUrl}`),
            ],
          },
        ]),
  ];

  let accumulated = [...initialLogs];

  for (const step of stages) {
    const timer = setTimeout(async () => {
      activeTimers.delete(timer);
      accumulated = [...accumulated, ...step.logs];
      try {
        await prisma.deployment.update({
          where: { id: deploymentId },
          data: {
            status: step.status,
            buildDuration: step.duration,
            deploymentUrl: step.status === 'Success' ? deploymentUrl : undefined,
            errorSummary: step.errorSummary ?? null,
            logs: accumulated as unknown as object,
          },
        });

        if (step.finalize) {
          await logActivity({
            userId,
            projectId: project.id,
            action: step.status === 'Success' ? 'deployment.succeeded' : 'deployment.failed',
            description:
              step.status === 'Success'
                ? `${project.name} deployed (${environment}) in ${step.duration}s`
                : `Deployment failed for ${project.name}: ${step.errorSummary}`,
          });
        }
      } catch (err) {
        logger.warn('Simulated deployment update skipped', {
          deploymentId,
          reason: err instanceof Error ? err.message : String(err),
        });
      }
    }, step.delayMs);
    timer.unref?.();
    activeTimers.add(timer);
  }
}

export function clearSimulationTimers() {
  for (const timer of activeTimers) clearTimeout(timer);
  activeTimers.clear();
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
    },
  });

  if (!deployment) {
    throw new NotFoundError('Deployment not found');
  }

  return deployment;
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
    input.commitMessage ?? `chore(deploy): trigger ${environment} build on ${branch}`;
  const deploymentUrl =
    environment === 'production'
      ? `https://${project.slug}.deployzen.app`
      : `https://${project.slug}-${commitHash.slice(0, 7)}.deployzen.app`;

  const initLogs: DeploymentLogEntry[] = [
    makeLog('Clone', 'info', `Deployment queued for ${project.name} (${environment})`),
  ];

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
      deploymentUrl,
      logs: initLogs as unknown as object,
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
    },
  });

  await logActivity({
    userId,
    projectId: project.id,
    action: 'deployment.queued',
    description: `Queued ${environment} deployment for "${project.name}" (${commitHash.slice(0, 7)})`,
  });

  const shouldSimulate = input.simulate ?? env.SIMULATE_DEPLOYMENTS;
  if (shouldSimulate && !env.isTest) {
    scheduleDeploymentSimulation(
      userId,
      deployment.id,
      project,
      commitHash,
      branch,
      environment,
      deploymentUrl,
      input.simulateOutcome
    );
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
