import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import type { PrismaClient } from '@prisma/client';
import request from 'supertest';

// Configure deterministic test environment BEFORE dynamically importing app/config
process.env.NODE_ENV = 'test';
process.env.PORT = '4099';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/deployzen_test';
process.env.JWT_SECRET = 'test_jwt_secret_key_that_is_definitely_over_32_characters_long';
process.env.ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
process.env.CORS_ORIGIN = 'http://localhost:5173';
process.env.SIMULATE_DEPLOYMENTS = 'false';

type Row = Record<string, any>;

function createInMemoryPrisma(): PrismaClient {
  const users: Row[] = [];
  const projects: Row[] = [];
  const deployments: Row[] = [];
  const envVars: Row[] = [];
  const activities: Row[] = [];
  let seq = 1;
  const nextId = (prefix: string) => `${prefix}_${seq++}`;

  function pickSelect(row: Row, select?: Row): Row {
    if (!select) return { ...row };
    const out: Row = {};
    for (const [k, v] of Object.entries(select)) {
      if (v) out[k] = row[k];
    }
    return out;
  }

  function matchProjectWhere(p: Row, where: Row): boolean {
    if (where.id && p.id !== where.id) return false;
    if (where.userId && p.userId !== where.userId) return false;
    if (where.slug && p.slug !== where.slug) return false;
    if (where.framework && p.framework !== where.framework) return false;
    if (where.region && p.region !== where.region) return false;
    if (Array.isArray(where.OR)) {
      const ok = where.OR.some((cond: Row) => {
        for (const [field, expr] of Object.entries(cond)) {
          const val = String(p[field] ?? '').toLowerCase();
          if (expr && typeof expr === 'object' && 'contains' in expr) {
            if (val.includes(String((expr as Row).contains).toLowerCase())) return true;
          }
        }
        return false;
      });
      if (!ok) return false;
    }
    return true;
  }

  const client = {
    $connect: async () => {},
    $disconnect: async () => {},
    user: {
      findUnique: async ({ where, select }: any) => {
        const u = users.find((x) => (where.id ? x.id === where.id : x.email === where.email));
        return u ? pickSelect(u, select) : null;
      },
      create: async ({ data, select }: any) => {
        if (users.some((u) => u.email === data.email)) {
          const err: any = new Error('Unique constraint');
          err.code = 'P2002';
          throw err;
        }
        const now = new Date();
        const row: Row = {
          id: nextId('usr'),
          avatar: null,
          bio: null,
          timezone: 'UTC (UTC+0:00)',
          createdAt: now,
          updatedAt: now,
          ...data,
        };
        users.push(row);
        return pickSelect(row, select);
      },
      update: async ({ where, data, select }: any) => {
        const idx = users.findIndex((u) => u.id === where.id);
        if (idx === -1) throw new Error('User not found');
        users[idx] = { ...users[idx], ...data, updatedAt: new Date() };
        return pickSelect(users[idx], select);
      },
    },
    project: {
      findMany: async ({ where = {}, orderBy, include, select }: any) => {
        let rows = projects.filter((p) => matchProjectWhere(p, where));
        if (orderBy?.name === 'asc') rows.sort((a, b) => a.name.localeCompare(b.name));
        else if (orderBy?.createdAt === 'asc') rows.sort((a, b) => a.createdAt - b.createdAt);
        else rows.sort((a, b) => b.createdAt - a.createdAt);

        return rows.map((p) => {
          if (select) return pickSelect(p, select);
          const out: Row = { ...p };
          if (include?.deployments) {
            out.deployments = deployments
              .filter((d) => d.projectId === p.id)
              .sort((a, b) => b.createdAt - a.createdAt)
              .slice(0, include.deployments.take ?? 10);
          }
          if (include?._count) {
            out._count = {
              deployments: deployments.filter((d) => d.projectId === p.id).length,
              envVariables: envVars.filter((e) => e.projectId === p.id).length,
            };
          }
          return out;
        });
      },
      findFirst: async ({ where, include }: any) => {
        const p = projects.find((x) => matchProjectWhere(x, where));
        if (!p) return null;
        const out: Row = { ...p };
        if (include?.deployments) {
          out.deployments = deployments
            .filter((d) => d.projectId === p.id)
            .sort((a, b) => b.createdAt - a.createdAt)
            .slice(0, include.deployments.take ?? 25);
        }
        if (include?._count) {
          out._count = {
            deployments: deployments.filter((d) => d.projectId === p.id).length,
            envVariables: envVars.filter((e) => e.projectId === p.id).length,
          };
        }
        return out;
      },
      create: async ({ data, include }: any) => {
        const now = new Date();
        const row: Row = { id: nextId('prj'), createdAt: now, updatedAt: now, ...data };
        projects.push(row);
        const out: Row = { ...row };
        if (include?.deployments) out.deployments = [];
        if (include?._count) out._count = { deployments: 0, envVariables: 0 };
        return out;
      },
      update: async ({ where, data, include }: any) => {
        const idx = projects.findIndex((p) => p.id === where.id);
        projects[idx] = { ...projects[idx], ...data, updatedAt: new Date() };
        const p = projects[idx];
        const out: Row = { ...p };
        if (include?.deployments) out.deployments = deployments.filter((d) => d.projectId === p.id);
        if (include?._count) {
          out._count = {
            deployments: deployments.filter((d) => d.projectId === p.id).length,
            envVariables: envVars.filter((e) => e.projectId === p.id).length,
          };
        }
        return out;
      },
      delete: async ({ where }: any) => {
        const idx = projects.findIndex((p) => p.id === where.id);
        const [removed] = projects.splice(idx, 1);
        // Cascade delete deployments & env vars
        for (let i = deployments.length - 1; i >= 0; i--) {
          if (deployments[i].projectId === where.id) deployments.splice(i, 1);
        }
        for (let i = envVars.length - 1; i >= 0; i--) {
          if (envVars[i].projectId === where.id) envVars.splice(i, 1);
        }
        return removed;
      },
    },
    deployment: {
      findMany: async ({ where = {}, take = 50, include }: any) => {
        let rows = deployments.filter((d) => {
          const proj = projects.find((p) => p.id === d.projectId);
          if (where.project?.userId && proj?.userId !== where.project.userId) return false;
          if (where.projectId && d.projectId !== where.projectId) return false;
          if (where.status && d.status !== where.status) return false;
          if (where.environment && d.environment !== where.environment) return false;
          return true;
        });
        rows.sort((a, b) => b.createdAt - a.createdAt);
        rows = rows.slice(0, take);
        return rows.map((d) => {
          const proj = projects.find((p) => p.id === d.projectId);
          return {
            ...d,
            ...(include?.project && proj
              ? {
                  project: {
                    id: proj.id,
                    name: proj.name,
                    slug: proj.slug,
                    framework: proj.framework,
                    region: proj.region,
                    repositoryUrl: proj.repositoryUrl,
                    branch: proj.branch,
                  },
                }
              : {}),
          };
        });
      },
      findFirst: async ({ where, include }: any) => {
        const d = deployments.find((x) => {
          if (where.id && x.id !== where.id) return false;
          const proj = projects.find((p) => p.id === x.projectId);
          if (where.project?.userId && proj?.userId !== where.project.userId) return false;
          return true;
        });
        if (!d) return null;
        const proj = projects.find((p) => p.id === d.projectId);
        return {
          ...d,
          ...(include?.project && proj
            ? {
                project: {
                  id: proj.id,
                  name: proj.name,
                  slug: proj.slug,
                  framework: proj.framework,
                  region: proj.region,
                  repositoryUrl: proj.repositoryUrl,
                  branch: proj.branch,
                },
              }
            : {}),
        };
      },
      create: async ({ data, include }: any) => {
        const now = new Date();
        const row: Row = { id: nextId('dep'), errorSummary: null, createdAt: now, updatedAt: now, ...data };
        deployments.push(row);
        const proj = projects.find((p) => p.id === row.projectId);
        return {
          ...row,
          ...(include?.project && proj
            ? {
                project: {
                  id: proj.id,
                  name: proj.name,
                  slug: proj.slug,
                  framework: proj.framework,
                  region: proj.region,
                  repositoryUrl: proj.repositoryUrl,
                },
              }
            : {}),
        };
      },
      update: async ({ where, data, include }: any) => {
        const idx = deployments.findIndex((d) => d.id === where.id);
        deployments[idx] = { ...deployments[idx], ...data, updatedAt: new Date() };
        const row = deployments[idx];
        const proj = projects.find((p) => p.id === row.projectId);
        return {
          ...row,
          ...(include?.project && proj
            ? {
                project: {
                  id: proj.id,
                  name: proj.name,
                  slug: proj.slug,
                  framework: proj.framework,
                  region: proj.region,
                  repositoryUrl: proj.repositoryUrl,
                },
              }
            : {}),
        };
      },
    },
    environmentVariable: {
      findMany: async ({ where }: any) => {
        return envVars.filter(
          (e) =>
            e.projectId === where.projectId &&
            (!where.environment || e.environment === where.environment)
        );
      },
      findFirst: async ({ where }: any) => {
        return (
          envVars.find(
            (e) =>
              (!where.id || e.id === where.id) &&
              (!where.projectId || e.projectId === where.projectId) &&
              (!where.key || e.key === where.key) &&
              (!where.environment || e.environment === where.environment)
          ) ?? null
        );
      },
      create: async ({ data }: any) => {
        const now = new Date();
        const row: Row = { id: nextId('env'), createdAt: now, updatedAt: now, ...data };
        envVars.push(row);
        return { ...row };
      },
      update: async ({ where, data }: any) => {
        const idx = envVars.findIndex((e) => e.id === where.id);
        envVars[idx] = { ...envVars[idx], ...data, updatedAt: new Date() };
        return { ...envVars[idx] };
      },
      delete: async ({ where }: any) => {
        const idx = envVars.findIndex((e) => e.id === where.id);
        const [removed] = envVars.splice(idx, 1);
        return removed;
      },
    },
    activity: {
      create: async ({ data }: any) => {
        const row: Row = { id: nextId('act'), createdAt: new Date(), ...data };
        activities.push(row);
        return row;
      },
      findMany: async ({ where, take = 30, include }: any) => {
        return activities
          .filter((a) => a.userId === where.userId)
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, take)
          .map((a) => {
            const proj = a.projectId ? projects.find((p) => p.id === a.projectId) : null;
            return {
              ...a,
              ...(include?.project ? { project: proj ? { id: proj.id, name: proj.name } : null } : {}),
            };
          });
      },
    },
  };

  return client as unknown as PrismaClient;
}

