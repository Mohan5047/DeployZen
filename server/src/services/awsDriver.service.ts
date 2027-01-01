import {
  ACMClient,
  DescribeCertificateCommand,
  ListCertificatesCommand,
  RequestCertificateCommand,
} from '@aws-sdk/client-acm';
import { BudgetsClient, DescribeBudgetsCommand } from '@aws-sdk/client-budgets';
import { GetMetricStatisticsCommand, CloudWatchClient } from '@aws-sdk/client-cloudwatch';
import {
  CloudWatchLogsClient,
  CreateLogGroupCommand,
  DescribeLogStreamsCommand,
  FilterLogEventsCommand,
  PutRetentionPolicyCommand,
} from '@aws-sdk/client-cloudwatch-logs';
import {
  CreateRepositoryCommand,
  DescribeImagesCommand,
  DescribeRepositoriesCommand,
  GetAuthorizationTokenCommand,
  ECRClient,
} from '@aws-sdk/client-ecr';
import {
  CreateClusterCommand,
  CreateServiceCommand,
  DescribeClustersCommand,
  DescribeServicesCommand,
  DescribeTasksCommand,
  ECSClient,
  ListClustersCommand,
  ListServicesCommand,
  ListTasksCommand,
  RegisterTaskDefinitionCommand,
  UpdateServiceCommand,
} from '@aws-sdk/client-ecs';
import {
  CreateListenerCommand,
  CreateTargetGroupCommand,
  DescribeListenersCommand,
  DescribeLoadBalancersCommand,
  DescribeTargetGroupsCommand,
  DescribeTargetHealthCommand,
  ElasticLoadBalancingV2Client,
} from '@aws-sdk/client-elastic-load-balancing-v2';
import { IAMClient, SimulatePrincipalPolicyCommand } from '@aws-sdk/client-iam';
import {
  ChangeResourceRecordSetsCommand,
  ListHostedZonesCommand,
  Route53Client,
} from '@aws-sdk/client-route-53';
import { GetCallerIdentityCommand, STSClient } from '@aws-sdk/client-sts';
import { fromNodeProviderChain, fromTemporaryCredentials } from '@aws-sdk/credential-providers';

export interface AwsExecutionContext {
  region: string;
  roleArn?: string | null;
  externalId?: string | null;
}

export interface AwsCallerIdentityResult {
  accountId: string;
  arn: string;
  userId: string;
  isRoot: boolean;
  authMode: 'iam_role' | 'env_chain';
}

export interface AwsPermissionCheckResult {
  verified: boolean;
  method: 'iam_simulator' | 'dry_probe';
  grantedActions: string[];
  missingActions: string[];
  warnings: string[];
}

export interface EcrRepositorySummary {
  repositoryName: string;
  repositoryArn: string;
  repositoryUri: string;
  registryId: string;
  createdAt?: string;
}

export interface EcrImageSummary {
  repositoryName: string;
  imageTags: string[];
  imageDigest: string;
  imageSizeInBytes: number;
  imagePushedAt?: string;
}

export interface EcsClusterSummary {
  clusterArn: string;
  clusterName: string;
  status: string;
  runningTasksCount: number;
  pendingTasksCount: number;
  activeServicesCount: number;
}

export interface EcsServiceSummary {
  serviceArn: string;
  serviceName: string;
  clusterArn: string;
  status: string;
  taskDefinition: string;
  desiredCount: number;
  runningCount: number;
  pendingCount: number;
}

export interface EcsTaskHealthSummary {
  taskArn: string;
  lastStatus: string;
  desiredStatus: string;
  healthStatus: string;
  cpu: string;
  memory: string;
  startedAt?: string;
}

export interface AlbOverviewResult {
  loadBalancers: Array<{
    arn: string;
    name: string;
    dnsName: string;
    scheme: string;
    state: string;
    vpcId: string;
  }>;
  targetGroups: Array<{
    arn: string;
    name: string;
    port: number;
    protocol: string;
    healthCheckPath: string;
  }>;
  listeners: Array<{
    arn: string;
    loadBalancerArn: string;
    port: number;
    protocol: string;
    certificateArns: string[];
  }>;
}

export interface AlbTargetHealthSummary {
  targetGroupArn: string;
  healthyCount: number;
  unhealthyCount: number;
  drainingCount: number;
  initialCount: number;
  targets: Array<{ id: string; port: number; state: string; reason?: string; description?: string }>;
}

export interface AcmCertificateSummary {
  certificateArn: string;
  domainName: string;
  status: string;
  renewalEligibility: string;
  notAfter?: string;
  validationRecords: Array<{ name: string; type: string; value: string; validationStatus: string }>;
}

export interface CloudWatchLogEventItem {
  timestamp: string;
  logStreamName: string;
  message: string;
}

export interface CloudWatchMetricPoint {
  timestamp: string;
  average: number;
  maximum: number;
  unit: string;
}

