import { execFile } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import { promisify } from 'util';
import type { EnvScope } from '@prisma/client';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { BadRequestError } from '../utils/errors';
import { logActivity } from './activity.service';
import { getAwsDriver, type AwsExecutionContext } from './awsDriver.service';

const execFileAsync = promisify(execFile);

const SAFE_IAM_ROLE_ARN = /^arn:aws[a-z-]*:iam::\d{12}:role\/[a-zA-Z0-9+=,.@_/-]+$/;
const SAFE_REGION_PATTERN = /^[a-z]{2}(-[a-z]+)+-\d{1,2}$/;

const FREE_TIER_AND_COST_WARNINGS = [
  'ECS Fargate tasks incur per-second vCPU & memory charges while desiredCount > 0.',
  'Application Load Balancers charge an hourly base fee plus LCU usage.',
  'NAT Gateways (~$32+/mo) are disabled in terraform/environments/dev by default to prevent idle hourly costs.',
  'Amazon ECR offers 500 MB/month free storage for private repos (first 12 months); lifecycle policies clean untagged images.',
  'CloudWatch Logs charges past the 5 GB monthly free tier ingestion; retention is capped cleanly.',
];

async function checkCliVersion(cmd: string, args: string[]): Promise<{ installed: boolean; version: string | null }> {
  try {
    const { stdout } = await execFileAsync(cmd, args, { timeout: 3000 });
    const firstLine = stdout.trim().split(/\r?\n/)[0] || null;
    return { installed: true, version: firstLine };
  } catch {
    return { installed: false, version: null };
  }
}

export async function resolveUserAwsContext(
  userId: string,
  overrideRegion?: string
): Promise<AwsExecutionContext & { accountIdentifier?: string }> {
  const conn = await prisma.aWSConnection.findUnique({ where: { userId } });
  const region = overrideRegion?.trim() || conn?.region || env.AWS_DEFAULT_REGION;
  if (!SAFE_REGION_PATTERN.test(region)) {
    throw new BadRequestError(`Invalid AWS region format: ${region}`);
  }
  return {
    region,
    roleArn: conn?.roleArn || env.AWS_ROLE_ARN || null,
    externalId: conn?.externalId || env.AWS_EXTERNAL_ID || null,
    accountIdentifier: conn?.accountIdentifier,
  };
}

export async function connectAwsAccount(
  userId: string,
  input: { region?: string; roleArn?: string | null; externalId?: string | null; environment?: EnvScope }
) {
  const region = (input.region || env.AWS_DEFAULT_REGION).trim();
  if (!SAFE_REGION_PATTERN.test(region)) {
    throw new BadRequestError(`Invalid AWS region "${region}" (e.g. us-east-1, ap-south-1).`);
  }

  const roleArn = input.roleArn?.trim() || env.AWS_ROLE_ARN || null;
  if (roleArn && !SAFE_IAM_ROLE_ARN.test(roleArn)) {
    throw new BadRequestError(
      'Invalid IAM Role ARN format. Expected arn:aws:iam::<12-digit-account-id>:role/<role-name>.'
    );
  }

  const externalId = input.externalId?.trim() || env.AWS_EXTERNAL_ID || null;
  const driver = getAwsDriver();
  const ctx: AwsExecutionContext = { region, roleArn, externalId };

  let identity;
  try {
    identity = await driver.getCallerIdentity(ctx);
  } catch (err) {
    throw new BadRequestError(
      `AWS STS authentication failed: ${err instanceof Error ? err.message : 'Unable to resolve AWS credentials from IAM role or SDK credential chain.'}`
    );
  }

  // Strictly block AWS root account usage
  if (identity.isRoot) {
    throw new BadRequestError(
      'AWS root account credentials are strictly prohibited. Configure a least-privilege IAM Role (STS AssumeRole, ECS Task Role, or OIDC) instead.'
    );
  }

  const permCheck = await driver.validatePermissions(ctx, identity.arn);
  const connectionStatus = permCheck.verified ? 'Connected' : 'PermissionWarning';

  const saved = await prisma.aWSConnection.upsert({
    where: { userId },
    update: {
      region,
      accountIdentifier: identity.accountId,
      authMode: identity.authMode,
      roleArn,
      externalId,
      callerArn: identity.arn,
      environment: input.environment || 'production',
      connectionStatus,
      validatedPermissions: permCheck as unknown as object,
      lastCheckedAt: new Date(),
    },
    create: {
      userId,
      region,
      accountIdentifier: identity.accountId,
      authMode: identity.authMode,
      roleArn,
      externalId,
      callerArn: identity.arn,
      environment: input.environment || 'production',
      connectionStatus,
      validatedPermissions: permCheck as unknown as object,
      lastCheckedAt: new Date(),
    },
  });

  await logActivity({
    userId,
    action: 'aws.connected',
    description: `Connected AWS account ${identity.accountId} in ${region} (${identity.authMode})`,
  });

  return {
    connection: saved,
    identity,
    permissions: permCheck,
  };
}

