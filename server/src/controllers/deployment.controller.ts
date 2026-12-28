import type { DeploymentStatus, EnvScope } from '@prisma/client';
import type { Request, Response } from 'express';
import * as deploymentService from '../services/deployment.service';
import { isDeploymentRunning } from '../services/deploymentEngine.service';
import { logStreamBus } from '../services/logStream.service';
import { asyncHandler } from '../utils/asyncHandler';

const TERMINAL_STATUSES = new Set(['Success', 'Failed', 'Canceled']);

export const list = asyncHandler(async (req: Request, res: Response) => {
  const deployments = await deploymentService.listDeployments(req.user!.id, {
    projectId: req.query.projectId as string | undefined,
    status: req.query.status as DeploymentStatus | undefined,
    environment: req.query.environment as EnvScope | undefined,
    search: req.query.search as string | undefined,
    limit: req.query.limit ? Number(req.query.limit) : 50,
  });
  res.status(200).json({ deployments, total: deployments.length });
});

export const getById = asyncHandler(async (req: Request, res: Response) => {
  const deployment = await deploymentService.getDeploymentById(req.user!.id, String(req.params.id));
  res.status(200).json({ deployment });
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const deployment = await deploymentService.createDeployment(
    req.user!.id,
    req.user!.name,
    req.body
  );
  res.status(201).json({ deployment });
});

export const updateStatus = asyncHandler(async (req: Request, res: Response) => {
  const deployment = await deploymentService.updateDeploymentStatus(
    req.user!.id,
    String(req.params.id),
    req.body
  );
  res.status(200).json({ deployment });
});

export const cancel = asyncHandler(async (req: Request, res: Response) => {
  const deployment = await deploymentService.cancelDeployment(req.user!.id, String(req.params.id));
  res.status(200).json({ deployment });
});

export const getLogs = asyncHandler(async (req: Request, res: Response) => {
  const logs = await deploymentService.getDeploymentLogsForUser(
    req.user!.id,
    String(req.params.id)
  );
  res.status(200).json({ logs, total: logs.length });
});

/**
 * Real-time Server-Sent Events stream for deployment build logs and status updates.
 */
export const streamLogs = asyncHandler(async (req: Request, res: Response) => {
  const deploymentId = String(req.params.id);
  const deployment = await deploymentService.getDeploymentById(req.user!.id, deploymentId);
  const historical = await deploymentService.getDeploymentLogsForUser(req.user!.id, deploymentId);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const sendEvent = (event: string, data: unknown) => {
    if (res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent('status', { status: deployment.status, failingStage: deployment.failingStage });
  for (const entry of historical) {
    sendEvent('log', entry);
  }

  // If deployment is already finished and not running, emit end & close cleanly
  if (TERMINAL_STATUSES.has(deployment.status) && !isDeploymentRunning(deploymentId)) {
    sendEvent('done', { status: deployment.status });
    res.end();
    return;
  }

  const seenIds = new Set(historical.map((l) => l.id));
  const unsubscribe = logStreamBus.subscribe(
    deploymentId,
    (entry) => {
      if (seenIds.has(entry.id)) return;
      seenIds.add(entry.id);
      sendEvent('log', entry);
    },
    (statusPayload) => {
      sendEvent('status', statusPayload);
      if (TERMINAL_STATUSES.has(statusPayload.status)) {
        sendEvent('done', statusPayload);
        cleanup();
        res.end();
      }
    }
  );

  const heartbeat = setInterval(() => {
    if (!res.writableEnded) res.write(': keepalive\n\n');
  }, 15_000);

  const cleanup = () => {
    clearInterval(heartbeat);
    unsubscribe();
  };

  req.on('close', cleanup);
});
