import { execFile, spawn } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { decryptSecret } from '../utils/crypto';
import { BadRequestError } from '../utils/errors';
import { logger } from '../utils/logger';
import { logActivity } from './activity.service';
import { dockerService } from './docker.service';
import { detectFramework } from './framework.service';
import { waitForContainerHealthy } from './health.service';
import { appendDeploymentLog, logStreamBus } from './logStream.service';
import { appendPipelineLog, pipelineStreamBus } from './pipelineLogStream.service';
import { allocateHostPort } from './portManager.service';
import { cleanupWorkspace, cloneRepository } from './repository.service';

export const PIPELINE_STAGE_NAMES = [
  'Pipeline Created',
  'Source Checkout',
  'Dependency Installation',
  'Code Validation',
  'Automated Testing',
  'Application Build',
  'Docker Image Build',
  'Image Validation',
  'Deployment',
  'Health Check',
  'Deployment Success',
] as const;

export interface CommandRunOptions {
  command: string;
  cwd: string;
  envVars?: Record<string, string>;
  timeoutMs?: number;
  signal?: AbortSignal;
  onLog?: (level: 'info' | 'cmd' | 'warn' | 'error', line: string) => void;
}

export type PipelineCommandRunner = (opts: CommandRunOptions) => Promise<void>;

