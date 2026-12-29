import { EventEmitter } from 'events';
import { prisma } from '../config/database';
import { logger } from '../utils/logger';
import { redactSecrets } from './logStream.service';

export interface PipelineStreamLogPayload {
  id: string;
  executionId: string;
  stageId: string | null;
  stageName?: string;
  logLevel: 'info' | 'cmd' | 'success' | 'warn' | 'error';
  message: string;
  timestamp: string;
}

export interface PipelineStageUpdatePayload {
  executionId: string;
  stageId: string;
  stageOrder: number;
  stageName: string;
  status: string;
  errorMessage?: string | null;
}

class PipelineStreamBus extends EventEmitter {
  emitLog(executionId: string, payload: PipelineStreamLogPayload) {
    this.emit(`log:${executionId}`, payload);
  }

  emitStage(executionId: string, payload: PipelineStageUpdatePayload) {
    this.emit(`stage:${executionId}`, payload);
  }

  emitStatus(
    executionId: string,
    payload: { status: string; currentStage: string; failureReason?: string | null }
  ) {
    this.emit(`status:${executionId}`, payload);
  }

  subscribe(
    executionId: string,
    handlers: {
      onLog: (entry: PipelineStreamLogPayload) => void;
      onStage?: (stage: PipelineStageUpdatePayload) => void;
      onStatus?: (status: { status: string; currentStage: string; failureReason?: string | null }) => void;
    }
  ): () => void {
    const logEv = `log:${executionId}`;
    const stageEv = `stage:${executionId}`;
    const statusEv = `status:${executionId}`;
    this.on(logEv, handlers.onLog);
    if (handlers.onStage) this.on(stageEv, handlers.onStage);
    if (handlers.onStatus) this.on(statusEv, handlers.onStatus);

    return () => {
      this.off(logEv, handlers.onLog);
      if (handlers.onStage) this.off(stageEv, handlers.onStage);
      if (handlers.onStatus) this.off(statusEv, handlers.onStatus);
    };
  }
}

export const pipelineStreamBus = new PipelineStreamBus();
pipelineStreamBus.setMaxListeners(300);

export async function appendPipelineLog(
  executionId: string,
  stageId: string | null,
  stageName: string,
  logLevel: PipelineStreamLogPayload['logLevel'],
  rawMessage: string,
  secrets: string[] = []
): Promise<PipelineStreamLogPayload> {
  const safeMessage = redactSecrets(rawMessage, secrets);
  const now = new Date();

  let id = `plog-${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`;
  try {
    const created = await prisma.pipelineLog.create({
      data: {
        executionId,
        stageId,
        logLevel,
        message: safeMessage,
        timestamp: now,
      },
    });
    id = created.id;
  } catch (err) {
    logger.warn('Failed to persist pipeline log', {
      executionId,
      reason: err instanceof Error ? err.message : String(err),
    });
  }

  const payload: PipelineStreamLogPayload = {
    id,
    executionId,
    stageId,
    stageName,
    logLevel,
    message: safeMessage,
    timestamp: now.toISOString(),
  };

  pipelineStreamBus.emitLog(executionId, payload);
  return payload;
}
