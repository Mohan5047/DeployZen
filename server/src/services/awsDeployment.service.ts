import path from 'path';
import type { EnvScope } from '@prisma/client';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { decryptSecret } from '../utils/crypto';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors';
import { logActivity } from './activity.service';
import { resolveUserAwsContext } from './awsAuth.service';
import { getAwsDriver } from './awsDriver.service';
import { dockerService } from './docker.service';
import { assertProjectOwnership } from './project.service';

function sanitizeResourceName(value: string, prefix = ''): string {
  const base = value
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return `${prefix}${base}`.slice(0, 128);
}

function sanitizeDockerTag(value: string): string {
  const clean = value
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '');
  return (clean || 'latest').slice(0, 128);
}

function assertBillableConfirmation(confirm: boolean | undefined, summary: string) {
  if (env.AWS_REQUIRE_BILLABLE_CONFIRM && !confirm) {
    throw new BadRequestError(
      `Billable AWS resource confirmation required (${summary}). Preview with dryRun: true or explicitly set confirmBillableCharges: true.`
    );
  }
}

export async function listEcrRepositoriesForUser(userId: string, region?: string) {
  const ctx = await resolveUserAwsContext(userId, region);
  const repositories = await getAwsDriver().listEcrRepositories(ctx);
  return { region: ctx.region, repositories };
}

export async function createOrSelectEcrRepositoryForUser(
  userId: string,
  input: { projectId: string; repositoryName?: string; region?: string; confirmBillableCharges?: boolean }
) {
  const project = await assertProjectOwnership(userId, input.projectId);
  const ctx = await resolveUserAwsContext(userId, input.region || project.region);
  const repoName = input.repositoryName?.trim() || `${env.AWS_ECR_REPOSITORY_PREFIX}/${project.slug}`;

  const existing = await getAwsDriver().listEcrRepositories(ctx).catch(() => []);
  const alreadyExists = existing.some((r) => r.repositoryName === repoName);
  if (!alreadyExists) {
    assertBillableConfirmation(
      input.confirmBillableCharges,
      `Amazon ECR repository "${repoName}" stores Docker layers (~$0.10/GB-month beyond 500 MB free tier)`
    );
  }

  const repo = await getAwsDriver().ensureEcrRepository(ctx, repoName);

  await prisma.cloudResource.upsert({
    where: {
      projectId_resourceType_resourceIdentifier: {
        projectId: project.id,
        resourceType: 'ECR_REPOSITORY',
        resourceIdentifier: repo.repositoryName,
      },
    },
    update: {
      resourceArn: repo.repositoryArn || null,
      region: ctx.region,
      status: 'Active',
      metadata: { repositoryUri: repo.repositoryUri, registryId: repo.registryId },
    },
    create: {
      projectId: project.id,
      resourceType: 'ECR_REPOSITORY',
      resourceIdentifier: repo.repositoryName,
      resourceArn: repo.repositoryArn || null,
      region: ctx.region,
      status: 'Active',
      estimatedMonthlyNote: 'ECR storage ~$0.10/GB-month past 500 MB Free Tier',
      metadata: { repositoryUri: repo.repositoryUri, registryId: repo.registryId },
    },
  });

  await logActivity({
    userId,
    projectId: project.id,
    action: 'aws.ecr.ready',
    description: `Prepared Amazon ECR repository ${repo.repositoryUri}`,
  });

  return { region: ctx.region, repository: repo };
}

export async function listEcrImagesForUser(userId: string, repositoryName: string, region?: string) {
  const ctx = await resolveUserAwsContext(userId, region);
  const images = await getAwsDriver().listEcrImages(ctx, repositoryName);
  return { region: ctx.region, repositoryName, images };
}

