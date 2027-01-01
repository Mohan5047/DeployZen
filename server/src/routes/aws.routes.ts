import { Router } from 'express';
import * as awsController from '../controllers/aws.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { deployRateLimiter } from '../middleware/rateLimit.middleware';
import { validate } from '../middleware/validate.middleware';
import {
  attachDomainSchema,
  cloudDeploymentIdParamSchema,
  connectAwsSchema,
  createEcrRepoSchema,
  deployEcsSchema,
  pullEcrSchema,
  pushEcrSchema,
  requestAcmCertSchema,
} from '../validators/aws.validator';

const router = Router();

router.use(requireAuth);

// Account, IAM & Overview
router.get('/status', awsController.status);
router.post('/connect', validate(connectAwsSchema), awsController.connect);
router.delete('/disconnect', awsController.disconnect);

// Amazon ECR
router.get('/ecr/repositories', awsController.listEcrRepos);
router.post('/ecr/repositories', validate(createEcrRepoSchema), awsController.createEcrRepo);
router.get('/ecr/images', awsController.listEcrImages);
router.post('/ecr/push', deployRateLimiter, validate(pushEcrSchema), awsController.pushEcr);
router.post('/ecr/pull', validate(pullEcrSchema), awsController.pullEcr);

// Amazon ECS & Cloud Deployments
router.get('/ecs/overview', awsController.listEcsOverview);
router.post('/ecs/deploy', deployRateLimiter, validate(deployEcsSchema), awsController.deployEcs);
router.get('/deployments', awsController.listCloudDeployments);
router.get('/deployments/:id', validate(cloudDeploymentIdParamSchema), awsController.getCloudDeployment);
router.post(
  '/deployments/:id/rollback',
  deployRateLimiter,
  validate(cloudDeploymentIdParamSchema),
  awsController.rollbackDeployment
);
router.post('/deployments/:id/stop', validate(cloudDeploymentIdParamSchema), awsController.stopDeployment);

// ALB, Route 53 & ACM HTTPS
router.get('/alb', awsController.listAlb);
router.get('/alb/target-health', awsController.targetHealth);
router.get('/domains', awsController.listDomainsAndCerts);
router.post('/domains/certificate', validate(requestAcmCertSchema), awsController.requestCert);
router.post('/domains/attach', validate(attachDomainSchema), awsController.attachDomain);
router.post(
  '/deployments/:id/verify-https',
  validate(cloudDeploymentIdParamSchema),
  awsController.verifyHttps
);

// CloudWatch Monitoring, Inventory, Costs & Terraform
router.get('/monitoring/logs', awsController.cloudWatchLogs);
router.get(
  '/monitoring/metrics/:id',
  validate(cloudDeploymentIdParamSchema),
  awsController.cloudWatchMetrics
);
router.get('/resources', awsController.cloudResources);
router.get('/costs/summary', awsController.costSummary);
router.get('/terraform/overview', awsController.terraformOverview);

export default router;
