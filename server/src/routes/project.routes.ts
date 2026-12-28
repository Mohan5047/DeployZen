import { Router } from 'express';
import * as envController from '../controllers/env.controller';
import * as projectController from '../controllers/project.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import {
  createEnvSchema,
  envIdParamsSchema,
  listEnvQuerySchema,
  updateEnvSchema,
} from '../validators/env.validator';
import {
  createProjectSchema,
  listProjectsQuerySchema,
  projectIdParamSchema,
  updateProjectSchema,
} from '../validators/project.validator';

const router = Router();

router.use(requireAuth);

// Project CRUD
router.get('/', validate(listProjectsQuerySchema), projectController.list);
router.post('/', validate(createProjectSchema), projectController.create);
router.get('/:id', validate(projectIdParamSchema), projectController.getById);
router.get('/:id/images', validate(projectIdParamSchema), projectController.listImages);
router.put('/:id', validate(updateProjectSchema), projectController.update);
router.delete('/:id', validate(projectIdParamSchema), projectController.remove);

// Nested Environment Variables API
router.get('/:id/env', validate(listEnvQuerySchema), envController.list);
router.post('/:id/env', validate(createEnvSchema), envController.create);
router.put('/:id/env/:envId', validate(updateEnvSchema), envController.update);
router.delete('/:id/env/:envId', validate(envIdParamsSchema), envController.remove);
router.get('/:id/env/:envId/reveal', validate(envIdParamsSchema), envController.reveal);

export default router;
