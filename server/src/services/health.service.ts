import http from 'http';
import { env } from '../config/env';
import { dockerService } from './docker.service';

export interface HealthCheckOptions {
  hostPort: number;
  healthCheckPath: string;
  containerId?: string;
  timeoutMs?: number;
  intervalMs?: number;
  signal?: AbortSignal;
  onAttempt?: (attempt: number, statusCode: number | null, detail: string) => void;
}

export interface HealthCheckResult {
  healthy: boolean;
  statusCode: number | null;
  attempts: number;
  elapsedMs: number;
  error?: string;
}

function probeHttp(hostPort: number, path: string): Promise<{ ok: boolean; statusCode: number | null; error?: string }> {
  return new Promise((resolve) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port: hostPort,
        path: path.startsWith('/') ? path : `/${path}`,
        method: 'GET',
        timeout: 2500,
      },
      (res) => {
        res.resume();
        const code = res.statusCode ?? 500;
        resolve({ ok: code >= 200 && code < 400, statusCode: code });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      resolve({ ok: false, statusCode: null, error: 'HTTP health check timed out' });
    });

    req.on('error', (err) => {
      resolve({ ok: false, statusCode: null, error: err.message });
    });

    req.end();
  });
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('Health check aborted'));
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new Error('Health check aborted'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function waitForContainerHealthy(
  options: HealthCheckOptions
): Promise<HealthCheckResult> {
  const timeoutMs = options.timeoutMs ?? env.HEALTHCHECK_TIMEOUT_MS;
  const intervalMs = options.intervalMs ?? 800;
  const start = Date.now();
  let attempts = 0;
  let lastError = 'Application did not respond to health checks in time';
  let lastCode: number | null = null;

  while (Date.now() - start < timeoutMs) {
    if (options.signal?.aborted) {
      return {
        healthy: false,
        statusCode: lastCode,
        attempts,
        elapsedMs: Date.now() - start,
        error: 'Canceled by user',
      };
    }

    attempts += 1;

    // Verify container hasn't crashed prematurely
    if (options.containerId) {
      try {
        const inspected = await dockerService.inspectContainer(options.containerId);
        if (!inspected.running && attempts > 2) {
          return {
            healthy: false,
            statusCode: null,
            attempts,
            elapsedMs: Date.now() - start,
            error: `Container exited unexpectedly (status: ${inspected.status})`,
          };
        }
      } catch {
        // Container inspect might lag slightly on startup
      }
    }

    const probe = await probeHttp(options.hostPort, options.healthCheckPath);
    lastCode = probe.statusCode;

    if (probe.ok) {
      options.onAttempt?.(
        attempts,
        probe.statusCode,
        `GET ${options.healthCheckPath} -> HTTP ${probe.statusCode}`
      );
      return {
        healthy: true,
        statusCode: probe.statusCode,
        attempts,
        elapsedMs: Date.now() - start,
      };
    }

    lastError = probe.error
      ? probe.error
      : `HTTP ${probe.statusCode} from ${options.healthCheckPath}`;
    options.onAttempt?.(attempts, probe.statusCode, lastError);

    if (Date.now() - start + intervalMs >= timeoutMs) break;
    await delay(intervalMs, options.signal);
  }

  return {
    healthy: false,
    statusCode: lastCode,
    attempts,
    elapsedMs: Date.now() - start,
    error: lastError,
  };
}
