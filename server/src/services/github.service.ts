import crypto from 'crypto';
import { prisma } from '../config/database';
import { env } from '../config/env';
import { decryptSecret, encryptSecret } from '../utils/crypto';
import { BadRequestError, NotFoundError, UnauthorizedError } from '../utils/errors';
import { slugify } from '../utils/format';
import { logActivity } from './activity.service';
import { inspectRemoteRepository, validateRepositoryUrl } from './repository.service';

export interface GitHubProfileDto {
  id: string;
  login: string;
  name: string | null;
  avatarUrl: string | null;
  profileUrl: string | null;
}

export interface GitHubRepoItem {
  githubRepositoryId: string;
  name: string;
  fullName: string;
  repositoryUrl: string;
  defaultBranch: string;
  visibility: 'public' | 'private';
  description: string | null;
  language: string | null;
  updatedAt: string;
}

export interface GitHubCommitItem {
  hash: string;
  shortHash: string;
  message: string;
  author: string;
  date: string;
  url?: string;
}

export interface GitHubApiClient {
  exchangeCodeForToken(code: string): Promise<{ accessToken: string; scope: string }>;
  getAuthenticatedUser(accessToken: string): Promise<GitHubProfileDto>;
  listRepositories(accessToken: string, page?: number): Promise<GitHubRepoItem[]>;
  listBranches(accessToken: string, fullName: string): Promise<string[]>;
  listCommits(accessToken: string, fullName: string, branch: string): Promise<GitHubCommitItem[]>;
  registerWebhook(
    accessToken: string,
    fullName: string,
    webhookUrl: string,
    secret: string
  ): Promise<{ webhookId: string | number; active: boolean }>;
}

