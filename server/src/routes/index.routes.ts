import { Router } from 'express';
import authRoutes from './auth.routes';
import awsRoutes from './aws.routes';
import containerRoutes from './container.routes';
import dashboardRoutes from './dashboard.routes';
import deploymentRoutes from './deployment.routes';
import dockerRoutes from './docker.routes';
import githubRoutes from './github.routes';
import pipelineRoutes from './pipeline.routes';
import projectRoutes from './project.routes';
import repositoryRoutes from './repository.routes';
import webhookRoutes from './webhook.routes';

const router = Router();

router.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'deployzen-api',
    timestamp: new Date().toISOString(),
  });
});

router.use('/auth', authRoutes);
router.use('/aws', awsRoutes);
router.use('/github', githubRoutes);
router.use('/pipelines', pipelineRoutes);
router.use('/webhooks', webhookRoutes);
router.use('/projects', projectRoutes);
router.use('/deployments', deploymentRoutes);
router.use('/containers', containerRoutes);
router.use('/docker', dockerRoutes);
router.use('/repositories', repositoryRoutes);
router.use('/', dashboardRoutes);

export default router;
