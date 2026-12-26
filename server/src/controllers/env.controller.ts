import type { EnvScope } from '@prisma/client';
import type { Request, Response } from 'express';
import * as envService from '../services/env.service';
import { asyncHandler } from '../utils/asyncHandler';

export const list = asyncHandler(async (req: Request, res: Response) => {
  const variables = await envService.listProjectEnvVars(
    req.user!.id,
    String(req.params.id),
    req.query.environment as EnvScope | undefined
  );
  res.status(200).json({ variables, total: variables.length });
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const variable = await envService.createProjectEnvVar(
    req.user!.id,
    req.user!.name,
    String(req.params.id),
    req.body
  );
  res.status(201).json({ variable });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const variable = await envService.updateProjectEnvVar(
    req.user!.id,
    req.user!.name,
    String(req.params.id),
    String(req.params.envId),
    req.body
  );
  res.status(200).json({ variable });
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  const result = await envService.deleteProjectEnvVar(
    req.user!.id,
    String(req.params.id),
    String(req.params.envId)
  );
  res.status(200).json(result);
});

export const reveal = asyncHandler(async (req: Request, res: Response) => {
  const result = await envService.revealProjectEnvVar(
    req.user!.id,
    String(req.params.id),
    String(req.params.envId)
  );
  res.status(200).json(result);
});
