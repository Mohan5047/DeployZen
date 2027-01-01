import { execFile, spawn } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import { promisify } from 'util';
import { env } from '../config/env';

const execFileAsync = promisify(execFile);

export interface DockerSystemStatus {
  available: boolean;
  daemonRunning: boolean;
  clientVersion: string | null;
  serverVersion: string | null;
  os: string | null;
  architecture: string | null;
  cpus: number | null;
  memoryTotalBytes: number | null;
  containersRunning: number | null;
  containersTotal: number | null;
  imagesCount: number | null;
  driver: string | null;
  error?: string;
}

export interface DockerBuildOptions {
  contextDir: string;
  dockerfilePath: string;
  imageName: string;
  imageTag: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  onLog?: (level: 'info' | 'cmd' | 'success' | 'warn' | 'error', message: string) => void;
}

export interface DockerBuildResult {
  fullImageName: string;
  imageId: string;
  digest: string;
  sizeBytes: number;
}

export interface DockerStartContainerOptions {
  containerName: string;
  image: string;
  internalPort: number;
  hostPort: number;
  envVars: Record<string, string>;
  workspaceDir: string;
  memoryLimit?: string;
  cpuLimit?: string;
  pidsLimit?: number;
}

export interface DockerContainerInspection {
  containerId: string;
  status: 'Created' | 'Running' | 'Stopped' | 'Exited' | 'Failed';
  healthStatus: 'Unknown' | 'Starting' | 'Healthy' | 'Unhealthy';
  running: boolean;
}

export interface DockerContainerStats {
  cpuPercent: number;
  memoryUsageMb: number;
  memoryLimitMb: number;
}

export interface DockerDriver {
  checkAvailability(): Promise<DockerSystemStatus>;
  buildImage(options: DockerBuildOptions): Promise<DockerBuildResult>;
  inspectImage(fullImageName: string): Promise<{ imageId: string; digest: string; sizeBytes: number }>;
  removeImage(fullImageName: string): Promise<void>;
  loginRegistry?(registryHost: string, username: string, password: string): Promise<void>;
  tagImage?(sourceImage: string, targetImage: string): Promise<void>;
  pushImage?(fullImageName: string, onLog?: (level: 'info' | 'cmd' | 'success' | 'warn' | 'error', msg: string) => void): Promise<{ digest: string }>;
  pullImage?(fullImageName: string): Promise<void>;
  startContainer(options: DockerStartContainerOptions): Promise<{ containerId: string }>;
  startExistingContainer(containerId: string): Promise<void>;
  stopContainer(containerId: string): Promise<void>;
  restartContainer(containerId: string): Promise<void>;
  removeContainer(containerId: string): Promise<void>;
  inspectContainer(containerId: string): Promise<DockerContainerInspection>;
  getContainerStats(containerId: string): Promise<DockerContainerStats>;
  getContainerLogs(containerId: string, tail?: number): Promise<string[]>;
}

const SAFE_DOCKER_NAME = /^[a-zA-Z0-9][a-zA-Z0-9_.:/-]*$/;

function assertSafeIdentifier(val: string, label: string) {
  if (!val || val.length > 255 || !SAFE_DOCKER_NAME.test(val)) {
    throw new Error(`Invalid Docker ${label}: ${val}`);
  }
}