function githubHeaders(accessToken: string): Record<string, string> {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${accessToken}`,
    'User-Agent': 'DeployZen-Cloud-Platform',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

class RealGitHubApiClient implements GitHubApiClient {
  async exchangeCodeForToken(code: string) {
    if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
      throw new BadRequestError(
        'GitHub OAuth is not configured on this server (missing GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET).'
      );
    }

    const res = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: env.GITHUB_CLIENT_ID,
        client_secret: env.GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: env.GITHUB_CALLBACK_URL,
      }),
    });

    if (!res.ok) {
      throw new UnauthorizedError('Failed to exchange GitHub OAuth code');
    }

    const data = (await res.json()) as { access_token?: string; scope?: string; error_description?: string };
    if (!data.access_token) {
      throw new UnauthorizedError(data.error_description || 'GitHub OAuth authorization was rejected');
    }

    return {
      accessToken: data.access_token,
      scope: data.scope || env.GITHUB_OAUTH_SCOPES,
    };
  }

  async getAuthenticatedUser(accessToken: string): Promise<GitHubProfileDto> {
    const res = await fetch('https://api.github.com/user', {
      headers: githubHeaders(accessToken),
    });
    if (!res.ok) {
      throw new UnauthorizedError('GitHub access token is invalid or revoked');
    }
    const u = (await res.json()) as Record<string, any>;
    return {
      id: String(u.id),
      login: String(u.login),
      name: u.name ? String(u.name) : null,
      avatarUrl: u.avatar_url ? String(u.avatar_url) : null,
      profileUrl: u.html_url ? String(u.html_url) : null,
    };
  }

  async listRepositories(accessToken: string, page = 1): Promise<GitHubRepoItem[]> {
    const url = `https://api.github.com/user/repos?sort=updated&per_page=100&page=${page}&affiliation=owner,collaborator,organization_member`;
    const res = await fetch(url, { headers: githubHeaders(accessToken) });
    if (!res.ok) {
      throw new BadRequestError(`GitHub API error while listing repositories (${res.status})`);
    }
    const list = (await res.json()) as Array<Record<string, any>>;
    return list.map((r) => ({
      githubRepositoryId: String(r.id),
      name: String(r.name),
      fullName: String(r.full_name),
      repositoryUrl: String(r.clone_url || r.html_url),
      defaultBranch: String(r.default_branch || 'main'),
      visibility: r.private ? 'private' : 'public',
      description: r.description ? String(r.description) : null,
      language: r.language ? String(r.language) : null,
      updatedAt: String(r.updated_at || new Date().toISOString()),
    }));
  }

  async listBranches(accessToken: string, fullName: string): Promise<string[]> {
    const res = await fetch(
      `https://api.github.com/repos/${fullName}/branches?per_page=100`,
      { headers: githubHeaders(accessToken) }
    );
    if (!res.ok) return ['main'];
    const branches = (await res.json()) as Array<{ name: string }>;
    return branches.map((b) => b.name);
  }

  async listCommits(
    accessToken: string,
    fullName: string,
    branch: string
  ): Promise<GitHubCommitItem[]> {
    const res = await fetch(
      `https://api.github.com/repos/${fullName}/commits?sha=${encodeURIComponent(branch)}&per_page=15`,
      { headers: githubHeaders(accessToken) }
    );
    if (!res.ok) return [];
    const commits = (await res.json()) as Array<Record<string, any>>;
    return commits.map((c) => ({
      hash: String(c.sha),
      shortHash: String(c.sha).slice(0, 7),
      message: String(c.commit?.message || '').split('\n')[0],
      author: String(c.commit?.author?.name || c.author?.login || 'GitHub Author'),
      date: String(c.commit?.author?.date || new Date().toISOString()),
      url: c.html_url ? String(c.html_url) : undefined,
    }));
  }

  async registerWebhook(
    accessToken: string,
    fullName: string,
    webhookUrl: string,
    secret: string
  ): Promise<{ webhookId: string | number; active: boolean }> {
    const res = await fetch(`https://api.github.com/repos/${fullName}/hooks`, {
      method: 'POST',
      headers: {
        ...githubHeaders(accessToken),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: 'web',
        active: true,
        events: ['push', 'pull_request'],
        config: {
          url: webhookUrl,
          content_type: 'json',
          secret,
          insecure_ssl: '0',
        },
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new BadRequestError(`Unable to register GitHub webhook (${res.status}): ${errBody}`);
    }

    const hook = (await res.json()) as { id: number; active: boolean };
    return { webhookId: hook.id, active: Boolean(hook.active) };
  }
}

let activeGitHubClient: GitHubApiClient = new RealGitHubApiClient();

export function setGitHubApiClient(client: GitHubApiClient): void {
  activeGitHubClient = client;
}

export function resetGitHubApiClient(): void {
  activeGitHubClient = new RealGitHubApiClient();
}

export function toPublicConnection(conn: {
  id: string;
  userId: string;
  githubUserId: string | null;
  githubUsername: string;
  githubName: string | null;
  avatarUrl: string | null;
  profileUrl: string | null;
  scopes: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: conn.id,
    userId: conn.userId,
    githubUserId: conn.githubUserId,
    githubUsername: conn.githubUsername,
    githubName: conn.githubName,
    avatarUrl: conn.avatarUrl,
    profileUrl: conn.profileUrl,
    scopes: conn.scopes,
    createdAt: conn.createdAt,
    updatedAt: conn.updatedAt,
  };
}

/**
 * Generates an HMAC-SHA256 signed OAuth state token bound to userId with 10-minute expiration.
 */
export function createOAuthState(userId: string): string {
  const payload = {
    uid: userId,
    nonce: crypto.randomBytes(12).toString('hex'),
    exp: Date.now() + 10 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', env.JWT_SECRET).update(encoded).digest('hex');
  return `${encoded}.${sig}`;
}

export function verifyOAuthState(state: string): { userId: string } {
  const parts = state.split('.');
  if (parts.length !== 2) {
    throw new UnauthorizedError('Invalid GitHub OAuth state parameter');
  }
  const [encoded, providedSig] = parts;
  const expectedSig = crypto.createHmac('sha256', env.JWT_SECRET).update(encoded).digest('hex');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new UnauthorizedError('Invalid GitHub OAuth state signature');
  }

  let parsed: { uid?: string; exp?: number };
  try {
    parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    throw new UnauthorizedError('Malformed GitHub OAuth state');
  }

  if (!parsed.uid || !parsed.exp || Date.now() > parsed.exp) {
    throw new UnauthorizedError('Expired GitHub OAuth state — please initiate login again');
  }

  return { userId: parsed.uid };
}

export async function getGitHubStatus(userId: string) {
  const conn = await prisma.gitHubConnection.findUnique({
    where: { userId },
  });

  return {
    oauthConfigured: Boolean(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET),
    connected: Boolean(conn),
    connection: conn ? toPublicConnection(conn) : null,
  };
}

export function getGitHubAuthorizationUrl(userId: string) {
  if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
    throw new BadRequestError(
      'GitHub OAuth requires GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in server/.env.'
    );
  }

  const state = createOAuthState(userId);
  const params = new URLSearchParams({
    client_id: env.GITHUB_CLIENT_ID,
    redirect_uri: env.GITHUB_CALLBACK_URL,
    scope: env.GITHUB_OAUTH_SCOPES,
    state,
  });

  return {
    url: `https://github.com/login/oauth/authorize?${params.toString()}`,
    state,
  };
}