export interface AwsBudgetItem {
  budgetName: string;
  limitAmount: number;
  limitUnit: string;
  actualSpend: number;
  forecastedSpend: number;
}

export interface AwsDriver {
  getCallerIdentity(ctx: AwsExecutionContext): Promise<AwsCallerIdentityResult>;
  validatePermissions(ctx: AwsExecutionContext, callerArn: string): Promise<AwsPermissionCheckResult>;

  listEcrRepositories(ctx: AwsExecutionContext): Promise<EcrRepositorySummary[]>;
  ensureEcrRepository(ctx: AwsExecutionContext, repoName: string): Promise<EcrRepositorySummary>;
  getEcrAuthToken(ctx: AwsExecutionContext): Promise<{ proxyEndpoint: string; username: string; password: string }>;
  listEcrImages(ctx: AwsExecutionContext, repoName: string): Promise<EcrImageSummary[]>;

  listEcsClusters(ctx: AwsExecutionContext): Promise<EcsClusterSummary[]>;
  ensureEcsCluster(ctx: AwsExecutionContext, clusterName: string): Promise<EcsClusterSummary>;
  listEcsServices(ctx: AwsExecutionContext, clusterName: string): Promise<EcsServiceSummary[]>;
  registerTaskDefinition(
    ctx: AwsExecutionContext,
    input: {
      family: string;
      containerName: string;
      image: string;
      containerPort: number;
      cpu: number;
      memory: number;
      envVars: Record<string, string>;
      executionRoleArn: string;
      taskRoleArn?: string;
      logGroupName: string;
    }
  ): Promise<{ taskDefinitionArn: string; revision: number }>;
  deployEcsService(
    ctx: AwsExecutionContext,
    input: {
      cluster: string;
      serviceName: string;
      taskDefinitionArn: string;
      desiredCount: number;
      subnets: string[];
      securityGroups: string[];
      targetGroupArn?: string;
      containerName: string;
      containerPort: number;
      assignPublicIp?: boolean;
    }
  ): Promise<EcsServiceSummary>;
  updateServiceDesiredCount(
    ctx: AwsExecutionContext,
    cluster: string,
    serviceName: string,
    desiredCount: number,
    taskDefinitionArn?: string
  ): Promise<EcsServiceSummary>;
  listEcsTasks(ctx: AwsExecutionContext, cluster: string, serviceName: string): Promise<EcsTaskHealthSummary[]>;

  getAlbOverview(ctx: AwsExecutionContext, loadBalancerArn?: string): Promise<AlbOverviewResult>;
  getAlbTargetHealth(ctx: AwsExecutionContext, targetGroupArn: string): Promise<AlbTargetHealthSummary>;
  createTargetGroup(
    ctx: AwsExecutionContext,
    input: { name: string; vpcId: string; port: number; healthCheckPath: string }
  ): Promise<{ targetGroupArn: string }>;
  ensureHttpsListener(
    ctx: AwsExecutionContext,
    input: { loadBalancerArn: string; targetGroupArn: string; certificateArn: string }
  ): Promise<{ listenerArn: string }>;

  listAcmCertificates(ctx: AwsExecutionContext): Promise<AcmCertificateSummary[]>;
  requestAcmCertificate(ctx: AwsExecutionContext, domainName: string): Promise<AcmCertificateSummary>;
  describeAcmCertificate(ctx: AwsExecutionContext, certificateArn: string): Promise<AcmCertificateSummary>;
  listHostedZones(ctx: AwsExecutionContext): Promise<Array<{ id: string; name: string; privateZone: boolean }>>;
  upsertRoute53Records(
    ctx: AwsExecutionContext,
    input: { hostedZoneId: string; recordName: string; recordType: 'CNAME' | 'A'; value: string; albHostedZoneId?: string }
  ): Promise<{ changeId: string; status: string }>;

  ensureLogGroup(ctx: AwsExecutionContext, logGroupName: string, retentionDays?: number): Promise<void>;
  getCloudWatchLogs(
    ctx: AwsExecutionContext,
    input: { logGroupName: string; limit?: number; filterPattern?: string }
  ): Promise<CloudWatchLogEventItem[]>;
  getCloudWatchMetrics(
    ctx: AwsExecutionContext,
    input: { clusterName: string; serviceName: string; periodMinutes?: number }
  ): Promise<{ cpu: CloudWatchMetricPoint[]; memory: CloudWatchMetricPoint[] }>;

  listBudgets(
    ctx: AwsExecutionContext,
    accountId: string
  ): Promise<{ accessible: boolean; budgets: AwsBudgetItem[]; note: string }>;
}

const REQUIRED_IAM_ACTIONS = [
  'sts:GetCallerIdentity',
  'ecr:CreateRepository',
  'ecr:GetAuthorizationToken',
  'ecr:DescribeImages',
  'ecs:CreateCluster',
  'ecs:RegisterTaskDefinition',
  'ecs:CreateService',
  'ecs:UpdateService',
  'ecs:DescribeServices',
  'elasticloadbalancing:DescribeLoadBalancers',
  'elasticloadbalancing:DescribeTargetHealth',
  'acm:DescribeCertificate',
  'logs:FilterLogEvents',
  'cloudwatch:GetMetricStatistics',
];