class CliDockerDriver implements DockerDriver {
  async checkAvailability(): Promise<DockerSystemStatus> {
    let clientVersion: string | null = null;
    try {
      const { stdout } = await execFileAsync('docker', ['version', '--format', '{{.Client.Version}}'], {
        timeout: 4000,
      });
      clientVersion = stdout.trim() || null;
    } catch (err) {
      return {
        available: false,
        daemonRunning: false,
        clientVersion: null,
        serverVersion: null,
        os: null,
        architecture: null,
        cpus: null,
        memoryTotalBytes: null,
        containersRunning: null,
        containersTotal: null,
        imagesCount: null,
        driver: null,
        error:
          err instanceof Error && (err as NodeJS.ErrnoException).code === 'ENOENT'
            ? 'Docker CLI is not installed or not on PATH.'
            : err instanceof Error
              ? err.message
              : 'Docker CLI unavailable.',
      };
    }

    try {
      const { stdout } = await execFileAsync('docker', ['info', '--format', '{{json .}}'], {
        timeout: 5000,
      });
      const info = JSON.parse(stdout) as Record<string, any>;
      if (info.ServerErrors && Array.isArray(info.ServerErrors) && info.ServerErrors.length > 0) {
        throw new Error(String(info.ServerErrors[0]));
      }
      return {
        available: true,
        daemonRunning: true,
        clientVersion,
        serverVersion: info.ServerVersion ?? null,
        os: info.OperatingSystem ?? null,
        architecture: info.Architecture ?? null,
        cpus: typeof info.NCPU === 'number' ? info.NCPU : null,
        memoryTotalBytes: typeof info.MemTotal === 'number' ? info.MemTotal : null,
        containersRunning: typeof info.ContainersRunning === 'number' ? info.ContainersRunning : 0,
        containersTotal: typeof info.Containers === 'number' ? info.Containers : 0,
        imagesCount: typeof info.Images === 'number' ? info.Images : 0,
        driver: info.Driver ?? null,
      };
    } catch (err) {
      return {
        available: true,
        daemonRunning: false,
        clientVersion,
        serverVersion: null,
        os: null,
        architecture: null,
        cpus: null,
        memoryTotalBytes: null,
        containersRunning: null,
        containersTotal: null,
        imagesCount: null,
        driver: null,
        error:
          err instanceof Error
            ? `Docker daemon is not running or inaccessible: ${err.message}`
            : 'Docker daemon is not responding.',
      };
    }
  }

