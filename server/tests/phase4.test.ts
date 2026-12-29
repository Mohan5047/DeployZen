import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { promisify } from 'node:util';
import type { PrismaClient } from '@prisma/client';
import request from 'supertest';

const execFileAsync = promisify(execFile);

process.env.NODE_ENV = 'test';
process.env.PORT = '4099';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/deployzen_test';
process.env.JWT_SECRET = 'phase4_test_jwt_secret_key_that_is_definitely_over_32_characters';
process.env.ENCRYPTION_KEY = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';
process.env.CORS_ORIGIN = 'http://localhost:5173';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.ALLOW_LOCAL_REPOS = 'true';
process.env.PORT_RANGE_START = '36100';
process.env.PORT_RANGE_END = '36199';
process.env.HEALTHCHECK_TIMEOUT_MS = '6000';
process.env.PROXY_BASE_URL = 'http://127.0.0.1:4099';
process.env.GITHUB_CLIENT_ID = 'dz_test_github_client_id';
process.env.GITHUB_CLIENT_SECRET = 'dz_test_github_client_secret_value';
process.env.GITHUB_CALLBACK_URL = 'http://127.0.0.1:4099/api/github/oauth/callback';
process.env.GITHUB_WEBHOOK_SECRET = 'dz_phase4_global_webhook_hmac_secret';

type Row = Record<string, any>;