export async function pushProjectImageToEcr(
  userId: string,
  input: {
    projectId: string;
    imageId?: string;
    localImageRef?: string;
    repositoryName?: string;
    tag?: string;
    region?: string;
    confirmBillableCharges?: boolean;
  }
) {
  const project = await assertProjectOwnership(userId, input.projectId);
  const ctx = await resolveUserAwsContext(userId, input.region || project.region);

  const imageRow = input.imageId
    ? await prisma.dockerImage.findFirst({ where: { id: input.imageId, projectId: project.id } })
    : await prisma.dockerImage.findFirst({
        where: { projectId: project.id, buildStatus: 'Ready' },
        orderBy: { createdAt: 'desc' },
      });

  const sourceRef =
    input.localImageRef?.trim() ||
    (imageRow ? `${imageRow.imageName}:${imageRow.imageTag}` : '');
  if (!sourceRef) {
    throw new BadRequestError('No built Docker image found for this project. Run a Phase 3/4 build first.');
  }

  const repoName = input.repositoryName?.trim() || `${env.AWS_ECR_REPOSITORY_PREFIX}/${project.slug}`;
  assertBillableConfirmation(
    input.confirmBillableCharges,
    `Pushing container image to Amazon ECR "${repoName}" consumes registry storage`
  );

  const driver = getAwsDriver();
  const repo = await driver.ensureEcrRepository(ctx, repoName);
  const auth = await driver.getEcrAuthToken(ctx);
  await dockerService.loginRegistry(auth.proxyEndpoint, auth.username, auth.password);

  const tag = sanitizeDockerTag(input.tag || imageRow?.imageTag || `v-${Date.now()}`);
  const ecrImageUri = `${repo.repositoryUri}:${tag}`;

  await dockerService.tagImage(sourceRef, ecrImageUri);
  const pushed = await dockerService.pushImage(ecrImageUri);

  if (imageRow) {
    await prisma.dockerImage.update({
      where: { id: imageRow.id },
      data: {
        registryType: 'ecr',
        ecrRepositoryUri: ecrImageUri,
        ecrDigest: pushed.digest,
      },
    });
  }

  await prisma.cloudResource.upsert({
    where: {
      projectId_resourceType_resourceIdentifier: {
        projectId: project.id,
        resourceType: 'ECR_REPOSITORY',
        resourceIdentifier: repo.repositoryName,
      },
    },
    update: {
      resourceArn: repo.repositoryArn || null,
      status: 'Active',
      metadata: { repositoryUri: repo.repositoryUri, latestTag: tag, latestDigest: pushed.digest },
    },
    create: {
      projectId: project.id,
      resourceType: 'ECR_REPOSITORY',
      resourceIdentifier: repo.repositoryName,
      resourceArn: repo.repositoryArn || null,
      region: ctx.region,
      status: 'Active',
      estimatedMonthlyNote: 'ECR image storage beyond 500 MB free tier',
      metadata: { repositoryUri: repo.repositoryUri, latestTag: tag, latestDigest: pushed.digest },
    },
  });

  await logActivity({
    userId,
    projectId: project.id,
    action: 'aws.ecr.pushed',
    description: `Pushed Docker image ${ecrImageUri} (${pushed.digest.slice(0, 19)})`,
  });

  return {
    ecrImageUri,
    digest: pushed.digest,
    repository: repo,
  };
}

export async function pullImageFromEcrForUser(
  userId: string,
  input: { projectId: string; ecrImageUri: string; region?: string }
) {
  await assertProjectOwnership(userId, input.projectId);
  const ctx = await resolveUserAwsContext(userId, input.region);
  const auth = await getAwsDriver().getEcrAuthToken(ctx);
  await dockerService.loginRegistry(auth.proxyEndpoint, auth.username, auth.password);
  await dockerService.pullImage(input.ecrImageUri);
  return { pulled: true, ecrImageUri: input.ecrImageUri };
}