  async buildImage(options: DockerBuildOptions): Promise<DockerBuildResult> {
    assertSafeIdentifier(options.imageName, 'image name');
    assertSafeIdentifier(options.imageTag, 'image tag');
    const fullImageName = `${options.imageName}:${options.imageTag}`;

    const args = [
      'build',
      '--pull=false',
      '--memory',
      env.CONTAINER_MEMORY_LIMIT,
      '-f',
      options.dockerfilePath,
      '-t',
      fullImageName,
      options.contextDir,
    ];

    options.onLog?.('cmd', `$ docker build -t ${fullImageName} .`);

    await new Promise<void>((resolve, reject) => {
      const child = spawn('docker', args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, DOCKER_BUILDKIT: '1' },
      });

      const timeout = setTimeout(() => {
        child.kill('SIGTERM');
        reject(new Error(`Docker build timed out after ${Math.round((options.timeoutMs ?? env.BUILD_TIMEOUT_MS) / 1000)}s`));
      }, options.timeoutMs ?? env.BUILD_TIMEOUT_MS);

      const onAbort = () => {
        child.kill('SIGTERM');
        reject(new Error('Build canceled by user'));
      };
      options.signal?.addEventListener('abort', onAbort, { once: true });

      const emitChunk = (chunk: Buffer, defaultLevel: 'info' | 'warn') => {
        const text = chunk.toString('utf8');
        for (const rawLine of text.split(/\r?\n/)) {
          const line = rawLine.trimEnd();
          if (!line) continue;
          const level = /error|failed|err!/i.test(line) ? 'error' : defaultLevel;
          options.onLog?.(level, line);
        }
      };

      child.stdout?.on('data', (c: Buffer) => emitChunk(c, 'info'));
      child.stderr?.on('data', (c: Buffer) => emitChunk(c, 'info'));

      child.on('error', (err) => {
        clearTimeout(timeout);
        options.signal?.removeEventListener('abort', onAbort);
        reject(err);
      });

      child.on('close', (code) => {
        clearTimeout(timeout);
        options.signal?.removeEventListener('abort', onAbort);
        if (code === 0) resolve();
        else reject(new Error(`Docker build failed with exit code ${code}`));
      });
    });

    const inspected = await this.inspectImage(fullImageName);
    return {
      fullImageName,
      ...inspected,
    };
  }

  async inspectImage(fullImageName: string) {
    assertSafeIdentifier(fullImageName, 'image reference');
    const { stdout } = await execFileAsync(
      'docker',
      ['image', 'inspect', fullImageName, '--format', '{{.Id}}|{{.Size}}|{{index .RepoDigests 0}}'],
      { timeout: 10_000 }
    );
    const [rawId = '', rawSize = '0', rawDigest = ''] = stdout.trim().split('|');
    return {
      imageId: rawId.replace(/^sha256:/, '').slice(0, 16) || 'unknown',
      sizeBytes: Number(rawSize) || 0,
      digest: rawDigest || rawId || 'local',
    };
  }

  async removeImage(fullImageName: string): Promise<void> {
    assertSafeIdentifier(fullImageName, 'image reference');
    try {
      await execFileAsync('docker', ['rmi', '-f', fullImageName], { timeout: 15_000 });
    } catch {
      // ignore if already removed
    }
  }

  async loginRegistry(registryHost: string, username: string, password: string): Promise<void> {
    assertSafeIdentifier(registryHost, 'registry host');
    if (!/^[a-zA-Z0-9._-]+$/.test(username)) {
      throw new Error('Invalid registry username');
    }
    await new Promise<void>((resolve, reject) => {
      const child = spawn('docker', ['login', '--username', username, '--password-stdin', registryHost], {
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      const timer = setTimeout(() => {
        child.kill('SIGTERM');
        reject(new Error('Docker registry login timed out'));
      }, 15_000);
      let stderr = '';
      child.stderr?.on('data', (c: Buffer) => {
        stderr += c.toString('utf8');
      });
      child.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (code === 0) resolve();
        else reject(new Error(stderr.trim() || `Docker login failed (${code})`));
      });
      // Deliver short-lived ECR password exclusively over stdin — never in CLI argv or logs
      child.stdin?.write(`${password}\n`);
      child.stdin?.end();
    });
  }

  async tagImage(sourceImage: string, targetImage: string): Promise<void> {
    assertSafeIdentifier(sourceImage, 'source image');
    assertSafeIdentifier(targetImage, 'target image');
    await execFileAsync('docker', ['tag', sourceImage, targetImage], { timeout: 10_000 });
  }

  async pushImage(
    fullImageName: string,
    onLog?: (level: 'info' | 'cmd' | 'success' | 'warn' | 'error', msg: string) => void
  ): Promise<{ digest: string }> {
    assertSafeIdentifier(fullImageName, 'ECR image reference');
    onLog?.('cmd', `$ docker push ${fullImageName}`);
    const { stdout, stderr } = await execFileAsync('docker', ['push', fullImageName], {
      timeout: env.BUILD_TIMEOUT_MS,
    });
    const combined = `${stdout}\n${stderr}`;
    for (const raw of combined.split(/\r?\n/)) {
      const line = raw.trimEnd();
      if (line) onLog?.('info', line);
    }
    const digestMatch = combined.match(/digest:\s*(sha256:[a-f0-9]+)/i);
    return { digest: digestMatch?.[1] || `sha256:pushed-${Date.now()}` };
  }

  async pullImage(fullImageName: string): Promise<void> {
    assertSafeIdentifier(fullImageName, 'ECR image reference');
    await execFileAsync('docker', ['pull', fullImageName], { timeout: env.BUILD_TIMEOUT_MS });
  }

  async startContainer(options: DockerStartContainerOptions): Promise<{ containerId: string }> {
    assertSafeIdentifier(options.containerName, 'container name');
    assertSafeIdentifier(options.image, 'image');

    const envFilePath = path.join(options.workspaceDir, '.runtime.env');
    const envLines = Object.entries(options.envVars)
      .filter(([k]) => /^[A-Z_][A-Z0-9_]*$/.test(k))
      .map(([k, v]) => `${k}=${String(v).replace(/[\r\n]/g, '')}`)
      .join('\n');

    await fs.mkdir(options.workspaceDir, { recursive: true });
    await fs.writeFile(envFilePath, envLines, { encoding: 'utf8', mode: 0o600 });

    try {
      const args = [
        'run',
        '-d',
        '--name',
        options.containerName,
        '--restart',
        'unless-stopped',
        '--cap-drop=ALL',
        '--security-opt=no-new-privileges:true',
        '--pids-limit',
        String(options.pidsLimit ?? env.CONTAINER_PIDS_LIMIT),
        '--memory',
        options.memoryLimit ?? env.CONTAINER_MEMORY_LIMIT,
        '--cpus',
        options.cpuLimit ?? env.CONTAINER_CPU_LIMIT,
        '--env-file',
        envFilePath,
        '-p',
        `127.0.0.1:${options.hostPort}:${options.internalPort}`,
        options.image,
      ];

      const { stdout } = await execFileAsync('docker', args, { timeout: 25_000 });
      const containerId = stdout.trim().slice(0, 12);
      if (!containerId) {
        throw new Error('Docker did not return a container ID');
      }
      return { containerId };
    } finally {
      await fs.rm(envFilePath, { force: true }).catch(() => {});
    }
  }

  async startExistingContainer(containerId: string): Promise<void> {
    assertSafeIdentifier(containerId, 'container ID');
    await execFileAsync('docker', ['start', containerId], { timeout: 15_000 });
  }

  async stopContainer(containerId: string): Promise<void> {
    assertSafeIdentifier(containerId, 'container ID');
    await execFileAsync('docker', ['stop', '-t', '10', containerId], { timeout: 20_000 });
  }

  async restartContainer(containerId: string): Promise<void> {
    assertSafeIdentifier(containerId, 'container ID');
    await execFileAsync('docker', ['restart', '-t', '10', containerId], { timeout: 25_000 });
  }

  async removeContainer(containerId: string): Promise<void> {
    assertSafeIdentifier(containerId, 'container ID');
    await execFileAsync('docker', ['rm', '-f', containerId], { timeout: 15_000 });
  }

  async inspectContainer(containerId: string): Promise<DockerContainerInspection> {
    assertSafeIdentifier(containerId, 'container ID');
    const { stdout } = await execFileAsync(
      'docker',
      [
        'inspect',
        containerId,
        '--format',
        '{{.State.Status}}|{{.State.Running}}|{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}',
      ],
      { timeout: 8000 }
    );
    const [rawStatus = 'exited', rawRunning = 'false', rawHealth = 'none'] = stdout.trim().split('|');
    const running = rawRunning === 'true';

    let status: DockerContainerInspection['status'] = 'Exited';
    if (running) status = 'Running';
    else if (rawStatus === 'created') status = 'Created';
    else if (rawStatus === 'paused' || rawStatus === 'exited') status = 'Stopped';
    else if (rawStatus === 'dead') status = 'Failed';

    let healthStatus: DockerContainerInspection['healthStatus'] = running ? 'Healthy' : 'Unknown';
    if (rawHealth === 'healthy') healthStatus = 'Healthy';
    else if (rawHealth === 'unhealthy') healthStatus = 'Unhealthy';
    else if (rawHealth === 'starting') healthStatus = 'Starting';

    return { containerId, status, healthStatus, running };
  }

  async getContainerStats(containerId: string): Promise<DockerContainerStats> {
    assertSafeIdentifier(containerId, 'container ID');
    try {
      const { stdout } = await execFileAsync(
        'docker',
        ['stats', '--no-stream', '--format', '{{.CPUPerc}}|{{.MemUsage}}', containerId],
        { timeout: 8000 }
      );
      const [cpuRaw = '0%', memRaw = '0MiB / 512MiB'] = stdout.trim().split('|');
      const cpuPercent = Number.parseFloat(cpuRaw.replace('%', '')) || 0;
      const [usedStr = '0MiB', limitStr = '512MiB'] = memRaw.split('/').map((s) => s.trim());

      const parseMb = (s: string): number => {
        const num = Number.parseFloat(s) || 0;
        if (/GiB|GB/i.test(s)) return Number((num * 1024).toFixed(1));
        if (/KiB|KB/i.test(s)) return Number((num / 1024).toFixed(1));
        return Number(num.toFixed(1));
      };

      return {
        cpuPercent: Number(cpuPercent.toFixed(2)),
        memoryUsageMb: parseMb(usedStr),
        memoryLimitMb: parseMb(limitStr) || 512,
      };
    } catch {
      return { cpuPercent: 0, memoryUsageMb: 0, memoryLimitMb: 512 };
    }
  }

  async getContainerLogs(containerId: string, tail = 120): Promise<string[]> {
    assertSafeIdentifier(containerId, 'container ID');
    const safeTail = Math.min(Math.max(tail, 10), 1000);
    const { stdout, stderr } = await execFileAsync(
      'docker',
      ['logs', '--tail', String(safeTail), '--timestamps', containerId],
      { timeout: 10_000 }
    );
    return `${stdout}\n${stderr}`
      .split(/\r?\n/)
      .map((l) => l.trimEnd())
      .filter(Boolean);
  }
}

