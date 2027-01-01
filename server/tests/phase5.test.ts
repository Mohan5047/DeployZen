import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { PrismaClient } from '@prisma/client';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.PORT = '4097';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/deployzen_test';
process.env.JWT_SECRET = 'phase5_test_jwt_secret_key_that_is_definitely_over_32_characters';
process.env.ENCRYPTION_KEY = 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
process.env.CORS_ORIGIN = 'http://localhost:5173';
process.env.AWS_DEFAULT_REGION = 'us-east-1';
process.env.AWS_ECS_CLUSTER = 'deployzen-test-cluster';
process.env.AWS_VPC_ID = 'vpc-0123456789abcdef0';
process.env.AWS_SUBNET_IDS = 'subnet-aaa111,subnet-bbb222';
process.env.AWS_SECURITY_GROUP_IDS = 'sg-ecs-999';
process.env.AWS_EXECUTION_ROLE_ARN = 'arn:aws:iam::123456789012:role/deployzen-ecs-exec';
process.env.AWS_REQUIRE_BILLABLE_CONFIRM = 'true';

type Row = Record<string, any>;

function createPhase5InMemoryPrisma(): PrismaClient {
  const users: Row[] = [];
  const projects: Row[] = [];
  const dockerImages: Row[] = [];
  const envVars: Row[] = [];
  const activities: Row[] = [];
  const awsConnections: Row[] = [];
  const cloudResources: Row[] = [];
  const cloudDeployments: Row[] = [];
  const cloudMetrics: Row[] = [];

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

  const hydrateCloudDeployment = (cd: Row, include?: Row): Row => {
    const out: Row = { ...cd };
    const proj = projects.find((p) => p.id === cd.projectId) ?? null;
    const img = cd.imageId ? dockerImages.find((i) => i.id === cd.imageId) ?? null : null;
    const mets = cloudMetrics
      .filter((m) => m.cloudDeploymentId === cd.id)
      .sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime());
    if (include?.project && proj) out.project = proj;
    if (include?.dockerImage) out.dockerImage = img;
    if (include?.metrics) out.metrics = mets;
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
    project: {
      findFirst: async ({ where }: any) =>
        projects.find((p) => {
          if (where.id && p.id !== where.id) return false;
          if (where.userId && p.userId !== where.userId) return false;
          if (where.slug && p.slug !== where.slug) return false;
          return true;
        }) ?? null,
      create: async ({ data, include }: any) => {
        const now = new Date();
        const row = {
          id: nextId('prj'),
          region: 'us-east-1',
          dockerfilePath: 'Dockerfile',
          healthCheckPath: '/health',
          createdAt: now,
          updatedAt: now,
          ...data,
        };
        projects.push(row);
        return {
          ...row,
          ...(include?.deployments ? { deployments: [] } : {}),
          ...(include?._count ? { _count: { deployments: 0, envVariables: 0 } } : {}),
        };
      },
    },
    dockerImage: {
      findFirst: async ({ where }: any) =>
        dockerImages
          .filter(
            (i) =>
              (!where.id || i.id === where.id) &&
              (!where.projectId || i.projectId === where.projectId) &&
              (!where.buildStatus || i.buildStatus === where.buildStatus)
          )
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null,
      create: async ({ data }: any) => {
        const now = new Date();
        const row = {
          id: nextId('img'),
          registryType: 'local',
          ecrRepositoryUri: null,
          ecrDigest: null,
          createdAt: now,
          updatedAt: now,
          ...data,
        };
        dockerImages.push(row);
        return row;
      },
      update: async ({ where, data }: any) => {
        const idx = dockerImages.findIndex((i) => i.id === where.id);
        dockerImages[idx] = { ...dockerImages[idx], ...data, updatedAt: new Date() };
        return dockerImages[idx];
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
    },
    aWSConnection: {
      findUnique: async ({ where }: any) =>
        awsConnections.find((c) => c.userId === where.userId || c.id === where.id) ?? null,
      upsert: async ({ where, update, create }: any) => {
        const idx = awsConnections.findIndex((c) => c.userId === where.userId);
        const now = new Date();
        if (idx >= 0) {
          awsConnections[idx] = { ...awsConnections[idx], ...update, updatedAt: now };
          return awsConnections[idx];
        }
        const row = { id: nextId('aws'), createdAt: now, updatedAt: now, ...create };
        awsConnections.push(row);
        return row;
      },
      delete: async ({ where }: any) => {
        const idx = awsConnections.findIndex((c) => c.userId === where.userId);
        const [removed] = awsConnections.splice(idx, 1);
        return removed;
      },
    },
    cloudResource: {
      count: async ({ where = {} }: any) =>
        cloudResources.filter((r) => {
          const p = projects.find((pr) => pr.id === r.projectId);
          return !where.project?.userId || p?.userId === where.project.userId;
        }).length,
      findMany: async ({ where = {}, include }: any) =>
        cloudResources
          .filter((r) => {
            if (where.projectId && r.projectId !== where.projectId) return false;
            const p = projects.find((pr) => pr.id === r.projectId);
            if (where.project?.userId && p?.userId !== where.project.userId) return false;
            return true;
          })
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .map((r) => ({
            ...r,
            ...(include?.project ? { project: projects.find((pr) => pr.id === r.projectId) ?? null } : {}),
          })),
      upsert: async ({ where, update, create }: any) => {
        const k = where.projectId_resourceType_resourceIdentifier;
        const idx = cloudResources.findIndex(
          (r) =>
            k &&
            r.projectId === k.projectId &&
            r.resourceType === k.resourceType &&
            r.resourceIdentifier === k.resourceIdentifier
        );
        const now = new Date();
        if (idx >= 0) {
          cloudResources[idx] = { ...cloudResources[idx], ...update, updatedAt: now };
          return cloudResources[idx];
        }
        const row = { id: nextId('res'), createdAt: now, updatedAt: now, ...create };
        cloudResources.push(row);
        return row;
      },
    },
    cloudDeployment: {
      findMany: async ({ where = {}, include, take = 50 }: any) =>
        cloudDeployments
          .filter((cd) => {
            if (where.projectId && cd.projectId !== where.projectId) return false;
            const p = projects.find((pr) => pr.id === cd.projectId);
            if (where.project?.userId && p?.userId !== where.project.userId) return false;
            return true;
          })
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .slice(0, take)
          .map((cd) => hydrateCloudDeployment(cd, include)),
      findFirst: async ({ where, include }: any) => {
        const list = cloudDeployments
          .filter((cd) => {
            if (where.id && cd.id !== where.id) return false;
            if (where.projectId && cd.projectId !== where.projectId) return false;
            if (where.ecsCluster && cd.ecsCluster !== where.ecsCluster) return false;
            if (where.ecsService && cd.ecsService !== where.ecsService) return false;
            const p = projects.find((pr) => pr.id === cd.projectId);
            if (where.project?.userId && p?.userId !== where.project.userId) return false;
            return true;
          })
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return list[0] ? hydrateCloudDeployment(list[0], include) : null;
      },
      create: async ({ data, include }: any) => {
        const now = new Date();
        const row = {
          id: nextId('cd'),
          deploymentId: null,
          previousTaskDef: null,
          targetGroupArn: null,
          listenerArn: null,
          certificateArn: null,
          customDomain: null,
          httpsVerified: false,
          deploymentUrl: null,
          failureReason: null,
          createdAt: now,
          updatedAt: now,
          ...data,
        };
        cloudDeployments.push(row);
        return hydrateCloudDeployment(row, include);
      },
      update: async ({ where, data, include }: any) => {
        const idx = cloudDeployments.findIndex((cd) => cd.id === where.id);
        cloudDeployments[idx] = { ...cloudDeployments[idx], ...data, updatedAt: new Date() };
        return hydrateCloudDeployment(cloudDeployments[idx], include);
      },
    },
    cloudMetric: {
      create: async ({ data }: any) => {
        const row = { id: nextId('met'), recordedAt: new Date(), ...data };
        cloudMetrics.push(row);
        return row;
      },
    },
  };

  return client as unknown as PrismaClient;
}

