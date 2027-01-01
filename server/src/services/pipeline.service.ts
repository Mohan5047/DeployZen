import type { EnvScope, PipelineStatus } from '@prisma/client';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { ConflictError, NotFoundError } from '../utils/errors';
import { logActivity } from './activity.service';
import { generateAwsEcsWorkflow, generateGitHubActionsWorkflow } from './actions.service';
import {
  cancelPipelineExecution,
  launchPipelineExecution,
  PIPELINE_STAGE_NAMES,
} from './pipelineEngine.service';
import { assertProjectOwnership } from './project.service';

interface CreatePipelineInput {
  projectId: string;
  repositoryId?: string;
  name?: string;
  branch?: string;
  installCommand?: string;
  lintCommand?: string;
  testCommand?: string;
  buildCommand?: string;
  startCommand?: string;
  outputDir?: string;
  environment?: EnvScope;
  autoDeploy?: boolean;
  prPreviews?: boolean;
}

interface UpdatePipelineInput {
  name?: string;
  branch?: string;
  installCommand?: string;
  lintCommand?: string;
  testCommand?: string;
  buildCommand?: string;
  startCommand?: string;
  outputDir?: string;
  environment?: EnvScope;
  autoDeploy?: boolean;
  prPreviews?: boolean;
  status?: PipelineStatus;
}

export async function assertPipelineOwnership(userId: string, pipelineId: string) {
  const pipeline = await prisma.pipeline.findFirst({
    where: {
      id: pipelineId,
      project: { userId },
    },
    include: {
      project: true,
      repository: true,
    },
  });
  if (!pipeline) {
    throw new NotFoundError('Pipeline not found');
  }
  return pipeline;
}

export async function listPipelines(userId: string, projectId?: string) {
  const pipelines = await prisma.pipeline.findMany({
    where: {
      ...(projectId ? { projectId } : {}),
      project: { userId },
    },
    orderBy: { createdAt: 'desc' },
    include: {
      project: {
        select: { id: true, name: true, slug: true, framework: true, region: true },
      },
      repository: {
        select: { id: true, name: true, fullName: true, repositoryUrl: true, visibility: true },
      },
      executions: {
        orderBy: { createdAt: 'desc' },
        take: 1,
        include: {
          stages: { orderBy: { stageOrder: 'asc' } },
        },
      },
    },
  });

  // Never leak webhookSecretEncrypted
  return pipelines.map(({ webhookSecretEncrypted: _s, ...rest }) => {
    void _s;
    return rest;
  });
}

export async function getPipelineById(userId: string, pipelineId: string) {
  const pipeline = await prisma.pipeline.findFirst({
    where: { id: pipelineId, project: { userId } },
    include: {
      project: true,
      repository: true,
      executions: {
        orderBy: { createdAt: 'desc' },
        take: 25,
        include: {
          stages: { orderBy: { stageOrder: 'asc' } },
          deployment: {
            select: {
              id: true,
              status: true,
              deploymentUrl: true,
              container: true,
              dockerImage: true,
            },
          },
        },
      },
    },
  });

  if (!pipeline) {
    throw new NotFoundError('Pipeline not found');
  }

  const { webhookSecretEncrypted: _s, ...safe } = pipeline;
  void _s;
  return safe;
}