const FORBIDDEN_SHELL_CHARS = /[;&|`$<>()\n\r]/;
const ALLOWED_BINARIES = new Set(['npm', 'npx', 'pnpm', 'yarn', 'node', 'vite', 'tsc']);

export function parseSafeCommand(rawCommand: string): { bin: string; args: string[] } | null {
  const trimmed = rawCommand.trim();
  if (!trimmed || trimmed.toLowerCase() === 'none') {
    return null;
  }
  if (FORBIDDEN_SHELL_CHARS.test(trimmed)) {
    throw new BadRequestError(`Blocked unsafe characters in pipeline command: ${trimmed}`);
  }
  const tokens = trimmed.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) ?? [];
  const cleaned = tokens.map((t) => t.replace(/^["']|["']$/g, ''));
  const bin = cleaned[0];
  if (!bin || !ALLOWED_BINARIES.has(bin)) {
    throw new BadRequestError(
      `Command binary "${bin || ''}" is not permitted. Allowed: ${Array.from(ALLOWED_BINARIES).join(', ')}`
    );
  }
  return { bin, args: cleaned.slice(1) };
}

const defaultCommandRunner: PipelineCommandRunner = async (opts) => {
  const parsed = parseSafeCommand(opts.command);
  if (!parsed) {
    opts.onLog?.('info', 'Step skipped (command set to none)');
    return;
  }

  // Handle Windows npm.cmd resolution cleanly without shell:true when needed
  const resolvedBin =
    process.platform === 'win32' && ['npm', 'npx', 'pnpm', 'yarn'].includes(parsed.bin)
      ? `${parsed.bin}.cmd`
      : parsed.bin;

  opts.onLog?.('cmd', `$ ${parsed.bin} ${parsed.args.join(' ')}`);

  await new Promise<void>((resolve, reject) => {
    const child = spawn(resolvedBin, parsed.args, {
      cwd: opts.cwd,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        CI: 'true',
        ...(opts.envVars ?? {}),
      },
    });

    const timeout = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new Error(`Command timed out after ${Math.round((opts.timeoutMs ?? env.COMMAND_TIMEOUT_MS) / 1000)}s`));
    }, opts.timeoutMs ?? env.COMMAND_TIMEOUT_MS);

    const onAbort = () => {
      child.kill('SIGTERM');
      reject(new Error('Pipeline execution canceled by user'));
    };
    opts.signal?.addEventListener('abort', onAbort, { once: true });

    const emitLines = (buf: Buffer, defaultLevel: 'info' | 'warn') => {
      for (const raw of buf.toString('utf8').split(/\r?\n/)) {
        const line = raw.trimEnd();
        if (!line) continue;
        const level = /error|err!|failed/i.test(line) ? 'error' : defaultLevel;
        opts.onLog?.(level, line);
      }
    };

    child.stdout?.on('data', (b: Buffer) => emitLines(b, 'info'));
    child.stderr?.on('data', (b: Buffer) => emitLines(b, 'info'));

    child.on('error', (err) => {
      clearTimeout(timeout);
      opts.signal?.removeEventListener('abort', onAbort);
      reject(err);
    });

    child.on('close', (code) => {
      clearTimeout(timeout);
      opts.signal?.removeEventListener('abort', onAbort);
      if (code === 0) resolve();
      else reject(new Error(`Command "${opts.command}" exited with code ${code}`));
    });
  });
};

let activeCommandRunner: PipelineCommandRunner = defaultCommandRunner;

export function setPipelineCommandRunner(runner: PipelineCommandRunner): void {
  activeCommandRunner = runner;
}

export function resetPipelineCommandRunner(): void {
  activeCommandRunner = defaultCommandRunner;
}

// Re-export execFile reference cleanly for lint hygiene
void execFile;

const runningExecutionControllers = new Map<string, AbortController>();

export function isPipelineExecutionRunning(executionId: string): boolean {
  return runningExecutionControllers.has(executionId);
}

export async function cancelPipelineExecution(userId: string, executionId: string) {
  const execution = await prisma.pipelineExecution.findFirst({
    where: {
      id: executionId,
      pipeline: { project: { userId } },
    },
    include: {
      pipeline: { include: { project: { select: { id: true, name: true } } } },
      stages: { orderBy: { stageOrder: 'asc' } },
    },
  });

  if (!execution) {
    throw new BadRequestError('Pipeline execution not found');
  }

  const controller = runningExecutionControllers.get(executionId);
  if (controller) {
    controller.abort();
  }

  const updated = await prisma.pipelineExecution.update({
    where: { id: executionId },
    data: {
      status: 'Canceled',
      failureReason: 'Pipeline execution canceled by user',
      completedAt: new Date(),
    },
  });

  for (const st of execution.stages) {
    if (st.status === 'Running' || st.status === 'Pending') {
      await prisma.pipelineStage.update({
        where: { id: st.id },
        data: {
          status: st.status === 'Running' ? 'Canceled' : 'Skipped',
          completedAt: new Date(),
          errorMessage: st.status === 'Running' ? 'Canceled by user' : null,
        },
      });
    }
  }

  await appendPipelineLog(
    executionId,
    null,
    execution.currentStage,
    'warn',
    'Pipeline execution canceled by user.'
  );
  pipelineStreamBus.emitStatus(executionId, {
    status: 'Canceled',
    currentStage: execution.currentStage,
    failureReason: 'Pipeline execution canceled by user',
  });

  if (execution.deploymentId) {
    await prisma.deployment
      .update({
        where: { id: execution.deploymentId },
        data: {
          status: 'Canceled',
          errorMessage: 'Pipeline execution canceled by user',
          errorSummary: 'Pipeline execution canceled by user',
          completedAt: new Date(),
        },
      })
      .catch(() => {});
  }

  await logActivity({
    userId,
    projectId: execution.pipeline.project.id,
    action: 'pipeline.canceled',
    description: `Canceled CI/CD pipeline execution ${executionId.slice(0, 10)} for "${execution.pipeline.project.name}"`,
  });

  return updated;
}

async function loadDecryptedProjectEnv(
  projectId: string,
  environment: 'development' | 'preview' | 'production'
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
      if (row.isSensitive && plain) secretValues.push(plain);
    } catch {
      // skip invalid ciphertext
    }
  }
  return { envMap, secretValues };
}

export async function runPipelineExecution(executionId: string, userId: string): Promise<void> {
  const controller = new AbortController();
  runningExecutionControllers.set(executionId, controller);

  const execution = await prisma.pipelineExecution.findUnique({
    where: { id: executionId },
    include: {
      pipeline: {
        include: {
          project: true,
          repository: true,
        },
      },
      stages: {
        orderBy: { stageOrder: 'asc' },
      },
    },
  });

  if (!execution) {
    runningExecutionControllers.delete(executionId);
    return;
  }

  const { pipeline, stages } = execution;
  const { project, repository } = pipeline;
  const startedAtMs = Date.now();
  const workspaceDir = path.join(env.BUILD_WORKSPACES_DIR, `pipe-${executionId}`);
  const stageByOrder = new Map(stages.map((s) => [s.stageOrder, s]));

  let secretValues: string[] = [];
  let activeStageOrder = 1;
  let deploymentId = execution.deploymentId;
  let builtImageRecordId: string | null = null;
  let builtImageTag: string | null = null;
  let startedContainerId: string | null = null;
  let createdContainerRecordId: string | null = null;

  const log = async (
    stageOrder: number,
    level: 'info' | 'cmd' | 'success' | 'warn' | 'error',
    msg: string
  ) => {
    const stage = stageByOrder.get(stageOrder);
    await appendPipelineLog(
      executionId,
      stage?.id ?? null,
      stage?.stageName || PIPELINE_STAGE_NAMES[stageOrder - 1] || 'Pipeline',
      level,
      msg,
      secretValues
    );
    if (deploymentId) {
      await appendDeploymentLog(
        deploymentId,
        stage?.stageName || 'Pipeline',
        level,
        msg,
        secretValues
      );
    }
  };

  const beginStage = async (stageOrder: number) => {
    if (controller.signal.aborted) {
      throw new Error('Pipeline execution canceled by user');
    }
    activeStageOrder = stageOrder;
    const stage = stageByOrder.get(stageOrder);
    if (!stage) return;

    await prisma.pipelineStage.update({
      where: { id: stage.id },
      data: { status: 'Running', startedAt: new Date() },
    });
    await prisma.pipelineExecution.update({
      where: { id: executionId },
      data: { currentStage: stage.stageName },
    });
    pipelineStreamBus.emitStage(executionId, {
      executionId,
      stageId: stage.id,
      stageOrder,
      stageName: stage.stageName,
      status: 'Running',
    });
    pipelineStreamBus.emitStatus(executionId, {
      status: 'Running',
      currentStage: stage.stageName,
    });
  };

  const completeStage = async (stageOrder: number) => {
    const stage = stageByOrder.get(stageOrder);
    if (!stage) return;
    await prisma.pipelineStage.update({
      where: { id: stage.id },
      data: { status: 'Success', completedAt: new Date() },
    });
    pipelineStreamBus.emitStage(executionId, {
      executionId,
      stageId: stage.id,
      stageOrder,
      stageName: stage.stageName,
      status: 'Success',
    });
  };

  try {
    await prisma.pipelineExecution.update({
      where: { id: executionId },
      data: { status: 'Running', startedAt: new Date() },
    });

    const envBundle = await loadDecryptedProjectEnv(project.id, pipeline.environment);
    secretValues = envBundle.secretValues;

    // --------------------------------------------------------------
    // Stage 1: Pipeline Created
    // --------------------------------------------------------------
    await beginStage(1);
    await log(1, 'info', `Pipeline "${pipeline.name}" initialized (${execution.triggerType} on ${execution.branch})`);
    if (!deploymentId) {
      const createdDep = await prisma.deployment.create({
        data: {
          projectId: project.id,
          status: 'Queued',
          environment: pipeline.environment,
          branch: execution.branch,
          commitHash: execution.commitHash,
          commitMessage: execution.commitMessage,
          trigger: execution.triggerType === 'push' ? 'Git Push' : 'Manual',
          author: execution.commitAuthor,
          healthCheckPath: project.healthCheckPath || '/',
          deploymentUrl: `${env.PROXY_BASE_URL.replace(/\/$/, '')}/apps/${project.slug}`,
          startedAt: new Date(),
          logs: [],
        },
      });
      deploymentId = createdDep.id;
      await prisma.pipelineExecution.update({
        where: { id: executionId },
        data: { deploymentId },
      });
    }
    await completeStage(1);

    // --------------------------------------------------------------
    // Stage 2: Source Checkout
    // --------------------------------------------------------------
    await beginStage(2);
    await prisma.deployment.update({ where: { id: deploymentId }, data: { status: 'SourceRetrieval' } });
    const cloneResult = await cloneRepository({
      repoUrl: repository.repositoryUrl || project.repositoryUrl,
      branch: execution.branch,
      commitHash:
        execution.commitHash && /^[a-f0-9]{7,64}$/i.test(execution.commitHash) && execution.commitHash !== 'HEAD'
          ? execution.commitHash
          : undefined,
      workspaceDir,
      signal: controller.signal,
      onLog: (lvl, msg) => {
        void log(2, lvl, msg);
      },
    });
    await prisma.pipelineExecution.update({
      where: { id: executionId },
      data: {
        commitHash: cloneResult.commitHash,
        commitMessage: cloneResult.commitMessage,
      },
    });
    await prisma.deployment.update({
      where: { id: deploymentId },
      data: {
        commitHash: cloneResult.commitHash,
        commitMessage: cloneResult.commitMessage,
      },
    });
    await completeStage(2);

    const hasPackageJson = await fs
      .access(path.join(cloneResult.sourceDir, 'package.json'))
      .then(() => true)
      .catch(() => false);

    // --------------------------------------------------------------
    // Stage 3: Dependency Installation
    // --------------------------------------------------------------
    await beginStage(3);
    if (hasPackageJson) {
      await activeCommandRunner({
        command: pipeline.installCommand,
        cwd: cloneResult.sourceDir,
        signal: controller.signal,
        onLog: (lvl, line) => {
          void log(3, lvl, line);
        },
      });
      await log(3, 'success', 'Dependencies installed');
    } else {
      await log(3, 'info', 'No package.json detected — skipping dependency installation');
    }
    await completeStage(3);

    // --------------------------------------------------------------
    // Stage 4: Code Validation
    // --------------------------------------------------------------
    await beginStage(4);
    await prisma.deployment.update({ where: { id: deploymentId }, data: { status: 'Configuration' } });
    const detection = await detectFramework(cloneResult.sourceDir, {
      framework: project.framework,
      buildCommand: pipeline.buildCommand,
      startCommand: pipeline.startCommand,
      outputDir: pipeline.outputDir,
      healthCheckPath: project.healthCheckPath,
      dockerfilePath: project.dockerfilePath,
    });
    await log(4, 'info', `Framework validated: ${detection.framework} (${detection.runtime})`);
    if (hasPackageJson && pipeline.lintCommand && pipeline.lintCommand !== 'none') {
      await activeCommandRunner({
        command: pipeline.lintCommand,
        cwd: cloneResult.sourceDir,
        signal: controller.signal,
        onLog: (lvl, line) => {
          void log(4, lvl, line);
        },
      });
    }
    await log(4, 'success', 'Code validation passed');
    await completeStage(4);

    // --------------------------------------------------------------
    // Stage 5: Automated Testing
    // --------------------------------------------------------------
    await beginStage(5);
    if (hasPackageJson && pipeline.testCommand && pipeline.testCommand !== 'none') {
      await activeCommandRunner({
        command: pipeline.testCommand,
        cwd: cloneResult.sourceDir,
        envVars: envBundle.envMap,
        signal: controller.signal,
        onLog: (lvl, line) => {
          void log(5, lvl, line);
        },
      });
      await log(5, 'success', 'Automated tests passed');
    } else {
      await log(5, 'info', 'No test command configured — skipping automated tests');
    }
    await completeStage(5);

    // --------------------------------------------------------------
    // Stage 6: Application Build
    // --------------------------------------------------------------
    await beginStage(6);
    if (hasPackageJson && pipeline.buildCommand && pipeline.buildCommand !== 'none') {
      await activeCommandRunner({
        command: pipeline.buildCommand,
        cwd: cloneResult.sourceDir,
        envVars: envBundle.envMap,
        signal: controller.signal,
        onLog: (lvl, line) => {
          void log(6, lvl, line);
        },
      });
      await log(6, 'success', 'Application build completed');
    } else {
      await log(6, 'info', 'Static / custom build step handled in Docker stage');
    }
    await completeStage(6);

    // --------------------------------------------------------------
    // Stage 7: Docker Image Build
    // --------------------------------------------------------------
    await beginStage(7);
    await prisma.deployment.update({ where: { id: deploymentId }, data: { status: 'DockerBuild' } });
    const dockerStatus = await dockerService.checkAvailability();
    if (!dockerStatus.available || !dockerStatus.daemonRunning) {
      throw new Error(dockerStatus.error || 'Docker Engine is unavailable.');
    }

    const dockerfileTarget = path.join(cloneResult.sourceDir, 'Dockerfile.deployzen');
    if (!detection.hasCustomDockerfile) {
      await fs.writeFile(dockerfileTarget, detection.dockerfileContent, 'utf8');
    }

    const imageName = `deployzen/${project.slug}`;
    const imageTag = `${cloneResult.commitHash}-${executionId.slice(-6)}`.toLowerCase();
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
    builtImageRecordId = imageRecord.id;
    await prisma.deployment.update({ where: { id: deploymentId }, data: { imageId: imageRecord.id } });

    const buildRes = await dockerService.buildImage({
      contextDir: cloneResult.sourceDir,
      dockerfilePath: dockerfileToUse,
      imageName,
      imageTag,
      signal: controller.signal,
      onLog: (lvl, msg) => {
        void log(7, lvl, msg);
      },
    });
    builtImageTag = buildRes.fullImageName;

    await prisma.dockerImage.update({
      where: { id: imageRecord.id },
      data: { buildStatus: 'Ready', digest: buildRes.digest, sizeBytes: buildRes.sizeBytes },
    });
    await log(7, 'success', `Built Docker image ${buildRes.fullImageName}`);
    await completeStage(7);

    // --------------------------------------------------------------
    // Stage 8: Image Validation
    // --------------------------------------------------------------
    await beginStage(8);
    await prisma.deployment.update({ where: { id: deploymentId }, data: { status: 'ImageValidation' } });
    const inspectedImage = await dockerService.inspectImage(buildRes.fullImageName);
    if (!inspectedImage.imageId) {
      throw new Error('Docker image failed integrity inspection');
    }
    await log(8, 'success', `Image validated (${inspectedImage.digest.slice(0, 24)})`);
    await completeStage(8);

    // --------------------------------------------------------------
    // Stage 9: Deployment (Container Startup)
    // --------------------------------------------------------------
    await beginStage(9);
    await prisma.deployment.update({ where: { id: deploymentId }, data: { status: 'ContainerStartup' } });
    const hostPort = await allocateHostPort();
    const containerName = `dz-${project.slug}-${executionId.slice(-8)}`.replace(/[^a-zA-Z0-9_.-]/g, '-');

    const { containerId } = await dockerService.startContainer({
      containerName,
      image: buildRes.fullImageName,
      internalPort: detection.internalPort,
      hostPort,
      envVars: {
        ...envBundle.envMap,
        PORT: String(detection.internalPort),
        NODE_ENV: pipeline.environment === 'development' ? 'development' : 'production',
      },
      workspaceDir,
    });
    startedContainerId = containerId;

    const ctr = await prisma.container.create({
      data: {
        deploymentId,
        containerId,
        imageName: buildRes.fullImageName,
        internalPort: detection.internalPort,
        hostPort,
        status: 'Running',
        healthStatus: 'Starting',
        memoryLimitMb: Number.parseInt(env.CONTAINER_MEMORY_LIMIT, 10) || 512,
      },
    });
    createdContainerRecordId = ctr.id;

    await prisma.deployment.update({
      where: { id: deploymentId },
      data: {
        containerId,
        internalPort: detection.internalPort,
        healthCheckPath: detection.healthCheckPath,
      },
    });
    await log(9, 'success', `Started container ${containerId} on internal :${detection.internalPort}`);
    await completeStage(9);

    // --------------------------------------------------------------
    // Stage 10: Health Check
    // --------------------------------------------------------------
    await beginStage(10);
    await prisma.deployment.update({ where: { id: deploymentId }, data: { status: 'HealthCheck' } });
    const health = await waitForContainerHealthy({
      hostPort,
      healthCheckPath: detection.healthCheckPath,
      containerId,
      signal: controller.signal,
      onAttempt: (attempt, _code, detail) => {
        void log(10, 'info', `Probe #${attempt}: ${detail}`);
      },
    });

    if (!health.healthy) {
      await prisma.container.update({
        where: { id: ctr.id },
        data: { healthStatus: 'Unhealthy', status: 'Failed' },
      });
      throw new Error(`Health check failed: ${health.error}`);
    }

    await prisma.container.update({
      where: { id: ctr.id },
      data: { healthStatus: 'Healthy', status: 'Running' },
    });

    // Stop superseded containers on same project/env
    const previous = await prisma.container.findMany({
      where: {
        status: 'Running',
        deployment: {
          projectId: project.id,
          environment: pipeline.environment,
          id: { not: deploymentId },
        },
      },
    });
    for (const oldCtr of previous) {
      await dockerService.stopContainer(oldCtr.containerId).catch(() => {});
      await prisma.container
        .update({ where: { id: oldCtr.id }, data: { status: 'Stopped', healthStatus: 'Unknown', cpuPercent: 0 } })
        .catch(() => {});
    }

    await log(10, 'success', `HTTP health check passed (status ${health.statusCode})`);
    await completeStage(10);

    // --------------------------------------------------------------
    // Stage 11: Deployment Success
    // --------------------------------------------------------------
    await beginStage(11);
    const totalSec = Math.max(1, Math.round((Date.now() - startedAtMs) / 1000));
    const deploymentUrl = `${env.PROXY_BASE_URL.replace(/\/$/, '')}/apps/${project.slug}`;

    await prisma.deployment.update({
      where: { id: deploymentId },
      data: {
        status: 'Success',
        buildDuration: totalSec,
        deploymentUrl,
        completedAt: new Date(),
      },
    });
    logStreamBus.emitStatus(deploymentId, { status: 'Success' });

    await prisma.pipelineExecution.update({
      where: { id: executionId },
      data: {
        status: 'Success',
        currentStage: 'Deployment Success',
        duration: totalSec,
        completedAt: new Date(),
      },
    });

    await log(11, 'success', `Pipeline completed in ${totalSec}s — Live at ${deploymentUrl}`);
    await completeStage(11);
    pipelineStreamBus.emitStatus(executionId, {
      status: 'Success',
      currentStage: 'Deployment Success',
    });

    await logActivity({
      userId,
      projectId: project.id,
      action: 'pipeline.succeeded',
      description: `CI/CD pipeline "${pipeline.name}" succeeded in ${totalSec}s (${cloneResult.commitHash})`,
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Pipeline execution failed';
    const isCanceled = controller.signal.aborted || /canceled/i.test(reason);
    const finalExecStatus = isCanceled ? 'Canceled' : 'Failed';
    const totalSec = Math.max(1, Math.round((Date.now() - startedAtMs) / 1000));

    await log(activeStageOrder, 'error', `Stage "${PIPELINE_STAGE_NAMES[activeStageOrder - 1]}" failed: ${reason}`);

    const failedStage = stageByOrder.get(activeStageOrder);
    if (failedStage) {
      await prisma.pipelineStage
        .update({
          where: { id: failedStage.id },
          data: {
            status: isCanceled ? 'Canceled' : 'Failed',
            completedAt: new Date(),
            errorMessage: reason,
          },
        })
        .catch(() => {});
      pipelineStreamBus.emitStage(executionId, {
        executionId,
        stageId: failedStage.id,
        stageOrder: activeStageOrder,
        stageName: failedStage.stageName,
        status: isCanceled ? 'Canceled' : 'Failed',
        errorMessage: reason,
      });
    }

    // Mark remaining pending stages as Skipped
    for (const st of stages) {
      if (st.stageOrder > activeStageOrder) {
        await prisma.pipelineStage
          .update({
            where: { id: st.id },
            data: { status: 'Skipped' },
          })
          .catch(() => {});
      }
    }

    if (builtImageRecordId) {
      await prisma.dockerImage
        .update({ where: { id: builtImageRecordId }, data: { buildStatus: 'Failed' } })
        .catch(() => {});
    }
    if (startedContainerId) {
      await dockerService.removeContainer(startedContainerId).catch(() => {});
    }
    if (createdContainerRecordId) {
      await prisma.container.delete({ where: { id: createdContainerRecordId } }).catch(() => {});
    }
    if (builtImageTag && activeStageOrder > 7) {
      await dockerService.removeImage(builtImageTag).catch(() => {});
    }

    if (deploymentId) {
      await prisma.deployment
        .update({
          where: { id: deploymentId },
          data: {
            status: isCanceled ? 'Canceled' : 'Failed',
            failingStage: PIPELINE_STAGE_NAMES[activeStageOrder - 1],
            errorMessage: reason,
            errorSummary: `[${PIPELINE_STAGE_NAMES[activeStageOrder - 1]}] ${reason}`,
            buildDuration: totalSec,
            completedAt: new Date(),
          },
        })
        .catch(() => {});
      logStreamBus.emitStatus(deploymentId, {
        status: isCanceled ? 'Canceled' : 'Failed',
        failingStage: PIPELINE_STAGE_NAMES[activeStageOrder - 1],
        errorMessage: reason,
      });
    }

    await prisma.pipelineExecution
      .update({
        where: { id: executionId },
        data: {
          status: finalExecStatus,
          duration: totalSec,
          failureReason: reason,
          completedAt: new Date(),
        },
      })
      .catch(() => {});

    pipelineStreamBus.emitStatus(executionId, {
      status: finalExecStatus,
      currentStage: PIPELINE_STAGE_NAMES[activeStageOrder - 1],
      failureReason: reason,
    });

    await logActivity({
      userId,
      projectId: project.id,
      action: isCanceled ? 'pipeline.canceled' : 'pipeline.failed',
      description: `CI/CD pipeline "${pipeline.name}" ${finalExecStatus.toLowerCase()} at ${PIPELINE_STAGE_NAMES[activeStageOrder - 1]}: ${reason}`,
    });

    logger.warn('Pipeline execution terminated', {
      executionId,
      stage: PIPELINE_STAGE_NAMES[activeStageOrder - 1],
      reason,
    });
  } finally {
    runningExecutionControllers.delete(executionId);
    await cleanupWorkspace(workspaceDir);
  }
}

export function launchPipelineExecution(executionId: string, userId: string): void {
  void runPipelineExecution(executionId, userId);
}