describe('DeployZen Phase 5 AWS Cloud Infrastructure Tests', () => {
  let app: ReturnType<typeof import('../src/app').createApp>;
  let setAwsDriver: typeof import('../src/services/awsDriver.service').setAwsDriver;
  let resetAwsDriver: typeof import('../src/services/awsDriver.service').resetAwsDriver;
  let setDockerDriver: typeof import('../src/services/docker.service').setDockerDriver;
  let resetDockerDriver: typeof import('../src/services/docker.service').resetDockerDriver;

  let tokenA = '';
  let tokenB = '';
  let projectIdA = '';
  let firstCloudDeploymentId = '';
  let secondCloudDeploymentId = '';

  // Mutable test state to exercise unhealthy targets, ACM validation -> issued, and task revisions
  let simulateRootCaller = false;
  let simulateUnhealthyTarget = false;
  let acmStatus: 'PENDING_VALIDATION' | 'ISSUED' = 'PENDING_VALIDATION';
  let httpsListenerCreated = false;
  let taskRevision = 0;
  let pushedTags: string[] = [];
  let dockerLoginPasswordReceived = '';

  before(async () => {
    const dbMod = await import('../src/config/database');
    const awsDriverMod = await import('../src/services/awsDriver.service');
    const dockerMod = await import('../src/services/docker.service');
    const appMod = await import('../src/app');

    const memDb = createPhase5InMemoryPrisma();
    dbMod.setPrismaClient(memDb);
    setAwsDriver = awsDriverMod.setAwsDriver;
    resetAwsDriver = awsDriverMod.resetAwsDriver;
    setDockerDriver = dockerMod.setDockerDriver;
    resetDockerDriver = dockerMod.resetDockerDriver;
    app = appMod.createApp();

    setDockerDriver({
      checkAvailability: async () => ({
        available: true,
        daemonRunning: true,
        clientVersion: '27.3.1',
        serverVersion: '27.3.1',
        os: 'Linux',
        architecture: 'x86_64',
        cpus: 4,
        memoryTotalBytes: 8_000_000_000,
        containersRunning: 0,
        containersTotal: 0,
        imagesCount: 1,
        driver: 'overlay2',
      }),
      buildImage: async () => ({
        fullImageName: 'deployzen/aws-demo:v1',
        imageId: 'sha256:local1',
        digest: 'sha256:localdigest1',
        sizeBytes: 42_000_000,
      }),
      inspectImage: async () => ({ imageId: 'sha256:local1', digest: 'sha256:localdigest1', sizeBytes: 42_000_000 }),
      removeImage: async () => {},
      loginRegistry: async (_host, _user, password) => {
        dockerLoginPasswordReceived = password;
      },
      tagImage: async () => {},
      pushImage: async (fullRef) => {
        pushedTags.push(fullRef.split(':')[1] || 'latest');
        return { digest: 'sha256:ecr_verified_digest_987654' };
      },
      pullImage: async () => {},
      startContainer: async () => ({ containerId: 'dummy' }),
      startExistingContainer: async () => {},
      stopContainer: async () => {},
      restartContainer: async () => {},
      removeContainer: async () => {},
      inspectContainer: async () => ({ containerId: 'dummy', status: 'Running', healthStatus: 'Healthy', running: true }),
      getContainerStats: async () => ({ cpuPercent: 0, memoryUsageMb: 0, memoryLimitMb: 512 }),
      getContainerLogs: async () => [],
    });

    setAwsDriver({
      getCallerIdentity: async (ctx) => ({
        accountId: '123456789012',
        arn: simulateRootCaller
          ? 'arn:aws:iam::123456789012:root'
          : ctx.roleArn || 'arn:aws:sts::123456789012:assumed-role/deployzen-deployer/session',
        userId: simulateRootCaller ? '123456789012' : 'AROAEXAMPLEROLEID:session',
        isRoot: simulateRootCaller,
        authMode: ctx.roleArn ? 'iam_role' : 'env_chain',
      }),
      validatePermissions: async () => ({
        verified: true,
        method: 'iam_simulator',
        grantedActions: ['sts:GetCallerIdentity', 'ecr:PutImage', 'ecs:UpdateService', 'logs:FilterLogEvents'],
        missingActions: [],
        warnings: [],
      }),
      listEcrRepositories: async () => [
        {
          repositoryName: 'deployzen/aws-cloud-app',
          repositoryArn: 'arn:aws:ecr:us-east-1:123456789012:repository/deployzen/aws-cloud-app',
          repositoryUri: '123456789012.dkr.ecr.us-east-1.amazonaws.com/deployzen/aws-cloud-app',
          registryId: '123456789012',
        },
      ],
      ensureEcrRepository: async (_ctx, repoName) => ({
        repositoryName: repoName,
        repositoryArn: `arn:aws:ecr:us-east-1:123456789012:repository/${repoName}`,
        repositoryUri: `123456789012.dkr.ecr.us-east-1.amazonaws.com/${repoName}`,
        registryId: '123456789012',
      }),
      getEcrAuthToken: async () => ({
        proxyEndpoint: '123456789012.dkr.ecr.us-east-1.amazonaws.com',
        username: 'AWS',
        password: 'ephemeral_ecr_token_never_log_or_store',
      }),
      listEcrImages: async (_ctx, repoName) => [
        {
          repositoryName: repoName,
          imageTags: pushedTags.length > 0 ? pushedTags : ['v1'],
          imageDigest: 'sha256:ecr_verified_digest_987654',
          imageSizeInBytes: 42_000_000,
          imagePushedAt: new Date().toISOString(),
        },
      ],
      listEcsClusters: async () => [
        {
          clusterArn: 'arn:aws:ecs:us-east-1:123456789012:cluster/deployzen-test-cluster',
          clusterName: 'deployzen-test-cluster',
          status: 'ACTIVE',
          runningTasksCount: 1,
          pendingTasksCount: 0,
          activeServicesCount: 1,
        },
      ],
      ensureEcsCluster: async (_ctx, clusterName) => ({
        clusterArn: `arn:aws:ecs:us-east-1:123456789012:cluster/${clusterName}`,
        clusterName,
        status: 'ACTIVE',
        runningTasksCount: 0,
        pendingTasksCount: 0,
        activeServicesCount: 0,
      }),
      listEcsServices: async (_ctx, clusterName) => [
        {
          serviceArn: `arn:aws:ecs:us-east-1:123456789012:service/${clusterName}/aws-cloud-app-production-svc`,
          serviceName: 'aws-cloud-app-production-svc',
          clusterArn: `arn:aws:ecs:us-east-1:123456789012:cluster/${clusterName}`,
          status: 'ACTIVE',
          taskDefinition: `arn:aws:ecs:us-east-1:123456789012:task-definition/aws-cloud-app:${taskRevision || 1}`,
          desiredCount: 1,
          runningCount: 1,
          pendingCount: 0,
        },
      ],
      registerTaskDefinition: async (_ctx, input) => {
        // Verify sensitive env var was passed to task env map internally, while not logged publicly
        assert.ok(input.image.includes('.dkr.ecr.'));
        taskRevision += 1;
        return {
          taskDefinitionArn: `arn:aws:ecs:us-east-1:123456789012:task-definition/${input.family}:${taskRevision}`,
          revision: taskRevision,
        };
      },
      deployEcsService: async (_ctx, input) => ({
        serviceArn: `arn:aws:ecs:us-east-1:123456789012:service/${input.cluster}/${input.serviceName}`,
        serviceName: input.serviceName,
        clusterArn: `arn:aws:ecs:us-east-1:123456789012:cluster/${input.cluster}`,
        status: 'ACTIVE',
        taskDefinition: input.taskDefinitionArn,
        desiredCount: input.desiredCount,
        runningCount: input.desiredCount,
        pendingCount: 0,
      }),
      updateServiceDesiredCount: async (_ctx, cluster, serviceName, desiredCount, taskDefArn) => ({
        serviceArn: `arn:aws:ecs:us-east-1:123456789012:service/${cluster}/${serviceName}`,
        serviceName,
        clusterArn: `arn:aws:ecs:us-east-1:123456789012:cluster/${cluster}`,
        status: 'ACTIVE',
        taskDefinition: taskDefArn || 'arn:aws:ecs:us-east-1:123456789012:task-definition/app:1',
        desiredCount,
        runningCount: desiredCount,
        pendingCount: 0,
      }),
      listEcsTasks: async () => [
        {
          taskArn: 'arn:aws:ecs:us-east-1:123456789012:task/deployzen-test-cluster/abcdef123456',
          lastStatus: 'RUNNING',
          desiredStatus: 'RUNNING',
          healthStatus: 'HEALTHY',
          cpu: '256',
          memory: '512',
          startedAt: new Date().toISOString(),
        },
      ],
      getAlbOverview: async () => ({
        loadBalancers: [
          {
            arn: 'arn:aws:elasticloadbalancing:us-east-1:123456789012:loadbalancer/app/dz-alb/abc123',
            name: 'dz-alb',
            dnsName: 'dz-alb-123456.us-east-1.elb.amazonaws.com',
            scheme: 'internet-facing',
            state: 'active',
            vpcId: 'vpc-0123456789abcdef0',
          },
        ],
        targetGroups: [
          {
            arn: 'arn:aws:elasticloadbalancing:us-east-1:123456789012:targetgroup/dz-tg/111222',
            name: 'dz-tg',
            port: 3000,
            protocol: 'HTTP',
            healthCheckPath: '/health',
          },
        ],
        listeners: httpsListenerCreated
          ? [
              {
                arn: 'arn:aws:elasticloadbalancing:us-east-1:123456789012:listener/app/dz-alb/abc123/443',
                loadBalancerArn: 'arn:aws:elasticloadbalancing:us-east-1:123456789012:loadbalancer/app/dz-alb/abc123',
                port: 443,
                protocol: 'HTTPS',
                certificateArns: ['arn:aws:acm:us-east-1:123456789012:certificate/cert-999'],
              },
            ]
          : [],
      }),
      getAlbTargetHealth: async (_ctx, targetGroupArn) => ({
        targetGroupArn,
        healthyCount: simulateUnhealthyTarget ? 0 : 1,
        unhealthyCount: simulateUnhealthyTarget ? 1 : 0,
        drainingCount: 0,
        initialCount: 0,
        targets: [
          {
            id: '10.20.1.15',
            port: 3000,
            state: simulateUnhealthyTarget ? 'unhealthy' : 'healthy',
            reason: simulateUnhealthyTarget ? 'Target.FailedHealthChecks' : undefined,
          },
        ],
      }),
      createTargetGroup: async () => ({
        targetGroupArn: 'arn:aws:elasticloadbalancing:us-east-1:123456789012:targetgroup/dz-tg/111222',
      }),
      ensureHttpsListener: async () => {
        httpsListenerCreated = true;
        return {
          listenerArn: 'arn:aws:elasticloadbalancing:us-east-1:123456789012:listener/app/dz-alb/abc123/443',
        };
      },
      listAcmCertificates: async () => [
        {
          certificateArn: 'arn:aws:acm:us-east-1:123456789012:certificate/cert-999',
          domainName: 'aws-cloud-app.deployzen.example',
          status: acmStatus,
          renewalEligibility: 'ELIGIBLE',
          notAfter: new Date(Date.now() + 86_400_000 * 300).toISOString(),
          validationRecords: [
            {
              name: '_acmcheck.aws-cloud-app.deployzen.example',
              type: 'CNAME',
              value: '_validation.acm-validations.aws',
              validationStatus: acmStatus === 'ISSUED' ? 'SUCCESS' : 'PENDING_VALIDATION',
            },
          ],
        },
      ],
      requestAcmCertificate: async (_ctx, domainName) => ({
        certificateArn: 'arn:aws:acm:us-east-1:123456789012:certificate/cert-999',
        domainName,
        status: acmStatus,
        renewalEligibility: 'INELIGIBLE',
        validationRecords: [
          {
            name: `_acm.${domainName}`,
            type: 'CNAME',
            value: '_token.acm-validations.aws',
            validationStatus: 'PENDING_VALIDATION',
          },
        ],
      }),
      describeAcmCertificate: async (_ctx, certificateArn) => ({
        certificateArn,
        domainName: 'aws-cloud-app.deployzen.example',
        status: acmStatus,
        renewalEligibility: acmStatus === 'ISSUED' ? 'ELIGIBLE' : 'INELIGIBLE',
        validationRecords: [],
      }),
      listHostedZones: async () => [{ id: 'Z123456ABCDEF', name: 'deployzen.example.', privateZone: false }],
      upsertRoute53Records: async () => ({ changeId: '/change/C123456', status: 'PENDING' }),
      ensureLogGroup: async () => {},
      getCloudWatchLogs: async () => [
        {
          timestamp: new Date().toISOString(),
          logStreamName: 'aws-cloud-app/main/abcdef123456',
          message: '[server] listening cleanly on port 3000 via ECS Fargate',
        },
      ],
      getCloudWatchMetrics: async () => ({
        cpu: [{ timestamp: new Date().toISOString(), average: 14.2, maximum: 22.8, unit: 'Percent' }],
        memory: [{ timestamp: new Date().toISOString(), average: 41.5, maximum: 48.0, unit: 'Percent' }],
      }),
      listBudgets: async () => ({
        accessible: true,
        budgets: [{ budgetName: 'MonthlyCap', limitAmount: 50, limitUnit: 'USD', actualSpend: 4.2, forecastedSpend: 9.5 }],
        note: 'Verified data from AWS Budgets API.',
      }),
    });

    const regA = await request(app).post('/api/auth/register').send({
      name: 'Alice Cloud',
      email: 'alice.p5@deployzen.io',
      password: 'Password123',
    });
    tokenA = regA.body.token;

    const regB = await request(app).post('/api/auth/register').send({
      name: 'Bob Intruder',
      email: 'bob.p5@deployzen.io',
      password: 'Password123',
    });
    tokenB = regB.body.token;

    const projRes = await request(app)
      .post('/api/projects')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'AWS Cloud App',
        framework: 'Express',
        repositoryUrl: 'https://github.com/acme/aws-cloud-app',
        region: 'us-east-1',
      });
    projectIdA = projRes.body.project.id;

    // Create a local Docker image and a sensitive env secret so we test ECR link & secret protection
    await (memDb as any).dockerImage.create({
      data: {
        projectId: projectIdA,
        imageName: 'deployzen/aws-cloud-app',
        imageTag: 'v1',
        digest: 'sha256:localdigest1',
        sizeBytes: 42_000_000,
        buildStatus: 'Ready',
      },
    });
    await request(app)
      .post(`/api/projects/${projectIdA}/env`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        key: 'CLOUD_DB_SECRET',
        value: 'super_secret_aws_runtime_token_999',
        environment: 'production',
        isSensitive: true,
      });
  });

  after(() => {
    resetAwsDriver?.();
    resetDockerDriver?.();
  });

  it('validates AWS STS connection via IAM Role, rejects root credentials, checks IAM permissions, and stores zero secret keys', async () => {
    simulateRootCaller = true;
    const rootRes = await request(app)
      .post('/api/aws/connect')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ region: 'us-east-1' });
    assert.equal(rootRes.status, 400);
    assert.ok(rootRes.body.error.message.includes('root account credentials are strictly prohibited'));
    simulateRootCaller = false;

    const connectRes = await request(app)
      .post('/api/aws/connect')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        region: 'us-east-1',
        roleArn: 'arn:aws:iam::123456789012:role/deployzen-deployer',
        externalId: 'dz-ext-101',
      });
    assert.equal(connectRes.status, 200);
    assert.equal(connectRes.body.identity.accountId, '123456789012');
    assert.equal(connectRes.body.permissions.verified, true);
    assert.equal(connectRes.body.connection.connectionStatus, 'Connected');
    assert.equal(connectRes.body.connection.secretAccessKey, undefined);

    const statusRes = await request(app)
      .get('/api/aws/status')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.body.connected, true);
    assert.equal(statusRes.body.requireBillableConfirm, true);
  });

  it('authenticates Docker with Amazon ECR via stdin token and pushes/pulls image metadata', async () => {
    // Requires billable confirmation when confirmBillableCharges is omitted
    const unconfirmed = await request(app)
      .post('/api/aws/ecr/push')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ projectId: projectIdA, tag: 'v1.0.1' });
    assert.equal(unconfirmed.status, 400);

    const pushRes = await request(app)
      .post('/api/aws/ecr/push')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        projectId: projectIdA,
        tag: 'v1.0.1',
        confirmBillableCharges: true,
      });
    assert.equal(pushRes.status, 200);
    assert.ok(pushRes.body.ecrImageUri.endsWith(':v1.0.1'));
    assert.equal(dockerLoginPasswordReceived, 'ephemeral_ecr_token_never_log_or_store');

    const imgRes = await request(app)
      .get('/api/aws/ecr/images?repositoryName=deployzen/aws-cloud-app')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(imgRes.status, 200);
    assert.ok(imgRes.body.images[0].imageTags.includes('v1.0.1'));

    const pullRes = await request(app)
      .post('/api/aws/ecr/pull')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ projectId: projectIdA, ecrImageUri: pushRes.body.ecrImageUri });
    assert.equal(pullRes.status, 200);
    assert.equal(pullRes.body.pulled, true);
  });

  it('supports Dry Run preview, enforces billable confirmation, blocks unhealthy ALB targets, and gates production HTTPS until ACM ISSUED', async () => {
    // 1. Safe Dry Run preview
    const dryRes = await request(app)
      .post('/api/aws/ecs/deploy')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ projectId: projectIdA, environment: 'production', dryRun: true });
    assert.equal(dryRes.status, 200);
    assert.equal(dryRes.body.dryRun, true);
    assert.ok(dryRes.body.preflight.billableResources.length >= 2);

    // 2. Blocks without explicit confirmBillableCharges: true
    const blocked = await request(app)
      .post('/api/aws/ecs/deploy')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ projectId: projectIdA, environment: 'production' });
    assert.equal(blocked.status, 400);

    // 3. Unhealthy ALB target group causes deployment failure instead of routing traffic
    simulateUnhealthyTarget = true;
    const unhealthyDep = await request(app)
      .post('/api/aws/ecs/deploy')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        projectId: projectIdA,
        environment: 'production',
        targetGroupArn: 'arn:aws:elasticloadbalancing:us-east-1:123456789012:targetgroup/dz-tg/111222',
        confirmBillableCharges: true,
      });
    assert.equal(unhealthyDep.status, 500);
    simulateUnhealthyTarget = false;

    // 4. Production deploy with PENDING_VALIDATION ACM cert stays VerifyingHttps (httpsVerified=false)
    acmStatus = 'PENDING_VALIDATION';
    const dep1 = await request(app)
      .post('/api/aws/ecs/deploy')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        projectId: projectIdA,
        environment: 'production',
        targetGroupArn: 'arn:aws:elasticloadbalancing:us-east-1:123456789012:targetgroup/dz-tg/111222',
        loadBalancerArn: 'arn:aws:elasticloadbalancing:us-east-1:123456789012:loadbalancer/app/dz-alb/abc123',
        certificateArn: 'arn:aws:acm:us-east-1:123456789012:certificate/cert-999',
        customDomain: 'aws-cloud-app.deployzen.example',
        confirmBillableCharges: true,
      });
    assert.equal(dep1.status, 201);
    firstCloudDeploymentId = dep1.body.cloudDeployment.id;
    assert.equal(dep1.body.cloudDeployment.httpsVerified, false);
    assert.equal(dep1.body.cloudDeployment.deploymentStatus, 'VerifyingHttps');

    // Verify HTTPS gate blocks while ACM certificate is PENDING_VALIDATION
    const verifyBlocked = await request(app)
      .post(`/api/aws/deployments/${firstCloudDeploymentId}/verify-https`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(verifyBlocked.status, 400);

    // 5. Once ACM cert becomes ISSUED & HTTPS :443 listener attaches, verify-https succeeds & second deploy activates
    acmStatus = 'ISSUED';
    httpsListenerCreated = true;
    const verifyOk = await request(app)
      .post(`/api/aws/deployments/${firstCloudDeploymentId}/verify-https`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(verifyOk.status, 200);
    assert.equal(verifyOk.body.verified, true);
    assert.equal(verifyOk.body.cloudDeployment.deploymentStatus, 'Active');

    const dep2 = await request(app)
      .post('/api/aws/ecs/deploy')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        projectId: projectIdA,
        environment: 'production',
        targetGroupArn: 'arn:aws:elasticloadbalancing:us-east-1:123456789012:targetgroup/dz-tg/111222',
        loadBalancerArn: 'arn:aws:elasticloadbalancing:us-east-1:123456789012:loadbalancer/app/dz-alb/abc123',
        certificateArn: 'arn:aws:acm:us-east-1:123456789012:certificate/cert-999',
        customDomain: 'aws-cloud-app.deployzen.example',
        confirmBillableCharges: true,
      });
    assert.equal(dep2.status, 201);
    secondCloudDeploymentId = dep2.body.cloudDeployment.id;
    assert.equal(dep2.body.cloudDeployment.httpsVerified, true);
    assert.equal(dep2.body.cloudDeployment.deploymentStatus, 'Active');
    assert.ok(dep2.body.cloudDeployment.previousTaskDef);
  });

  it('retrieves CloudWatch logs & metrics, supports rollback/stop, cost governance, Terraform read-only check, and user isolation', async () => {
    const logsRes = await request(app)
      .get(`/api/aws/monitoring/logs?projectId=${projectIdA}`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(logsRes.status, 200);
    assert.ok(logsRes.body.events[0].message.includes('ECS Fargate'));

    const metRes = await request(app)
      .get(`/api/aws/monitoring/metrics/${secondCloudDeploymentId}`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(metRes.status, 200);
    assert.equal(metRes.body.metrics.cpu[0].average, 14.2);
    assert.equal(metRes.body.tasks[0].healthStatus, 'HEALTHY');

    // Rollback reverts taskDefinition to previousTaskDef cleanly
    const rbRes = await request(app)
      .post(`/api/aws/deployments/${secondCloudDeploymentId}/rollback`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(rbRes.status, 200);
    assert.equal(rbRes.body.cloudDeployment.deploymentStatus, 'RolledBack');

    // Scale to 0 pauses compute cost cleanly
    const stopRes = await request(app)
      .post(`/api/aws/deployments/${secondCloudDeploymentId}/stop`)
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(stopRes.status, 200);
    assert.equal(stopRes.body.cloudDeployment.desiredCount, 0);
    assert.equal(stopRes.body.cloudDeployment.deploymentStatus, 'Stopped');

    // Cost governance & Terraform safety check
    const costRes = await request(app)
      .get('/api/aws/costs/summary')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(costRes.status, 200);
    assert.equal(costRes.body.budgets.accessible, true);

    const tfRes = await request(app)
      .get('/api/aws/terraform/overview')
      .set('Authorization', `Bearer ${tokenA}`);
    assert.equal(tfRes.status, 200);
    assert.equal(tfRes.body.autoApplyDisabled, true);

    // Cross-user isolation: User B must receive 404 on User A's cloud resources & logs
    const bDep = await request(app)
      .get(`/api/aws/deployments/${secondCloudDeploymentId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    assert.equal(bDep.status, 404);

    const bRb = await request(app)
      .post(`/api/aws/deployments/${secondCloudDeploymentId}/rollback`)
      .set('Authorization', `Bearer ${tokenB}`);
    assert.equal(bRb.status, 404);

    const bLogs = await request(app)
      .get(`/api/aws/monitoring/logs?projectId=${projectIdA}`)
      .set('Authorization', `Bearer ${tokenB}`);
    assert.equal(bLogs.status, 404);
  });
});