export async function createPipeline(userId: string, input: CreatePipelineInput) {
  const project = await assertProjectOwnership(userId, input.projectId);
  const branch = input.branch || project.branch || 'main';

  let repositoryId = input.repositoryId;
  if (repositoryId) {
    const repo = await prisma.repository.findFirst({ where: { id: repositoryId, userId } });
    if (!repo) throw new NotFoundError('Repository not found');
  } else {
    const fullName = project.repositoryUrl
      .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
      .replace(/\.git$/i, '');
    const existingRepo = await prisma.repository.findFirst({
      where: { userId, OR: [{ repositoryUrl: project.repositoryUrl }, { fullName }] },
    });
    if (existingRepo) {
      repositoryId = existingRepo.id;
    } else {
      const createdRepo = await prisma.repository.create({
        data: {
          userId,
          githubRepositoryId: `repo_${Date.now()}`,
          name: project.name,
          fullName: fullName || project.slug,
          repositoryUrl: project.repositoryUrl,
          defaultBranch: branch,
          visibility: 'public',
        },
      });
      repositoryId = createdRepo.id;
    }
  }

  const existingPipe = await prisma.pipeline.findFirst({
    where: { projectId: project.id, branch },
  });
  if (existingPipe) {
    throw new ConflictError(`A pipeline already exists for ${project.name} on branch "${branch}"`);
  }

  const created = await prisma.pipeline.create({
    data: {
      projectId: project.id,
      repositoryId,
      name: input.name?.trim() || `${project.name} CI/CD`,
      branch,
      installCommand: input.installCommand || 'npm ci',
      lintCommand: input.lintCommand || 'npm run lint --if-present',
      testCommand: input.testCommand || 'npm test --if-present',
      buildCommand: input.buildCommand || project.buildCommand || 'npm run build',
      startCommand: input.startCommand || project.startCommand || 'npm start',
      outputDir: input.outputDir || project.outputDir || 'dist',
      environment: input.environment || 'production',
      autoDeploy: input.autoDeploy ?? true,
      prPreviews: input.prPreviews ?? false,
      status: 'Active',
    },
    include: {
      project: { select: { id: true, name: true, slug: true, framework: true } },
      repository: { select: { id: true, name: true, fullName: true, repositoryUrl: true } },
    },
  });

  await logActivity({
    userId,
    projectId: project.id,
    action: 'pipeline.created',
    description: `Created CI/CD pipeline "${created.name}" on branch ${branch}`,
  });

  const { webhookSecretEncrypted: _s, ...safe } = created;
  void _s;
  return safe;
}

export async function updatePipeline(
  userId: string,
  pipelineId: string,
  input: UpdatePipelineInput
) {
  const existing = await assertPipelineOwnership(userId, pipelineId);

  const updated = await prisma.pipeline.update({
    where: { id: existing.id },
    data: input,
    include: {
      project: { select: { id: true, name: true, slug: true, framework: true } },
      repository: { select: { id: true, name: true, fullName: true, repositoryUrl: true } },
    },
  });

  await logActivity({
    userId,
    projectId: existing.projectId,
    action: 'pipeline.updated',
    description: `Updated CI/CD configuration for "${updated.name}"`,
  });

  const { webhookSecretEncrypted: _s, ...safe } = updated;
  void _s;
  return safe;
}

export async function triggerPipelineExecution(params: {
  userId: string;
  pipelineId: string;
  commitHash?: string;
  commitMessage?: string;
  commitAuthor?: string;
  branch?: string;
  triggerType?: string;
  deliveryId?: string | null;
  runEngine?: boolean;
}) {
  const pipeline = await assertPipelineOwnership(params.userId, params.pipelineId);
  if (pipeline.status === 'Disabled') {
    throw new ConflictError('Pipeline is disabled. Enable it before running.');
  }

  // Prevent duplicate execution for same webhook delivery or identical active commit
  if (params.deliveryId) {
    const dup = await prisma.pipelineExecution.findUnique({
      where: { deliveryId: params.deliveryId },
    });
    if (dup) return dup;
  }

  const commitHash = params.commitHash?.trim() || 'HEAD';
  const branch = params.branch?.trim() || pipeline.branch;

  const execution = await prisma.pipelineExecution.create({
    data: {
      pipelineId: pipeline.id,
      commitHash,
      commitMessage: params.commitMessage?.trim() || `Trigger ${pipeline.name} on ${branch}`,
      commitAuthor: params.commitAuthor?.trim() || 'DeployZen User',
      branch,
      triggerType: params.triggerType || 'manual',
      deliveryId: params.deliveryId ?? null,
      status: 'Queued',
      currentStage: 'Pipeline Created',
    },
  });

  // Pre-create all 11 ordered PipelineStage rows so UI renders the full workflow immediately
  for (const [idx, stageName] of PIPELINE_STAGE_NAMES.entries()) {
    await prisma.pipelineStage.create({
      data: {
        executionId: execution.id,
        stageOrder: idx + 1,
        stageName,
        status: 'Pending',
      },
    });
  }

  await logActivity({
    userId: params.userId,
    projectId: pipeline.projectId,
    action: 'pipeline.triggered',
    description: `Triggered CI/CD pipeline "${pipeline.name}" (${commitHash.slice(0, 7)})`,
  });

  const shouldRun = params.runEngine ?? !env.isTest;
  if (shouldRun) {
    launchPipelineExecution(execution.id, params.userId);
  }

  return getExecutionById(params.userId, execution.id);
}