function buildClientConfig(ctx: AwsExecutionContext) {
  const credentials = ctx.roleArn
    ? fromTemporaryCredentials({
        params: {
          RoleArn: ctx.roleArn,
          RoleSessionName: 'deployzen-cloud-engine',
          ...(ctx.externalId ? { ExternalId: ctx.externalId } : {}),
        },
        clientConfig: { region: ctx.region },
      })
    : fromNodeProviderChain();

  return {
    region: ctx.region,
    credentials,
  };
}

class RealAwsSdkDriver implements AwsDriver {
  async getCallerIdentity(ctx: AwsExecutionContext): Promise<AwsCallerIdentityResult> {
    const sts = new STSClient(buildClientConfig(ctx));
    const res = await sts.send(new GetCallerIdentityCommand({}));
    const arn = res.Arn || '';
    const isRoot = /:root$/i.test(arn) || res.UserId === res.Account;
    return {
      accountId: res.Account || '',
      arn,
      userId: res.UserId || '',
      isRoot,
      authMode: ctx.roleArn ? 'iam_role' : 'env_chain',
    };
  }

  async validatePermissions(ctx: AwsExecutionContext, callerArn: string): Promise<AwsPermissionCheckResult> {
    const cfg = buildClientConfig(ctx);
    // Try IAM Policy Simulator first when inspecting an IAM Role/User ARN
    const principalArn = ctx.roleArn || (callerArn.includes(':user/') || callerArn.includes(':role/') ? callerArn : '');
    if (principalArn) {
      try {
        const iam = new IAMClient(cfg);
        const sim = await iam.send(
          new SimulatePrincipalPolicyCommand({
            PolicySourceArn: principalArn,
            ActionNames: REQUIRED_IAM_ACTIONS,
          })
        );
        const grantedActions: string[] = [];
        const missingActions: string[] = [];
        for (const evalRes of sim.EvaluationResults ?? []) {
          const action = evalRes.EvalActionName || '';
          if (evalRes.EvalDecision === 'allowed') grantedActions.push(action);
          else missingActions.push(action);
        }
        return {
          verified: missingActions.length === 0,
          method: 'iam_simulator',
          grantedActions,
          missingActions,
          warnings:
            missingActions.length > 0
              ? [`Missing least-privilege IAM permissions: ${missingActions.join(', ')}`]
              : [],
        };
      } catch {
        // Fallback to non-mutating read probes if caller lacks iam:SimulatePrincipalPolicy
      }
    }

    const grantedActions: string[] = ['sts:GetCallerIdentity'];
    const warnings: string[] = [];
    const ecr = new ECRClient(cfg);
    const ecs = new ECSClient(cfg);
    const logs = new CloudWatchLogsClient(cfg);

    await ecr
      .send(new DescribeRepositoriesCommand({ maxResults: 5 }))
      .then(() => grantedActions.push('ecr:DescribeRepositories'))
      .catch((e) => warnings.push(`ECR probe: ${e instanceof Error ? e.message : 'denied'}`));
    await ecs
      .send(new ListClustersCommand({ maxResults: 5 }))
      .then(() => grantedActions.push('ecs:ListClusters'))
      .catch((e) => warnings.push(`ECS probe: ${e instanceof Error ? e.message : 'denied'}`));
    await logs
      .send(new DescribeLogStreamsCommand({ logGroupName: '/ecs/deployzen', limit: 1 }))
      .then(() => grantedActions.push('logs:DescribeLogStreams'))
      .catch(() => {});

    return {
      verified: warnings.length === 0,
      method: 'dry_probe',
      grantedActions,
      missingActions: [],
      warnings,
    };
  }

  async listEcrRepositories(ctx: AwsExecutionContext): Promise<EcrRepositorySummary[]> {
    const ecr = new ECRClient(buildClientConfig(ctx));
    const res = await ecr.send(new DescribeRepositoriesCommand({ maxResults: 50 }));
    return (res.repositories ?? []).map((r) => ({
      repositoryName: r.repositoryName || '',
      repositoryArn: r.repositoryArn || '',
      repositoryUri: r.repositoryUri || '',
      registryId: r.registryId || '',
      createdAt: r.createdAt?.toISOString(),
    }));
  }

