import { Router } from 'express';
import * as containerController from '../controllers/container.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { containerIdParamSchema, containerLogsQuerySchema } from '../validators/devops.validator';

const router = Router();

router.use(requireAuth);

router.get('/', containerController.list);
router.get('/:id', validate(containerIdParamSchema), containerController.getById);
router.post('/:id/start', validate(containerIdParamSchema), containerController.start);
router.post('/:id/stop', validate(containerIdParamSchema), containerController.stop);
router.post('/:id/restart', validate(containerIdParamSchema), containerController.restart);
router.get('/:id/logs', validate(containerLogsQuerySchema), containerController.logs);
router.delete('/:id', validate(containerIdParamSchema), containerController.remove);

export default router;
