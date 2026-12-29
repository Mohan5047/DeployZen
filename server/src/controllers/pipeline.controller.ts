import type { Request, Response } from 'express';
import * as pipelineService from '../services/pipeline.service';
import { isPipelineExecutionRunning } from '../services/pipelineEngine.service';
import { pipelineStreamBus } from '../services/pipelineLogStream.service';
import { asyncHandler } from '../utils/asyncHandler';

const TERMINAL_EXECUTION_STATUSES = new Set(['Success', 'Failed', 'Canceled']);

export const list = asyncHandler(async (req: Request, res: Response) => {
  const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
  const pipelines = await pipelineService.listPipelines(req.user!.id, projectId);
  res.status(200).json({ pipelines, total: pipelines.length });
});

export const getById = asyncHandler(async (req: Request, res: Response) => {
  const pipeline = await pipelineService.getPipelineById(req.user!.id, String(req.params.id));
  res.status(200).json({ pipeline });
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const pipeline = await pipelineService.createPipeline(req.user!.id, req.body);
  res.status(201).json({ pipeline });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const pipeline = await pipelineService.updatePipeline(
    req.user!.id,
    String(req.params.id),
    req.body
  );
  res.status(200).json({ pipeline });
});

export const trigger = asyncHandler(async (req: Request, res: Response) => {
  const execution = await pipelineService.triggerPipelineExecution({
    userId: req.user!.id,
    pipelineId: String(req.params.id),
    branch: req.body?.branch,
    commitHash: req.body?.commitHash,
    commitMessage: req.body?.commitMessage,
    commitAuthor: req.user!.name,
    triggerType: 'manual',
    runEngine: req.body?.runEngine,
  });
  res.status(201).json({ execution });
});

export const listExecutions = asyncHandler(async (req: Request, res: Response) => {
  const pipelineId = typeof req.query.pipelineId === 'string' ? req.query.pipelineId : undefined;
  const limit = req.query.limit ? Number(req.query.limit) : 30;
  const executions = await pipelineService.listPipelineExecutions(
    req.user!.id,
    pipelineId,
    Number.isFinite(limit) ? limit : 30
  );
  res.status(200).json({ executions, total: executions.length });
});

export const getExecution = asyncHandler(async (req: Request, res: Response) => {
  const execution = await pipelineService.getExecutionById(
    req.user!.id,
    String(req.params.executionId)
  );
  res.status(200).json({ execution });
});

export const getExecutionLogs = asyncHandler(async (req: Request, res: Response) => {
  const logs = await pipelineService.getExecutionLogs(
    req.user!.id,
    String(req.params.executionId)
  );
  res.status(200).json({ logs, total: logs.length });
});

export const retryExecution = asyncHandler(async (req: Request, res: Response) => {
  const runEngine = typeof req.body?.runEngine === 'boolean' ? req.body.runEngine : undefined;
  const execution = await pipelineService.retryPipelineExecution(
    req.user!.id,
    String(req.params.executionId),
    runEngine
  );
  res.status(201).json({ execution });
});

export const cancelExecution = asyncHandler(async (req: Request, res: Response) => {
  const execution = await pipelineService.cancelExecutionForUser(
    req.user!.id,
    String(req.params.executionId)
  );
  res.status(200).json({ execution });
});

export const workflowYaml = asyncHandler(async (req: Request, res: Response) => {
  const result = await pipelineService.getPipelineWorkflowYaml(
    req.user!.id,
    String(req.params.id)
  );
  res.status(200).json(result);
});

/**
 * Server-Sent Events stream for real-time CI/CD pipeline logs & stage progress.
 */
export const streamExecutionLogs = asyncHandler(async (req: Request, res: Response) => {
  const executionId = String(req.params.executionId);
  const execution = await pipelineService.getExecutionById(req.user!.id, executionId);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent('status', {
    status: execution.status,
    currentStage: execution.currentStage,
    failureReason: execution.failureReason,
  });

  for (const st of execution.stages) {
    sendEvent('stage', {
      executionId,
      stageId: st.id,
      stageOrder: st.stageOrder,
      stageName: st.stageName,
      status: st.status,
      errorMessage: st.errorMessage,
    });
  }

  for (const line of execution.logs) {
    sendEvent('log', {
      id: line.id,
      executionId,
      stageId: line.stageId,
      logLevel: line.logLevel,
      message: line.message,
      timestamp: line.timestamp,
    });
  }

  if (
    TERMINAL_EXECUTION_STATUSES.has(execution.status) &&
    !isPipelineExecutionRunning(executionId)
  ) {
    sendEvent('done', { status: execution.status, currentStage: execution.currentStage });
    res.end();
    return;
  }

  const seenIds = new Set(execution.logs.map((l) => l.id));
  const unsubscribe = pipelineStreamBus.subscribe(executionId, {
    onLog: (entry) => {
      if (seenIds.has(entry.id)) return;
      seenIds.add(entry.id);
      sendEvent('log', entry);
    },
    onStage: (stage) => sendEvent('stage', stage),
    onStatus: (statusPayload) => {
      sendEvent('status', statusPayload);
      if (TERMINAL_EXECUTION_STATUSES.has(statusPayload.status)) {
        sendEvent('done', statusPayload);
        cleanup();
        res.end();
      }
    },
  });

  const heartbeat = setInterval(() => {
    if (!res.writableEnded) res.write(': keepalive\n\n');
  }, 15_000);

  const cleanup = () => {
    clearInterval(heartbeat);
    unsubscribe();
  };

  req.on('close', cleanup);
});
