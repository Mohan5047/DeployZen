import { Router } from 'express';
import * as githubController from '../controllers/github.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { validate } from '../middleware/validate.middleware';
import {
  githubCallbackQuerySchema,
  githubExchangeBodySchema,
  importRepoSchema,
  repoIdParamSchema,
} from '../validators/github.validator';

const router = Router();

// GitHub OAuth redirect callback (authenticated via HMAC-signed state token)
router.get('/callback', validate(githubCallbackQuerySchema), githubController.oauthCallback);

router.use(requireAuth);

router.get('/status', githubController.status);
router.get('/oauth/url', githubController.oauthUrl);
router.post('/oauth/exchange', validate(githubExchangeBodySchema), githubController.oauthExchange);
router.delete('/disconnect', githubController.disconnect);

router.get('/repos', githubController.listRemoteRepos);
router.get('/repositories', githubController.listConnectedRepos);
router.post('/repositories/import', validate(importRepoSchema), githubController.importRepo);
router.get('/repositories/:id', validate(repoIdParamSchema), githubController.getRepoMetadata);

export default router;
