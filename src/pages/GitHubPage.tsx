import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  CheckCircle2,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  Globe2,
  Link2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Unlink,
  Workflow,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { ApiError } from '../services/apiClient';
import {
  githubApi,
  repoApi,
  type ApiConnectedRepository,
  type ApiEnvScope,
  type ApiGitHubCommitItem,
  type ApiGitHubConnection,
  type ApiGitHubRepoItem,
} from '../services/api';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { CopyButton } from '../components/ui/CopyButton';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { CardGridSkeleton } from '../components/ui/Skeleton';
import { cn } from '../utils/format';

function GitHubMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <path d="M12 0C5.37 0 0 5.37 0 12c0 5.3 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.085 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23a11.52 11.52 0 0 1 3.003-.404c1.02.005 2.047.138 3.003.404 2.295-1.552 3.297-1.23 3.297-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 21.795 24 17.295 24 12c0-6.63-5.37-12-12-12z" />
    </svg>
  );
}

interface ImportFormState {
  githubRepositoryId?: string;
  name: string;
  fullName: string;
  repositoryUrl: string;
  defaultBranch: string;
  visibility: 'public' | 'private';
  description: string;
  language: string;
  projectName: string;
  framework: string;
  region: string;
  branch: string;
  installCommand: string;
  lintCommand: string;
  testCommand: string;
  buildCommand: string;
  startCommand: string;
  outputDir: string;
  environment: ApiEnvScope;
  autoDeploy: boolean;
  prPreviews: boolean;
  registerWebhook: boolean;
}

const DEFAULT_IMPORT_FORM: ImportFormState = {
  name: '',
  fullName: '',
  repositoryUrl: '',
  defaultBranch: 'main',
  visibility: 'public',
  description: '',
  language: 'TypeScript',
  projectName: '',
  framework: 'Vite',
  region: 'us-east-1',
  branch: 'main',
  installCommand: 'npm ci',
  lintCommand: 'npm run lint --if-present',
  testCommand: 'npm test --if-present',
  buildCommand: 'npm run build',
  startCommand: 'npm start',
  outputDir: 'dist',
  environment: 'production',
  autoDeploy: true,
  prPreviews: false,
  registerWebhook: true,
};

function formatDateShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function GitHubPage() {
  const { refreshData } = useApp();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [loading, setLoading] = useState(true);
  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [connected, setConnected] = useState(false);
  const [connection, setConnection] = useState<ApiGitHubConnection | null>(null);
  const [connectingOAuth, setConnectingOAuth] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);

  const [remoteRepos, setRemoteRepos] = useState<ApiGitHubRepoItem[]>([]);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [remoteSearch, setRemoteSearch] = useState('');

  const [connectedRepos, setConnectedRepos] = useState<ApiConnectedRepository[]>([]);
  const [connectedSearch, setConnectedSearch] = useState('');
  const [selectedRepoId, setSelectedRepoId] = useState<string>('');
  const [selectedBranch, setSelectedBranch] = useState<string>('');
  const [repoBranches, setRepoBranches] = useState<string[]>([]);
  const [repoCommits, setRepoCommits] = useState<ApiGitHubCommitItem[]>([]);
  const [metaLoading, setMetaLoading] = useState(false);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importForm, setImportForm] = useState<ImportFormState>(DEFAULT_IMPORT_FORM);
  const [importing, setImporting] = useState(false);
  const [inspectingUrl, setInspectingUrl] = useState(false);
  const [lastWebhookInfo, setLastWebhookInfo] = useState<{
    url: string;
    secretPreview: string;
    message: string;
    registered: boolean;
  } | null>(null);

  const loadRemoteRepos = useCallback(
    async (query?: string) => {
      setRemoteLoading(true);
      try {
        const res = await githubApi.listRemoteRepos(query);
        setRemoteRepos(res.repositories);
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Unable to fetch GitHub repositories';
        toast.error('GitHub API error', msg);
      } finally {
        setRemoteLoading(false);
      }
    },
    [toast]
  );

  const loadConnectedRepos = useCallback(
    async (query?: string) => {
      try {
        const res = await githubApi.listConnectedRepos(query);
        setConnectedRepos(res.repositories);
        setSelectedRepoId((prev) =>
          prev && res.repositories.some((r) => r.id === prev)
            ? prev
            : res.repositories[0]?.id || ''
        );
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Unable to load connected repositories';
        toast.error('Repository load failed', msg);
      }
    },
    [toast]
  );

  const loadInitialState = useCallback(async () => {
    setLoading(true);
    try {
      const [statusRes, connReposRes] = await Promise.all([
        githubApi.status(),
        githubApi.listConnectedRepos(),
      ]);
      setOauthConfigured(statusRes.oauthConfigured);
      setConnected(statusRes.connected);
      setConnection(statusRes.connection);
      setConnectedRepos(connReposRes.repositories);
      if (connReposRes.repositories[0]) {
        setSelectedRepoId((prev) => prev || connReposRes.repositories[0].id);
      }
      if (statusRes.connected) {
        await loadRemoteRepos();
      } else {
        setRemoteRepos([]);
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to load GitHub integration state';
      toast.error('Load error', msg);
    } finally {
      setLoading(false);
    }
  }, [loadRemoteRepos, toast]);

  useEffect(() => {
    void loadInitialState();
  }, [loadInitialState]);

  useEffect(() => {
    if (searchParams.get('connected') === 'true') {
      toast.success('GitHub connected', 'Your GitHub account is now linked to DeployZen.');
      searchParams.delete('connected');
      setSearchParams(searchParams, { replace: true });
    }
  }, [searchParams, setSearchParams, toast]);

  const loadRepositoryDetails = useCallback(
    async (repoId: string, branch?: string) => {
      if (!repoId) return;
      setMetaLoading(true);
      try {
        const data = await githubApi.getRepositoryMetadata(repoId, branch);
        setRepoBranches(data.branches.length > 0 ? data.branches : [data.repository.defaultBranch]);
        setSelectedBranch(data.activeBranch || data.repository.defaultBranch);
        setRepoCommits(data.commits);
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Unable to fetch branches & commits';
        toast.error('Metadata error', msg);
      } finally {
        setMetaLoading(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    if (selectedRepoId) {
      void loadRepositoryDetails(selectedRepoId);
    } else {
      setRepoBranches([]);
      setRepoCommits([]);
    }
  }, [selectedRepoId, loadRepositoryDetails]);

  const selectedRepo = useMemo(
    () => connectedRepos.find((r) => r.id === selectedRepoId) || null,
    [connectedRepos, selectedRepoId]
  );

  const handleConnectGitHub = async () => {
    setConnectingOAuth(true);
    try {
      const { url } = await githubApi.oauthUrl();
      window.location.href = url;
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'GitHub OAuth credentials are not configured on the backend yet.';
      toast.warning('GitHub OAuth Unavailable', msg);
    } finally {
      setConnectingOAuth(false);
    }
  };

  const handleDisconnect = async () => {
    try {
      await githubApi.disconnect();
      setConnected(false);
      setConnection(null);
      setRemoteRepos([]);
      toast.info('GitHub disconnected', 'Encrypted OAuth token removed from DeployZen.');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to disconnect GitHub account';
      toast.error('Disconnect failed', msg);
    }
  };

  const openImportForRemote = (repo: ApiGitHubRepoItem) => {
    const guessedFramework =
      repo.language?.toLowerCase() === 'typescript' || repo.language?.toLowerCase() === 'javascript'
        ? 'Vite'
        : 'Node.js';
    setImportForm({
      ...DEFAULT_IMPORT_FORM,
      githubRepositoryId: repo.githubRepositoryId,
      name: repo.name,
      fullName: repo.fullName,
      repositoryUrl: repo.repositoryUrl,
      defaultBranch: repo.defaultBranch || 'main',
      visibility: repo.visibility,
      description: repo.description || '',
      language: repo.language || 'TypeScript',
      projectName: repo.name,
      framework: guessedFramework,
      branch: repo.defaultBranch || 'main',
    });
    setImportModalOpen(true);
  };

  const openManualImport = () => {
    setImportForm(DEFAULT_IMPORT_FORM);
    setImportModalOpen(true);
  };

  const handleRepoUrlBlurOrInspect = async () => {
    const url = importForm.repositoryUrl.trim();
    if (!url) return;
    setInspectingUrl(true);
    try {
      const match = url.match(/github\.com[/:]([^/]+)\/([^/.]+?)(?:\.git)?\/?$/i);
      const ownerRepo = match ? `${match[1]}/${match[2]}` : importForm.fullName;
      const repoName = match ? match[2] : importForm.name;

      const inspection = await repoApi.inspect({
        repositoryUrl: url,
        branch: importForm.branch || undefined,
        detectFramework: true,
      });

      setImportForm((prev) => ({
        ...prev,
        fullName: ownerRepo || prev.fullName,
        name: repoName || prev.name,
        projectName: prev.projectName || repoName || prev.name,
        defaultBranch: inspection.repository.defaultBranch || prev.defaultBranch,
        branch: inspection.repository.defaultBranch || prev.branch,
        framework: inspection.detection?.framework || prev.framework,
        buildCommand: inspection.detection?.buildCommand || prev.buildCommand,
        startCommand: inspection.detection?.startCommand || prev.startCommand,
        outputDir: inspection.detection?.outputDir || prev.outputDir,
      }));
      toast.success(
        'Repository inspected',
        inspection.detection
          ? `Detected ${inspection.detection.framework} (${inspection.detection.runtime})`
          : `Default branch: ${inspection.repository.defaultBranch}`
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not auto-inspect repository URL';
      toast.warning('Inspection notice', msg);
    } finally {
      setInspectingUrl(false);
    }
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importForm.repositoryUrl.trim() || !importForm.fullName.trim() || !importForm.name.trim()) {
      toast.error('Missing fields', 'Repository name, owner/repo full name, and URL are required.');
      return;
    }

    setImporting(true);
    try {
      const res = await githubApi.importRepository({
        githubRepositoryId: importForm.githubRepositoryId,
        name: importForm.name.trim(),
        fullName: importForm.fullName.trim(),
        repositoryUrl: importForm.repositoryUrl.trim(),
        defaultBranch: importForm.defaultBranch.trim() || 'main',
        visibility: importForm.visibility,
        description: importForm.description.trim() || null,
        language: importForm.language.trim() || null,
        projectName: importForm.projectName.trim() || importForm.name.trim(),
        framework: importForm.framework,
        region: importForm.region,
        branch: importForm.branch.trim() || importForm.defaultBranch.trim() || 'main',
        installCommand: importForm.installCommand.trim(),
        lintCommand: importForm.lintCommand.trim(),
        testCommand: importForm.testCommand.trim(),
        buildCommand: importForm.buildCommand.trim(),
        startCommand: importForm.startCommand.trim(),
        outputDir: importForm.outputDir.trim(),
        environment: importForm.environment,
        autoDeploy: importForm.autoDeploy,
        prPreviews: importForm.prPreviews,
        registerWebhook: importForm.registerWebhook,
      });

      setLastWebhookInfo(res.webhook);
      toast.success(
        'Repository imported',
        `Created project & CI/CD pipeline "${res.pipeline.name}".`
      );
      setImportModalOpen(false);
      await Promise.all([loadConnectedRepos(), refreshData()]);
      if (connected) {
        await loadRemoteRepos(remoteSearch);
      }
      setSelectedRepoId(res.repository.id);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to import repository';
      toast.error('Import failed', msg);
    } finally {
      setImporting(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-28 animate-pulse rounded-2xl border border-slate-800 bg-[#0d1527]" />
        <CardGridSkeleton count={4} />
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-6"
    >
      {/* Header & Account Connection Card */}
      <div className="dz-card p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-indigo-500/30 bg-indigo-500/12 text-white">
              {connection?.avatarUrl ? (
                <img
                  src={connection.avatarUrl}
                  alt={connection.githubUsername}
                  className="h-12 w-12 rounded-2xl object-cover"
                />
              ) : (
                <GitHubMark className="h-6 w-6" />
              )}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg font-semibold text-white">GitHub Integration</h2>
                {connected && connection ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    Connected as @{connection.githubUsername}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-800/80 px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
                    Not Connected via OAuth
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">
                {connected && connection
                  ? `Encrypted OAuth access token stored safely at rest · Scopes: ${connection.scopes || 'repo'} · Linked ${formatDateShort(connection.createdAt)}`
                  : oauthConfigured
                    ? 'Connect your GitHub account via OAuth to browse repositories, register HMAC webhooks automatically, and trigger CI/CD pipelines on push.'
                    : 'Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in server/.env for one-click OAuth, or connect any GitHub repository URL directly below.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="secondary" size="sm" icon={<Plus className="h-4 w-4" />} onClick={openManualImport}>
              Import Repository URL
            </Button>
            {connected && connection ? (
              <>
                {connection.profileUrl && (
                  <a
                    href={connection.profileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700/80 px-3 text-xs font-medium text-slate-200 transition hover:bg-slate-800/70"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Profile
                  </a>
                )}
                <Button
                  variant="danger"
                  size="sm"
                  icon={<Unlink className="h-3.5 w-3.5" />}
                  onClick={() => setDisconnectOpen(true)}
                >
                  Disconnect
                </Button>
              </>
            ) : (
              <Button
                variant="primary"
                size="sm"
                loading={connectingOAuth}
                icon={<GitHubMark className="h-4 w-4" />}
                onClick={handleConnectGitHub}
              >
                Connect GitHub Account
              </Button>
            )}
          </div>
        </div>

        {lastWebhookInfo && (
          <div className="mt-4 flex flex-col gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5 text-xs">
              <p className="font-medium text-indigo-200 flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-indigo-400" />
                {lastWebhookInfo.message}
              </p>
              <p className="font-mono text-[11px] text-slate-300">
                Payload URL: {lastWebhookInfo.url} · Secret Preview: {lastWebhookInfo.secretPreview}
              </p>
            </div>
            <CopyButton value={lastWebhookInfo.url} label="Copy Webhook URL" size="sm" />
          </div>
        )}
      </div>

      {/* Remote Accessible Repositories (only when GitHub OAuth account connected) */}
      {connected && (
        <div className="dz-card p-6 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Your Accessible GitHub Repositories</h3>
              <p className="text-xs text-slate-400">
                Select any repository to configure its build/test commands and connect automated CI/CD.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                <input
                  value={remoteSearch}
                  onChange={(e) => setRemoteSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void loadRemoteRepos(remoteSearch);
                  }}
                  placeholder="Search GitHub repos..."
                  className="h-8.5 w-56 rounded-lg border border-slate-700/80 bg-[#0a101f] pl-8 pr-3 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <Button
                variant="secondary"
                size="sm"
                loading={remoteLoading}
                icon={<RefreshCw className="h-3.5 w-3.5" />}
                onClick={() => loadRemoteRepos(remoteSearch)}
              >
                Refresh
              </Button>
            </div>
          </div>

          {remoteLoading ? (
            <CardGridSkeleton count={3} />
          ) : remoteRepos.length === 0 ? (
            <EmptyState
              icon={<GitHubMark className="h-5 w-5" />}
              title="No matching repositories found"
              description="Adjust your search query or refresh to fetch accessible repositories from GitHub."
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {remoteRepos.map((repo) => (
                <div
                  key={repo.githubRepositoryId}
                  className="flex flex-col justify-between rounded-xl border border-slate-800/90 bg-[#0a101f] p-4 transition hover:border-indigo-500/40"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{repo.name}</p>
                        <p className="truncate font-mono text-[11px] text-slate-400">{repo.fullName}</p>
                      </div>
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize',
                          repo.visibility === 'private'
                            ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                            : 'border-slate-700 bg-slate-800 text-slate-300'
                        )}
                      >
                        {repo.visibility === 'private' ? (
                          <Lock className="h-2.5 w-2.5" />
                        ) : (
                          <Globe2 className="h-2.5 w-2.5" />
                        )}
                        {repo.visibility}
                      </span>
                    </div>
                    {repo.description && (
                      <p className="mt-2 line-clamp-2 text-xs text-slate-400">{repo.description}</p>
                    )}
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-800/70 pt-3">
                    <div className="flex items-center gap-2 text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1 font-mono">
                        <GitBranch className="h-3 w-3 text-indigo-400" />
                        {repo.defaultBranch}
                      </span>
                      {repo.language && <span>· {repo.language}</span>}
                    </div>
                    {repo.imported ? (
                      <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        Imported
                      </span>
                    ) : (
                      <Button variant="primary" size="xs" onClick={() => openImportForRemote(repo)}>
                        Import Repo
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Connected Repositories & Details Inspector */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Connected Repository List */}
        <div className="dz-card p-5 lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">Connected Repositories</h3>
              <p className="text-xs text-slate-400">{connectedRepos.length} repositories linked to DeployZen</p>
            </div>
          </div>

          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              value={connectedSearch}
              onChange={(e) => {
                setConnectedSearch(e.target.value);
                void loadConnectedRepos(e.target.value);
              }}
              placeholder="Filter connected repositories..."
              className="h-9 w-full rounded-xl border border-slate-800 bg-[#0a101f] pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {connectedRepos.length === 0 ? (
            <EmptyState
              icon={<Link2 className="h-5 w-5" />}
              title="No repositories connected"
              description="Connect your GitHub account or import a repository URL to start running automated CI/CD pipelines."
              action={
                <Button variant="primary" size="sm" icon={<Plus className="h-4 w-4" />} onClick={openManualImport}>
                  Import First Repository
                </Button>
              }
            />
          ) : (
            <div className="space-y-2">
              {connectedRepos.map((repo) => {
                const active = repo.id === selectedRepoId;
                return (
                  <button
                    key={repo.id}
                    type="button"
                    onClick={() => setSelectedRepoId(repo.id)}
                    className={cn(
                      'w-full cursor-pointer rounded-xl border p-3.5 text-left transition',
                      active
                        ? 'border-indigo-500/50 bg-indigo-500/12'
                        : 'border-slate-800/80 bg-[#0a101f] hover:border-slate-700'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-white">{repo.fullName}</p>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                          Branch: {repo.defaultBranch} · {repo.pipelines?.length ?? 0} pipeline(s)
                        </p>
                      </div>
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize',
                          repo.visibility === 'private'
                            ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                            : 'border-slate-700 bg-slate-800/80 text-slate-300'
                        )}
                      >
                        {repo.visibility}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Repository Inspector: Branches, Recent Commits, Linked Pipelines */}
        <div className="dz-card p-6 lg:col-span-7 space-y-5">
          {!selectedRepo ? (
            <EmptyState
              icon={<GitBranch className="h-5 w-5" />}
              title="Select a repository"
              description="Choose a connected repository on the left to inspect branches, commits, and linked CI/CD pipelines."
            />
          ) : (
            <>
              <div className="flex flex-col gap-3 border-b border-slate-800/80 pb-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold text-white">{selectedRepo.fullName}</h3>
                    <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] uppercase tracking-wider text-slate-300">
                      {selectedRepo.visibility}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
                    <span className="truncate font-mono">{selectedRepo.repositoryUrl}</span>
                    <CopyButton value={selectedRepo.repositoryUrl} toastMessage="Repository URL copied" />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <label className="text-xs text-slate-400" htmlFor="branch-select">
                    Branch:
                  </label>
                  <select
                    id="branch-select"
                    value={selectedBranch || selectedRepo.defaultBranch}
                    onChange={(e) => {
                      const next = e.target.value;
                      setSelectedBranch(next);
                      void loadRepositoryDetails(selectedRepo.id, next);
                    }}
                    className="h-8.5 rounded-lg border border-slate-700 bg-[#0a101f] px-2.5 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                  >
                    {(repoBranches.length > 0 ? repoBranches : [selectedRepo.defaultBranch]).map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Linked CI/CD Pipelines */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Linked CI/CD Pipelines
                  </h4>
                  <Link
                    to="/pipelines"
                    className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
                  >
                    Manage All Pipelines →
                  </Link>
                </div>
                {!selectedRepo.pipelines || selectedRepo.pipelines.length === 0 ? (
                  <p className="rounded-xl border border-slate-800 bg-[#0a101f] p-3 text-xs text-slate-400">
                    No CI/CD pipelines configured for this repository yet.
                  </p>
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {selectedRepo.pipelines.map((p) => (
                      <Link
                        key={p.id}
                        to={`/pipelines/${p.id}`}
                        className="group flex items-center justify-between rounded-xl border border-slate-800 bg-[#0a101f] p-3 transition hover:border-indigo-500/40"
                      >
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 truncate text-xs font-semibold text-white group-hover:text-indigo-300">
                            <Workflow className="h-3.5 w-3.5 text-indigo-400" />
                            {p.name}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                            {p.branch} · {p.autoDeploy ? 'Auto-Deploy On' : 'Manual Trigger'}
                          </p>
                        </div>
                        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                          {p.status}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {/* Recent Commits */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Recent Commits ({selectedBranch || selectedRepo.defaultBranch})
                </h4>
                {metaLoading ? (
                  <div className="h-32 animate-pulse rounded-xl border border-slate-800 bg-[#0a101f]" />
                ) : repoCommits.length === 0 ? (
                  <p className="rounded-xl border border-slate-800 bg-[#0a101f] p-4 text-xs text-slate-400">
                    No commits retrieved from remote for this branch yet.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-800/80 overflow-hidden rounded-xl border border-slate-800 bg-[#0a101f]">
                    {repoCommits.map((c) => (
                      <div key={c.hash} className="flex items-center justify-between gap-3 px-4 py-3">
                        <div className="min-w-0 flex items-start gap-2.5">
                          <GitCommitHorizontal className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium text-white">{c.message}</p>
                            <p className="mt-0.5 text-[11px] text-slate-400">
                              {c.author} · {formatDateShort(c.date)}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-[11px] text-indigo-300">
                            {c.shortHash}
                          </span>
                          <CopyButton value={c.hash} toastMessage="Commit SHA copied" />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Import & Configure Repository Modal */}
      <Modal
        open={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        title="Import GitHub Repository & Configure CI/CD"
        description="Connect a repository to create its project, build/test pipeline, and HMAC webhook configuration."
        size="lg"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setImportModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="import-github-repo-form"
              variant="primary"
              size="sm"
              loading={importing}
              icon={<Sparkles className="h-3.5 w-3.5" />}
            >
              Import & Create Pipeline
            </Button>
          </>
        }
      >
        <form id="import-github-repo-form" onSubmit={handleImportSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-12">
            <div className="sm:col-span-9">
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Git Repository URL *
              </label>
              <input
                required
                value={importForm.repositoryUrl}
                onChange={(e) => setImportForm((p) => ({ ...p, repositoryUrl: e.target.value }))}
                placeholder="https://github.com/owner/repository"
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div className="flex items-end sm:col-span-3">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={inspectingUrl}
                onClick={handleRepoUrlBlurOrInspect}
                className="w-full h-9.5"
              >
                Auto-Detect
              </Button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Repository Full Name (owner/repo) *
              </label>
              <input
                required
                value={importForm.fullName}
                onChange={(e) =>
                  setImportForm((p) => ({
                    ...p,
                    fullName: e.target.value,
                    name: p.name || e.target.value.split('/').pop() || '',
                    projectName: p.projectName || e.target.value.split('/').pop() || '',
                  }))
                }
                placeholder="acme/web-platform"
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Project Name *</label>
              <input
                required
                value={importForm.projectName}
                onChange={(e) =>
                  setImportForm((p) => ({
                    ...p,
                    projectName: e.target.value,
                    name: p.name || e.target.value,
                  }))
                }
                placeholder="web-platform"
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Framework</label>
              <select
                value={importForm.framework}
                onChange={(e) => setImportForm((p) => ({ ...p, framework: e.target.value }))}
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 text-xs text-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="Vite">Vite</option>
                <option value="React">React</option>
                <option value="Node.js">Node.js</option>
                <option value="Express">Express</option>
                <option value="Next.js">Next.js</option>
                <option value="Static">Static</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Deployment Branch</label>
              <input
                value={importForm.branch}
                onChange={(e) => setImportForm((p) => ({ ...p, branch: e.target.value }))}
                placeholder="main"
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Environment</label>
              <select
                value={importForm.environment}
                onChange={(e) =>
                  setImportForm((p) => ({ ...p, environment: e.target.value as ApiEnvScope }))
                }
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 text-xs text-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="production">Production</option>
                <option value="preview">Preview</option>
                <option value="development">Development</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Install Command</label>
              <input
                value={importForm.installCommand}
                onChange={(e) => setImportForm((p) => ({ ...p, installCommand: e.target.value }))}
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Test Command</label>
              <input
                value={importForm.testCommand}
                onChange={(e) => setImportForm((p) => ({ ...p, testCommand: e.target.value }))}
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Build Command</label>
              <input
                value={importForm.buildCommand}
                onChange={(e) => setImportForm((p) => ({ ...p, buildCommand: e.target.value }))}
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Start Command / Output Dir</label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={importForm.startCommand}
                  onChange={(e) => setImportForm((p) => ({ ...p, startCommand: e.target.value }))}
                  placeholder="npm start"
                  className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-2.5 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                />
                <input
                  value={importForm.outputDir}
                  onChange={(e) => setImportForm((p) => ({ ...p, outputDir: e.target.value }))}
                  placeholder="dist"
                  className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-2.5 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-5 rounded-xl border border-slate-800 bg-[#0a101f] px-4 py-3 text-xs text-slate-200">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={importForm.autoDeploy}
                onChange={(e) => setImportForm((p) => ({ ...p, autoDeploy: e.target.checked }))}
                className="rounded border-slate-600 bg-slate-900 text-indigo-500"
              />
              Auto-Deploy on Push
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={importForm.prPreviews}
                onChange={(e) => setImportForm((p) => ({ ...p, prPreviews: e.target.checked }))}
                className="rounded border-slate-600 bg-slate-900 text-indigo-500"
              />
              Enable Pull Request Triggers
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={importForm.registerWebhook}
                onChange={(e) => setImportForm((p) => ({ ...p, registerWebhook: e.target.checked }))}
                className="rounded border-slate-600 bg-slate-900 text-indigo-500"
              />
              Auto-Register GitHub Webhook
            </label>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={disconnectOpen}
        onClose={() => setDisconnectOpen(false)}
        onConfirm={handleDisconnect}
        title="Disconnect GitHub Account?"
        description="This removes your encrypted GitHub OAuth token from DeployZen. Existing connected repositories and CI/CD pipelines will remain intact."
        confirmLabel="Disconnect Account"
      />
    </motion.div>
  );
}
