import { Router } from 'express';
import * as pipelineController from '../controllers/pipeline.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { deployRateLimiter } from '../middleware/rateLimit.middleware';
import { validate } from '../middleware/validate.middleware';
import {
  createPipelineSchema,
  executionIdParamSchema,
  pipelineIdParamSchema,
  triggerPipelineSchema,
  updatePipelineSchema,
} from '../validators/pipeline.validator';

const router = Router();

router.use(requireAuth);

// Executions routes (declared before /:id to avoid param collision)
router.get('/executions', pipelineController.listExecutions);
router.get(
  '/executions/:executionId',
  validate(executionIdParamSchema),
  pipelineController.getExecution
);
router.get(
  '/executions/:executionId/logs',
  validate(executionIdParamSchema),
  pipelineController.getExecutionLogs
);
router.get(
  '/executions/:executionId/logs/stream',
  validate(executionIdParamSchema),
  pipelineController.streamExecutionLogs
);
router.post(
  '/executions/:executionId/retry',
  deployRateLimiter,
  validate(executionIdParamSchema),
  pipelineController.retryExecution
);
router.post(
  '/executions/:executionId/cancel',
  validate(executionIdParamSchema),
  pipelineController.cancelExecution
);

// Pipeline configuration & manual trigger routes
router.get('/', pipelineController.list);
router.post('/', validate(createPipelineSchema), pipelineController.create);
router.get('/:id', validate(pipelineIdParamSchema), pipelineController.getById);
router.put('/:id', validate(updatePipelineSchema), pipelineController.update);
router.get('/:id/workflow', validate(pipelineIdParamSchema), pipelineController.workflowYaml);
router.post(
  '/:id/trigger',
  deployRateLimiter,
  validate(triggerPipelineSchema),
  pipelineController.trigger
);

export default router;
