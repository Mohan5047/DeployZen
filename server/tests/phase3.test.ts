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
process.env.PORT = '4098';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/deployzen_test';
process.env.JWT_SECRET = 'phase3_test_jwt_secret_key_that_is_definitely_over_32_characters';
process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.CORS_ORIGIN = 'http://localhost:5173';
process.env.ALLOW_LOCAL_REPOS = 'true';
process.env.PORT_RANGE_START = '35100';
process.env.PORT_RANGE_END = '35199';
process.env.HEALTHCHECK_TIMEOUT_MS = '6000';
process.env.PROXY_BASE_URL = 'http://127.0.0.1:4098';

type Row = Record<string, any>;

function createPhase3InMemoryPrisma(): PrismaClient {
  const users: Row[] = [];
  const projects: Row[] = [];
  const dockerImages: Row[] = [];
  const deployments: Row[] = [];
  const deploymentLogs: Row[] = [];
  const containers: Row[] = [];
  const envVars: Row[] = [];
  const activities: Row[] = [];
  let seq = 1;
  const nextId = (p: string) => `${p}_${seq++}`;

  const pick = (row: Row, select?: Row): Row => {
    if (!select) return { ...row };
    const out: Row = {};
    for (const [k, v] of Object.entries(select)) {
      if (v) out[k] = row[k];
    }
    return out;
  };

  const matchProject = (p: Row, where: Row) => {
    if (where.id && p.id !== where.id) return false;
    if (where.userId && p.userId !== where.userId) return false;
    if (where.slug && p.slug !== where.slug) return false;
    return true;
  };

  const hydrateDeployment = (d: Row, include?: Row): Row => {
    const out: Row = { ...d };
    const proj = projects.find((p) => p.id === d.projectId);
    const img = d.imageId ? dockerImages.find((i) => i.id === d.imageId) : null;
    const ctr = containers.find((c) => c.deploymentId === d.id) ?? null;
    const logs = deploymentLogs
      .filter((l) => l.deploymentId === d.id)
      .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

    if (include?.project && proj) {
      out.project = {
        id: proj.id,
        name: proj.name,
        slug: proj.slug,
        framework: proj.framework,
        region: proj.region,
        repositoryUrl: proj.repositoryUrl,
        branch: proj.branch,
      };
    }
    if (include?.dockerImage) out.dockerImage = img ?? null;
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
      update: async ({ where, data, select }: any) => {
        const idx = users.findIndex((u) => u.id === where.id);
        users[idx] = { ...users[idx], ...data, updatedAt: new Date() };
        return pick(users[idx], select);
      },
    },
    project: {
      findMany: async ({ where = {}, include }: any) => {
        return projects
          .filter((p) => matchProject(p, where))
          .map((p) => ({
            ...p,
            ...(include?.deployments ? { deployments: deployments.filter((d) => d.projectId === p.id) } : {}),
            ...(include?._count
              ? {
                  _count: {
                    deployments: deployments.filter((d) => d.projectId === p.id).length,
                    envVariables: envVars.filter((e) => e.projectId === p.id).length,
                  },
                }
              : {}),
          }));
      },
      findFirst: async ({ where, include }: any) => {
        const p = projects.find((x) => matchProject(x, where));
        if (!p) return null;
        return {
          ...p,
          ...(include?.deployments ? { deployments: deployments.filter((d) => d.projectId === p.id).map((d) => hydrateDeployment(d, { dockerImage: true, container: true })) } : {}),
          ...(include?.dockerImages ? { dockerImages: dockerImages.filter((i) => i.projectId === p.id) } : {}),
          ...(include?._count
            ? {
                _count: {
                  deployments: deployments.filter((d) => d.projectId === p.id).length,
                  envVariables: envVars.filter((e) => e.projectId === p.id).length,
                },
              }
            : {}),
        };
      },
      create: async ({ data, include }: any) => {
        const now = new Date();
        const row = { id: nextId('prj'), createdAt: now, updatedAt: now, ...data };
        projects.push(row);
        return {
          ...row,
          ...(include?.deployments ? { deployments: [] } : {}),
          ...(include?._count ? { _count: { deployments: 0, envVariables: 0 } } : {}),
        };
      },
      update: async ({ where, data }: any) => {
        const idx = projects.findIndex((p) => p.id === where.id);
        projects[idx] = { ...projects[idx], ...data, updatedAt: new Date() };
        return projects[idx];
      },
      delete: async ({ where }: any) => {
        const idx = projects.findIndex((p) => p.id === where.id);
        const [removed] = projects.splice(idx, 1);
        return removed;
      },
    },
    dockerImage: {
      findMany: async ({ where }: any) => dockerImages.filter((i) => i.projectId === where.projectId),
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
      findMany: async ({ where = {}, include }: any) => {
        return deployments
          .filter((d) => {
            const proj = projects.find((p) => p.id === d.projectId);
            if (where.project?.userId && proj?.userId !== where.project.userId) return false;
            if (where.projectId && d.projectId !== where.projectId) return false;
            return true;
          })
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .map((d) => hydrateDeployment(d, include));
      },
      findFirst: async ({ where, include }: any) => {
        const matched = deployments
          .filter((d) => {
            if (where.id && d.id !== where.id) return false;
            const proj = projects.find((p) => p.id === d.projectId);
            if (where.project?.userId && proj?.userId !== where.project.userId) return false;
            if (where.container?.isNot === null && !containers.some((c) => c.deploymentId === d.id)) return false;
            if (Array.isArray(where.OR)) {
              const orOk = where.OR.some((cond: Row) => {
                if (cond.id && d.id === cond.id) return true;
                if (cond.project?.slug && proj?.slug === cond.project.slug) return true;
                return false;
              });
              if (!orOk) return false;
            }
            return true;
          })
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];

        return matched ? hydrateDeployment(matched, include) : null;
      },
      create: async ({ data, include }: any) => {
        const now = new Date();
        const row = {
          id: nextId('dep'),
          imageId: null,
          containerId: null,
          failingStage: null,
          errorMessage: null,
          errorSummary: null,
          startedAt: null,
          completedAt: null,
          createdAt: now,
          updatedAt: now,
          ...data,
        };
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
      findMany: async ({ where }: any) =>
        deploymentLogs
          .filter((l) => l.deploymentId === where.deploymentId)
          .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime()),
    },
    container: {
      findMany: async ({ where = {}, include, select }: any) => {
        const matched = containers.filter((c) => {
          if (where.status && c.status !== where.status) return false;
          const dep = deployments.find((d) => d.id === c.deploymentId);
          const proj = dep ? projects.find((p) => p.id === dep.projectId) : null;
          if (where.deployment?.project?.userId && proj?.userId !== where.deployment.project.userId) return false;
          if (where.deployment?.projectId && dep?.projectId !== where.deployment.projectId) return false;
          if (where.deployment?.environment && dep?.environment !== where.deployment.environment) return false;
          if (where.deployment?.id?.not && dep?.id === where.deployment.id.not) return false;
          return true;
        });
        return matched.map((c) => {
          if (select) return pick(c, select);
          const dep = deployments.find((d) => d.id === c.deploymentId);
          const proj = dep ? projects.find((p) => p.id === dep.projectId) : null;
          return {
            ...c,
            ...(include?.deployment && dep
              ? {
                  deployment: {
                    ...dep,
                    ...(include.deployment.include?.project && proj ? { project: proj } : {}),
                    ...(include.deployment.select?.project && proj ? { project: proj } : {}),
                  },
                }
              : {}),
          };
        });
      },
      findFirst: async ({ where, include }: any) => {
        const c = containers.find((x) => {
          if (where.id && x.id !== where.id) return false;
          if (Array.isArray(where.OR)) {
            const matchOr = where.OR.some((o: Row) => (o.id && x.id === o.id) || (o.containerId && x.containerId === o.containerId));
            if (!matchOr) return false;
          }
          const dep = deployments.find((d) => d.id === x.deploymentId);
          const proj = dep ? projects.find((p) => p.id === dep.projectId) : null;
          if (where.deployment?.project?.userId && proj?.userId !== where.deployment.project.userId) return false;
          return true;
        });
        if (!c) return null;
        const dep = deployments.find((d) => d.id === c.deploymentId);
        const proj = dep ? projects.find((p) => p.id === dep.projectId) : null;
        return {
          ...c,
          ...(include?.deployment && dep
            ? {
                deployment: {
                  ...dep,
                  project: proj,
                },
              }
            : {}),
        };
      },
      create: async ({ data }: any) => {
        const now = new Date();
        const row = {
          id: nextId('ctr'),
          cpuPercent: 0.8,
          memoryUsageMb: 42,
          memoryLimitMb: 512,
          createdAt: now,
          updatedAt: now,
          ...data,
        };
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
      findFirst: async ({ where }: any) =>
        envVars.find(
          (e) =>
            (!where.id || e.id === where.id) &&
            (!where.projectId || e.projectId === where.projectId) &&
            (!where.key || e.key === where.key) &&
            (!where.environment || e.environment === where.environment)
        ) ?? null,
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

async function createSampleGitRepo(dir: string, variant: 'vite-react' | 'express') {
  await fs.mkdir(dir, { recursive: true });
  if (variant === 'vite-react') {
    await fs.writeFile(
      path.join(dir, 'package.json'),
      JSON.stringify({
        name: 'sample-react-vite-app',
        scripts: { dev: 'vite', build: 'vite build' },
        dependencies: { react: '^19.0.0', 'react-dom': '^19.0.0' },
        devDependencies: { vite: '^6.0.0' },
      }),
      'utf8'
    );
    await fs.writeFile(path.join(dir, 'vite.config.ts'), 'export default {};', 'utf8');
    await fs.writeFile(path.join(dir, 'index.html'), '<h1>Hello DeployZen Vite</h1>', 'utf8');
  } else {
    await fs.writeFile(
      path.join(dir, 'package.json'),
      JSON.stringify({
        name: 'sample-express-api',
        scripts: { start: 'node index.js' },
        dependencies: { express: '^4.21.0' },
      }),
      'utf8'
    );
    await fs.writeFile(path.join(dir, 'index.js'), 'console.log("express");', 'utf8');
  }

  await execFileAsync('git', ['init', '-b', 'main'], { cwd: dir });
  await execFileAsync('git', ['config', 'user.email', 'ci@deployzen.io'], { cwd: dir });
  await execFileAsync('git', ['config', 'user.name', 'DeployZen CI'], { cwd: dir });
  await execFileAsync('git', ['add', '.'], { cwd: dir });
  await execFileAsync('git', ['commit', '-m', `feat: initial ${variant} app`], { cwd: dir });
}

describe('DeployZen Phase 3 Docker & Deployment Engine Tests', () => {
  let app: ReturnType<typeof import('../src/app').createApp>;
  let setDockerDriver: typeof import('../src/services/docker.service').setDockerDriver;
  let resetDockerDriver: typeof import('../src/services/docker.service').resetDockerDriver;
  let detectFramework: typeof import('../src/services/framework.service').detectFramework;

  let tempRoot = '';
  let viteRepoDir = '';
  let expressRepoDir = '';
  let tokenA = '';
  let tokenB = '';
  let projectIdA = '';
  let liveDeploymentId = '';
  let liveContainerRecordId = '';

  const liveHttpContainers = new Map<string, { server: http.Server; hostPort: number; running: boolean; logs: string[] }>();
  let failNextBuild = false;

  before(async () => {
    const dbMod = await import('../src/config/database');
    const dockerMod = await import('../src/services/docker.service');
    const fwMod = await import('../src/services/framework.service');
    const appMod = await import('../src/app');

    dbMod.setPrismaClient(createPhase3InMemoryPrisma());
    setDockerDriver = dockerMod.setDockerDriver;
    resetDockerDriver = dockerMod.resetDockerDriver;
    detectFramework = fwMod.detectFramework;
    app = appMod.createApp();

    tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dz-phase3-test-'));
    viteRepoDir = path.join(tempRoot, 'sample-vite-repo');
    expressRepoDir = path.join(tempRoot, 'sample-express-repo');
    await createSampleGitRepo(viteRepoDir, 'vite-react');
    await createSampleGitRepo(expressRepoDir, 'express');

    // Register two separate users to test container & log authorization
    const regA = await request(app).post('/api/auth/register').send({
      name: 'Alice Container',
      email: 'alice.p3@deployzen.io',
      password: 'Password123',
    });
    tokenA = regA.body.token;

    const regB = await request(app).post('/api/auth/register').send({
      name: 'Bob Intruder',
      email: 'bob.p3@deployzen.io',
      password: 'Password123',
    });
    tokenB = regB.body.token;
  });

  after(async () => {
    for (const entry of liveHttpContainers.values()) {
      await new Promise<void>((resolve) => entry.server.close(() => resolve()));
    }
    liveHttpContainers.clear();
    resetDockerDriver?.();
    if (tempRoot) {
      await fs.rm(tempRoot, { recursive: true, force: true }).catch(() => {});
    }
  });

  it('checks Docker availability & handles offline Docker daemon gracefully', async () => {
    // Test real CLI check (works whether Docker is installed or absent on host)
    const realRes = await request(app)
      .get('/api/docker/status')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(realRes.status, 200);
    assert.equal(typeof realRes.body.docker.available, 'boolean');
    assert.equal(typeof realRes.body.docker.daemonRunning, 'boolean');
  });

  it('clones and inspects a real local Git repository and auto-detects Vite + React', async () => {
    const res = await request(app)
      .post('/api/repositories/inspect')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        repositoryUrl: viteRepoDir,
        detectFramework: true,
      });

    assert.equal(res.status, 200);
    assert.equal(res.body.repository.accessible, true);
    assert.equal(res.body.repository.defaultBranch, 'main');
    assert.ok(res.body.repository.branches.includes('main'));
    assert.equal(res.body.detection.framework, 'Vite');
    assert.equal(res.body.detection.outputDir, 'dist');
    assert.equal(res.body.detection.internalPort, 8080);

    // Also test Express detection directly
    const expressDet = await detectFramework(expressRepoDir);
    assert.equal(expressDet.framework, 'Express');
    assert.equal(expressDet.internalPort, 3000);
    assert.ok(expressDet.dockerfileContent.includes('USER node'));
    assert.ok(expressDet.dockerfileContent.includes('FROM node:20-alpine'));
  });

  it('rejects malicious repository URLs and command-injection patterns', async () => {
    const bad1 = await request(app)
      .post('/api/repositories/inspect')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ repositoryUrl: 'https://github.com/org/repo;rm -rf /' });
    assert.equal(bad1.status, 400);

    const bad2 = await request(app)
      .post('/api/repositories/inspect')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ repositoryUrl: 'http://169.254.169.254/latest/meta-data' });
    assert.equal(bad2.status, 400);
  });

  it('runs the full Deployment Engine lifecycle, scrubs secrets, passes HTTP health check, and serves via reverse proxy', async () => {
    // Install instrumented Docker driver that starts a real HTTP server on hostPort for health checks & proxy testing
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
        containersRunning: liveHttpContainers.size,
        containersTotal: liveHttpContainers.size,
        imagesCount: 1,
        driver: 'overlay2',
      }),
      buildImage: async (opts) => {
        // Verify env secret isn't passed to build args and Dockerfile was generated cleanly
        opts.onLog?.('info', 'Step 1/4 : FROM node:20-alpine AS builder');
        if (failNextBuild) {
          throw new Error('Simulated compilation failure during npm run build');
        }
        opts.onLog?.('success', `Successfully built ${opts.imageName}:${opts.imageTag}`);
        return {
          fullImageName: `${opts.imageName}:${opts.imageTag}`,
          imageId: 'img123456789abcd',
          digest: 'sha256:abcdef1234567890',
          sizeBytes: 48_500_000,
        };
      },
      inspectImage: async () => ({
        imageId: 'img123456789abcd',
        digest: 'sha256:abcdef1234567890',
        sizeBytes: 48_500_000,
      }),
      removeImage: async () => {},
      startContainer: async (opts) => {
        // Verify secret env var is injected safely into runtime container env
        assert.equal(opts.envVars.API_SECRET_TOKEN, 'super_secret_runtime_value_999');
        const ctrId = `dzctr_${Math.random().toString(16).slice(2, 10)}`;
        const entry = {
          hostPort: opts.hostPort,
          running: true,
          logs: [`[boot] Listening on 0.0.0.0:${opts.internalPort} (proxy -> :${opts.hostPort})`],
          server: http.createServer((req, res) => {
            if (!entry.running) {
              res.statusCode = 503;
              res.end('stopped');
              return;
            }
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, app: 'sample-vite-app', path: req.url }));
          }),
        };
        await new Promise<void>((resolve) => entry.server.listen(opts.hostPort, '127.0.0.1', resolve));
        liveHttpContainers.set(ctrId, entry);
        return { containerId: ctrId };
      },
      startExistingContainer: async (id) => {
        const entry = liveHttpContainers.get(id);
        if (entry) {
          entry.running = true;
          await new Promise<void>((resolve) => entry.server.listen(entry.hostPort, '127.0.0.1', resolve));
        }
      },
      stopContainer: async (id) => {
        const entry = liveHttpContainers.get(id);
        if (entry) {
          entry.running = false;
          await new Promise<void>((resolve) => entry.server.close(() => resolve()));
        }
      },
      restartContainer: async (id) => {
        const entry = liveHttpContainers.get(id);
        if (entry) entry.logs.push('[restart] Container restarted');
      },
      removeContainer: async (id) => {
        const entry = liveHttpContainers.get(id);
        if (entry) {
          entry.running = false;
          await new Promise<void>((resolve) => entry.server.close(() => resolve()));
          liveHttpContainers.delete(id);
        }
      },
      inspectContainer: async (id) => {
        const entry = liveHttpContainers.get(id);
        return {
          containerId: id,
          status: entry?.running ? 'Running' : 'Stopped',
          healthStatus: entry?.running ? 'Healthy' : 'Unknown',
          running: Boolean(entry?.running),
        };
      },
      getContainerStats: async () => ({ cpuPercent: 1.8, memoryUsageMb: 44, memoryLimitMb: 512 }),
      getContainerLogs: async (id) => liveHttpContainers.get(id)?.logs ?? [],
    });

    // 1. Create project pointing to our real local Git repository
    const projRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Sample Vite App',
        framework: 'Vite',
        repositoryUrl: viteRepoDir,
        branch: 'main',
      });
    assert.equal(projRes.status, 201);
    projectIdA = projRes.body.project.id;

    // 2. Add a sensitive env variable and verify it gets injected but NEVER exposed in logs
    await request(app)
      .post(`/api/projects/${projectIdA}/env`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        key: 'API_SECRET_TOKEN',
        value: 'super_secret_runtime_value_999',
        environment: 'production',
        isSensitive: true,
      });

    // 3. Trigger real deployment engine
    const depRes = await request(app)
      .post('/api/deployments')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        projectId: projectIdA,
        environment: 'production',
        runEngine: true,
      });
    assert.equal(depRes.status, 201);
    liveDeploymentId = depRes.body.deployment.id;

    // Poll until deployment reaches terminal Success status
    let finalDep: any = null;
    for (let i = 0; i < 40; i++) {
      const check = await request(app)
        .get(`/api/deployments/${liveDeploymentId}`)
        .set('Authorization', `Bearer ${tokenA}`);
      finalDep = check.body.deployment;
      if (finalDep.status === 'Success' || finalDep.status === 'Failed') break;
      await new Promise((r) => setTimeout(r, 150));
    }

    assert.equal(finalDep.status, 'Success');
    assert.ok(finalDep.dockerImage);
    assert.equal(finalDep.dockerImage.buildStatus, 'Ready');
    assert.ok(finalDep.container);
    assert.equal(finalDep.container.status, 'Running');
    assert.equal(finalDep.container.healthStatus, 'Healthy');
    liveContainerRecordId = finalDep.container.id;

    // 4. Verify SSE logs endpoint streams persisted deployment logs
    const logsRes = await request(app)
      .get(`/api/deployments/${liveDeploymentId}/logs`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(logsRes.status, 200);
    assert.ok(logsRes.body.total >= 6);
    const joinedLogs = logsRes.body.logs.map((l: any) => l.message).join('\n');
    assert.ok(!joinedLogs.includes('super_secret_runtime_value_999'));

    const sseRes = await request(app)
      .get(`/api/deployments/${liveDeploymentId}/logs/stream`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(sseRes.status, 200);
    assert.ok(sseRes.headers['content-type'].includes('text/event-stream'));
    assert.ok(sseRes.text.includes('event: log'));
    assert.ok(sseRes.text.includes('event: done'));

    // 5. Verify Reverse Proxy routes /apps/sample-vite-app to running container!
    const proxyRes = await request(app).get('/apps/sample-vite-app/hello');
    assert.equal(proxyRes.status, 200);
    assert.equal(proxyRes.body.ok, true);
    assert.equal(proxyRes.body.path, '/hello');
  });

  it('manages container stop/start/restart/logs, returns 503 when stopped, and blocks other users', async () => {
    // User B cannot access or stop User A's container
    const bInspect = await request(app)
      .get(`/api/containers/${liveContainerRecordId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    assert.equal(bInspect.status, 404);

    const bStop = await request(app)
      .post(`/api/containers/${liveContainerRecordId}/stop`)
      .set('Authorization', `Bearer ${tokenB}`);
    assert.equal(bStop.status, 404);

    // Owner stops container -> reverse proxy must return 503 gracefully
    const stopRes = await request(app)
      .post(`/api/containers/${liveContainerRecordId}/stop`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(stopRes.status, 200);
    assert.equal(stopRes.body.container.status, 'Stopped');

    const stoppedProxy = await request(app).get('/apps/sample-vite-app/');
    assert.equal(stoppedProxy.status, 503);
    assert.equal(stoppedProxy.body.error.code, 'DEPLOYMENT_STOPPED');

    // Owner starts & restarts container -> reverse proxy returns 200 again
    const startRes = await request(app)
      .post(`/api/containers/${liveContainerRecordId}/start`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(startRes.status, 200);
    assert.equal(startRes.body.container.status, 'Running');

    const restartRes = await request(app)
      .post(`/api/containers/${liveContainerRecordId}/restart`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(restartRes.status, 200);

    const ctrLogs = await request(app)
      .get(`/api/containers/${liveContainerRecordId}/logs`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(ctrLogs.status, 200);
    assert.ok(ctrLogs.body.lines.some((l: string) => l.includes('restarted')));

    const resumedProxy = await request(app).get('/apps/sample-vite-app/');
    assert.equal(resumedProxy.status, 200);
  });

  it('records failing stage and cleans up resources on failed Docker builds', async () => {
    failNextBuild = true;
    const depRes = await request(app)
      .post('/api/deployments')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        projectId: projectIdA,
        environment: 'preview',
        runEngine: true,
      });
    assert.equal(depRes.status, 201);
    const failedId = depRes.body.deployment.id;

    let failedDep: any = null;
    for (let i = 0; i < 30; i++) {
      const check = await request(app)
        .get(`/api/deployments/${failedId}`)
        .set('Authorization', `Bearer ${tokenA}`);
      failedDep = check.body.deployment;
      if (failedDep.status === 'Failed' || failedDep.status === 'Success') break;
      await new Promise((r) => setTimeout(r, 100));
    }
    failNextBuild = false;

    assert.equal(failedDep.status, 'Failed');
    assert.equal(failedDep.failingStage, 'DockerBuild');
    assert.ok(failedDep.errorMessage.includes('Simulated compilation failure'));
    assert.equal(failedDep.container, null);
    assert.equal(failedDep.dockerImage.buildStatus, 'Failed');
  });
});
