import type { DeploymentStatus, EnvScope } from '@prisma/client';
import fs from 'fs/promises';
import path from 'path';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { decryptSecret } from '../utils/crypto';
import { BadRequestError, ConflictError } from '../utils/errors';
import { logger } from '../utils/logger';
import { logActivity } from './activity.service';
import { dockerService } from './docker.service';
import { detectFramework } from './framework.service';
import { waitForContainerHealthy } from './health.service';
import { appendDeploymentLog, logStreamBus } from './logStream.service';
import { allocateHostPort } from './portManager.service';
import { cleanupWorkspace, cloneRepository } from './repository.service';

export interface RunDeploymentPipelineInput {
  userId: string;
  deploymentId: string;
  project: {
    id: string;
    name: string;
    slug: string;
    framework: string;
    repositoryUrl: string;
    branch: string;
    region: string;
    buildCommand: string;
    startCommand: string;
    outputDir: string;
    dockerfilePath: string;
    healthCheckPath: string;
  };
  environment: EnvScope;
  branch: string;
  commitHash?: string;
  healthCheckPath?: string;
}

const runningControllers = new Map<string, AbortController>();

export function isDeploymentRunning(deploymentId: string): boolean {
  return runningControllers.has(deploymentId);
}

export async function cancelActiveDeployment(userId: string, deploymentId: string) {
  const deployment = await prisma.deployment.findFirst({
    where: { id: deploymentId, project: { userId } },
    include: { project: { select: { id: true, name: true } } },
  });

  if (!deployment) {
    throw new BadRequestError('Deployment not found');
  }

  const controller = runningControllers.get(deploymentId);
  if (controller) {
    controller.abort();
  }

  const updated = await prisma.deployment.update({
    where: { id: deploymentId },
    data: {
      status: 'Canceled',
      failingStage: deployment.status,
      errorMessage: 'Deployment canceled by user',
      errorSummary: 'Deployment canceled by user',
      completedAt: new Date(),
    },
  });

  await appendDeploymentLog(deploymentId, deployment.status, 'warn', 'Deployment canceled by user.');
  logStreamBus.emitStatus(deploymentId, {
    status: 'Canceled',
    failingStage: deployment.status,
    errorMessage: 'Deployment canceled by user',
  });

  await logActivity({
    userId,
    projectId: deployment.project.id,
    action: 'deployment.canceled',
    description: `Canceled deployment ${deploymentId.slice(0, 10)} for "${deployment.project.name}"`,
  });

  return updated;
}

async function setStageStatus(deploymentId: string, status: DeploymentStatus, extra: Record<string, unknown> = {}) {
  await prisma.deployment.update({
    where: { id: deploymentId },
    data: { status, ...extra },
  });
  logStreamBus.emitStatus(deploymentId, { status });
}

async function loadDecryptedProjectEnv(
  projectId: string,
  environment: EnvScope
): Promise<{ envMap: Record<string, string>; secretValues: string[] }> {
  const rows = await prisma.environmentVariable.findMany({
    where: { projectId, environment },
  });

  const envMap: Record<string, string> = {};
  const secretValues: string[] = [];

  for (const row of rows) {
    try {
      const plain = decryptSecret(row.encryptedValue);
      envMap[row.key] = plain;
      if (row.isSensitive && plain) {
        secretValues.push(plain);
      }
    } catch {
      // Skip malformed secret
    }
  }

  return { envMap, secretValues };
}

async function stopPreviousRunningContainers(projectId: string, environment: EnvScope, excludeDeploymentId: string) {
  const previous = await prisma.container.findMany({
    where: {
      status: 'Running',
      deployment: {
        projectId,
        environment,
        id: { not: excludeDeploymentId },
      },
    },
  });

  for (const ctr of previous) {
    try {
      await dockerService.stopContainer(ctr.containerId);
      await prisma.container.update({
        where: { id: ctr.id },
        data: { status: 'Stopped', healthStatus: 'Unknown', cpuPercent: 0 },
      });
    } catch {
      // Ignore already stopped containers
    }
  }
}

