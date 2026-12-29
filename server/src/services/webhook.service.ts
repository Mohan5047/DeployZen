import crypto from 'crypto';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { decryptSecret } from '../utils/crypto';
import { UnauthorizedError } from '../utils/errors';
import { triggerPipelineExecution } from './pipeline.service';

export function computeGitHubSignature(rawBody: Buffer, secret: string): string {
  const digest = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return `sha256=${digest}`;
}

export function verifyHmacSignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  secret: string
): boolean {
  if (!signatureHeader || !signatureHeader.startsWith('sha256=') || !secret) {
    return false;
  }
  const expected = computeGitHubSignature(rawBody, secret);
  const a = Buffer.from(signatureHeader, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function processGitHubWebhook(params: {
  rawBody: Buffer;
  signatureHeader?: string;
  eventType?: string;
  deliveryId?: string;
  payload: Record<string, any>;
  runEngine?: boolean;
}) {
  const eventType = (params.eventType || 'unknown').trim();
  const deliveryId =
    params.deliveryId?.trim() || `local-${crypto.createHash('sha256').update(params.rawBody).digest('hex').slice(0, 16)}`;

  const repoFullName = String(params.payload.repository?.full_name || 'unknown/repo');

  // 1. Check duplicate delivery early (idempotent retry protection)
  const existingDelivery = await prisma.webhookEvent.findUnique({
    where: { deliveryId },
  });
  if (existingDelivery) {
    return {
      accepted: true,
      duplicate: true,
      status: 'Duplicate',
      deliveryId,
      triggeredExecutions: [],
    };
  }

  // 2. Find matching connected repositories & pipelines
  const repoRows = await prisma.repository.findMany({
    where: { fullName: repoFullName },
    include: {
      pipelines: {
        include: { project: true },
      },
    },
  });

  // 3. Collect valid candidate webhook secrets (per-pipeline secrets + global GITHUB_WEBHOOK_SECRET)
  const candidateSecrets: string[] = [];
  if (env.GITHUB_WEBHOOK_SECRET) {
    candidateSecrets.push(env.GITHUB_WEBHOOK_SECRET);
  }
  for (const r of repoRows) {
    for (const p of r.pipelines) {
      if (p.webhookSecretEncrypted) {
        try {
          candidateSecrets.push(decryptSecret(p.webhookSecretEncrypted));
        } catch {
          // ignore malformed secret
        }
      }
    }
  }

  const signatureValid = candidateSecrets.some((secret) =>
    verifyHmacSignature(params.rawBody, params.signatureHeader, secret)
  );

  if (!signatureValid) {
    await prisma.webhookEvent
      .create({
        data: {
          deliveryId,
          eventType,
          repositoryFullName: repoFullName,
          signatureValid: false,
          status: 'Rejected',
          errorMessage: 'Invalid or missing X-Hub-Signature-256 HMAC signature',
          repositoryId: repoRows[0]?.id ?? null,
        },
      })
      .catch(() => {});

    throw new UnauthorizedError('Invalid GitHub webhook signature');
  }

  // 4. Handle GitHub ping event cleanly
  if (eventType === 'ping') {
    await prisma.webhookEvent.create({
      data: {
        deliveryId,
        eventType,
        repositoryFullName: repoFullName,
        signatureValid: true,
        status: 'Processed',
        payloadSummary: `Webhook ping verified (${params.payload.zen || 'zen'})`,
        repositoryId: repoRows[0]?.id ?? null,
      },
    });
    return {
      accepted: true,
      duplicate: false,
      status: 'Processed',
      deliveryId,
      triggeredExecutions: [],
    };
  }

  // 5. Extract branch & commit metadata for push and pull_request events
  let branch = '';
  let commitHash = '';
  let commitMessage = '';
  let commitAuthor = 'GitHub Webhook';
  let triggerType: 'push' | 'pull_request' = 'push';
  let isBranchDeleted = false;

  if (eventType === 'push') {
    const ref = String(params.payload.ref || '');
    if (ref.startsWith('refs/heads/')) {
      branch = ref.replace('refs/heads/', '');
    }
    isBranchDeleted = Boolean(params.payload.deleted) || String(params.payload.after || '').startsWith('0000000');
    commitHash = String(params.payload.after || params.payload.head_commit?.id || '').slice(0, 12);
    commitMessage = String(params.payload.head_commit?.message || `Push to ${branch}`).split('\n')[0];
    commitAuthor = String(
      params.payload.head_commit?.author?.name || params.payload.pusher?.name || 'GitHub User'
    );
    triggerType = 'push';
  } else if (eventType === 'pull_request') {
    const action = String(params.payload.action || '');
    if (!['opened', 'synchronize', 'reopened'].includes(action)) {
      await prisma.webhookEvent.create({
        data: {
          deliveryId,
          eventType,
          repositoryFullName: repoFullName,
          signatureValid: true,
          status: 'Ignored',
          payloadSummary: `Ignored pull_request action "${action}"`,
          repositoryId: repoRows[0]?.id ?? null,
        },
      });
      return {
        accepted: true,
        duplicate: false,
        status: 'Ignored',
        deliveryId,
        triggeredExecutions: [],
      };
    }
    branch = String(params.payload.pull_request?.head?.ref || '');
    commitHash = String(params.payload.pull_request?.head?.sha || '').slice(0, 12);
    commitMessage = `PR #${params.payload.number}: ${params.payload.pull_request?.title || 'Preview'}`;
    commitAuthor = String(params.payload.pull_request?.user?.login || 'GitHub PR');
    triggerType = 'pull_request';
  } else {
    await prisma.webhookEvent.create({
      data: {
        deliveryId,
        eventType,
        repositoryFullName: repoFullName,
        signatureValid: true,
        status: 'Ignored',
        payloadSummary: `Unsupported event type "${eventType}"`,
        repositoryId: repoRows[0]?.id ?? null,
      },
    });
    return {
      accepted: true,
      duplicate: false,
      status: 'Ignored',
      deliveryId,
      triggeredExecutions: [],
    };
  }

  if (isBranchDeleted || !branch || /\[skip ci\]/i.test(commitMessage)) {
    await prisma.webhookEvent.create({
      data: {
        deliveryId,
        eventType,
        repositoryFullName: repoFullName,
        branch: branch || null,
        commitHash: commitHash || null,
        signatureValid: true,
        status: 'Ignored',
        payloadSummary: isBranchDeleted
          ? 'Branch deleted; no deployment triggered'
          : 'Skipped due to [skip ci] or missing branch',
        repositoryId: repoRows[0]?.id ?? null,
      },
    });
    return {
      accepted: true,
      duplicate: false,
      status: 'Ignored',
      deliveryId,
      triggeredExecutions: [],
    };
  }

  // 6. Trigger matching active pipelines (enforcing autoDeploy / prPreviews & deduping)
  const triggeredExecutions: Array<{ pipelineId: string; executionId: string }> = [];

  for (const repo of repoRows) {
    for (const pipe of repo.pipelines) {
      if (pipe.status !== 'Active' || !pipe.autoDeploy) continue;
      if (triggerType === 'push' && pipe.branch !== branch) continue;
      if (triggerType === 'pull_request' && !pipe.prPreviews) continue;

      // Prevent duplicate execution on same pipeline + commitHash within recent window
      if (commitHash) {
        const recentSameCommit = await prisma.pipelineExecution.findFirst({
          where: {
            pipelineId: pipe.id,
            commitHash,
            status: { in: ['Queued', 'Running'] },
          },
        });
        if (recentSameCommit) continue;
      }

      const execution = await triggerPipelineExecution({
        userId: repo.userId,
        pipelineId: pipe.id,
        commitHash,
        commitMessage,
        commitAuthor,
        branch,
        triggerType,
        deliveryId: triggeredExecutions.length === 0 ? deliveryId : `${deliveryId}-${pipe.id}`,
        runEngine: params.runEngine,
      });

      triggeredExecutions.push({ pipelineId: pipe.id, executionId: execution.id });
    }
  }

  await prisma.webhookEvent.create({
    data: {
      deliveryId,
      eventType,
      repositoryFullName: repoFullName,
      branch,
      commitHash: commitHash || null,
      signatureValid: true,
      status: triggeredExecutions.length > 0 ? 'Processed' : 'Ignored',
      payloadSummary:
        triggeredExecutions.length > 0
          ? `Triggered ${triggeredExecutions.length} pipeline(s) on ${branch} (${commitHash})`
          : `No active auto-deploy pipeline matched ${repoFullName}:${branch}`,
      repositoryId: repoRows[0]?.id ?? null,
    },
  });

  return {
    accepted: true,
    duplicate: false,
    status: triggeredExecutions.length > 0 ? 'Processed' : 'Ignored',
    deliveryId,
    triggeredExecutions,
  };
}

export async function listUserWebhookEvents(userId: string, limit = 30) {
  return prisma.webhookEvent.findMany({
    where: {
      repository: { userId },
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
    include: {
      repository: { select: { id: true, name: true, fullName: true } },
    },
  });
}
