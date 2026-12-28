import { Router } from 'express';
import * as dockerController from '../controllers/docker.controller';
import { requireAuth } from '../middleware/auth.middleware';

const router = Router();

router.use(requireAuth);

router.get('/status', dockerController.status);
router.get('/info', dockerController.status);

export default router;
