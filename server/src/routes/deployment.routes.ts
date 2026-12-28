import { Router } from 'express';
import * as deploymentController from '../controllers/deployment.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { deployRateLimiter } from '../middleware/rateLimit.middleware';
import { validate } from '../middleware/validate.middleware';
import {
  createDeploymentSchema,
  deploymentIdParamSchema,
  listDeploymentsQuerySchema,
  updateDeploymentStatusSchema,
} from '../validators/deployment.validator';

const router = Router();

router.use(requireAuth);

router.get('/', validate(listDeploymentsQuerySchema), deploymentController.list);
router.post('/', deployRateLimiter, validate(createDeploymentSchema), deploymentController.create);
router.get('/:id', validate(deploymentIdParamSchema), deploymentController.getById);
router.post('/:id/cancel', validate(deploymentIdParamSchema), deploymentController.cancel);
router.get('/:id/logs', validate(deploymentIdParamSchema), deploymentController.getLogs);
router.get('/:id/logs/stream', validate(deploymentIdParamSchema), deploymentController.streamLogs);
router.patch('/:id/status', validate(updateDeploymentStatusSchema), deploymentController.updateStatus);
router.put('/:id/status', validate(updateDeploymentStatusSchema), deploymentController.updateStatus);

export default router;
