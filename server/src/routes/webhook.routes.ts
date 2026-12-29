import { Router } from 'express';
import * as webhookController from '../controllers/webhook.controller';
import { requireAuth } from '../middleware/auth.middleware';

const router = Router();

// Public GitHub webhook receiver — strictly authenticated via HMAC-SHA256 signature verification
router.post('/github', webhookController.handleGitHubWebhook);

// User-scoped webhook audit events
router.get('/events', requireAuth, webhookController.listEvents);

export default router;