function createPhase4InMemoryPrisma(): PrismaClient {
  const users: Row[] = [];
  const githubConnections: Row[] = [];
  const repositories: Row[] = [];
  const pipelines: Row[] = [];
  const pipelineExecutions: Row[] = [];
  const pipelineStages: Row[] = [];
  const pipelineLogs: Row[] = [];
  const webhookEvents: Row[] = [];
  const projects: Row[] = [];
  const dockerImages: Row[] = [];
  const deployments: Row[] = [];
  const deploymentLogs: Row[] = [];
  const containers: Row[] = [];
  const envVars: Row[] = [];
  const activities: Row[] = [];

  let seq = 1;
  const nextId = (prefix: string) => `${prefix}_${seq++}`;

  const pick = (row: Row, select?: Row): Row => {
    if (!select) return { ...row };
    const out: Row = {};
    for (const [k, v] of Object.entries(select)) {
      if (v) out[k] = row[k];
    }
    return out;
  };

  const hydrateExecution = (ex: Row, include?: Row): Row => {
    const out: Row = { ...ex };
    const pipe = pipelines.find((p) => p.id === ex.pipelineId);
    const proj = pipe ? projects.find((p) => p.id === pipe.projectId) : null;
    const repo = pipe ? repositories.find((r) => r.id === pipe.repositoryId) : null;
    const stages = pipelineStages
      .filter((s) => s.executionId === ex.id)
      .sort((a, b) => a.stageOrder - b.stageOrder);
    const logs = pipelineLogs
      .filter((l) => l.executionId === ex.id)
      .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
    const dep = ex.deploymentId ? deployments.find((d) => d.id === ex.deploymentId) ?? null : null;

    if (include?.stages) out.stages = stages;
    if (include?.logs) out.logs = logs;
    if (include?.pipeline && pipe) {
      out.pipeline = {
        ...pipe,
        ...(include.pipeline.include?.project || include.pipeline.select?.project ? { project: proj } : {}),
        ...(include.pipeline.include?.repository || include.pipeline.select?.repository ? { repository: repo } : {}),
      };
    }
    if (include?.deployment) {
      if (!dep) {
        out.deployment = null;
      } else {
        const img = dep.imageId ? dockerImages.find((i) => i.id === dep.imageId) ?? null : null;
        const ctr = containers.find((c) => c.deploymentId === dep.id) ?? null;
        out.deployment = {
          ...dep,
          dockerImage: img,
          container: ctr,
        };
      }
    }
    return out;
  };

  const hydratePipeline = (p: Row, include?: Row): Row => {
    const out: Row = { ...p };
    const proj = projects.find((pr) => pr.id === p.projectId) ?? null;
    const repo = repositories.find((r) => r.id === p.repositoryId) ?? null;
    if (include?.project) out.project = proj;
    if (include?.repository) out.repository = repo;
    if (include?.executions) {
      const execs = pipelineExecutions
        .filter((ex) => ex.pipelineId === p.id)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, include.executions.take ?? 50)
        .map((ex) => hydrateExecution(ex, include.executions.include));
      out.executions = execs;
    }
    return out;
  };

  const hydrateDeployment = (d: Row, include?: Row): Row => {
    const out: Row = { ...d };
    const proj = projects.find((p) => p.id === d.projectId);
    const img = d.imageId ? dockerImages.find((i) => i.id === d.imageId) ?? null : null;
    const ctr = containers.find((c) => c.deploymentId === d.id) ?? null;
    const logs = deploymentLogs
      .filter((l) => l.deploymentId === d.id)
      .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
    if (include?.project && proj) out.project = proj;
    if (include?.dockerImage) out.dockerImage = img;
    if (include?.container) out.container = ctr;
    if (include?.deploymentLogs) out.deploymentLogs = logs;
    return out;
  };

  const client = {
    $connect: async () => {},
    $disconnect: async () => {},
    user: {
      findUnique: async ({ where, select }: any) => {
        const u = users.find((x) => (where.id ? x.id === where.id : x.email === where.email));
        return u ? pick(u, select) : null;
      },
      create: async ({ data, select }: any) => {
        const now = new Date();
        const row = { id: nextId('usr'), avatar: null, bio: null, timezone: 'UTC', createdAt: now, updatedAt: now, ...data };
        users.push(row);
        return pick(row, select);
      },
    },
    gitHubConnection: {
      findUnique: async ({ where }: any) =>
        githubConnections.find((c) => (where.id ? c.id === where.id : c.userId === where.userId)) ?? null,
      upsert: async ({ where, update, create }: any) => {
        const idx = githubConnections.findIndex((c) => c.userId === where.userId);
        const now = new Date();
        if (idx >= 0) {
          githubConnections[idx] = { ...githubConnections[idx], ...update, updatedAt: now };
          return githubConnections[idx];
        }
        const row = { id: nextId('ghc'), createdAt: now, updatedAt: now, ...create };
        githubConnections.push(row);
        return row;
      },
      delete: async ({ where }: any) => {
        const idx = githubConnections.findIndex((c) => c.userId === where.userId || c.id === where.id);
        const [removed] = githubConnections.splice(idx, 1);
        return removed;
      },
    },
    repository: {
      findMany: async ({ where = {}, include, select }: any) => {
        const list = repositories.filter((r) => {
          if (where.userId && r.userId !== where.userId) return false;
          if (where.fullName && r.fullName !== where.fullName) return false;
          if (Array.isArray(where.OR)) {
            const ok = where.OR.some((cond: Row) => {
              if (cond.name?.contains && r.name.toLowerCase().includes(cond.name.contains.toLowerCase())) return true;
              if (cond.fullName?.contains && r.fullName.toLowerCase().includes(cond.fullName.contains.toLowerCase())) return true;
              if (cond.description?.contains && (r.description || '').toLowerCase().includes(cond.description.contains.toLowerCase())) return true;
              return false;
            });
            if (!ok) return false;
          }
          return true;
        });
        return list.map((r) => {
          if (select) return pick(r, select);
          const out: Row = { ...r };
          if (include?.pipelines) {
            out.pipelines = pipelines
              .filter((p) => p.repositoryId === r.id)
              .map((p) => hydratePipeline(p, include.pipelines.include));
          }
          return out;
        });
      },
      findFirst: async ({ where, include }: any) => {
        const r = repositories.find((x) => {
          if (where.id && x.id !== where.id) return false;
          if (where.userId && x.userId !== where.userId) return false;
          if (Array.isArray(where.OR)) {
            return where.OR.some(
              (c: Row) =>
                (c.repositoryUrl && x.repositoryUrl === c.repositoryUrl) ||
                (c.fullName && x.fullName === c.fullName)
            );
          }
          return true;
        });
        if (!r) return null;
        return {
          ...r,
          ...(include?.pipelines
            ? {
                pipelines: pipelines
                  .filter((p) => p.repositoryId === r.id)
                  .map((p) => hydratePipeline(p, include.pipelines.include)),
              }
            : {}),
        };
      },
      upsert: async ({ where, update, create }: any) => {
        const idx = repositories.findIndex(
          (r) =>
            where.userId_fullName &&
            r.userId === where.userId_fullName.userId &&
            r.fullName === where.userId_fullName.fullName
        );
        const now = new Date();
        if (idx >= 0) {
          repositories[idx] = { ...repositories[idx], ...update, updatedAt: now };
          return repositories[idx];
        }
        const row = { id: nextId('repo'), createdAt: now, updatedAt: now, ...create };
        repositories.push(row);
        return row;
      },
      create: async ({ data }: any) => {
        const now = new Date();
        const row = { id: nextId('repo'), createdAt: now, updatedAt: now, ...data };
        repositories.push(row);
        return row;
      },
    },
    project: {
      findFirst: async ({ where }: any) =>
        projects.find((p) => {
          if (where.id && p.id !== where.id) return false;
          if (where.userId && p.userId !== where.userId) return false;
          if (where.slug && p.slug !== where.slug) return false;
          if (where.repositoryUrl && p.repositoryUrl !== where.repositoryUrl) return false;
          return true;
        }) ?? null,
      create: async ({ data }: any) => {
        const now = new Date();
        const row = {
          id: nextId('prj'),
          dockerfilePath: 'Dockerfile',
          healthCheckPath: '/',
          createdAt: now,
          updatedAt: now,
          ...data,
        };
        projects.push(row);
        return row;
      },
    },
    pipeline: {
      findMany: async ({ where = {}, include }: any) =>
        pipelines
          .filter((p) => {
            if (where.projectId && p.projectId !== where.projectId) return false;
            const proj = projects.find((pr) => pr.id === p.projectId);
            if (where.project?.userId && proj?.userId !== where.project.userId) return false;
            return true;
          })
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .map((p) => hydratePipeline(p, include)),
      findFirst: async ({ where, include }: any) => {
        const pipe = pipelines.find((p) => {
          if (where.id && p.id !== where.id) return false;
          if (where.projectId && p.projectId !== where.projectId) return false;
          if (where.branch && p.branch !== where.branch) return false;
          const proj = projects.find((pr) => pr.id === p.projectId);
          if (where.project?.userId && proj?.userId !== where.project.userId) return false;
          return true;
        });
        return pipe ? hydratePipeline(pipe, include) : null;
      },
      upsert: async ({ where, update, create }: any) => {
        const idx = pipelines.findIndex(
          (p) =>
            where.projectId_branch &&
            p.projectId === where.projectId_branch.projectId &&
            p.branch === where.projectId_branch.branch
        );
        const now = new Date();
        if (idx >= 0) {
          pipelines[idx] = { ...pipelines[idx], ...update, updatedAt: now };
          return pipelines[idx];
        }
        const row = { id: nextId('pipe'), createdAt: now, updatedAt: now, ...create };
        pipelines.push(row);
        return row;
      },
      create: async ({ data, include }: any) => {
        const now = new Date();
        const row = { id: nextId('pipe'), webhookSecretEncrypted: null, createdAt: now, updatedAt: now, ...data };
        pipelines.push(row);
        return hydratePipeline(row, include);
      },
      update: async ({ where, data, include }: any) => {
        const idx = pipelines.findIndex((p) => p.id === where.id);
        pipelines[idx] = { ...pipelines[idx], ...data, updatedAt: new Date() };
        return hydratePipeline(pipelines[idx], include);
      },
    },
    pipelineExecution: {
      findUnique: async ({ where, include }: any) => {
        const ex = pipelineExecutions.find(
          (x) => (where.id && x.id === where.id) || (where.deliveryId && x.deliveryId === where.deliveryId)
        );
        return ex ? hydrateExecution(ex, include) : null;
      },
      findFirst: async ({ where, include }: any) => {
        const ex = pipelineExecutions.find((x) => {
          if (where.id && x.id !== where.id) return false;
          if (where.pipelineId && x.pipelineId !== where.pipelineId) return false;
          if (where.commitHash && x.commitHash !== where.commitHash) return false;
          if (where.status?.in && !where.status.in.includes(x.status)) return false;
          const pipe = pipelines.find((p) => p.id === x.pipelineId);
          const proj = pipe ? projects.find((pr) => pr.id === pipe.projectId) : null;
          if (where.pipeline?.project?.userId && proj?.userId !== where.pipeline.project.userId) return false;
          return true;
        });
        return ex ? hydrateExecution(ex, include) : null;
      },
      findMany: async ({ where = {}, include, take = 30 }: any) =>
        pipelineExecutions
          .filter((x) => {
            if (where.pipelineId && x.pipelineId !== where.pipelineId) return false;
            const pipe = pipelines.find((p) => p.id === x.pipelineId);
            const proj = pipe ? projects.find((pr) => pr.id === pipe.projectId) : null;
            if (where.pipeline?.project?.userId && proj?.userId !== where.pipeline.project.userId) return false;
            return true;
          })
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .slice(0, take)
          .map((x) => hydrateExecution(x, include)),
      create: async ({ data }: any) => {
        const now = new Date();
        const row = {
          id: nextId('exec'),
          deploymentId: null,
          duration: 0,
          failureReason: null,
          startedAt: now,
          completedAt: null,
          createdAt: now,
          updatedAt: now,
          ...data,
        };
        pipelineExecutions.push(row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const idx = pipelineExecutions.findIndex((x) => x.id === where.id);
        pipelineExecutions[idx] = { ...pipelineExecutions[idx], ...data, updatedAt: new Date() };
        return pipelineExecutions[idx];
      },
    },
    pipelineStage: {
      create: async ({ data }: any) => {
        const row = {
          id: nextId('stg'),
          startedAt: null,
          completedAt: null,
          errorMessage: null,
          ...data,
        };
        pipelineStages.push(row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const idx = pipelineStages.findIndex((s) => s.id === where.id);
        pipelineStages[idx] = { ...pipelineStages[idx], ...data };
        return pipelineStages[idx];
      },
    },
    pipelineLog: {
      create: async ({ data }: any) => {
        const row = { id: nextId('plog'), timestamp: new Date(), ...data };
        pipelineLogs.push(row);
        return row;
      },
      findMany: async ({ where, include }: any) =>
        pipelineLogs
          .filter((l) => l.executionId === where.executionId)
          .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())
          .map((l) => ({
            ...l,
            ...(include?.stage
              ? { stage: pipelineStages.find((s) => s.id === l.stageId) ?? null }
              : {}),
          })),
    },
    webhookEvent: {
      findUnique: async ({ where }: any) =>
        webhookEvents.find((w) => w.deliveryId === where.deliveryId) ?? null,
      findMany: async ({ where = {}, include, take = 30 }: any) =>
        webhookEvents
          .filter((w) => {
            if (where.repository?.userId) {
              const repo = repositories.find((r) => r.id === w.repositoryId);
              if (!repo || repo.userId !== where.repository.userId) return false;
            }
            return true;
          })
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .slice(0, take)
          .map((w) => ({
            ...w,
            ...(include?.repository
              ? { repository: repositories.find((r) => r.id === w.repositoryId) ?? null }
              : {}),
          })),
      create: async ({ data }: any) => {
        const row = { id: nextId('wh'), createdAt: new Date(), ...data };
        webhookEvents.push(row);
        return row;
      },
    },
    dockerImage: {
      create: async ({ data }: any) => {
        const now = new Date();
        const row = { id: nextId('img'), digest: null, sizeBytes: 0, createdAt: now, updatedAt: now, ...data };
        dockerImages.push(row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const idx = dockerImages.findIndex((i) => i.id === where.id);
        dockerImages[idx] = { ...dockerImages[idx], ...data, updatedAt: new Date() };
        return dockerImages[idx];
      },
    },
    deployment: {
      findFirst: async ({ where, include }: any) => {
        const matched = deployments.find((d) => {
          const proj = projects.find((p) => p.id === d.projectId);
          if (where.id && d.id !== where.id) return false;
          if (where.project?.userId && proj?.userId !== where.project.userId) return false;
          if (where.container?.isNot === null && !containers.some((c) => c.deploymentId === d.id)) return false;
          if (Array.isArray(where.OR)) {
            return where.OR.some(
              (cond: Row) =>
                (cond.id && d.id === cond.id) || (cond.project?.slug && proj?.slug === cond.project.slug)
            );
          }
          return true;
        });
        return matched ? hydrateDeployment(matched, include) : null;
      },
      create: async ({ data, include }: any) => {
        const now = new Date();
        const row = { id: nextId('dep'), createdAt: now, updatedAt: now, ...data };
        deployments.push(row);
        return hydrateDeployment(row, include);
      },
      update: async ({ where, data, include }: any) => {
        const idx = deployments.findIndex((d) => d.id === where.id);
        deployments[idx] = { ...deployments[idx], ...data, updatedAt: new Date() };
        return hydrateDeployment(deployments[idx], include);
      },
    },
    deploymentLog: {
      create: async ({ data }: any) => {
        const row = { id: nextId('dlog'), timestamp: new Date(), ...data };
        deploymentLogs.push(row);
        return row;
      },
    },
    container: {
      findMany: async ({ where = {}, select }: any) => {
        const matched = containers.filter((c) => {
          if (where.status && c.status !== where.status) return false;
          const dep = deployments.find((d) => d.id === c.deploymentId);
          if (where.deployment?.projectId && dep?.projectId !== where.deployment.projectId) return false;
          if (where.deployment?.environment && dep?.environment !== where.deployment.environment) return false;
          if (where.deployment?.id?.not && dep?.id === where.deployment.id.not) return false;
          return true;
        });
        return matched.map((c) => (select ? pick(c, select) : c));
      },
      create: async ({ data }: any) => {
        const now = new Date();
        const row = { id: nextId('ctr'), cpuPercent: 0.4, memoryUsageMb: 36, createdAt: now, updatedAt: now, ...data };
        containers.push(row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const idx = containers.findIndex((c) => c.id === where.id);
        containers[idx] = { ...containers[idx], ...data, updatedAt: new Date() };
        return containers[idx];
      },
      delete: async ({ where }: any) => {
        const idx = containers.findIndex((c) => c.id === where.id);
        if (idx >= 0) containers.splice(idx, 1);
      },
    },
    environmentVariable: {
      findMany: async ({ where }: any) =>
        envVars.filter((e) => e.projectId === where.projectId && (!where.environment || e.environment === where.environment)),
      create: async ({ data }: any) => {
        const row = { id: nextId('env'), createdAt: new Date(), updatedAt: new Date(), ...data };
        envVars.push(row);
        return row;
      },
    },
    activity: {
      create: async ({ data }: any) => {
        const row = { id: nextId('act'), createdAt: new Date(), ...data };
        activities.push(row);
        return row;
      },
      findMany: async ({ where }: any) => activities.filter((a) => a.userId === where.userId),
    },
  };

  return client as unknown as PrismaClient;
}

async function createSampleGitRepo(dir: string) {
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(
    path.join(dir, 'package.json'),
    JSON.stringify({
      name: 'cicd-sample-vite',
      scripts: { lint: 'echo lint ok', test: 'echo tests ok', build: 'vite build' },
      dependencies: { react: '^19.0.0' },
      devDependencies: { vite: '^6.0.0' },
    }),
    'utf8'
  );
  await fs.writeFile(path.join(dir, 'vite.config.ts'), 'export default {};', 'utf8');
  await fs.writeFile(path.join(dir, 'index.html'), '<h1>CI/CD Deployed</h1>', 'utf8');

  await execFileAsync('git', ['init', '-b', 'main'], { cwd: dir });
  await execFileAsync('git', ['config', 'user.email', 'ci@deployzen.io'], { cwd: dir });
  await execFileAsync('git', ['config', 'user.name', 'DeployZen CI'], { cwd: dir });
  await execFileAsync('git', ['add', '.'], { cwd: dir });
  await execFileAsync('git', ['commit', '-m', 'feat: initial cicd app'], { cwd: dir });
}

describe('DeployZen Phase 4 GitHub Integration & Automated CI/CD Tests', () => {
  let app: ReturnType<typeof import('../src/app').createApp>;
  let setDockerDriver: typeof import('../src/services/docker.service').setDockerDriver;
  let resetDockerDriver: typeof import('../src/services/docker.service').resetDockerDriver;
  let setGitHubApiClient: typeof import('../src/services/github.service').setGitHubApiClient;
  let resetGitHubApiClient: typeof import('../src/services/github.service').resetGitHubApiClient;
  let verifyOAuthState: typeof import('../src/services/github.service').verifyOAuthState;
  let setPipelineCommandRunner: typeof import('../src/services/pipelineEngine.service').setPipelineCommandRunner;
  let resetPipelineCommandRunner: typeof import('../src/services/pipelineEngine.service').resetPipelineCommandRunner;
  let parseSafeCommand: typeof import('../src/services/pipelineEngine.service').parseSafeCommand;
  let computeGitHubSignature: typeof import('../src/services/webhook.service').computeGitHubSignature;

  let tempRoot = '';
  let repoDir = '';
  let tokenA = '';
  let tokenB = '';
  let importedRepoId = '';
  let importedProjectId = '';
  let pipelineId = '';
  let latestCommitSha = '';
  let failTestCommand = false;
  const liveServers = new Map<string, http.Server>();

  before(async () => {
    const dbMod = await import('../src/config/database');
    const dockerMod = await import('../src/services/docker.service');
    const ghMod = await import('../src/services/github.service');
    const engineMod = await import('../src/services/pipelineEngine.service');
    const hookMod = await import('../src/services/webhook.service');
    const appMod = await import('../src/app');

    dbMod.setPrismaClient(createPhase4InMemoryPrisma());
    setDockerDriver = dockerMod.setDockerDriver;
    resetDockerDriver = dockerMod.resetDockerDriver;
    setGitHubApiClient = ghMod.setGitHubApiClient;
    resetGitHubApiClient = ghMod.resetGitHubApiClient;
    verifyOAuthState = ghMod.verifyOAuthState;
    setPipelineCommandRunner = engineMod.setPipelineCommandRunner;
    resetPipelineCommandRunner = engineMod.resetPipelineCommandRunner;
    parseSafeCommand = engineMod.parseSafeCommand;
    computeGitHubSignature = hookMod.computeGitHubSignature;
    app = appMod.createApp();

    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dz-phase4-test-'));
    repoDir = path.join(tempRoot, 'sample-cicd-app');
    await createSampleGitRepo(repoDir);
    const { stdout } = await execFileAsync('git', ['rev-parse', 'HEAD'], { cwd: repoDir });
    latestCommitSha = stdout.trim();

    setGitHubApiClient({
      exchangeCodeForToken: async (code) => {
        if (code !== 'valid_oauth_code') throw new Error('Invalid OAuth code');
        return { accessToken: 'test_oauth_access_token_do_not_expose', scope: 'read:user,repo' };
      },
      getAuthenticatedUser: async () => ({
        id: '9001',
        login: 'octodev',
        name: 'Octo Dev',
        avatarUrl: 'https://avatars.githubusercontent.com/u/9001',
        profileUrl: 'https://github.com/octodev',
      }),
      listRepositories: async () => [
        {
          githubRepositoryId: '77701',
          name: 'sample-cicd-app',
          fullName: 'octodev/sample-cicd-app',
          repositoryUrl: repoDir,
          defaultBranch: 'main',
          visibility: 'private',
          description: 'Production Vite storefront connected to DeployZen CI/CD',
          language: 'TypeScript',
          updatedAt: new Date().toISOString(),
        },
        {
          githubRepositoryId: '77702',
          name: 'api-gateway',
          fullName: 'octodev/api-gateway',
          repositoryUrl: 'https://github.com/octodev/api-gateway.git',
          defaultBranch: 'main',
          visibility: 'public',
          description: 'Express REST gateway',
          language: 'TypeScript',
          updatedAt: new Date().toISOString(),
        },
      ],
      listBranches: async () => ['main', 'staging'],
      listCommits: async (_t, _fullName, branch) => [
        {
          hash: latestCommitSha,
          shortHash: latestCommitSha.slice(0, 7),
          message: `feat(${branch}): initial cicd app`,
          author: 'Octo Dev',
          date: new Date().toISOString(),
        },
      ],
      registerWebhook: async () => ({ webhookId: 501, active: true }),
    });

    setDockerDriver({
      checkAvailability: async () => ({
        available: true,
        daemonRunning: true,
        clientVersion: '27.3.1',
        serverVersion: '27.3.1',
        os: 'Alpine Linux',
        architecture: 'x86_64',
        cpus: 4,
        memoryTotalBytes: 8_000_000_000,
        containersRunning: liveServers.size,
        containersTotal: liveServers.size,
        imagesCount: 2,
        driver: 'overlay2',
      }),
      buildImage: async (opts) => {
        opts.onLog?.('info', `Building container image ${opts.imageName}:${opts.imageTag}`);
        return {
          imageId: `sha256:p4img_${Date.now()}`,
          fullImageName: `${opts.imageName}:${opts.imageTag}`,
          digest: `sha256:digest_p4_${Date.now()}`,
          sizeBytes: 38_000_000,
        };
      },
      inspectImage: async (ref) => ({
        imageId: `sha256:inspected_${ref}`,
        digest: 'sha256:verified_image_digest_phase4',
        sizeBytes: 38_000_000,
      }),
      startContainer: async (opts) => {
        const srv = http.createServer((req, res) => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, service: 'phase4-cicd', path: req.url }));
        });
        await new Promise<void>((resolve) => srv.listen(opts.hostPort, '127.0.0.1', () => resolve()));
        const containerId = `dz_p4_ctr_${opts.hostPort}`;
        liveServers.set(containerId, srv);
        return { containerId };
      },
      stopContainer: async (id) => {
        const srv = liveServers.get(id);
        if (srv) {
          await new Promise<void>((resolve) => srv.close(() => resolve()));
          liveServers.delete(id);
        }
      },
      startExistingContainer: async () => {},
      restartContainer: async () => {},
      removeContainer: async (id) => {
        const srv = liveServers.get(id);
        if (srv) {
          await new Promise<void>((resolve) => srv.close(() => resolve()));
          liveServers.delete(id);
        }
      },
      removeImage: async () => {},
      getContainerLogs: async () => ['[server] Phase 4 CI/CD app listening'],
      getContainerStats: async () => ({ cpuPercent: 0.4, memoryUsageMb: 36, memoryLimitMb: 512 }),
    });

    setPipelineCommandRunner(async (opts) => {
      opts.onLog?.('cmd', `$ ${opts.command}`);
      if (opts.command.includes('test') && failTestCommand) {
        opts.onLog?.('error', 'FAIL src/app.test.ts - assertion failed');
        throw new Error(`Command "${opts.command}" exited with code 1`);
      }
      opts.onLog?.('info', `Executed cleanly: ${opts.command} (secret=${opts.envVars?.CI_RUNTIME_SECRET || 'none'})`);
    });

    const regA = await request(app).post('/api/auth/register').send({
      name: 'Alice DevOps',
      email: 'alice.p4@deployzen.io',
      password: 'Password123',
    });
    tokenA = regA.body.token;

    const regB = await request(app).post('/api/auth/register').send({
      name: 'Bob Other',
      email: 'bob.p4@deployzen.io',
      password: 'Password123',
    });
    tokenB = regB.body.token;
  });

  after(async () => {
    for (const srv of liveServers.values()) {
      await new Promise<void>((resolve) => srv.close(() => resolve()));
    }
    liveServers.clear();
    resetDockerDriver?.();
    resetGitHubApiClient?.();
    resetPipelineCommandRunner?.();
    if (tempRoot) {
      await fs.rm(tempRoot, { recursive: true, force: true }).catch(() => {});
    }
  });

  it('connects GitHub account via signed OAuth state, blocks tampered state, and never exposes access tokens', async () => {
    const urlRes = await request(app)
      .get('/api/github/oauth/url')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(urlRes.status, 200);
    assert.ok(urlRes.body.url.includes('github.com/login/oauth/authorize'));
    assert.ok(urlRes.body.state);

    // Tampered OAuth state must be rejected
    assert.throws(() => verifyOAuthState(`${urlRes.body.state}tampered`), /Invalid GitHub OAuth state/);

    const exRes = await request(app)
      .post('/api/github/oauth/exchange')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ code: 'valid_oauth_code', state: urlRes.body.state });
    assert.equal(exRes.status, 200);
    assert.equal(exRes.body.connection.githubUsername, 'octodev');
    assert.equal(exRes.body.connection.encryptedAccessToken, undefined);
    assert.equal(JSON.stringify(exRes.body).includes('test_oauth_access_token_do_not_expose'), false);

    const statusRes = await request(app)
      .get('/api/github/status')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.body.connected, true);
    assert.equal(JSON.stringify(statusRes.body).includes('test_oauth_access_token_do_not_expose'), false);
  });

  it('lists/searches GitHub repositories, imports a repository with pipeline config, and returns branches & commits', async () => {
    const searchRes = await request(app)
      .get('/api/github/repos?search=sample-cicd')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.body.total, 1);
    assert.equal(searchRes.body.repositories[0].fullName, 'octodev/sample-cicd-app');

    const impRes = await request(app)
      .post('/api/github/repositories/import')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        githubRepositoryId: '77701',
        name: 'sample-cicd-app',
        fullName: 'octodev/sample-cicd-app',
        repositoryUrl: repoDir,
        defaultBranch: 'main',
        visibility: 'private',
        projectName: 'Sample CI/CD Storefront',
        framework: 'Vite',
        branch: 'main',
        installCommand: 'npm ci',
        lintCommand: 'npm run lint',
        testCommand: 'npm test',
        buildCommand: 'npm run build',
        startCommand: 'npm start',
        outputDir: 'dist',
        environment: 'production',
        autoDeploy: true,
      });

    assert.equal(impRes.status, 201);
    assert.equal(impRes.body.webhook.registered, true);
    importedRepoId = impRes.body.repository.id;
    importedProjectId = impRes.body.project.id;
    pipelineId = impRes.body.pipeline.id;

    // Seed a sensitive project variable so we verify log redaction across pipeline stages
    await request(app)
      .post(`/api/projects/${importedProjectId}/env`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        key: 'CI_RUNTIME_SECRET',
        value: 'ultra_sensitive_cicd_secret_777',
        environment: 'production',
        isSensitive: true,
      });

    const metaRes = await request(app)
      .get(`/api/github/repositories/${importedRepoId}?branch=main`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(metaRes.status, 200);
    assert.ok(metaRes.body.branches.includes('main'));
    assert.equal(metaRes.body.commits[0].hash, latestCommitSha);
    assert.equal(metaRes.body.commits[0].author, 'Octo Dev');
  });

  it('validates webhook HMAC signatures, rejects tampered requests, deduplicates retries, and triggers full 11-stage CI/CD pipeline', async () => {
    const pushPayload = {
      ref: 'refs/heads/main',
      after: latestCommitSha,
      repository: {
        id: 77701,
        name: 'sample-cicd-app',
        full_name: 'octodev/sample-cicd-app',
      },
      head_commit: {
        id: latestCommitSha,
        message: 'feat: deploy storefront via webhook',
        author: { name: 'Octo Dev' },
      },
    };
    const rawJson = JSON.stringify(pushPayload);
    const raw = Buffer.from(rawJson, 'utf8');

    // 1. Invalid HMAC signature -> 401 Unauthorized
    const badHook = await request(app)
      .post('/api/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('X-GitHub-Event', 'push')
      .set('X-GitHub-Delivery', 'deliv-bad-01')
      .set('X-Hub-Signature-256', 'sha256=0000000000000000000000000000000000000000000000000000000000000000')
      .send(rawJson);
    assert.equal(badHook.status, 401);

    // 2. Valid HMAC signature triggers 11-stage CI/CD execution
    const validSig = computeGitHubSignature(raw, process.env.GITHUB_WEBHOOK_SECRET!);
    const okHook = await request(app)
      .post('/api/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('X-GitHub-Event', 'push')
      .set('X-GitHub-Delivery', 'deliv-good-01')
      .set('X-Hub-Signature-256', validSig)
      .send(rawJson);
    assert.equal(okHook.status, 200);
    assert.equal(okHook.body.accepted, true);
    assert.equal(okHook.body.duplicate, false);
    assert.equal(okHook.body.triggeredExecutions.length, 1);

    // 3. Duplicate X-GitHub-Delivery replay must not start a duplicate pipeline
    const dupHook = await request(app)
      .post('/api/webhooks/github')
      .set('Content-Type', 'application/json')
      .set('X-GitHub-Event', 'push')
      .set('X-GitHub-Delivery', 'deliv-good-01')
      .set('X-Hub-Signature-256', validSig)
      .send(rawJson);
    assert.equal(dupHook.status, 200);
    assert.equal(dupHook.body.duplicate, true);
    assert.equal(dupHook.body.triggeredExecutions.length, 0);

    // Trigger live 11-stage execution against real git repo + Docker engine + health probe
    const execRes = await request(app)
      .post(`/api/pipelines/${pipelineId}/trigger`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        branch: 'main',
        commitHash: latestCommitSha,
        commitMessage: 'feat: verify 11-stage live engine',
        runEngine: true,
      });
    assert.equal(execRes.status, 201);
    const execId = execRes.body.execution.id;

    let completed: any = null;
    for (let i = 0; i < 40; i++) {
      const check = await request(app)
        .get(`/api/pipelines/executions/${execId}`)
        .set('Authorization', `Bearer ${tokenA}`);
      completed = check.body.execution;
      if (completed.status === 'Success' || completed.status === 'Failed') break;
      await new Promise((r) => setTimeout(r, 100));
    }

    assert.equal(completed.status, 'Success');
    assert.equal(completed.stages.length, 11);
    assert.ok(completed.stages.every((s: any) => s.status === 'Success'));
    assert.equal(completed.deployment.status, 'Success');
    assert.equal(completed.deployment.container.healthStatus, 'Healthy');

    // Verify logs persisted, scrubbed secrets, and streamed over SSE
    const logsRes = await request(app)
      .get(`/api/pipelines/executions/${execId}/logs`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(logsRes.status, 200);
    const logText = logsRes.body.logs.map((l: any) => l.message).join('\n');
    assert.ok(!logText.includes('ultra_sensitive_cicd_secret_777'));
    assert.ok(logText.includes('[REDACTED]') || logText.includes('Pipeline completed'));

    const sseRes = await request(app)
      .get(`/api/pipelines/executions/${execId}/logs/stream`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(sseRes.status, 200);
    assert.ok(sseRes.headers['content-type'].includes('text/event-stream'));
    assert.ok(sseRes.text.includes('event: stage'));
    assert.ok(sseRes.text.includes('event: log'));
    assert.ok(sseRes.text.includes('event: done'));

    // Verify live container responds behind reverse proxy
    const proxyPath = new URL(completed.deployment.deploymentUrl).pathname;
    const proxyRes = await request(app).get(`${proxyPath}/status`);
    assert.equal(proxyRes.status, 200);
    assert.equal(proxyRes.body.service, 'phase4-cicd');
  });

  it('handles test failures cleanly, blocks command injection, supports retry/cancel, generates Actions YAML, and enforces authorization', async () => {
    // 1. Unsafe shell injection characters must be rejected cleanly
    assert.throws(() => parseSafeCommand('npm test; rm -rf /'), /Blocked unsafe characters/);
    assert.throws(() => parseSafeCommand('curl http://evil.example'), /is not permitted/);

    // 2. Failing test stage stops pipeline at stage 5 and skips remaining stages
    failTestCommand = true;
    const trigFail = await request(app)
      .post(`/api/pipelines/${pipelineId}/trigger`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ runEngine: true });
    assert.equal(trigFail.status, 201);
    const failedExecId = trigFail.body.execution.id;

    let failedExec: any = null;
    for (let i = 0; i < 40; i++) {
      const check = await request(app)
        .get(`/api/pipelines/executions/${failedExecId}`)
        .set('Authorization', `Bearer ${tokenA}`);
      failedExec = check.body.execution;
      if (failedExec.status === 'Failed' || failedExec.status === 'Success') break;
      await new Promise((r) => setTimeout(r, 100));
    }
    failTestCommand = false;

    assert.equal(failedExec.status, 'Failed');
    assert.equal(failedExec.currentStage, 'Automated Testing');
    assert.ok(failedExec.stages.some((s: any) => s.stageName === 'Automated Testing' && s.status === 'Failed'));
    assert.ok(failedExec.stages.some((s: any) => s.stageName === 'Docker Image Build' && s.status === 'Skipped'));

    // 3. Retry & Cancel lifecycle
    const retryRes = await request(app)
      .post(`/api/pipelines/executions/${failedExecId}/retry`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ runEngine: false });
    assert.equal(retryRes.status, 201);
    assert.equal(retryRes.body.execution.triggerType, 'retry');
    assert.equal(retryRes.body.execution.status, 'Queued');

    const cancelRes = await request(app)
      .post(`/api/pipelines/executions/${retryRes.body.execution.id}/cancel`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.execution.status, 'Canceled');

    // 4. GitHub Actions workflow YAML generation uses secrets placeholders only
    const yamlRes = await request(app)
      .get(`/api/pipelines/${pipelineId}/workflow`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(yamlRes.status, 200);
    assert.equal(yamlRes.body.filename, '.github/workflows/deployzen-ci.yml');
    assert.ok(yamlRes.body.yaml.includes('npm test'));
    assert.ok(yamlRes.body.yaml.includes('${{ secrets.DEPLOYZEN_API_URL }}'));
    assert.ok(yamlRes.body.yaml.includes('${{ secrets.DEPLOYZEN_API_TOKEN }}'));
    assert.ok(!yamlRes.body.yaml.includes('ultra_sensitive_cicd_secret_777'));

    // 5. Cross-user authorization check: User B must be blocked (404)
    const bPipeline = await request(app)
      .get(`/api/pipelines/${pipelineId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    assert.equal(bPipeline.status, 404);

    const bRepo = await request(app)
      .get(`/api/github/repositories/${importedRepoId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    assert.equal(bRepo.status, 404);

    const bLogs = await request(app)
      .get(`/api/pipelines/executions/${failedExecId}/logs`)
      .set('Authorization', `Bearer ${tokenB}`);
    assert.equal(bLogs.status, 404);

    // 6. Webhook event audit trail & GitHub disconnect
    const hookAudit = await request(app)
      .get('/api/webhooks/events')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(hookAudit.status, 200);
    assert.ok(hookAudit.body.events.some((e: any) => e.deliveryId === 'deliv-good-01'));

    const discRes = await request(app)
      .delete('/api/github/disconnect')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(discRes.status, 200);
    assert.equal(discRes.body.disconnected, true);
  });
});
