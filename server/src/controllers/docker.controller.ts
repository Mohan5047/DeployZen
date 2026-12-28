import type { Request, Response } from 'express';
import { dockerService } from '../services/docker.service';
import { asyncHandler } from '../utils/asyncHandler';

export const status = asyncHandler(async (_req: Request, res: Response) => {
  const info = await dockerService.checkAvailability();
  res.status(200).json({ docker: info });
});
