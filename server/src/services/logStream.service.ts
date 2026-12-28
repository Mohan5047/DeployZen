import { EventEmitter } from 'events';
import { prisma } from '../config/database';
import { logger } from '../utils/logger';

export type LogStage =
  | 'Queued'
  | 'SourceRetrieval'
  | 'Configuration'
  | 'DockerBuild'
  | 'ImageValidation'
  | 'ContainerStartup'
  | 'HealthCheck'
  | 'Deploy'
  | 'Clone'
  | 'Install'
  | 'Build'
  | 'Test'
  | 'Containerize';

export type LogLevel = 'info' | 'cmd' | 'success' | 'warn' | 'error';

export interface StreamLogPayload {
  id: string;
  deploymentId: string;
  stage: string;
  level: LogLevel;
  message: string;
  timestamp: string;
}

class LogStreamBus extends EventEmitter {
  emitLog(deploymentId: string, entry: StreamLogPayload) {
    this.emit(`log:${deploymentId}`, entry);
  }

  emitStatus(deploymentId: string, payload: { status: string; failingStage?: string | null; errorMessage?: string | null }) {
    this.emit(`status:${deploymentId}`, payload);
  }

  subscribe(
    deploymentId: string,
    onLog: (entry: StreamLogPayload) => void,
    onStatus?: (payload: { status: string; failingStage?: string | null; errorMessage?: string | null }) => void
  ): () => void {
    const logEvent = `log:${deploymentId}`;
    const statusEvent = `status:${deploymentId}`;
    this.on(logEvent, onLog);
    if (onStatus) this.on(statusEvent, onStatus);
    return () => {
      this.off(logEvent, onLog);
      if (onStatus) this.off(statusEvent, onStatus);
    };
  }
}

export const logStreamBus = new LogStreamBus();
logStreamBus.setMaxListeners(200);

export function redactSecrets(message: string, secrets: string[]): string {
  let clean = message;
  for (const secret of secrets) {
    if (secret && secret.length >= 4 && clean.includes(secret)) {
      clean = clean.split(secret).join('[REDACTED_SECRET]');
    }
  }
  return clean;
}

export async function appendDeploymentLog(
  deploymentId: string,
  stage: LogStage | string,
  level: LogLevel,
  rawMessage: string,
  secrets: string[] = []
): Promise<StreamLogPayload> {
  const safeMessage = redactSecrets(rawMessage, secrets);
  const now = new Date();

  let id = `log-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`;
  try {
    const created = await prisma.deploymentLog.create({
      data: {
        deploymentId,
        stage,
        level,
        message: safeMessage,
        timestamp: now,
      },
    });
    id = created.id;
  } catch (err) {
    logger.warn('Failed to persist deployment log line', {
      deploymentId,
      reason: err instanceof Error ? err.message : String(err),
    });
  }

  const payload: StreamLogPayload = {
    id,
    deploymentId,
    stage,
    level,
    message: safeMessage,
    timestamp: now.toISOString(),
  };

  logStreamBus.emitLog(deploymentId, payload);
  return payload;
}

export async function getDeploymentLogs(deploymentId: string) {
  const rows = await prisma.deploymentLog.findMany({
    where: { deploymentId },
    orderBy: { timestamp: 'asc' },
  });

  if (rows.length > 0) {
    return rows.map((r) => ({
      id: r.id,
      deploymentId: r.deploymentId,
      stage: r.stage,
      level: r.level as LogLevel,
      message: r.message,
      timestamp: r.timestamp.toISOString(),
    }));
  }

  // Fallback for Phase 2 seeded/legacy deployments stored in Deployment.logs JSON
  const dep = await prisma.deployment.findFirst({
    where: { id: deploymentId },
    select: { logs: true, createdAt: true },
  });

  if (dep && Array.isArray(dep.logs)) {
    return (dep.logs as Array<Record<string, any>>).map((entry, idx) => ({
      id: String(entry.id ?? `${deploymentId}-legacy-${idx}`),
      deploymentId,
      stage: String(entry.stage ?? 'Build'),
      level: (entry.level as LogLevel) || 'info',
      message: String(entry.message ?? ''),
      timestamp: String(entry.timestamp ?? dep.createdAt.toISOString()),
    }));
  }

  return [];
}
