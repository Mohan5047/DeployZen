import { Router } from 'express';
import * as dashboardController from '../controllers/dashboard.controller';
import { requireAuth } from '../middleware/auth.middleware';

const router = Router();

router.use(requireAuth);

router.get('/dashboard/stats', dashboardController.stats);
router.get('/activity', dashboardController.activity);

export default router;