export async function listEcsOverviewForUser(userId: string, clusterName?: string, region?: string) {
  const ctx = await resolveUserAwsContext(userId, region);
  const driver = getAwsDriver();
  const clusters = await driver.listEcsClusters(ctx);
  const activeCluster = clusterName || clusters[0]?.clusterName || env.AWS_ECS_CLUSTER;
  const services = activeCluster ? await driver.listEcsServices(ctx, activeCluster).catch(() => []) : [];
  return { region: ctx.region, clusters, activeCluster, services };
}

export async function deployProjectToAwsEcs(
  userId: string,
  input: {
    projectId: string;
    imageId?: string;
    ecrImageUri?: string;
    ecsCluster?: string;
    ecsService?: string;
    region?: string;
    environment?: EnvScope;
    cpuUnits?: number;
    memoryMb?: number;
    desiredCount?: number;
    containerPort?: number;
    subnets?: string[];
    securityGroups?: string[];
    targetGroupArn?: string;
    loadBalancerArn?: string;
    certificateArn?: string;
    customDomain?: string;
    requireHttps?: boolean;
    confirmBillableCharges?: boolean;
    dryRun?: boolean;
  }
) {
  const project = await assertProjectOwnership(userId, input.projectId);
  const ctx = await resolveUserAwsContext(userId, input.region || project.region);
  const environment = input.environment || 'production';
  const ecsCluster = input.ecsCluster?.trim() || env.AWS_ECS_CLUSTER;
  const ecsService = sanitizeResourceName(input.ecsService?.trim() || `${project.slug}-${environment}-svc`);
  const cpu = input.cpuUnits ?? 256;
  const memory = input.memoryMb ?? 512;
  const desiredCount = input.desiredCount ?? 1;
  const containerPort = input.containerPort ?? (project.framework === 'Vite' || project.framework === 'Static' ? 8080 : 3000);
  const logGroupName = path.posix.join(env.AWS_CLOUDWATCH_LOG_GROUP, project.slug);
  const customDomain = input.customDomain?.trim() || `${project.slug}.${env.AWS_BASE_DOMAIN}`;
  const isProd = environment === 'production';
  const requireHttps = input.requireHttps ?? isProd;

  // Build cost/preflight plan cleanly before creating any cloud resources
  const preflight = {
    project: { id: project.id, name: project.name, slug: project.slug },
    region: ctx.region,
    environment,
    ecsCluster,
    ecsService,
    fargateSizing: { cpuUnits: cpu, memoryMb: memory, desiredCount },
    logGroupName,
    customDomain,
    httpsRequiredForProduction: requireHttps,
    billableResources: [
      `ECS Fargate Service (${ecsService}, ${cpu} CPU units / ${memory} MiB x ${desiredCount} task)`,
      `CloudWatch Log Group (${logGroupName})`,
      ...(input.targetGroupArn ? [`ALB Target Group attachment (${input.targetGroupArn})`] : []),
    ],
    costNotice:
      'Running ECS Fargate tasks and ALBs accrue ongoing AWS hourly charges. You can scale desiredCount to 0 when idle.',
  };

  if (input.dryRun) {
    return { dryRun: true, preflight };
  }

  assertBillableConfirmation(
    input.confirmBillableCharges,
    `Deploying ECS Fargate service "${ecsService}" (${cpu} vCPU units / ${memory} MiB x ${desiredCount})`
  );

  // Resolve image URI (either explicit ECR URI or existing project DockerImage)
  const imageRow = input.imageId
    ? await prisma.dockerImage.findFirst({ where: { id: input.imageId, projectId: project.id } })
    : await prisma.dockerImage.findFirst({
        where: { projectId: project.id, buildStatus: 'Ready' },
        orderBy: { createdAt: 'desc' },
      });

  const imageUri =
    input.ecrImageUri?.trim() ||
    imageRow?.ecrRepositoryUri ||
    (imageRow ? `${imageRow.imageName}:${imageRow.imageTag}` : '');

  if (!imageUri) {
    throw new BadRequestError('Provide ecrImageUri or push a built Docker image to Amazon ECR before ECS deployment.');
  }

  // Load decrypted project runtime environment variables without ever logging their values
  const envRows = await prisma.environmentVariable.findMany({
    where: { projectId: project.id, environment },
  });
  const containerEnv: Record<string, string> = {
    NODE_ENV: environment === 'development' ? 'development' : 'production',
    PORT: String(containerPort),
  };
  for (const row of envRows) {
    try {
      containerEnv[row.key] = decryptSecret(row.encryptedValue);
    } catch {
      // ignore corrupted ciphertext
    }
  }

  const subnets = input.subnets?.length
    ? input.subnets
    : env.AWS_SUBNET_IDS.split(',').map((s) => s.trim()).filter(Boolean);
  const securityGroups = input.securityGroups?.length
    ? input.securityGroups
    : env.AWS_SECURITY_GROUP_IDS.split(',').map((s) => s.trim()).filter(Boolean);

  if (subnets.length === 0 || securityGroups.length === 0) {
    throw new BadRequestError(
      'AWS VPC subnets and security groups are required for Fargate awsvpc networking (pass subnets/securityGroups or set AWS_SUBNET_IDS & AWS_SECURITY_GROUP_IDS).'
    );
  }

  const executionRoleArn = env.AWS_EXECUTION_ROLE_ARN;
  if (!executionRoleArn) {
    throw new BadRequestError(
      'AWS_EXECUTION_ROLE_ARN is required to register least-privilege ECS Fargate task definitions.'
    );
  }

  // Check if previous deployment exists so rollback tracks previousTaskDef cleanly
  const prior = await prisma.cloudDeployment.findFirst({
    where: { projectId: project.id, ecsCluster, ecsService },
    orderBy: { createdAt: 'desc' },
  });

  const driver = getAwsDriver();
  const cloudDep = await prisma.cloudDeployment.create({
    data: {
      projectId: project.id,
      imageId: imageRow?.id ?? null,
      ecsCluster,
      ecsService,
      taskDefinition: `${project.slug}-task:pending`,
      previousTaskDef: prior?.taskDefinition ?? null,
      targetGroupArn: input.targetGroupArn ?? null,
      certificateArn: input.certificateArn ?? null,
      customDomain,
      logGroupName,
      region: ctx.region,
      environment,
      deploymentStatus: 'RegisteringTask',
      desiredCount,
      runningCount: 0,
      cpuUnits: cpu,
      memoryMb: memory,
    },
  });

  try {
    await driver.ensureEcsCluster(ctx, ecsCluster);
    await driver.ensureLogGroup(ctx, logGroupName, 14);

    const td = await driver.registerTaskDefinition(ctx, {
      family: sanitizeResourceName(`${project.slug}-${environment}`),
      containerName: project.slug,
      image: imageUri,
      containerPort,
      cpu,
      memory,
      envVars: containerEnv,
      executionRoleArn,
      taskRoleArn: env.AWS_TASK_ROLE_ARN || undefined,
      logGroupName,
    });

    await prisma.cloudDeployment.update({
      where: { id: cloudDep.id },
      data: {
        taskDefinition: td.taskDefinitionArn,
        deploymentStatus: 'DeployingService',
      },
    });

    const svc = await driver.deployEcsService(ctx, {
      cluster: ecsCluster,
      serviceName: ecsService,
      taskDefinitionArn: td.taskDefinitionArn,
      desiredCount,
      subnets,
      securityGroups,
      targetGroupArn: input.targetGroupArn,
      containerName: project.slug,
      containerPort,
      assignPublicIp: true,
    });

    // Verify target group health when an ALB target group is attached
    let albDns = '';
    if (input.targetGroupArn) {
      await prisma.cloudDeployment.update({
        where: { id: cloudDep.id },
        data: { deploymentStatus: 'VerifyingHealth' },
      });
      const tgHealth = await driver.getAlbTargetHealth(ctx, input.targetGroupArn);
      if (tgHealth.unhealthyCount > 0 || (desiredCount > 0 && tgHealth.healthyCount === 0 && tgHealth.initialCount === 0)) {
        throw new Error(
          `ALB Target Group health check failed (healthy=${tgHealth.healthyCount}, unhealthy=${tgHealth.unhealthyCount}). Traffic will not route to unhealthy targets.`
        );
      }
      const albInfo = await driver.getAlbOverview(ctx, input.loadBalancerArn);
      albDns = albInfo.loadBalancers[0]?.dnsName || '';
    }

    // Strict HTTPS & ACM verification gate for production readiness
    let httpsVerified = false;
    let listenerArn = '';
    let certStatusNote = '';

    if (input.certificateArn) {
      const cert = await driver.describeAcmCertificate(ctx, input.certificateArn);
      if (cert.status === 'ISSUED') {
        if (input.loadBalancerArn && input.targetGroupArn) {
          const listener = await driver.ensureHttpsListener(ctx, {
            loadBalancerArn: input.loadBalancerArn,
            targetGroupArn: input.targetGroupArn,
            certificateArn: input.certificateArn,
          });
          listenerArn = listener.listenerArn;
        }
        httpsVerified = Boolean(listenerArn || env.AWS_HTTPS_LISTENER_ARN);
        if (!httpsVerified) {
          certStatusNote = 'ACM certificate is ISSUED, but no HTTPS (:443) ALB listener is linked yet.';
        }
      } else {
        certStatusNote = `ACM certificate status is ${cert.status}; complete DNS CNAME validation before marking HTTPS verified.`;
      }
    } else if (requireHttps) {
      certStatusNote =
        'Production HTTPS verification requires an ISSUED ACM certificate and ALB HTTPS (:443) listener.';
    }

    const finalStatus =
      requireHttps && !httpsVerified
        ? 'VerifyingHttps'
        : svc.runningCount >= Math.min(desiredCount, 1) || desiredCount === 0
          ? 'Active'
          : 'VerifyingHealth';

    const deploymentUrl = httpsVerified
      ? `https://${customDomain}`
      : albDns
        ? `http://${albDns}`
        : `https://${customDomain}`;

    const updated = await prisma.cloudDeployment.update({
      where: { id: cloudDep.id },
      data: {
        deploymentStatus: finalStatus,
        runningCount: svc.runningCount,
        httpsVerified,
        listenerArn: listenerArn || null,
        deploymentUrl,
        failureReason: certStatusNote || null,
      },
      include: { project: { select: { id: true, name: true, slug: true } } },
    });

    // Track provisioned CloudResources inventory cleanly
    const tracked: Array<{
      resourceType: 'ECS_CLUSTER' | 'ECS_SERVICE' | 'ECS_TASK_DEF' | 'CLOUDWATCH_LOG_GROUP';
      resourceIdentifier: string;
      resourceArn?: string | null;
      note: string;
    }> = [
      { resourceType: 'ECS_CLUSTER', resourceIdentifier: ecsCluster, note: 'Fargate Cluster container' },
      { resourceType: 'ECS_SERVICE', resourceIdentifier: ecsService, resourceArn: svc.serviceArn || null, note: 'Fargate tasks incur hourly compute charges when desiredCount > 0' },
      { resourceType: 'ECS_TASK_DEF', resourceIdentifier: td.taskDefinitionArn, resourceArn: td.taskDefinitionArn, note: 'Task definition revision (no direct charge)' },
      { resourceType: 'CLOUDWATCH_LOG_GROUP', resourceIdentifier: logGroupName, note: 'CloudWatch Logs retention 14d' },
    ];
    for (const item of tracked) {
      await prisma.cloudResource.upsert({
        where: {
          projectId_resourceType_resourceIdentifier: {
            projectId: project.id,
            resourceType: item.resourceType,
            resourceIdentifier: item.resourceIdentifier,
          },
        },
        update: { status: 'Active', resourceArn: item.resourceArn ?? null, region: ctx.region },
        create: {
          projectId: project.id,
          resourceType: item.resourceType,
          resourceIdentifier: item.resourceIdentifier,
          resourceArn: item.resourceArn ?? null,
          region: ctx.region,
          status: 'Active',
          estimatedMonthlyNote: item.note,
        },
      });
    }

    await logActivity({
      userId,
      projectId: project.id,
      action: 'aws.ecs.deployed',
      description: `Deployed ${ecsService} (${td.taskDefinitionArn}) status=${finalStatus} httpsVerified=${httpsVerified}`,
    });

    return { dryRun: false, cloudDeployment: updated, warnings: certStatusNote ? [certStatusNote] : [] };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'ECS deployment failed';
    await prisma.cloudDeployment.update({
      where: { id: cloudDep.id },
      data: {
        deploymentStatus: 'Failed',
        failureReason: reason,
      },
    });
    throw err;
  }
}

