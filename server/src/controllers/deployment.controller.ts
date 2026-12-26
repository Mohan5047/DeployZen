import type { DeploymentStatus, EnvScope } from '@prisma/client';
import type { Request, Response } from 'express';
import * as deploymentService from '../services/deployment.service';
import { asyncHandler } from '../utils/asyncHandler';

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