export async function disconnectAwsAccount(userId: string) {
  const existing = await prisma.aWSConnection.findUnique({ where: { userId } });
  if (!existing) {
    return { disconnected: true };
  }
  await prisma.aWSConnection.delete({ where: { userId } });
  await logActivity({
    userId,
    action: 'aws.disconnected',
    description: `Disconnected AWS configuration for account ${existing.accountIdentifier}`,
  });
  return { disconnected: true };
}

export async function getAwsOverview(userId: string) {
  const conn = await prisma.aWSConnection.findUnique({ where: { userId } });
  const region = conn?.region || env.AWS_DEFAULT_REGION;
  const driver = getAwsDriver();

  const [awsCli, terraformCli, resourceCount, cloudDeployments] = await Promise.all([
    checkCliVersion('aws', ['--version']),
    checkCliVersion('terraform', ['version']),
    prisma.cloudResource.count({ where: { project: { userId } } }),
    prisma.cloudDeployment.findMany({
      where: { project: { userId } },
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: { project: { select: { id: true, name: true, slug: true } } },
    }),
  ]);

  let liveClusterCount = 0;
  let liveServiceCount = 0;
  let liveEcrRepoCount = 0;
  let sdkReachable = false;
  let liveError: string | undefined;

  if (conn) {
    const ctx: AwsExecutionContext = {
      region: conn.region,
      roleArn: conn.roleArn,
      externalId: conn.externalId,
    };
    try {
      const [repos, clusters] = await Promise.all([
        driver.listEcrRepositories(ctx),
        driver.listEcsClusters(ctx),
      ]);
      liveEcrRepoCount = repos.length;
      liveClusterCount = clusters.length;
      liveServiceCount = clusters.reduce((sum, c) => sum + c.activeServicesCount, 0);
      sdkReachable = true;
    } catch (err) {
      liveError = err instanceof Error ? err.message : 'Unable to query AWS APIs right now.';
    }
  }

  return {
    connected: Boolean(conn),
    sdkReachable,
    region,
    connection: conn,
    defaultCluster: env.AWS_ECS_CLUSTER,
    baseDomain: env.AWS_BASE_DOMAIN,
    requireBillableConfirm: env.AWS_REQUIRE_BILLABLE_CONFIRM,
    cli: { aws: awsCli, terraform: terraformCli },
    counts: {
      trackedResources: resourceCount,
      cloudDeployments: cloudDeployments.length,
      liveClusters: liveClusterCount,
      liveServices: liveServiceCount,
      liveEcrRepos: liveEcrRepoCount,
    },
    recentDeployments: cloudDeployments,
    costWarnings: FREE_TIER_AND_COST_WARNINGS,
    liveError,
  };
}

