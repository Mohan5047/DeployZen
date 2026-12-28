import type { Request, Response } from 'express';
import * as containerService from '../services/container.service';
import { asyncHandler } from '../utils/asyncHandler';

export const list = asyncHandler(async (req: Request, res: Response) => {
  const projectId = typeof req.query.projectId === 'string' ? req.query.projectId : undefined;
  const containers = await containerService.listUserContainers(req.user!.id, projectId);
  res.status(200).json({ containers, total: containers.length });
});

export const getById = asyncHandler(async (req: Request, res: Response) => {
  const container = await containerService.getContainerDetails(req.user!.id, String(req.params.id));
  res.status(200).json({ container });
});

export const start = asyncHandler(async (req: Request, res: Response) => {
  const container = await containerService.startUserContainer(req.user!.id, String(req.params.id));
  res.status(200).json({ container });
});

export const stop = asyncHandler(async (req: Request, res: Response) => {
  const container = await containerService.stopUserContainer(req.user!.id, String(req.params.id));
  res.status(200).json({ container });
});

export const restart = asyncHandler(async (req: Request, res: Response) => {
  const container = await containerService.restartUserContainer(req.user!.id, String(req.params.id));
  res.status(200).json({ container });
});

export const logs = asyncHandler(async (req: Request, res: Response) => {
  const tail = req.query.tail ? Number(req.query.tail) : 120;
  const result = await containerService.getUserContainerLogs(
    req.user!.id,
    String(req.params.id),
    Number.isFinite(tail) ? tail : 120
  );
  res.status(200).json(result);
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  const result = await containerService.removeUserContainer(req.user!.id, String(req.params.id));
  res.status(200).json(result);
});
