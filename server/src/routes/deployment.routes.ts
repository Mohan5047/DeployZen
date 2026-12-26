import { Router } from 'express';
import * as deploymentController from '../controllers/deployment.controller';
import { requireAuth } from '../middleware/auth.middleware';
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
router.post('/', validate(createDeploymentSchema), deploymentController.create);
router.get('/:id', validate(deploymentIdParamSchema), deploymentController.getById);
router.patch('/:id/status', validate(updateDeploymentStatusSchema), deploymentController.updateStatus);
router.put('/:id/status', validate(updateDeploymentStatusSchema), deploymentController.updateStatus);

export default router;