export async function getAwsBillingAndCostSummary(userId: string) {
  const conn = await prisma.aWSConnection.findUnique({ where: { userId } });
  const resources = await prisma.cloudResource.findMany({
    where: { project: { userId } },
    orderBy: { createdAt: 'desc' },
    include: { project: { select: { id: true, name: true, slug: true } } },
  });
  const cloudDeployments = await prisma.cloudDeployment.findMany({
    where: { project: { userId } },
    orderBy: { createdAt: 'desc' },
    include: { project: { select: { id: true, name: true, slug: true } } },
  });

  const activeDeployments = cloudDeployments.filter(
    (d) => d.runningCount > 0 || d.desiredCount > 0 || d.deploymentStatus === 'Active'
  );
  const idleDeployments = cloudDeployments.filter(
    (d) => d.desiredCount === 0 && d.runningCount === 0
  );

  const recommendations: Array<{ severity: 'warning' | 'tip'; resource: string; action: string }> = [];
  for (const dep of activeDeployments) {
    recommendations.push({
      severity: 'warning',
      resource: `${dep.ecsCluster}/${dep.ecsService}`,
      action:
        'ECS Fargate tasks & associated ALB resources incur ongoing hourly charges. Scale desiredCount to 0 when non-production services are idle.',
    });
  }
  if (idleDeployments.length > 0) {
    recommendations.push({
      severity: 'tip',
      resource: `${idleDeployments.length} scaled-to-zero cloud deployment(s)`,
      action:
        'Compute charges stop when ECS desiredCount = 0, but check attached ALBs, ECR image storage, or CloudWatch logs and remove unneeded resources manually via Terraform or AWS Console.',
    });
  }

  let budgetsResult: {
    accessible: boolean;
    budgets: Array<{
      budgetName: string;
      limitAmount: number;
      limitUnit: string;
      actualSpend: number;
      forecastedSpend: number;
    }>;
    note: string;
  } = {
    accessible: false,
    budgets: [],
    note: 'Connect an AWS account first to retrieve verified AWS Budgets data.',
  };

  if (conn) {
    budgetsResult = await getAwsDriver().listBudgets(
      { region: conn.region, roleArn: conn.roleArn, externalId: conn.externalId },
      conn.accountIdentifier
    );
  }

  return {
    disclaimer:
      'DeployZen never fabricates exact AWS billing totals without verified AWS Budgets API responses. Ongoing charges depend on your active Fargate tasks, Load Balancers, NAT Gateways, ECR storage, and CloudWatch Logs.',
    budgets: budgetsResult,
    inventory: {
      totalTrackedResources: resources.length,
      activeCloudServices: activeDeployments.length,
      totalRunningTasks: activeDeployments.reduce((sum, d) => sum + d.runningCount, 0),
      idleOrStoppedDeployments: idleDeployments.length,
      resources,
    },
    recommendations,
    costWarnings: FREE_TIER_AND_COST_WARNINGS,
  };
}

export async function getTerraformOverview() {
  const tfRoot = path.resolve(process.cwd(), '..', 'terraform');
  const fallbackRoot = path.resolve(process.cwd(), 'terraform');
  const activeRoot = await fs
    .access(tfRoot)
    .then(() => tfRoot)
    .catch(() => fallbackRoot);

  const terraformCli = await checkCliVersion('terraform', ['version']);
  const modulesDir = path.join(activeRoot, 'modules');
  const envsDir = path.join(activeRoot, 'environments');

  let modules: string[] = [];
  let environments: string[] = [];
  try {
    const modEntries = await fs.readdir(modulesDir, { withFileTypes: true });
    modules = modEntries.filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    // ignore missing dir
  }
  try {
    const envEntries = await fs.readdir(envsDir, { withFileTypes: true });
    environments = envEntries.filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    // ignore missing dir
  }

  let validationStatus: { ran: boolean; valid: boolean; message: string } = {
    ran: false,
    valid: false,
    message: terraformCli.installed
      ? 'Run `terraform init && terraform validate && terraform plan` locally before applying.'
      : 'Terraform CLI is not installed on this API host; run Terraform commands locally or via CI.',
  };

  if (terraformCli.installed && modules.length > 0) {
    try {
      await execFileAsync('terraform', ['fmt', '-check', '-recursive'], {
        cwd: activeRoot,
        timeout: 8000,
      });
      validationStatus = {
        ran: true,
        valid: true,
        message: 'Terraform HCL formatting check passed. Review `terraform plan` before applying.',
      };
    } catch (err) {
      validationStatus = {
        ran: true,
        valid: false,
        message: err instanceof Error ? err.message : 'Terraform formatting/validation requires review.',
      };
    }
  }

  return {
    rootPath: 'terraform/',
    autoApplyDisabled: true,
    safetyNotice:
      'DeployZen never executes destructive or billable `terraform apply` or `terraform destroy` automatically. Always inspect `terraform plan` before approving infrastructure changes.',
    cli: terraformCli,
    modules,
    environments,
    validationStatus,
  };
}