  async ensureEcrRepository(ctx: AwsExecutionContext, repoName: string): Promise<EcrRepositorySummary> {
    const ecr = new ECRClient(buildClientConfig(ctx));
    try {
      const existing = await ecr.send(new DescribeRepositoriesCommand({ repositoryNames: [repoName] }));
      const repo = existing.repositories?.[0];
      if (repo) {
        return {
          repositoryName: repo.repositoryName || repoName,
          repositoryArn: repo.repositoryArn || '',
          repositoryUri: repo.repositoryUri || '',
          registryId: repo.registryId || '',
          createdAt: repo.createdAt?.toISOString(),
        };
      }
    } catch {
      // Create when not present
    }
    const created = await ecr.send(
      new CreateRepositoryCommand({
        repositoryName: repoName,
        imageScanningConfiguration: { scanOnPush: true },
        encryptionConfiguration: { encryptionType: 'AES256' },
      })
    );
    const repo = created.repository!;
    return {
      repositoryName: repo.repositoryName || repoName,
      repositoryArn: repo.repositoryArn || '',
      repositoryUri: repo.repositoryUri || '',
      registryId: repo.registryId || '',
      createdAt: repo.createdAt?.toISOString(),
    };
  }

  async getEcrAuthToken(ctx: AwsExecutionContext) {
    const ecr = new ECRClient(buildClientConfig(ctx));
    const res = await ecr.send(new GetAuthorizationTokenCommand({}));
    const data = res.authorizationData?.[0];
    if (!data?.authorizationToken || !data.proxyEndpoint) {
      throw new Error('AWS ECR did not return an authorization token.');
    }
    const decoded = Buffer.from(data.authorizationToken, 'base64').toString('utf8');
    const [username, ...rest] = decoded.split(':');
    return {
      proxyEndpoint: data.proxyEndpoint.replace(/^https?:\/\//, ''),
      username: username || 'AWS',
      password: rest.join(':'),
    };
  }

  async listEcrImages(ctx: AwsExecutionContext, repoName: string): Promise<EcrImageSummary[]> {
    const ecr = new ECRClient(buildClientConfig(ctx));
    const res = await ecr.send(new DescribeImagesCommand({ repositoryName: repoName, maxResults: 30 }));
    return (res.imageDetails ?? []).map((img) => ({
      repositoryName: img.repositoryName || repoName,
      imageTags: img.imageTags ?? ['<untagged>'],
      imageDigest: img.imageDigest || '',
      imageSizeInBytes: img.imageSizeInBytes || 0,
      imagePushedAt: img.imagePushedAt?.toISOString(),
    }));
  }

  async listEcsClusters(ctx: AwsExecutionContext): Promise<EcsClusterSummary[]> {
    const ecs = new ECSClient(buildClientConfig(ctx));
    const listed = await ecs.send(new ListClustersCommand({ maxResults: 20 }));
    if (!listed.clusterArns || listed.clusterArns.length === 0) return [];
    const desc = await ecs.send(new DescribeClustersCommand({ clusters: listed.clusterArns }));
    return (desc.clusters ?? []).map((c) => ({
      clusterArn: c.clusterArn || '',
      clusterName: c.clusterName || '',
      status: c.status || 'ACTIVE',
      runningTasksCount: c.runningTasksCount ?? 0,
      pendingTasksCount: c.pendingTasksCount ?? 0,
      activeServicesCount: c.activeServicesCount ?? 0,
    }));
  }

  async ensureEcsCluster(ctx: AwsExecutionContext, clusterName: string): Promise<EcsClusterSummary> {
    const ecs = new ECSClient(buildClientConfig(ctx));
    const desc = await ecs.send(new DescribeClustersCommand({ clusters: [clusterName] }));
    const found = desc.clusters?.find((c) => c.status !== 'INACTIVE');
    if (found) {
      return {
        clusterArn: found.clusterArn || '',
        clusterName: found.clusterName || clusterName,
        status: found.status || 'ACTIVE',
        runningTasksCount: found.runningTasksCount ?? 0,
        pendingTasksCount: found.pendingTasksCount ?? 0,
        activeServicesCount: found.activeServicesCount ?? 0,
      };
    }
    const created = await ecs.send(new CreateClusterCommand({ clusterName }));
    const c = created.cluster!;
    return {
      clusterArn: c.clusterArn || '',
      clusterName: c.clusterName || clusterName,
      status: c.status || 'ACTIVE',
      runningTasksCount: 0,
      pendingTasksCount: 0,
      activeServicesCount: 0,
    };
  }

  async listEcsServices(ctx: AwsExecutionContext, clusterName: string): Promise<EcsServiceSummary[]> {
    const ecs = new ECSClient(buildClientConfig(ctx));
    const listed = await ecs.send(new ListServicesCommand({ cluster: clusterName, maxResults: 20 }));
    if (!listed.serviceArns || listed.serviceArns.length === 0) return [];
    const desc = await ecs.send(new DescribeServicesCommand({ cluster: clusterName, services: listed.serviceArns }));
    return (desc.services ?? []).map((s) => ({
      serviceArn: s.serviceArn || '',
      serviceName: s.serviceName || '',
      clusterArn: s.clusterArn || '',
      status: s.status || 'ACTIVE',
      taskDefinition: s.taskDefinition || '',
      desiredCount: s.desiredCount ?? 0,
      runningCount: s.runningCount ?? 0,
      pendingCount: s.pendingCount ?? 0,
    }));
  }

  async registerTaskDefinition(
    ctx: AwsExecutionContext,
    input: {
      family: string;
      containerName: string;
      image: string;
      containerPort: number;
      cpu: number;
      memory: number;
      envVars: Record<string, string>;
      executionRoleArn: string;
      taskRoleArn?: string;
      logGroupName: string;
    }
  ) {
    const ecs = new ECSClient(buildClientConfig(ctx));
    const res = await ecs.send(
      new RegisterTaskDefinitionCommand({
        family: input.family,
        networkMode: 'awsvpc',
        requiresCompatibilities: ['FARGATE'],
        cpu: String(input.cpu),
        memory: String(input.memory),
        executionRoleArn: input.executionRoleArn,
        ...(input.taskRoleArn ? { taskRoleArn: input.taskRoleArn } : {}),
        containerDefinitions: [
          {
            name: input.containerName,
            image: input.image,
            essential: true,
            portMappings: [{ containerPort: input.containerPort, hostPort: input.containerPort, protocol: 'tcp' }],
            environment: Object.entries(input.envVars).map(([name, value]) => ({ name, value })),
            logConfiguration: {
              logDriver: 'awslogs',
              options: {
                'awslogs-group': input.logGroupName,
                'awslogs-region': ctx.region,
                'awslogs-stream-prefix': input.containerName,
              },
            },
          },
        ],
      })
    );
    const td = res.taskDefinition!;
    return {
      taskDefinitionArn: td.taskDefinitionArn || `${input.family}:latest`,
      revision: td.revision ?? 1,
    };
  }

  async deployEcsService(
    ctx: AwsExecutionContext,
    input: {
      cluster: string;
      serviceName: string;
      taskDefinitionArn: string;
      desiredCount: number;
      subnets: string[];
      securityGroups: string[];
      targetGroupArn?: string;
      containerName: string;
      containerPort: number;
      assignPublicIp?: boolean;
    }
  ): Promise<EcsServiceSummary> {
    const ecs = new ECSClient(buildClientConfig(ctx));
    const existing = await ecs.send(
      new DescribeServicesCommand({ cluster: input.cluster, services: [input.serviceName] })
    );
    const activeExisting = existing.services?.find((s) => s.status !== 'INACTIVE');

    if (activeExisting) {
      const updated = await ecs.send(
        new UpdateServiceCommand({
          cluster: input.cluster,
          service: input.serviceName,
          taskDefinition: input.taskDefinitionArn,
          desiredCount: input.desiredCount,
          forceNewDeployment: true,
        })
      );
      const s = updated.service!;
      return {
        serviceArn: s.serviceArn || '',
        serviceName: s.serviceName || input.serviceName,
        clusterArn: s.clusterArn || '',
        status: s.status || 'ACTIVE',
        taskDefinition: s.taskDefinition || input.taskDefinitionArn,
        desiredCount: s.desiredCount ?? input.desiredCount,
        runningCount: s.runningCount ?? 0,
        pendingCount: s.pendingCount ?? 0,
      };
    }

    const created = await ecs.send(
      new CreateServiceCommand({
        cluster: input.cluster,
        serviceName: input.serviceName,
        taskDefinition: input.taskDefinitionArn,
        desiredCount: input.desiredCount,
        launchType: 'FARGATE',
        deploymentConfiguration: {
          deploymentCircuitBreaker: { enable: true, rollback: true },
        },
        networkConfiguration: {
          awsvpcConfiguration: {
            subnets: input.subnets,
            securityGroups: input.securityGroups,
            assignPublicIp: input.assignPublicIp ? 'ENABLED' : 'DISABLED',
          },
        },
        ...(input.targetGroupArn
          ? {
              loadBalancers: [
                {
                  targetGroupArn: input.targetGroupArn,
                  containerName: input.containerName,
                  containerPort: input.containerPort,
                },
              ],
            }
          : {}),
      })
    );
    const s = created.service!;
    return {
      serviceArn: s.serviceArn || '',
      serviceName: s.serviceName || input.serviceName,
      clusterArn: s.clusterArn || '',
      status: s.status || 'ACTIVE',
      taskDefinition: s.taskDefinition || input.taskDefinitionArn,
      desiredCount: s.desiredCount ?? input.desiredCount,
      runningCount: s.runningCount ?? 0,
      pendingCount: s.pendingCount ?? 0,
    };
  }

  async updateServiceDesiredCount(
    ctx: AwsExecutionContext,
    cluster: string,
    serviceName: string,
    desiredCount: number,
    taskDefinitionArn?: string
  ): Promise<EcsServiceSummary> {
    const ecs = new ECSClient(buildClientConfig(ctx));
    const res = await ecs.send(
      new UpdateServiceCommand({
        cluster,
        service: serviceName,
        desiredCount,
        ...(taskDefinitionArn ? { taskDefinition: taskDefinitionArn } : {}),
      })
    );
    const s = res.service!;
    return {
      serviceArn: s.serviceArn || '',
      serviceName: s.serviceName || serviceName,
      clusterArn: s.clusterArn || '',
      status: s.status || 'ACTIVE',
      taskDefinition: s.taskDefinition || taskDefinitionArn || '',
      desiredCount: s.desiredCount ?? desiredCount,
      runningCount: s.runningCount ?? 0,
      pendingCount: s.pendingCount ?? 0,
    };
  }

  async listEcsTasks(ctx: AwsExecutionContext, cluster: string, serviceName: string): Promise<EcsTaskHealthSummary[]> {
    const ecs = new ECSClient(buildClientConfig(ctx));
    const listed = await ecs.send(new ListTasksCommand({ cluster, serviceName, maxResults: 20 }));
    if (!listed.taskArns || listed.taskArns.length === 0) return [];
    const desc = await ecs.send(new DescribeTasksCommand({ cluster, tasks: listed.taskArns }));
    return (desc.tasks ?? []).map((t) => ({
      taskArn: t.taskArn || '',
      lastStatus: t.lastStatus || 'UNKNOWN',
      desiredStatus: t.desiredStatus || 'RUNNING',
      healthStatus: t.healthStatus || 'UNKNOWN',
      cpu: t.cpu || '256',
      memory: t.memory || '512',
      startedAt: t.startedAt?.toISOString(),
    }));
  }

  async getAlbOverview(ctx: AwsExecutionContext, loadBalancerArn?: string): Promise<AlbOverviewResult> {
    const elb = new ElasticLoadBalancingV2Client(buildClientConfig(ctx));
    const [lbs, tgs] = await Promise.all([
      elb.send(
        new DescribeLoadBalancersCommand(loadBalancerArn ? { LoadBalancerArns: [loadBalancerArn] } : { PageSize: 20 })
      ),
      elb.send(new DescribeTargetGroupsCommand({ PageSize: 20 })),
    ]);
    const lbList = (lbs.LoadBalancers ?? []).map((lb) => ({
      arn: lb.LoadBalancerArn || '',
      name: lb.LoadBalancerName || '',
      dnsName: lb.DNSName || '',
      scheme: lb.Scheme || 'internet-facing',
      state: lb.State?.Code || 'active',
      vpcId: lb.VpcId || '',
    }));

    const listeners: AlbOverviewResult['listeners'] = [];
    for (const lb of lbList.slice(0, 5)) {
      const lRes = await elb.send(new DescribeListenersCommand({ LoadBalancerArn: lb.arn })).catch(() => null);
      for (const l of lRes?.Listeners ?? []) {
        listeners.push({
          arn: l.ListenerArn || '',
          loadBalancerArn: lb.arn,
          port: l.Port ?? 80,
          protocol: l.Protocol || 'HTTP',
          certificateArns: (l.Certificates ?? []).map((c) => c.CertificateArn || '').filter(Boolean),
        });
      }
    }

    return {
      loadBalancers: lbList,
      targetGroups: (tgs.TargetGroups ?? []).map((tg) => ({
        arn: tg.TargetGroupArn || '',
        name: tg.TargetGroupName || '',
        port: tg.Port ?? 80,
        protocol: tg.Protocol || 'HTTP',
        healthCheckPath: tg.HealthCheckPath || '/',
      })),
      listeners,
    };
  }

  async getAlbTargetHealth(ctx: AwsExecutionContext, targetGroupArn: string): Promise<AlbTargetHealthSummary> {
    const elb = new ElasticLoadBalancingV2Client(buildClientConfig(ctx));
    const res = await elb.send(new DescribeTargetHealthCommand({ TargetGroupArn: targetGroupArn }));
    const targets = (res.TargetHealthDescriptions ?? []).map((d) => ({
      id: d.Target?.Id || '',
      port: d.Target?.Port ?? 0,
      state: d.TargetHealth?.State || 'unknown',
      reason: d.TargetHealth?.Reason,
      description: d.TargetHealth?.Description,
    }));
    return {
      targetGroupArn,
      healthyCount: targets.filter((t) => t.state === 'healthy').length,
      unhealthyCount: targets.filter((t) => t.state === 'unhealthy').length,
      drainingCount: targets.filter((t) => t.state === 'draining').length,
      initialCount: targets.filter((t) => t.state === 'initial').length,
      targets,
    };
  }

  async createTargetGroup(
    ctx: AwsExecutionContext,
    input: { name: string; vpcId: string; port: number; healthCheckPath: string }
  ) {
    const elb = new ElasticLoadBalancingV2Client(buildClientConfig(ctx));
    const res = await elb.send(
      new CreateTargetGroupCommand({
        Name: input.name.slice(0, 32),
        Protocol: 'HTTP',
        Port: input.port,
        VpcId: input.vpcId,
        TargetType: 'ip',
        HealthCheckEnabled: true,
        HealthCheckPath: input.healthCheckPath || '/health',
        Matcher: { HttpCode: '200-399' },
      })
    );
    return { targetGroupArn: res.TargetGroups?.[0]?.TargetGroupArn || '' };
  }

  async ensureHttpsListener(
    ctx: AwsExecutionContext,
    input: { loadBalancerArn: string; targetGroupArn: string; certificateArn: string }
  ) {
    const elb = new ElasticLoadBalancingV2Client(buildClientConfig(ctx));
    const existing = await elb.send(new DescribeListenersCommand({ LoadBalancerArn: input.loadBalancerArn }));
    const https = existing.Listeners?.find((l) => l.Port === 443);
    if (https?.ListenerArn) {
      return { listenerArn: https.ListenerArn };
    }
    const created = await elb.send(
      new CreateListenerCommand({
        LoadBalancerArn: input.loadBalancerArn,
        Port: 443,
        Protocol: 'HTTPS',
        SslPolicy: 'ELBSecurityPolicy-TLS13-1-2-2021-06',
        Certificates: [{ CertificateArn: input.certificateArn }],
        DefaultActions: [{ Type: 'forward', TargetGroupArn: input.targetGroupArn }],
      })
    );
    return { listenerArn: created.Listeners?.[0]?.ListenerArn || '' };
  }

  async listAcmCertificates(ctx: AwsExecutionContext): Promise<AcmCertificateSummary[]> {
    const acm = new ACMClient(buildClientConfig(ctx));
    const list = await acm.send(new ListCertificatesCommand({ MaxItems: 20 }));
    const out: AcmCertificateSummary[] = [];
    for (const summary of list.CertificateSummaryList ?? []) {
      if (!summary.CertificateArn) continue;
      out.push(await this.describeAcmCertificate(ctx, summary.CertificateArn));
    }
    return out;
  }

  async requestAcmCertificate(ctx: AwsExecutionContext, domainName: string): Promise<AcmCertificateSummary> {
    const acm = new ACMClient(buildClientConfig(ctx));
    const req = await acm.send(
      new RequestCertificateCommand({
        DomainName: domainName,
        ValidationMethod: 'DNS',
      })
    );
    return this.describeAcmCertificate(ctx, req.CertificateArn!);
  }

  async describeAcmCertificate(ctx: AwsExecutionContext, certificateArn: string): Promise<AcmCertificateSummary> {
    const acm = new ACMClient(buildClientConfig(ctx));
    const desc = await acm.send(new DescribeCertificateCommand({ CertificateArn: certificateArn }));
    const c = desc.Certificate!;
    return {
      certificateArn: c.CertificateArn || certificateArn,
      domainName: c.DomainName || '',
      status: c.Status || 'PENDING_VALIDATION',
      renewalEligibility: c.RenewalEligibility || 'INELIGIBLE',
      notAfter: c.NotAfter?.toISOString(),
      validationRecords: (c.DomainValidationOptions ?? [])
        .filter((v) => v.ResourceRecord)
        .map((v) => ({
          name: v.ResourceRecord?.Name || '',
          type: v.ResourceRecord?.Type || 'CNAME',
          value: v.ResourceRecord?.Value || '',
          validationStatus: v.ValidationStatus || 'PENDING_VALIDATION',
        })),
    };
  }

  async listHostedZones(ctx: AwsExecutionContext) {
    const r53 = new Route53Client({ ...buildClientConfig(ctx), region: 'us-east-1' });
    const res = await r53.send(new ListHostedZonesCommand({ MaxItems: 30 }));
    return (res.HostedZones ?? []).map((z) => ({
      id: (z.Id || '').replace('/hostedzone/', ''),
      name: z.Name || '',
      privateZone: Boolean(z.Config?.PrivateZone),
    }));
  }

  async upsertRoute53Records(
    ctx: AwsExecutionContext,
    input: { hostedZoneId: string; recordName: string; recordType: 'CNAME' | 'A'; value: string; albHostedZoneId?: string }
  ) {
    const r53 = new Route53Client({ ...buildClientConfig(ctx), region: 'us-east-1' });
    const change =
      input.recordType === 'A' && input.albHostedZoneId
        ? {
            Action: 'UPSERT' as const,
            ResourceRecordSet: {
              Name: input.recordName,
              Type: 'A' as const,
              AliasTarget: {
                HostedZoneId: input.albHostedZoneId,
                DNSName: input.value,
                EvaluateTargetHealth: true,
              },
            },
          }
        : {
            Action: 'UPSERT' as const,
            ResourceRecordSet: {
              Name: input.recordName,
              Type: 'CNAME' as const,
              TTL: 300,
              ResourceRecords: [{ Value: input.value }],
            },
          };

    const res = await r53.send(
      new ChangeResourceRecordSetsCommand({
        HostedZoneId: input.hostedZoneId,
        ChangeBatch: {
          Comment: 'Managed safely by DeployZen Phase 5',
          Changes: [change],
        },
      })
    );
    return {
      changeId: res.ChangeInfo?.Id || '',
      status: res.ChangeInfo?.Status || 'PENDING',
    };
  }

  async ensureLogGroup(ctx: AwsExecutionContext, logGroupName: string, retentionDays = 14) {
    const cw = new CloudWatchLogsClient(buildClientConfig(ctx));
    await cw.send(new CreateLogGroupCommand({ logGroupName })).catch(() => {});
    await cw.send(new PutRetentionPolicyCommand({ logGroupName, retentionInDays: retentionDays })).catch(() => {});
  }

  async getCloudWatchLogs(
    ctx: AwsExecutionContext,
    input: { logGroupName: string; limit?: number; filterPattern?: string }
  ): Promise<CloudWatchLogEventItem[]> {
    const cw = new CloudWatchLogsClient(buildClientConfig(ctx));
    const res = await cw.send(
      new FilterLogEventsCommand({
        logGroupName: input.logGroupName,
        limit: Math.min(input.limit ?? 100, 200),
        ...(input.filterPattern ? { filterPattern: input.filterPattern } : {}),
      })
    );
    return (res.events ?? []).map((ev) => ({
      timestamp: ev.timestamp ? new Date(ev.timestamp).toISOString() : new Date().toISOString(),
      logStreamName: ev.logStreamName || 'ecs',
      message: (ev.message || '').trimEnd(),
    }));
  }

  async getCloudWatchMetrics(
    ctx: AwsExecutionContext,
    input: { clusterName: string; serviceName: string; periodMinutes?: number }
  ) {
    const cw = new CloudWatchClient(buildClientConfig(ctx));
    const end = new Date();
    const start = new Date(end.getTime() - (input.periodMinutes ?? 60) * 60_000);
    const dims = [
      { Name: 'ClusterName', Value: input.clusterName },
      { Name: 'ServiceName', Value: input.serviceName },
    ];

    const [cpuRes, memRes] = await Promise.all([
      cw.send(
        new GetMetricStatisticsCommand({
          Namespace: 'AWS/ECS',
          MetricName: 'CPUUtilization',
          Dimensions: dims,
          StartTime: start,
          EndTime: end,
          Period: 300,
          Statistics: ['Average', 'Maximum'],
        })
      ),
      cw.send(
        new GetMetricStatisticsCommand({
          Namespace: 'AWS/ECS',
          MetricName: 'MemoryUtilization',
          Dimensions: dims,
          StartTime: start,
          EndTime: end,
          Period: 300,
          Statistics: ['Average', 'Maximum'],
        })
      ),
    ]);

    const mapPts = (pts?: typeof cpuRes.Datapoints): CloudWatchMetricPoint[] =>
      (pts ?? [])
        .sort((a, b) => (a.Timestamp?.getTime() ?? 0) - (b.Timestamp?.getTime() ?? 0))
        .map((p) => ({
          timestamp: p.Timestamp?.toISOString() || new Date().toISOString(),
          average: Number((p.Average ?? 0).toFixed(2)),
          maximum: Number((p.Maximum ?? 0).toFixed(2)),
          unit: p.Unit || 'Percent',
        }));

    return {
      cpu: mapPts(cpuRes.Datapoints),
      memory: mapPts(memRes.Datapoints),
    };
  }

  async listBudgets(ctx: AwsExecutionContext, accountId: string) {
    if (!accountId) {
      return {
        accessible: false,
        budgets: [],
        note: 'Connect an AWS account via STS first to query verified AWS Budgets.',
      };
    }
    try {
      const client = new BudgetsClient({ ...buildClientConfig(ctx), region: 'us-east-1' });
      const res = await client.send(new DescribeBudgetsCommand({ AccountId: accountId, MaxResults: 10 }));
      return {
        accessible: true,
        budgets: (res.Budgets ?? []).map((b) => ({
          budgetName: b.BudgetName || 'Budget',
          limitAmount: Number(b.BudgetLimit?.Amount || 0),
          limitUnit: b.BudgetLimit?.Unit || 'USD',
          actualSpend: Number(b.CalculatedSpend?.ActualSpend?.Amount || 0),
          forecastedSpend: Number(b.CalculatedSpend?.ForecastedSpend?.Amount || 0),
        })),
        note: 'Verified data from AWS Budgets API.',
      };
    } catch (err) {
      return {
        accessible: false,
        budgets: [],
        note: `AWS Budgets API unavailable or requires budgets:ViewBudget permission (${err instanceof Error ? err.message : 'denied'}). Never assuming exact dollar spend without verified AWS billing data.`,
      };
    }
  }
}

const defaultAwsDriver = new RealAwsSdkDriver();
let activeAwsDriver: AwsDriver = defaultAwsDriver;

export function setAwsDriver(driver: AwsDriver): void {
  activeAwsDriver = driver;
}

export function resetAwsDriver(): void {
  activeAwsDriver = defaultAwsDriver;
}

export function getAwsDriver(): AwsDriver {
  return activeAwsDriver;
}
