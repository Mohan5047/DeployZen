import type { Request, Response } from 'express';
import * as awsAuth from '../services/awsAuth.service';
import * as awsDeploy from '../services/awsDeployment.service';
import * as awsNetMon from '../services/awsNetworkAndMonitoring.service';
import { asyncHandler } from '../utils/asyncHandler';

export const status = asyncHandler(async (req: Request, res: Response) => {
  const overview = await awsAuth.getAwsOverview(req.user!.id);
  res.status(200).json(overview);
});

export const connect = asyncHandler(async (req: Request, res: Response) => {
  const result = await awsAuth.connectAwsAccount(req.user!.id, req.body);
  res.status(200).json(result);
});

export const disconnect = asyncHandler(async (req: Request, res: Response) => {
  const result = await awsAuth.disconnectAwsAccount(req.user!.id);
  res.status(200).json(result);
});

export const listEcrRepos = asyncHandler(async (req: Request, res: Response) => {
  const region = typeof req.query.region === 'string' ? req.query.region : undefined;
  const result = await awsDeploy.listEcrRepositoriesForUser(req.user!.id, region);
  res.status(200).json(result);
});

export const createEcrRepo = asyncHandler(async (req: Request, res: Response) => {
  const result = await awsDeploy.createOrSelectEcrRepositoryForUser(req.user!.id, req.body);
  res.status(201).json(result);
});

export const listEcrImages = asyncHandler(async (req: Request, res: Response) => {
  const repositoryName = String(req.query.repositoryName || '');
  const region = typeof req.query.region === 'string' ? req.query.region : undefined;
  const result = await awsDeploy.listEcrImagesForUser(req.user!.id, repositoryName, region);
  res.status(200).json(result);
});

export const pushEcr = asyncHandler(async (req: Request, res: Response) => {
  const result = await awsDeploy.pushProjectImageToEcr(req.user!.id, req.body);
  res.status(200).json(result);
});

export const pullEcr = asyncHandler(async (req: Request, res: Response) => {
  const result = await awsDeploy.pullImageFromEcrForUser(req.user!.id, req.body);
  res.status(200).json(result);
});

export const listEcsOverview = asyncHandler(async (req: Request, res: Response) => {
  const cluster = typeof req.query.cluster === 'string' ? req.query.cluster : undefined;
  const region = typeof req.query.region === 'string' ? req.query.region : undefined;
  const result = await awsDeploy.listEcsOverviewForUser(req.user!.id, cluster, region);
  res.status(200).json(result);
});

export const deployEcs = asyncHandler(async (req: Request, res: Response) => {
  const result = await awsDeploy.deployProjectToAwsEcs(req.user!.id, req.body);
  res.status(result.dryRun ? 200 : 201).json(result);
});

export const listCloudDeployments = asyncHandler(async (req: Request, res: Response) => {
  const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
  const cloudDeployments = await awsDeploy.listCloudDeploymentsForUser(req.user!.id, projectId);
  res.status(200).json({ cloudDeployments, total: cloudDeployments.length });
});

export const getCloudDeployment = asyncHandler(async (req: Request, res: Response) => {
  const cloudDeployment = await awsDeploy.getCloudDeploymentById(req.user!.id, String(req.params.id));
  res.status(200).json({ cloudDeployment });
});

export const rollbackDeployment = asyncHandler(async (req: Request, res: Response) => {
  const cloudDeployment = await awsDeploy.rollbackCloudDeployment(req.user!.id, String(req.params.id));
  res.status(200).json({ cloudDeployment });
});

export const stopDeployment = asyncHandler(async (req: Request, res: Response) => {
  const cloudDeployment = await awsDeploy.stopCloudDeployment(req.user!.id, String(req.params.id));
  res.status(200).json({ cloudDeployment });
});

export const listAlb = asyncHandler(async (req: Request, res: Response) => {
  const region = typeof req.query.region === 'string' ? req.query.region : undefined;
  const result = await awsNetMon.listAlbOverviewForUser(req.user!.id, region);
  res.status(200).json(result);
});

export const targetHealth = asyncHandler(async (req: Request, res: Response) => {
  const targetGroupArn = String(req.query.targetGroupArn || '');
  const region = typeof req.query.region === 'string' ? req.query.region : undefined;
  const result = await awsNetMon.getAlbTargetHealthForUser(req.user!.id, targetGroupArn, region);
  res.status(200).json(result);
});

export const listDomainsAndCerts = asyncHandler(async (req: Request, res: Response) => {
  const region = typeof req.query.region === 'string' ? req.query.region : undefined;
  const result = await awsNetMon.listAcmAndZonesForUser(req.user!.id, region);
  res.status(200).json(result);
});

export const requestCert = asyncHandler(async (req: Request, res: Response) => {
  const result = await awsNetMon.requestCertificateForDomain(req.user!.id, req.body);
  res.status(201).json(result);
});

export const attachDomain = asyncHandler(async (req: Request, res: Response) => {
  const result = await awsNetMon.attachCustomDomainWithRoute53(req.user!.id, req.body);
  res.status(200).json(result);
});

export const verifyHttps = asyncHandler(async (req: Request, res: Response) => {
  const result = await awsNetMon.verifyCloudDeploymentHttps(req.user!.id, String(req.params.id));
  res.status(200).json(result);
});

export const cloudWatchLogs = asyncHandler(async (req: Request, res: Response) => {
  const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
  const logGroupName = typeof req.query.logGroup === 'string' ? req.query.logGroup : undefined;
  const filterPattern = typeof req.query.filter === 'string' ? req.query.filter : undefined;
  const region = typeof req.query.region === 'string' ? req.query.region : undefined;
  const limit = req.query.limit ? Number(req.query.limit) : 100;
  const result = await awsNetMon.getCloudWatchLogsForUser(req.user!.id, {
    projectId,
    logGroupName,
    filterPattern,
    region,
    limit: Number.isFinite(limit) ? limit : 100,
  });
  res.status(200).json(result);
});

export const cloudWatchMetrics = asyncHandler(async (req: Request, res: Response) => {
  const result = await awsNetMon.getCloudWatchMetricsForUser(req.user!.id, String(req.params.id));
  res.status(200).json(result);
});

export const cloudResources = asyncHandler(async (req: Request, res: Response) => {
  const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
  const resources = await awsNetMon.listUserCloudResources(req.user!.id, projectId);
  res.status(200).json({ resources, total: resources.length });
});

export const costSummary = asyncHandler(async (req: Request, res: Response) => {
  const summary = await awsAuth.getAwsBillingAndCostSummary(req.user!.id);
  res.status(200).json(summary);
});

export const terraformOverview = asyncHandler(async (_req: Request, res: Response) => {
  const overview = await awsAuth.getTerraformOverview();
  res.status(200).json(overview);
});
