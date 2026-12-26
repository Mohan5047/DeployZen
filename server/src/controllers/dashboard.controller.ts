import type { Request, Response } from 'express';
import { listUserActivity } from '../services/activity.service';
import { getDashboardStats } from '../services/dashboard.service';
import { asyncHandler } from '../utils/asyncHandler';

export const stats = asyncHandler(async (req: Request, res: Response) => {
  const days = req.query.days ? Number(req.query.days) : 14;
  const data = await getDashboardStats(req.user!.id, Number.isFinite(days) ? days : 14);
  res.status(200).json(data);
});

export const activity = asyncHandler(async (req: Request, res: Response) => {
  const limit = req.query.limit ? Math.min(Number(req.query.limit), 100) : 30;
  const activities = await listUserActivity(req.user!.id, Number.isFinite(limit) ? limit : 30);
  res.status(200).json({ activities, total: activities.length });
});
