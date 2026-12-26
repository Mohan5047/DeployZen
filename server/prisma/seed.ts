import dotenv from 'dotenv';
dotenv.config();

import { PrismaClient, type DeploymentStatus, type EnvScope } from '@prisma/client';
import { encryptSecret } from '../src/utils/crypto';
import { hashPassword } from '../src/utils/password';

const prisma = new PrismaClient();

async function seed() {
  console.log('🌱 Seeding DeployZen PostgreSQL database...');

  const demoEmail = 'mohan@deployzen.io';
  const passwordHash = await hashPassword('DeployZen!2026');

  const user = await prisma.user.upsert({
    where: { email: demoEmail },
    update: {},
    create: {
      name: 'Mohan Verma',
      email: demoEmail,
      passwordHash,
      role: 'Principal Platform Engineer',
      company: 'Acme Cloud Labs',
      username: 'mohan-verma',
      bio: 'Building zero-downtime CI/CD pipelines, distributed edge gateways, and clean developer tooling.',
      timezone: 'Asia/Kolkata (UTC+5:30)',
    },
  });

  const projectDefs = [
    {
      name: 'Apex Storefront',
      slug: 'apex-storefront',
      description: 'High-conversion headless e-commerce frontend powered by Next.js App Router and edge caching.',
      framework: 'Next.js',
      repositoryUrl: 'https://github.com/acme-cloud/apex-storefront',
      branch: 'main',
      region: 'us-east-1',
      buildCommand: 'npm run build',
      outputDir: '.next',
    },
    {
      name: 'Nova Core API',
      slug: 'nova-core-api',
      description: 'Distributed REST & GraphQL microservice gateway handling auth, webhooks, and rate limiting.',
      framework: 'Node.js',
      repositoryUrl: 'https://github.com/acme-cloud/nova-core-api',
      branch: 'main',
      region: 'eu-central-1',
      buildCommand: 'pnpm build',
      outputDir: 'dist',
    },
    {
      name: 'Pulse Analytics',
      slug: 'pulse-analytics',
      description: 'Real-time product telemetry dashboard with streaming WebSocket charts.',
      framework: 'React',
      repositoryUrl: 'https://github.com/acme-cloud/pulse-analytics',
      branch: 'release/v2.4',
      region: 'ap-south-1',
      buildCommand: 'npm run build',
      outputDir: 'dist',
    },
    {
      name: 'Vector Inference Engine',
      slug: 'vector-inference',
      description: 'Python FastAPI service serving semantic embeddings and document chunking pipelines.',
      framework: 'FastAPI',
      repositoryUrl: 'https://github.com/acme-cloud/vector-inference',
      branch: 'main',
      region: 'us-west-2',
      buildCommand: 'docker build -t vector .',
      outputDir: '/app',
    },
  ];

  const projects = [];
  for (const def of projectDefs) {
    const project = await prisma.project.upsert({
      where: { userId_slug: { userId: user.id, slug: def.slug } },
      update: {},
      create: {
        ...def,
        userId: user.id,
        autoDeploy: true,
      },
    });
    projects.push(project);
  }

  const existingDeployments = await prisma.deployment.count({
    where: { project: { userId: user.id } },
  });

  if (existingDeployments === 0) {
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;

    const deploymentSeeds: Array<{
      projectIdx: number;
      status: DeploymentStatus;
      environment: EnvScope;
      commitHash: string;
      commitMessage: string;
      buildDuration: number;
      daysAgo: number;
      errorSummary?: string;
    }> = [
      {
        projectIdx: 0,
        status: 'Success',
        environment: 'production',
        commitHash: 'a4f92c1',
        commitMessage: 'feat(checkout): optimize stripe payment intent hydration',
        buildDuration: 52,
        daysAgo: 0,
      },
      {
        projectIdx: 1,
        status: 'Success',
        environment: 'production',
        commitHash: '7c81e0b',
        commitMessage: 'perf(cache): tune redis connection pool max idle timeout',
        buildDuration: 39,
        daysAgo: 1,
      },
      {
        projectIdx: 2,
        status: 'Building',
        environment: 'preview',
        commitHash: 'd12b4e9',
        commitMessage: 'fix(charts): prevent resize observer loop on safari mobile',
        buildDuration: 22,
        daysAgo: 0,
      },
      {
        projectIdx: 3,
        status: 'Failed',
        environment: 'production',
        commitHash: 'e90c3f4',
        commitMessage: 'chore(deps): upgrade onnxruntime to 1.20.1',
        buildDuration: 94,
        daysAgo: 2,
        errorSummary: 'libgomp.so.1 missing inside slim container image during import check.',
      },
      {
        projectIdx: 0,
        status: 'Success',
        environment: 'preview',
        commitHash: '4d20c8b',
        commitMessage: 'chore(rollback): restore stable hero image CDN config',
        buildDuration: 47,
        daysAgo: 3,
      },
      {
        projectIdx: 1,
        status: 'Success',
        environment: 'production',
        commitHash: '9f33a82',
        commitMessage: 'feat(rate-limit): add per-tenant sliding window limiter',
        buildDuration: 41,
        daysAgo: 5,
      },
      {
        projectIdx: 2,
        status: 'Success',
        environment: 'production',
        commitHash: '0b9d124',
        commitMessage: 'feat(exports): add CSV streaming download for funnel report',
        buildDuration: 59,
        daysAgo: 6,
      },
    ];

    for (const d of deploymentSeeds) {
      const p = projects[d.projectIdx];
      await prisma.deployment.create({
        data: {
          projectId: p.id,
          status: d.status,
          environment: d.environment,
          branch: p.branch,
          commitHash: d.commitHash,
          commitMessage: d.commitMessage,
          trigger: d.environment === 'preview' ? 'PR Preview' : 'Git Push',
          author: user.name,
          buildDuration: d.buildDuration,
          deploymentUrl: `https://${p.slug}.deployzen.app`,
          errorSummary: d.errorSummary ?? null,
          createdAt: new Date(now - d.daysAgo * dayMs),
          logs: [
            {
              id: `seed-${d.commitHash}-1`,
              timestamp: '19:41:02.104',
              stage: 'Clone',
              level: 'cmd',
              message: `$ git clone --depth=1 --branch ${p.branch} ${p.repositoryUrl}`,
            },
            {
              id: `seed-${d.commitHash}-2`,
              timestamp: '19:41:05.291',
              stage: 'Install',
              level: 'success',
              message: 'Dependencies installed cleanly (cache hit: 94.2%)',
            },
            {
              id: `seed-${d.commitHash}-3`,
              timestamp: '19:41:28.342',
              stage: 'Build',
              level: d.status === 'Failed' ? 'error' : 'success',
              message:
                d.status === 'Failed'
                  ? d.errorSummary || 'Build failed with exit code 1.'
                  : `Compiled cleanly in ${d.buildDuration}s`,
            },
          ],
        },
      });
    }
  }

  const envSeeds: Array<{
    projectIdx: number;
    key: string;
    value: string;
    environment: EnvScope;
    isSensitive: boolean;
    note?: string;
  }> = [
    {
      projectIdx: 0,
      key: 'DATABASE_URL',
      value: 'postgresql://app_user:replace_in_prod@rds.internal:5432/apex_prod',
      environment: 'production',
      isSensitive: true,
      note: 'Primary PostgreSQL read/write connection string',
    },
    {
      projectIdx: 0,
      key: 'NEXT_PUBLIC_API_URL',
      value: 'https://api.deployzen.app/v2',
      environment: 'production',
      isSensitive: false,
      note: 'Public API endpoint for storefront client',
    },
    {
      projectIdx: 0,
      key: 'NEXT_PUBLIC_API_URL',
      value: 'http://localhost:4000/api',
      environment: 'development',
      isSensitive: false,
    },
    {
      projectIdx: 1,
      key: 'JWT_SIGNING_KEY',
      value: 'dz_jwt_ed25519_demo_secret_rotate_in_production',
      environment: 'production',
      isSensitive: true,
      note: 'Asymmetric token signing key',
    },
    {
      projectIdx: 1,
      key: 'RATE_LIMIT_MAX_RPM',
      value: '1200',
      environment: 'production',
      isSensitive: false,
    },
  ];

  for (const e of envSeeds) {
    const p = projects[e.projectIdx];
    await prisma.environmentVariable.upsert({
      where: {
        projectId_key_environment: {
          projectId: p.id,
          key: e.key,
          environment: e.environment,
        },
      },
      update: {},
      create: {
        projectId: p.id,
        key: e.key,
        encryptedValue: encryptSecret(e.value),
        environment: e.environment,
        isSensitive: e.isSensitive,
        note: e.note ?? null,
        updatedBy: user.name,
      },
    });
  }

  const activityCount = await prisma.activity.count({ where: { userId: user.id } });
  if (activityCount === 0) {
    await prisma.activity.createMany({
      data: [
        {
          userId: user.id,
          projectId: projects[0].id,
          action: 'deployment.succeeded',
          description: 'Production deployment live on apex-storefront.deployzen.app (52s)',
        },
        {
          userId: user.id,
          projectId: projects[1].id,
          action: 'env.updated',
          description: 'Rotated JWT_SIGNING_KEY for production',
        },
        {
          userId: user.id,
          projectId: projects[3].id,
          action: 'deployment.failed',
          description: 'Missing libgomp.so.1 runtime library during container test stage',
        },
        {
          userId: user.id,
          projectId: projects[2].id,
          action: 'project.created',
          description: 'Connected acme-cloud/pulse-analytics repository',
        },
      ],
    });
  }

  console.log('✅ Seed complete!');
  console.log(`   Demo account: ${demoEmail} / DeployZen!2026`);
}

seed()
  .catch((err) => {
    console.error('❌ Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