describe('DeployZen Phase 2 API Integration Tests', () => {
  let app: ReturnType<typeof import('../src/app').createApp>;
  let encryptSecret: typeof import('../src/utils/crypto').encryptSecret;
  let decryptSecret: typeof import('../src/utils/crypto').decryptSecret;
  let tokenA = '';
  let tokenB = '';
  let projectIdA = '';
  let deploymentIdA = '';
  let envIdA = '';

  before(async () => {
    const appMod = await import('../src/app');
    const dbMod = await import('../src/config/database');
    const cryptoMod = await import('../src/utils/crypto');
    encryptSecret = cryptoMod.encryptSecret;
    decryptSecret = cryptoMod.decryptSecret;
    dbMod.setPrismaClient(createInMemoryPrisma());
    app = appMod.createApp();
  });

  it('health endpoint returns ok', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
  });

  it('crypto helper encrypts and decrypts secrets using AES-256-GCM', () => {
    const secret = 'demo_secret_value_123456';
    const cipher = encryptSecret(secret);
    assert.ok(cipher.startsWith('v1:'));
    assert.ok(!cipher.includes(secret));
    assert.equal(decryptSecret(cipher), secret);
  });

  it('rejects unauthenticated access to protected routes', async () => {
    const res = await request(app).get('/api/projects');
    assert.equal(res.status, 401);
  });

  it('validates registration input and hashes password securely', async () => {
    const bad = await request(app).post('/api/auth/register').send({
      name: 'A',
      email: 'not-an-email',
      password: '123',
    });
    assert.equal(bad.status, 400);

    const resA = await request(app).post('/api/auth/register').send({
      name: 'Alice Dev',
      email: 'alice@deployzen.io',
      password: 'StrongPassword1',
      company: 'Alice Cloud',
    });
    assert.equal(resA.status, 201);
    assert.ok(resA.body.token);
    assert.equal(resA.body.user.email, 'alice@deployzen.io');
    assert.equal(resA.body.user.passwordHash, undefined);
    tokenA = resA.body.token;

    // Duplicate email rejected
    const dup = await request(app).post('/api/auth/register').send({
      name: 'Alice Duplicate',
      email: 'alice@deployzen.io',
      password: 'StrongPassword1',
    });
    assert.equal(dup.status, 409);

    // Register second user for authorization isolation testing
    const resB = await request(app).post('/api/auth/register').send({
      name: 'Bob Ops',
      email: 'bob@deployzen.io',
      password: 'StrongPassword2',
    });
    assert.equal(resB.status, 201);
    tokenB = resB.body.token;
  });

  it('logs in and fetches/updates current user profile', async () => {
    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'alice@deployzen.io',
      password: 'WrongPassword1',
    });
    assert.equal(badLogin.status, 401);

    const loginRes = await request(app).post('/api/auth/login').send({
      email: 'alice@deployzen.io',
      password: 'StrongPassword1',
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.body.token);
    assert.equal(loginRes.body.user.passwordHash, undefined);

    const meRes = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${tokenA}`);
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.user.name, 'Alice Dev');

    const updateRes = await request(app)
      .put('/api/auth/me')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ role: 'Principal Architect' });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.user.role, 'Principal Architect');
  });

  it('performs Project CRUD with search/filter and enforces user isolation', async () => {
    const createRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Quantum API',
        description: 'Core backend microservice',
        framework: 'Node.js',
        repositoryUrl: 'https://github.com/alice/quantum-api',
        region: 'eu-central-1',
      });
    assert.equal(createRes.status, 201);
    projectIdA = createRes.body.project.id;

    // Search works
    const listRes = await request(app)
      .get('/api/projects?search=quantum&framework=Node.js')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.total, 1);

    // User B cannot view, update, or delete User A's project
    const bGet = await request(app)
      .get(`/api/projects/${projectIdA}`)
      .set('Authorization', `Bearer ${tokenB}`);
    assert.equal(bGet.status, 404);

    const bUpdate = await request(app)
      .put(`/api/projects/${projectIdA}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ name: 'Hacked' });
    assert.equal(bUpdate.status, 404);

    const bDelete = await request(app)
      .delete(`/api/projects/${projectIdA}`)
      .set('Authorization', `Bearer ${tokenB}`);
    assert.equal(bDelete.status, 404);

    // Owner can update
    const upd = await request(app)
      .put(`/api/projects/${projectIdA}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ description: 'Updated core gateway' });
    assert.equal(upd.status, 200);
    assert.equal(upd.body.project.description, 'Updated core gateway');
  });

  it('creates deployments, transitions status, filters, and enforces isolation', async () => {
    const depRes = await request(app)
      .post('/api/deployments')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        projectId: projectIdA,
        environment: 'production',
        commitMessage: 'feat: initial launch',
      });
    assert.equal(depRes.status, 201);
    assert.equal(depRes.body.deployment.status, 'Queued');
    deploymentIdA = depRes.body.deployment.id;

    // Update deployment status to Success
    const patchRes = await request(app)
      .patch(`/api/deployments/${deploymentIdA}/status`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: 'Success', buildDuration: 42 });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.deployment.status, 'Success');
    assert.equal(patchRes.body.deployment.buildDuration, 42);

    // Filter by status
    const filtered = await request(app)
      .get('/api/deployments?status=Success')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(filtered.status, 200);
    assert.equal(filtered.body.total, 1);

    // User B cannot see Alice's deployments
    const bList = await request(app)
      .get('/api/deployments')
      .set('Authorization', `Bearer ${tokenB}`);
    assert.equal(bList.status, 200);
    assert.equal(bList.body.total, 0);
  });

  it('encrypts sensitive env vars, masks list responses, and supports reveal/update/delete', async () => {
    const addRes = await request(app)
      .post(`/api/projects/${projectIdA}/env`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        key: 'stripe_secret_key',
        value: 'demo_very_secret_token_999',
        environment: 'production',
        isSensitive: true,
      });
    assert.equal(addRes.status, 201);
    assert.equal(addRes.body.variable.key, 'STRIPE_SECRET_KEY');
    assert.ok(!addRes.body.variable.value.includes('very_secret_token_999'));
    assert.equal(addRes.body.variable.encryptedValue, undefined);
    envIdA = addRes.body.variable.id;

    // List also returns masked value only
    const listRes = await request(app)
      .get(`/api/projects/${projectIdA}/env`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.total, 1);
    assert.ok(!listRes.body.variables[0].value.includes('very_secret_token_999'));

    // Explicit reveal returns decrypted plaintext for owner only
    const revRes = await request(app)
      .get(`/api/projects/${projectIdA}/env/${envIdA}/reveal`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(revRes.status, 200);
    assert.equal(revRes.body.value, 'demo_very_secret_token_999');

    const bReveal = await request(app)
      .get(`/api/projects/${projectIdA}/env/${envIdA}/reveal`)
      .set('Authorization', `Bearer ${tokenB}`);
    assert.equal(bReveal.status, 404);

    // Update & Delete
    const updRes = await request(app)
      .put(`/api/projects/${projectIdA}/env/${envIdA}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ value: 'demo_rotated_secret_000' });
    assert.equal(updRes.status, 200);

    const delRes = await request(app)
      .delete(`/api/projects/${projectIdA}/env/${envIdA}`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.deleted, true);
  });

  it('computes dashboard stats and returns recent user activity', async () => {
    const statsRes = await request(app)
      .get('/api/dashboard/stats?days=14')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(statsRes.status, 200);
    assert.equal(statsRes.body.totalProjects, 1);
    assert.equal(statsRes.body.successfulDeployments, 1);
    assert.equal(statsRes.body.failedDeployments, 0);
    assert.equal(statsRes.body.successRate, 100);
    assert.equal(statsRes.body.trend.length, 14);

    const actRes = await request(app)
      .get('/api/activity')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(actRes.status, 200);
    assert.ok(actRes.body.total >= 5);
  });
});
