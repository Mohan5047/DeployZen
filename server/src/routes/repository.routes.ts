import { Router } from 'express';
import * as repositoryController from '../controllers/repository.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import { inspectRepositorySchema } from '../validators/devops.validator';

const router = Router();

router.use(requireAuth);

router.post('/inspect', validate(inspectRepositorySchema), repositoryController.inspect);

export default router;