export async function completeGitHubOAuth(code: string, state: string) {
  const { userId } = verifyOAuthState(state);
  const { accessToken, scope } = await activeGitHubClient.exchangeCodeForToken(code);
  const profile = await activeGitHubClient.getAuthenticatedUser(accessToken);
  const encryptedAccessToken = encryptSecret(accessToken);

  const connection = await prisma.gitHubConnection.upsert({
    where: { userId },
    update: {
      githubUserId: profile.id,
      githubUsername: profile.login,
      githubName: profile.name,
      avatarUrl: profile.avatarUrl,
      profileUrl: profile.profileUrl,
      scopes: scope,
      encryptedAccessToken,
    },
    create: {
      userId,
      githubUserId: profile.id,
      githubUsername: profile.login,
      githubName: profile.name,
      avatarUrl: profile.avatarUrl,
      profileUrl: profile.profileUrl,
      scopes: scope,
      encryptedAccessToken,
    },
  });

  await logActivity({
    userId,
    action: 'github.connected',
    description: `Connected GitHub account @${connection.githubUsername}`,
  });

  return toPublicConnection(connection);
}

export async function disconnectGitHub(userId: string) {
  const existing = await prisma.gitHubConnection.findUnique({ where: { userId } });
  if (!existing) {
    return { disconnected: true };
  }

  await prisma.gitHubConnection.delete({ where: { userId } });
  await logActivity({
    userId,
    action: 'github.disconnected',
    description: `Disconnected GitHub account @${existing.githubUsername}`,
  });

  return { disconnected: true };
}

export async function listRemoteGitHubRepositories(userId: string, search?: string) {
  const conn = await prisma.gitHubConnection.findUnique({ where: { userId } });
  if (!conn) {
    throw new BadRequestError('Connect your GitHub account first to browse repositories.');
  }

  const token = decryptSecret(conn.encryptedAccessToken);
  const repos = await activeGitHubClient.listRepositories(token, 1);

  const connectedRepos = await prisma.repository.findMany({
    where: { userId },
    select: { fullName: true, id: true },
  });
  const connectedMap = new Map(connectedRepos.map((r) => [r.fullName.toLowerCase(), r.id]));

  const q = search?.trim().toLowerCase();
  const filtered = repos.filter(
    (r) =>
      !q ||
      r.name.toLowerCase().includes(q) ||
      r.fullName.toLowerCase().includes(q) ||
      (r.description || '').toLowerCase().includes(q)
  );

  return filtered.map((r) => ({
    ...r,
    imported: connectedMap.has(r.fullName.toLowerCase()),
    importedRepositoryId: connectedMap.get(r.fullName.toLowerCase()) ?? null,
  }));
}

export async function listConnectedRepositories(userId: string, search?: string) {
  const where: Record<string, unknown> = { userId };
  if (search?.trim()) {
    where.OR = [
      { name: { contains: search.trim(), mode: 'insensitive' } },
      { fullName: { contains: search.trim(), mode: 'insensitive' } },
      { description: { contains: search.trim(), mode: 'insensitive' } },
    ];
  }

  return prisma.repository.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: {
      pipelines: {
        include: {
          project: { select: { id: true, name: true, slug: true, framework: true } },
        },
      },
    },
  });
}

