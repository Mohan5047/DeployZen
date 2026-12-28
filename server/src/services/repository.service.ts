import { execFile } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import { promisify } from 'util';
import { env } from '../config/env';
import { BadRequestError } from '../utils/errors';

const execFileAsync = promisify(execFile);

const UNSAFE_SHELL_CHARS = /[;&|`$<>()\n\r\t\s]/;
const SAFE_GIT_REF_REGEX = /^[a-zA-Z0-9._/-]+$/;
const SAFE_COMMIT_REGEX = /^[a-fA-F0-9]{6,64}$/;

export interface RepoInspectionResult {
  repositoryUrl: string;
  normalizedUrl: string;
  accessible: boolean;
  defaultBranch: string;
  branches: string[];
  latestCommit: string | null;
  error?: string;
}

export interface CloneRepositoryOptions {
  repoUrl: string;
  branch: string;
  commitHash?: string;
  workspaceDir: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  onLog?: (level: 'info' | 'cmd' | 'success' | 'warn' | 'error', message: string) => void;
}

export interface CloneRepositoryResult {
  sourceDir: string;
  branch: string;
  commitHash: string;
  commitMessage: string;
}

export function validateRepositoryUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500 || UNSAFE_SHELL_CHARS.test(trimmed)) {
    throw new BadRequestError('Invalid repository URL: unsafe characters or empty value.');
  }

  // Allow shorthand GitHub owner/repo
  if (/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(trimmed)) {
    return `https://github.com/${trimmed.replace(/\.git$/, '')}.git`;
  }

  // Allow SSH Git URLs (git@github.com:org/repo.git)
  if (/^git@[a-zA-Z0-9.-]+:[a-zA-Z0-9_./-]+$/.test(trimmed)) {
    return trimmed;
  }

  // Allow local file paths / file:// only in test or explicit local repo mode
  if (trimmed.startsWith('file://') || path.isAbsolute(trimmed)) {
    if (!env.ALLOW_LOCAL_REPOS && !env.isTest) {
      throw new BadRequestError('Local file repositories are disabled by server security policy.');
    }
    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BadRequestError('Repository URL must be a valid HTTPS URL or GitHub owner/repo.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new BadRequestError('Only HTTPS/HTTP/SSH Git repository URLs are permitted.');
  }

  if (parsed.protocol === 'http:' && env.isProduction) {
    throw new BadRequestError('Insecure HTTP repository URLs are not allowed in production.');
  }

  // Block SSRF to cloud metadata endpoint
  if (parsed.hostname === '169.254.169.254' || parsed.hostname === 'metadata.google.internal') {
    throw new BadRequestError('Blocked repository host.');
  }

  return trimmed;
}

export function validateBranchName(branch: string): string {
  const trimmed = branch.trim();
  if (
    !trimmed ||
    trimmed.length > 120 ||
    trimmed.startsWith('-') ||
    trimmed.includes('..') ||
    !SAFE_GIT_REF_REGEX.test(trimmed)
  ) {
    throw new BadRequestError('Invalid Git branch name.');
  }
  return trimmed;
}

export function validateCommitHash(commitHash: string): string {
  const trimmed = commitHash.trim();
  if (!SAFE_COMMIT_REGEX.test(trimmed)) {
    throw new BadRequestError('Invalid Git commit hash.');
  }
  return trimmed;
}