/**
 * Executes the complete real Docker deployment lifecycle:
 * Queued -> SourceRetrieval -> Configuration -> DockerBuild -> ImageValidation -> ContainerStartup -> HealthCheck -> Success
 */
export async function executeDeploymentPipeline(input: RunDeploymentPipelineInput): Promise<void> {
  const { userId, deploymentId, project, environment, branch } = input;
  const controller = new AbortController();
  runningControllers.set(deploymentId, controller);

  const startedAt = Date.now();
  const workspaceDir = path.join(env.BUILD_WORKSPACES_DIR, deploymentId);
  let currentStage = 'Queued';
  let secretValues: string[] = [];
  let createdImageRecordId: string | null = null;
  let builtImageTag: string | null = null;
  let startedContainerId: string | null = null;
  let createdContainerRecordId: string | null = null;

  const log = (level: 'info' | 'cmd' | 'success' | 'warn' | 'error', msg: string, stage = currentStage) =>
    appendDeploymentLog(deploymentId, stage, level, msg, secretValues);

  try {
    await prisma.deployment.update({
      where: { id: deploymentId },
      data: { startedAt: new Date() },
    });

    // Preload decrypted project environment secrets (used for container runtime & log redaction)
    const envBundle = await loadDecryptedProjectEnv(project.id, environment);
    secretValues = envBundle.secretValues;

    // ------------------------------------------------------------------
    // Stage 1: Check Docker Daemon Availability
    // ------------------------------------------------------------------
    const dockerStatus = await dockerService.checkAvailability();
    if (!dockerStatus.available || !dockerStatus.daemonRunning) {
      currentStage = 'Configuration';
      throw new Error(
        dockerStatus.error ||
          'Docker Engine is unavailable. Start Docker Desktop / dockerd to build and run deployments.'
      );
    }

    // ------------------------------------------------------------------
    // Stage 2: Source Retrieval
    // ------------------------------------------------------------------
    currentStage = 'SourceRetrieval';
    await setStageStatus(deploymentId, 'SourceRetrieval');
    await log('info', `Preparing isolated build workspace in ${project.region}...`);

    const cloneResult = await cloneRepository({
      repoUrl: project.repositoryUrl,
      branch,
      commitHash: input.commitHash,
      workspaceDir,
      signal: controller.signal,
      onLog: (lvl, msg) => {
        void log(lvl, msg, 'SourceRetrieval');
      },
    });

    await prisma.deployment.update({
      where: { id: deploymentId },
      data: {
        commitHash: cloneResult.commitHash,
        commitMessage: cloneResult.commitMessage,
      },
    });

    if (controller.signal.aborted) throw new Error('Deployment canceled by user');

    // ------------------------------------------------------------------
    // Stage 3: Configuration & Automatic Framework Detection
    // ------------------------------------------------------------------
    currentStage = 'Configuration';
    await setStageStatus(deploymentId, 'Configuration');
    await log('info', 'Inspecting repository files for automatic framework detection...');

    const detection = await detectFramework(cloneResult.sourceDir, {
      framework: project.framework,
      buildCommand: project.buildCommand,
      startCommand: project.startCommand,
      outputDir: project.outputDir,
      healthCheckPath: input.healthCheckPath || project.healthCheckPath,
      dockerfilePath: project.dockerfilePath,
    });

    await log(
      'success',
      `Detected ${detection.framework} (${detection.runtime}) · build="${detection.buildCommand}" · port=${detection.internalPort}`
    );
    for (const note of detection.notes) {
      await log('info', note);
    }

    const dockerfileTarget = path.join(cloneResult.sourceDir, 'Dockerfile.deployzen');
    if (!detection.hasCustomDockerfile) {
      await fs.writeFile(dockerfileTarget, detection.dockerfileContent, 'utf8');
      await log('info', 'Generated hardened multi-stage Dockerfile.deployzen');
    }

    // ------------------------------------------------------------------
    // Stage 4: Docker Build
    // ------------------------------------------------------------------
    currentStage = 'DockerBuild';
    await setStageStatus(deploymentId, 'DockerBuild');

    const imageName = `deployzen/${project.slug}`;
    const imageTag = `${cloneResult.commitHash}-${deploymentId.slice(-6)}`.toLowerCase();
    const dockerfileToUse = detection.hasCustomDockerfile
      ? path.join(cloneResult.sourceDir, project.dockerfilePath || 'Dockerfile')
      : dockerfileTarget;

    const imageRecord = await prisma.dockerImage.create({
      data: {
        projectId: project.id,
        imageName,
        imageTag,
        buildStatus: 'Building',
        dockerfileUsed: detection.dockerfileContent,
      },
    });
    createdImageRecordId = imageRecord.id;

    await prisma.deployment.update({
      where: { id: deploymentId },
      data: { imageId: imageRecord.id },
    });

    const buildResult = await dockerService.buildImage({
      contextDir: cloneResult.sourceDir,
      dockerfilePath: dockerfileToUse,
      imageName,
      imageTag,
      signal: controller.signal,
      onLog: (lvl, msg) => {
        void log(lvl, msg, 'DockerBuild');
      },
    });
    builtImageTag = buildResult.fullImageName;

    await prisma.dockerImage.update({
      where: { id: imageRecord.id },
      data: {
        buildStatus: 'Ready',
        digest: buildResult.digest,
        sizeBytes: buildResult.sizeBytes,
      },
    });
    await log(
      'success',
      `Built image ${buildResult.fullImageName} (${(buildResult.sizeBytes / (1024 * 1024)).toFixed(1)} MB)`
    );

    if (controller.signal.aborted) throw new Error('Deployment canceled by user');

    // ------------------------------------------------------------------
    // Stage 5: Image Validation
    // ------------------------------------------------------------------
    currentStage = 'ImageValidation';
    await setStageStatus(deploymentId, 'ImageValidation');

    const validatedImage = await dockerService.inspectImage(buildResult.fullImageName);
    if (!validatedImage.imageId) {
      throw new Error('Built Docker image failed validation inspection.');
    }
    await log('success', `Image validated (${validatedImage.digest.slice(0, 24)})`);

    // ------------------------------------------------------------------
    // Stage 6: Container Startup
    // ------------------------------------------------------------------
    currentStage = 'ContainerStartup';
    await setStageStatus(deploymentId, 'ContainerStartup');

    const hostPort = await allocateHostPort();
    const containerName = `dz-${project.slug}-${deploymentId.slice(-8)}`.replace(/[^a-zA-Z0-9_.-]/g, '-');
    const healthPath = detection.healthCheckPath || '/';

    await log(
      'info',
      `Starting isolated container ${containerName} (internal :${detection.internalPort}, proxy port :${hostPort})...`
    );

    const runtimeEnv = {
      ...envBundle.envMap,
      PORT: String(detection.internalPort),
      NODE_ENV: environment === 'development' ? 'development' : 'production',
    };

    const { containerId } = await dockerService.startContainer({
      containerName,
      image: buildResult.fullImageName,
      internalPort: detection.internalPort,
      hostPort,
      envVars: runtimeEnv,
      workspaceDir,
    });
    startedContainerId = containerId;

    const ctrRecord = await prisma.container.create({
      data: {
        deploymentId,
        containerId,
        imageName: buildResult.fullImageName,
        internalPort: detection.internalPort,
        hostPort,
        status: 'Running',
        healthStatus: 'Starting',
        memoryLimitMb: Number.parseInt(env.CONTAINER_MEMORY_LIMIT, 10) || 512,
      },
    });
    createdContainerRecordId = ctrRecord.id;

    await prisma.deployment.update({
      where: { id: deploymentId },
      data: {
        containerId,
        internalPort: detection.internalPort,
        healthCheckPath: healthPath,
      },
    });

    await log('success', `Container ${containerId} started`);

    // ------------------------------------------------------------------
    // Stage 7: Health Check Verification
    // ------------------------------------------------------------------
    currentStage = 'HealthCheck';
    await setStageStatus(deploymentId, 'HealthCheck');
    await log('info', `Verifying application availability on ${healthPath}...`);

    const health = await waitForContainerHealthy({
      hostPort,
      healthCheckPath: healthPath,
      containerId,
      signal: controller.signal,
      onAttempt: (attempt, code, detail) => {
        if (attempt === 1 || code !== null) {
          void log('info', `Health probe #${attempt}: ${detail}`, 'HealthCheck');
        }
      },
    });

    if (!health.healthy) {
      await prisma.container.update({
        where: { id: ctrRecord.id },
        data: { healthStatus: 'Unhealthy', status: 'Failed' },
      });
      throw new Error(`Health check failed after ${health.attempts} attempt(s): ${health.error}`);
    }

    await prisma.container.update({
      where: { id: ctrRecord.id },
      data: { healthStatus: 'Healthy', status: 'Running' },
    });

    // Stop superseded containers for this project+environment only AFTER the new one is healthy
    await stopPreviousRunningContainers(project.id, environment, deploymentId);

    // ------------------------------------------------------------------
    // Stage 8: Deployment Success
    // ------------------------------------------------------------------
    const totalDuration = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
    const deploymentUrl = `${env.PROXY_BASE_URL.replace(/\/$/, '')}/apps/${project.slug}`;

    await prisma.deployment.update({
      where: { id: deploymentId },
      data: {
        status: 'Success',
        buildDuration: totalDuration,
        deploymentUrl,
        completedAt: new Date(),
      },
    });

    await log('success', `Health check passed (HTTP ${health.statusCode}) — live at ${deploymentUrl}`, 'HealthCheck');
    logStreamBus.emitStatus(deploymentId, { status: 'Success' });

    await logActivity({
      userId,
      projectId: project.id,
      action: 'deployment.succeeded',
      description: `${project.name} deployed (${environment}) at ${deploymentUrl} in ${totalDuration}s`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Deployment failed unexpectedly';
    const isCanceled = controller.signal.aborted || /canceled/i.test(message);
    const totalDuration = Math.max(1, Math.round((Date.now() - startedAt) / 1000));

    await log('error', `Stage "${currentStage}" failed: ${message}`, currentStage);

    // Mark DockerImage failed if applicable
    if (createdImageRecordId) {
      await prisma.dockerImage
        .update({
          where: { id: createdImageRecordId },
          data: { buildStatus: 'Failed' },
        })
        .catch(() => {});
    }

    // Clean up failed container & image resources
    if (startedContainerId) {
      await dockerService.removeContainer(startedContainerId).catch(() => {});
    }
    if (createdContainerRecordId) {
      await prisma.container.delete({ where: { id: createdContainerRecordId } }).catch(() => {});
    }
    if (builtImageTag && currentStage !== 'DockerBuild') {
      await dockerService.removeImage(builtImageTag).catch(() => {});
    }

    const finalStatus: DeploymentStatus = isCanceled ? 'Canceled' : 'Failed';
    await prisma.deployment
      .update({
        where: { id: deploymentId },
        data: {
          status: finalStatus,
          failingStage: currentStage,
          errorMessage: message,
          errorSummary: `[${currentStage}] ${message}`,
          buildDuration: totalDuration,
          completedAt: new Date(),
        },
      })
      .catch(() => {});

    logStreamBus.emitStatus(deploymentId, {
      status: finalStatus,
      failingStage: currentStage,
      errorMessage: message,
    });

    await logActivity({
      userId,
      projectId: project.id,
      action: isCanceled ? 'deployment.canceled' : 'deployment.failed',
      description: `${project.name} ${finalStatus.toLowerCase()} at ${currentStage}: ${message}`,
    });

    logger.warn('Deployment pipeline ended with failure', {
      deploymentId,
      stage: currentStage,
      message,
    });
  } finally {
    runningControllers.delete(deploymentId);
    await cleanupWorkspace(workspaceDir);
  }
}

export function launchDeploymentPipeline(input: RunDeploymentPipelineInput): void {
  if (runningControllers.has(input.deploymentId)) {
    throw new ConflictError('Deployment pipeline is already running');
  }
  void executeDeploymentPipeline(input);
}
