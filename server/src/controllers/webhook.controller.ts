import type { Request, Response } from 'express';
import * as webhookService from '../services/webhook.service';
import { asyncHandler } from '../utils/asyncHandler';

export const handleGitHubWebhook = asyncHandler(async (req: Request, res: Response) => {
  const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
  const signatureHeader = req.get('x-hub-signature-256');
  const eventType = req.get('x-github-event');
  const deliveryId = req.get('x-github-delivery');

  const result = await webhookService.processGitHubWebhook({
    rawBody,
    signatureHeader,
    eventType,
    deliveryId,
    payload: (req.body ?? {}) as Record<string, any>,
  });

  res.status(200).json(result);
});

export const listEvents = asyncHandler(async (req: Request, res: Response) => {
  const limit = req.query.limit ? Number(req.query.limit) : 30;
  const events = await webhookService.listUserWebhookEvents(
    req.user!.id,
    Number.isFinite(limit) ? limit : 30
  );
  res.status(200).json({ events, total: events.length });
});