export async function inspectRemoteRepository(
  rawRepoUrl: string,
  preferredBranch?: string
): Promise<RepoInspectionResult> {
  const normalizedUrl = validateRepositoryUrl(rawRepoUrl);
  const safeBranch = preferredBranch ? validateBranchName(preferredBranch) : undefined;

  try {
    const { stdout } = await execFileAsync(
      'git',
      ['ls-remote', '--heads', '--symref', normalizedUrl],
      {
        timeout: Math.min(env.GIT_TIMEOUT_MS, 20_000),
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      }
    );

    const lines = stdout.split(/\r?\n/).filter(Boolean);
    let symrefBranch = 'main';
    const branches: string[] = [];
    let headCommit: string | null = null;

    for (const line of lines) {
      if (line.startsWith('ref: refs/heads/')) {
        const match = line.match(/^ref: refs\/heads\/([^\s]+)/);
        if (match) symrefBranch = match[1];
        continue;
      }
      const [sha, ref] = line.split(/\s+/);
      if (ref?.startsWith('refs/heads/')) {
        const name = ref.replace('refs/heads/', '');
        branches.push(name);
        if ((!safeBranch && name === symrefBranch) || (safeBranch && name === safeBranch)) {
          headCommit = sha?.slice(0, 7) || null;
        }
      }
    }

    return {
      repositoryUrl: rawRepoUrl,
      normalizedUrl,
      accessible: true,
      defaultBranch: branches.includes(symrefBranch) ? symrefBranch : branches[0] || 'main',
      branches: branches.length > 0 ? branches : ['main'],
      latestCommit: headCommit,
    };
  } catch (err) {
    return {
      repositoryUrl: rawRepoUrl,
      normalizedUrl,
      accessible: false,
      defaultBranch: safeBranch || 'main',
      branches: [],
      latestCommit: null,
      error: err instanceof Error ? err.message : 'Unable to reach remote repository',
    };
  }
}

export async function cloneRepository(
  options: CloneRepositoryOptions
): Promise<CloneRepositoryResult> {
  const normalizedUrl = validateRepositoryUrl(options.repoUrl);
  const safeBranch = validateBranchName(options.branch);
  const safeCommit = options.commitHash ? validateCommitHash(options.commitHash) : undefined;
  const sourceDir = path.join(options.workspaceDir, 'src');

  await fs.mkdir(options.workspaceDir, { recursive: true });

  const gitEnv = {
    ...process.env,
    GIT_TERMINAL_PROMPT: '0',
    GIT_ALLOW_PROTOCOL: env.ALLOW_LOCAL_REPOS || env.isTest ? 'https:http:ssh:file' : 'https:http:ssh',
  };

  options.onLog?.('cmd', `$ git clone --depth=${safeCommit ? '25' : '1'} --branch ${safeBranch} ${normalizedUrl}`);

  await execFileAsync(
    'git',
    [
      'clone',
      '--single-branch',
      '--depth',
      safeCommit ? '25' : '1',
      '--branch',
      safeBranch,
      normalizedUrl,
      sourceDir,
    ],
    {
      timeout: options.timeoutMs ?? env.GIT_TIMEOUT_MS,
      signal: options.signal,
      env: gitEnv,
    }
  );

  if (safeCommit) {
    options.onLog?.('cmd', `$ git checkout ${safeCommit}`);
    await execFileAsync('git', ['-C', sourceDir, 'checkout', safeCommit], {
      timeout: 15_000,
      signal: options.signal,
      env: gitEnv,
    });
  }

  const [{ stdout: shaOut }, { stdout: msgOut }] = await Promise.all([
    execFileAsync('git', ['-C', sourceDir, 'rev-parse', '--short=7', 'HEAD'], { env: gitEnv }),
    execFileAsync('git', ['-C', sourceDir, 'log', '-1', '--pretty=%s'], { env: gitEnv }),
  ]);

  const resolvedHash = shaOut.trim() || safeCommit?.slice(0, 7) || '0000000';
  const resolvedMessage = msgOut.trim() || `Deploy ${safeBranch}`;

  // Remove .git directory before Docker build so repo metadata isn't baked into container image
  await fs.rm(path.join(sourceDir, '.git'), { recursive: true, force: true });

  options.onLog?.('success', `Source retrieved at ${resolvedHash} ("${resolvedMessage}")`);

  return {
    sourceDir,
    branch: safeBranch,
    commitHash: resolvedHash,
    commitMessage: resolvedMessage,
  };
}

export async function cleanupWorkspace(workspaceDir: string): Promise<void> {
  if (!workspaceDir) return;
  try {
    await fs.rm(workspaceDir, { recursive: true, force: true });
  } catch {
    // best-effort temp workspace cleanup
  }
}