const fallbackCliDriver = new CliDockerDriver();
let activeDriver: DockerDriver = fallbackCliDriver;

export function setDockerDriver(driver: DockerDriver): void {
  activeDriver = driver;
}

export function resetDockerDriver(): void {
  activeDriver = fallbackCliDriver;
}

export function getDockerDriver(): DockerDriver {
  return activeDriver;
}

export const dockerService = {
  checkAvailability: () => activeDriver.checkAvailability(),
  buildImage: (options: DockerBuildOptions) => activeDriver.buildImage(options),
  inspectImage: (fullImageName: string) => activeDriver.inspectImage(fullImageName),
  removeImage: (fullImageName: string) => activeDriver.removeImage(fullImageName),
  loginRegistry: (registryHost: string, username: string, password: string) =>
    (activeDriver.loginRegistry ?? fallbackCliDriver.loginRegistry.bind(fallbackCliDriver))(
      registryHost,
      username,
      password
    ),
  tagImage: (sourceImage: string, targetImage: string) =>
    (activeDriver.tagImage ?? fallbackCliDriver.tagImage.bind(fallbackCliDriver))(
      sourceImage,
      targetImage
    ),
  pushImage: (
    fullImageName: string,
    onLog?: (level: 'info' | 'cmd' | 'success' | 'warn' | 'error', msg: string) => void
  ) =>
    (activeDriver.pushImage ?? fallbackCliDriver.pushImage.bind(fallbackCliDriver))(
      fullImageName,
      onLog
    ),
  pullImage: (fullImageName: string) =>
    (activeDriver.pullImage ?? fallbackCliDriver.pullImage.bind(fallbackCliDriver))(fullImageName),
  startContainer: (options: DockerStartContainerOptions) => activeDriver.startContainer(options),
  startExistingContainer: (containerId: string) => activeDriver.startExistingContainer(containerId),
  stopContainer: (containerId: string) => activeDriver.stopContainer(containerId),
  restartContainer: (containerId: string) => activeDriver.restartContainer(containerId),
  removeContainer: (containerId: string) => activeDriver.removeContainer(containerId),
  inspectContainer: (containerId: string) => activeDriver.inspectContainer(containerId),
  getContainerStats: (containerId: string) => activeDriver.getContainerStats(containerId),
  getContainerLogs: (containerId: string, tail?: number) =>
    activeDriver.getContainerLogs(containerId, tail),
};