export async function listCloudDeploymentsForUser(userId: string, projectId?: string) {
  return prisma.cloudDeployment.findMany({
    where: {
      ...(projectId ? { projectId } : {}),
      project: { userId },
    },
    orderBy: { createdAt: 'desc' },
    include: {
      project: { select: { id: true, name: true, slug: true, framework: true } },
      dockerImage: { select: { id: true, imageName: true, imageTag: true, ecrRepositoryUri: true, ecrDigest: true } },
      metrics: { orderBy: { recordedAt: 'desc' }, take: 12 },
    },
  });
}

export async function getCloudDeploymentById(userId: string, cloudDeploymentId: string) {
  const row = await prisma.cloudDeployment.findFirst({
    where: { id: cloudDeploymentId, project: { userId } },
    include: {
      project: true,
      dockerImage: true,
      metrics: { orderBy: { recordedAt: 'desc' }, take: 30 },
    },
  });
  if (!row) throw new NotFoundError('Cloud deployment not found');
  return row;
}

export async function rollbackCloudDeployment(userId: string, cloudDeploymentId: string) {
  const row = await getCloudDeploymentById(userId, cloudDeploymentId);
  if (!row.previousTaskDef) {
    throw new ConflictError('No previous task definition revision is available for rollback.');
  }

  const ctx = await resolveUserAwsContext(userId, row.region);
  const svc = await getAwsDriver().updateServiceDesiredCount(
    ctx,
    row.ecsCluster,
    row.ecsService,
    Math.max(row.desiredCount, 1),
    row.previousTaskDef
  );

  const updated = await prisma.cloudDeployment.update({
    where: { id: row.id },
    data: {
      taskDefinition: row.previousTaskDef,
      previousTaskDef: row.taskDefinition,
      deploymentStatus: 'RolledBack',
      runningCount: svc.runningCount,
      failureReason: `Rolled back to ${row.previousTaskDef}`,
    },
  });

  await logActivity({
    userId,
    projectId: row.projectId,
    action: 'aws.ecs.rolled_back',
    description: `Rolled back ${row.ecsService} to ${row.previousTaskDef}`,
  });

  return updated;
}

export async function stopCloudDeployment(userId: string, cloudDeploymentId: string) {
  const row = await getCloudDeploymentById(userId, cloudDeploymentId);
  const ctx = await resolveUserAwsContext(userId, row.region);
  await getAwsDriver().updateServiceDesiredCount(ctx, row.ecsCluster, row.ecsService, 0);

  const updated = await prisma.cloudDeployment.update({
    where: { id: row.id },
    data: {
      desiredCount: 0,
      runningCount: 0,
      deploymentStatus: 'Stopped',
    },
  });

  await logActivity({
    userId,
    projectId: row.projectId,
    action: 'aws.ecs.stopped',
    description: `Scaled ${row.ecsService} down to 0 tasks to stop Fargate compute charges`,
  });

  return updated;
}