export async function listPipelineExecutions(userId: string, pipelineId?: string, limit = 30) {
  return prisma.pipelineExecution.findMany({
    where: {
      ...(pipelineId ? { pipelineId } : {}),
      pipeline: { project: { userId } },
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
    include: {
      pipeline: {
        select: {
          id: true,
          name: true,
          branch: true,
          projectId: true,
          project: { select: { id: true, name: true, slug: true, framework: true } },
          repository: { select: { id: true, fullName: true } },
        },
      },
      stages: { orderBy: { stageOrder: 'asc' } },
      deployment: {
        select: { id: true, status: true, deploymentUrl: true },
      },
    },
  });
}

export async function getExecutionById(userId: string, executionId: string) {
  const exec = await prisma.pipelineExecution.findFirst({
    where: {
      id: executionId,
      pipeline: { project: { userId } },
    },
    include: {
      pipeline: {
        select: {
          id: true,
          name: true,
          branch: true,
          environment: true,
          projectId: true,
          project: { select: { id: true, name: true, slug: true, framework: true, region: true } },
          repository: { select: { id: true, fullName: true, repositoryUrl: true } },
        },
      },
      stages: { orderBy: { stageOrder: 'asc' } },
      logs: { orderBy: { timestamp: 'asc' } },
      deployment: {
        include: {
          dockerImage: true,
          container: true,
        },
      },
    },
  });

  if (!exec) {
    throw new NotFoundError('Pipeline execution not found');
  }
  return exec;
}

export async function getExecutionLogs(userId: string, executionId: string) {
  await getExecutionById(userId, executionId);
  return prisma.pipelineLog.findMany({
    where: { executionId },
    orderBy: { timestamp: 'asc' },
    include: { stage: { select: { stageName: true, stageOrder: true } } },
  });
}

export async function retryPipelineExecution(
  userId: string,
  executionId: string,
  runEngine?: boolean
) {
  const existing = await getExecutionById(userId, executionId);
  return triggerPipelineExecution({
    userId,
    pipelineId: existing.pipelineId,
    commitHash: existing.commitHash,
    commitMessage: `Retry: ${existing.commitMessage}`,
    commitAuthor: existing.commitAuthor,
    branch: existing.branch,
    triggerType: 'retry',
    runEngine,
  });
}

export async function cancelExecutionForUser(userId: string, executionId: string) {
  return cancelPipelineExecution(userId, executionId);
}

export async function getPipelineWorkflowYaml(userId: string, pipelineId: string) {
  const pipeline = await assertPipelineOwnership(userId, pipelineId);
  const yaml = generateGitHubActionsWorkflow({
    pipelineName: pipeline.name,
    projectId: pipeline.project.id,
    projectSlug: pipeline.project.slug,
    branch: pipeline.branch,
    framework: pipeline.project.framework,
    installCommand: pipeline.installCommand,
    lintCommand: pipeline.lintCommand,
    testCommand: pipeline.testCommand,
    buildCommand: pipeline.buildCommand,
  });

  const awsWorkflow = generateAwsEcsWorkflow({
    pipelineName: pipeline.name,
    projectId: pipeline.project.id,
    projectSlug: pipeline.project.slug,
    branch: pipeline.branch,
    awsRegion: env.AWS_DEFAULT_REGION,
  });

  return {
    filename: '.github/workflows/deployzen-ci.yml',
    yaml,
    awsFilename: '.github/workflows/deployzen-aws-ecs.yml',
    awsYaml: awsWorkflow,
  };
}