export async function getRepositoryMetadata(
  userId: string,
  repositoryId: string,
  selectedBranch?: string
) {
  const repo = await prisma.repository.findFirst({
    where: { id: repositoryId, userId },
    include: {
      pipelines: {
        include: {
          project: { select: { id: true, name: true, slug: true, framework: true } },
        },
      },
    },
  });

  if (!repo) {
    throw new NotFoundError('Repository not found');
  }

  const branch = selectedBranch || repo.defaultBranch;
  const conn = await prisma.gitHubConnection.findUnique({ where: { userId } });

  let branches: string[] = [repo.defaultBranch];
  let commits: GitHubCommitItem[] = [];

  if (conn && repo.fullName.includes('/')) {
    try {
      const token = decryptSecret(conn.encryptedAccessToken);
      const [apiBranches, apiCommits] = await Promise.all([
        activeGitHubClient.listBranches(token, repo.fullName),
        activeGitHubClient.listCommits(token, repo.fullName, branch),
      ]);
      if (apiBranches.length > 0) branches = apiBranches;
      commits = apiCommits;
    } catch {
      // Fallback to git ls-remote below
    }
  }

  if (commits.length === 0) {
    try {
      const inspected = await inspectRemoteRepository(repo.repositoryUrl, branch);
      if (inspected.accessible && inspected.branches.length > 0) {
        branches = inspected.branches;
      }
      if (inspected.latestCommit) {
        commits = [
          {
            hash: inspected.latestCommit,
            shortHash: inspected.latestCommit.slice(0, 7),
            message: `Latest commit on ${branch}`,
            author: 'Git Remote',
            date: new Date().toISOString(),
          },
        ];
      }
    } catch {
      // ignore offline remote errors
    }
  }

  return {
    repository: repo,
    branches,
    commits,
    activeBranch: branch,
  };
}

interface ImportRepositoryInput {
  githubRepositoryId?: string;
  name: string;
  fullName: string;
  repositoryUrl: string;
  defaultBranch?: string;
  visibility?: 'public' | 'private';
  description?: string | null;
  language?: string | null;
  // Project + Pipeline setup
  projectName?: string;
  framework?: string;
  region?: string;
  branch?: string;
  installCommand?: string;
  lintCommand?: string;
  testCommand?: string;
  buildCommand?: string;
  startCommand?: string;
  outputDir?: string;
  environment?: 'development' | 'preview' | 'production';
  autoDeploy?: boolean;
  prPreviews?: boolean;
  registerWebhook?: boolean;
}

