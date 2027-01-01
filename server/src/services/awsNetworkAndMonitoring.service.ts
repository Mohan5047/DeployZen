import path from 'path';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { BadRequestError } from '../utils/errors';
import { logActivity } from './activity.service';
import { resolveUserAwsContext } from './awsAuth.service';
import { getCloudDeploymentById } from './awsDeployment.service';
import { getAwsDriver } from './awsDriver.service';
import { assertProjectOwnership } from './project.service';

export async function listAlbOverviewForUser(userId: string, region?: string) {
  const ctx = await resolveUserAwsContext(userId, region);
  const alb = await getAwsDriver().getAlbOverview(ctx, env.AWS_ALB_ARN || undefined);
  return { region: ctx.region, ...alb };
}

export async function getAlbTargetHealthForUser(userId: string, targetGroupArn: string, region?: string) {
  if (!targetGroupArn.startsWith('arn:aws')) {
    throw new BadRequestError('Valid targetGroupArn is required');
  }
  const ctx = await resolveUserAwsContext(userId, region);
  return getAwsDriver().getAlbTargetHealth(ctx, targetGroupArn);
}

export async function listAcmAndZonesForUser(userId: string, region?: string) {
  const ctx = await resolveUserAwsContext(userId, region);
  const driver = getAwsDriver();
  const [certificates, hostedZones] = await Promise.all([
    driver.listAcmCertificates(ctx),
    driver.listHostedZones(ctx).catch(() => []),
  ]);
  return { region: ctx.region, certificates, hostedZones };
}

export async function requestCertificateForDomain(
  userId: string,
  input: { projectId: string; domainName: string; region?: string; confirmBillableCharges?: boolean }
) {
  const project = await assertProjectOwnership(userId, input.projectId);
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(input.domainName.trim())) {
    throw new BadRequestError('Invalid domain name for ACM TLS certificate');
  }
  if (env.AWS_REQUIRE_BILLABLE_CONFIRM && !input.confirmBillableCharges) {
    throw new BadRequestError(
      'Confirm domain ownership action (confirmBillableCharges: true). Public ACM certificates are free for ALB use, while Route 53 hosted zones cost ~$0.50/month.'
    );
  }

  const ctx = await resolveUserAwsContext(userId, input.region || project.region);
  const cert = await getAwsDriver().requestAcmCertificate(ctx, input.domainName.trim());

  await prisma.cloudResource.upsert({
    where: {
      projectId_resourceType_resourceIdentifier: {
        projectId: project.id,
        resourceType: 'ACM_CERTIFICATE',
        resourceIdentifier: input.domainName.trim(),
      },
    },
    update: { resourceArn: cert.certificateArn, status: cert.status, region: ctx.region },
    create: {
      projectId: project.id,
      resourceType: 'ACM_CERTIFICATE',
      resourceIdentifier: input.domainName.trim(),
      resourceArn: cert.certificateArn,
      region: ctx.region,
      status: cert.status,
      estimatedMonthlyNote: 'Public ACM SSL certificates on ALB incur no extra certificate fee',
      metadata: { validationRecords: cert.validationRecords },
    },
  });

  await logActivity({
    userId,
    projectId: project.id,
    action: 'aws.acm.requested',
    description: `Requested ACM TLS certificate for ${input.domainName.trim()} (${cert.status})`,
  });

  return { certificate: cert };
}

export async function attachCustomDomainWithRoute53(
  userId: string,
  input: {
    cloudDeploymentId: string;
    hostedZoneId: string;
    domainName: string;
    albDnsName: string;
    albHostedZoneId: string;
    certificateArn?: string;
    confirmBillableCharges?: boolean;
  }
) {
  if (env.AWS_REQUIRE_BILLABLE_CONFIRM && !input.confirmBillableCharges) {
    throw new BadRequestError(
      'Creating Route 53 DNS records and ALB bindings requires confirmBillableCharges: true (Route 53 hosted zones cost $0.50/month + query fees).'
    );
  }

  const dep = await getCloudDeploymentById(userId, input.cloudDeploymentId);
  const ctx = await resolveUserAwsContext(userId, dep.region);
  const driver = getAwsDriver();

  const change = await driver.upsertRoute53Records(ctx, {
    hostedZoneId: input.hostedZoneId,
    recordName: input.domainName,
    recordType: 'A',
    value: input.albDnsName,
    albHostedZoneId: input.albHostedZoneId,
  });

  await prisma.cloudResource.upsert({
    where: {
      projectId_resourceType_resourceIdentifier: {
        projectId: dep.projectId,
        resourceType: 'ROUTE53_RECORD',
        resourceIdentifier: input.domainName,
      },
    },
    update: { status: change.status, region: ctx.region, metadata: { albDnsName: input.albDnsName } },
    create: {
      projectId: dep.projectId,
      resourceType: 'ROUTE53_RECORD',
      resourceIdentifier: input.domainName,
      region: ctx.region,
      status: change.status,
      estimatedMonthlyNote: 'Route 53 Hosted Zone ($0.50/mo) + DNS queries',
      metadata: { albDnsName: input.albDnsName },
    },
  });

  await prisma.cloudDeployment.update({
    where: { id: dep.id },
    data: {
      customDomain: input.domainName,
      ...(input.certificateArn ? { certificateArn: input.certificateArn } : {}),
    },
  });

  return { change, domainName: input.domainName };
}

export async function verifyCloudDeploymentHttps(userId: string, cloudDeploymentId: string) {
  const dep = await getCloudDeploymentById(userId, cloudDeploymentId);
  if (!dep.certificateArn) {
    throw new BadRequestError(
      'Cannot mark production deployment HTTPS-verified without an attached ACM Certificate ARN.'
    );
  }

  const ctx = await resolveUserAwsContext(userId, dep.region);
  const driver = getAwsDriver();
  const cert = await driver.describeAcmCertificate(ctx, dep.certificateArn);
  if (cert.status !== 'ISSUED') {
    throw new BadRequestError(
      `HTTPS verification blocked: ACM certificate status is "${cert.status}". Complete DNS CNAME ownership validation first.`
    );
  }

  let httpsListenerVerified = Boolean(dep.listenerArn);
  if (!httpsListenerVerified) {
    const alb = await driver.getAlbOverview(ctx, env.AWS_ALB_ARN || undefined);
    httpsListenerVerified = alb.listeners.some(
      (l) => l.port === 443 && l.protocol === 'HTTPS' && l.certificateArns.includes(dep.certificateArn!)
    );
  }

  if (!httpsListenerVerified) {
    throw new BadRequestError(
      'HTTPS verification blocked: no ALB HTTPS (:443) listener is configured with this ACM certificate.'
    );
  }

  const updated = await prisma.cloudDeployment.update({
    where: { id: dep.id },
    data: {
      httpsVerified: true,
      deploymentStatus: 'Active',
      deploymentUrl: `https://${dep.customDomain || `${dep.ecsService}.${env.AWS_BASE_DOMAIN}`}`,
      failureReason: null,
    },
  });

  await logActivity({
    userId,
    projectId: dep.projectId,
    action: 'aws.https.verified',
    description: `Verified ACM SSL (${cert.certificateArn}) and HTTPS listener for ${dep.ecsService}`,
  });

  return { verified: true, certificate: cert, cloudDeployment: updated };
}

export async function getCloudWatchLogsForUser(
  userId: string,
  input: { projectId?: string; logGroupName?: string; limit?: number; filterPattern?: string; region?: string }
) {
  let targetGroup = input.logGroupName?.trim() || '';
  let resolvedRegion = input.region;

  if (input.projectId) {
    const project = await assertProjectOwnership(userId, input.projectId);
    resolvedRegion = resolvedRegion || project.region;
    if (!targetGroup) {
      targetGroup = path.posix.join(env.AWS_CLOUDWATCH_LOG_GROUP, project.slug);
    }
  } else if (!targetGroup) {
    targetGroup = env.AWS_CLOUDWATCH_LOG_GROUP;
  }

  const ctx = await resolveUserAwsContext(userId, resolvedRegion);
  const events = await getAwsDriver().getCloudWatchLogs(ctx, {
    logGroupName: targetGroup,
    limit: input.limit ?? 100,
    filterPattern: input.filterPattern,
  });

  return { region: ctx.region, logGroupName: targetGroup, events };
}

export async function getCloudWatchMetricsForUser(userId: string, cloudDeploymentId: string) {
  const dep = await getCloudDeploymentById(userId, cloudDeploymentId);
  const ctx = await resolveUserAwsContext(userId, dep.region);
  const driver = getAwsDriver();

  const [metrics, tasks] = await Promise.all([
    driver.getCloudWatchMetrics(ctx, { clusterName: dep.ecsCluster, serviceName: dep.ecsService }),
    driver.listEcsTasks(ctx, dep.ecsCluster, dep.ecsService).catch(() => []),
  ]);

  const latestCpu = metrics.cpu[metrics.cpu.length - 1]?.average;
  const latestMem = metrics.memory[metrics.memory.length - 1]?.average;

  if (typeof latestCpu === 'number') {
    await prisma.cloudMetric.create({
      data: {
        cloudDeploymentId: dep.id,
        metricName: 'CPUUtilization',
        metricValue: latestCpu,
        unit: 'Percent',
      },
    });
  }
  if (typeof latestMem === 'number') {
    await prisma.cloudMetric.create({
      data: {
        cloudDeploymentId: dep.id,
        metricName: 'MemoryUtilization',
        metricValue: latestMem,
        unit: 'Percent',
      },
    });
  }

  return {
    cloudDeploymentId: dep.id,
    ecsCluster: dep.ecsCluster,
    ecsService: dep.ecsService,
    metrics,
    tasks,
  };
}

export async function listUserCloudResources(userId: string, projectId?: string) {
  return prisma.cloudResource.findMany({
    where: {
      ...(projectId ? { projectId } : {}),
      project: { userId },
    },
    orderBy: { createdAt: 'desc' },
    include: {
      project: { select: { id: true, name: true, slug: true } },
    },
  });
}