export async function importAndConnectRepository(userId: string, input: ImportRepositoryInput) {
  const safeRepoUrl = validateRepositoryUrl(input.repositoryUrl);
  const conn = await prisma.gitHubConnection.findUnique({ where: { userId } });
  const branch = input.branch || input.defaultBranch || 'main';

  const repository = await prisma.repository.upsert({
    where: {
      userId_fullName: {
        userId,
        fullName: input.fullName,
      },
    },
    update: {
      repositoryUrl: safeRepoUrl,
      defaultBranch: input.defaultBranch || branch,
      visibility: input.visibility || 'public',
      description: input.description ?? null,
      language: input.language ?? null,
      githubConnectionId: conn?.id ?? null,
    },
    create: {
      userId,
      githubConnectionId: conn?.id ?? null,
      githubRepositoryId: input.githubRepositoryId || `repo_${Date.now()}`,
      name: input.name,
      fullName: input.fullName,
      repositoryUrl: safeRepoUrl,
      defaultBranch: input.defaultBranch || branch,
      visibility: input.visibility || 'public',
      description: input.description ?? null,
      language: input.language ?? null,
    },
  });

  // Find or create corresponding DeployZen Project
  const desiredName = input.projectName?.trim() || input.name;
  let slug = slugify(desiredName);
  let project = await prisma.project.findFirst({
    where: { userId, repositoryUrl: safeRepoUrl },
  });

  if (!project) {
    const slugTaken = await prisma.project.findFirst({ where: { userId, slug } });
    if (slugTaken) {
      slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
    }
    project = await prisma.project.create({
      data: {
        userId,
        name: desiredName,
        slug,
        description: input.description || `Connected from GitHub ${input.fullName}`,
        framework: input.framework || 'Vite',
        repositoryUrl: safeRepoUrl,
        branch,
        region: input.region || 'us-east-1',
        buildCommand: input.buildCommand || 'npm run build',
        startCommand: input.startCommand || 'npm start',
        outputDir: input.outputDir || 'dist',
        autoDeploy: input.autoDeploy ?? true,
      },
    });
  }

  // Generate per-pipeline HMAC webhook secret (encrypted at rest)
  const rawWebhookSecret = crypto.randomBytes(24).toString('hex');
  const webhookSecretEncrypted = encryptSecret(rawWebhookSecret);

  const pipeline = await prisma.pipeline.upsert({
    where: {
      projectId_branch: {
        projectId: project.id,
        branch,
      },
    },
    update: {
      repositoryId: repository.id,
      installCommand: input.installCommand || 'npm ci',
      lintCommand: input.lintCommand || 'npm run lint --if-present',
      testCommand: input.testCommand || 'npm test --if-present',
      buildCommand: input.buildCommand || 'npm run build',
      startCommand: input.startCommand || 'npm start',
      outputDir: input.outputDir || 'dist',
      environment: input.environment || 'production',
      autoDeploy: input.autoDeploy ?? true,
      prPreviews: input.prPreviews ?? false,
    },
    create: {
      projectId: project.id,
      repositoryId: repository.id,
      name: `${desiredName} CI/CD`,
      branch,
      installCommand: input.installCommand || 'npm ci',
      lintCommand: input.lintCommand || 'npm run lint --if-present',
      testCommand: input.testCommand || 'npm test --if-present',
      buildCommand: input.buildCommand || 'npm run build',
      startCommand: input.startCommand || 'npm start',
      outputDir: input.outputDir || 'dist',
      environment: input.environment || 'production',
      autoDeploy: input.autoDeploy ?? true,
      prPreviews: input.prPreviews ?? false,
      status: 'Active',
      webhookSecretEncrypted,
    },
  });

  // Optionally register GitHub webhook automatically via GitHub API
  let webhookRegistered = false;
  let webhookMessage = `Configure GitHub webhook URL: ${env.PROXY_BASE_URL}/api/webhooks/github`;

  if (input.registerWebhook && conn && input.fullName.includes('/')) {
    try {
      const token = decryptSecret(conn.encryptedAccessToken);
      const hookUrl = `${env.PROXY_BASE_URL.replace(/\/$/, '')}/api/webhooks/github`;
      await activeGitHubClient.registerWebhook(token, input.fullName, hookUrl, rawWebhookSecret);
      webhookRegistered = true;
      webhookMessage = 'GitHub webhook automatically registered on repository.';
    } catch (err) {
      webhookMessage =
        err instanceof Error
          ? `Repository imported; automatic webhook registration skipped: ${err.message}`
          : 'Repository imported; register webhook manually.';
    }
  }

  await logActivity({
    userId,
    projectId: project.id,
    action: 'github.repository_imported',
    description: `Connected GitHub repository ${input.fullName} (branch: ${branch}) with CI/CD pipeline`,
  });

  return {
    repository,
    project,
    pipeline: {
      id: pipeline.id,
      projectId: pipeline.projectId,
      repositoryId: pipeline.repositoryId,
      name: pipeline.name,
      branch: pipeline.branch,
      status: pipeline.status,
      autoDeploy: pipeline.autoDeploy,
      environment: pipeline.environment,
    },
    webhook: {
      registered: webhookRegistered,
      url: `${env.PROXY_BASE_URL.replace(/\/$/, '')}/api/webhooks/github`,
      secretPreview: `${rawWebhookSecret.slice(0, 6)}••••••`,
      message: webhookMessage,
    },
  };
}
