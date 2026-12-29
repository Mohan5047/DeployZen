import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  GitBranch,
  GitCommitHorizontal,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Webhook,
  Workflow,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { ApiError } from '../services/apiClient';
import {
  pipelinesApi,
  webhooksApi,
  type ApiEnvScope,
  type ApiPipeline,
  type ApiPipelineExecutionStatus,
  type ApiPipelineStatus,
  type ApiWebhookEvent,
} from '../services/api';
import { EnvBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { CardGridSkeleton } from '../components/ui/Skeleton';
import { cn, formatDuration } from '../utils/format';

function executionBadgeClass(status?: ApiPipelineExecutionStatus): string {
  switch (status) {
    case 'Success':
      return 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300';
    case 'Failed':
      return 'border-rose-500/25 bg-rose-500/10 text-rose-300';
    case 'Running':
      return 'border-indigo-500/30 bg-indigo-500/15 text-indigo-300';
    case 'Queued':
      return 'border-amber-500/25 bg-amber-500/10 text-amber-300';
    case 'Canceled':
      return 'border-slate-600/40 bg-slate-800 text-slate-300';
    default:
      return 'border-slate-700 bg-slate-800/70 text-slate-400';
  }
}

function pipelineBadgeClass(status: ApiPipelineStatus): string {
  switch (status) {
    case 'Active':
      return 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300';
    case 'Paused':
      return 'border-amber-500/25 bg-amber-500/10 text-amber-300';
    case 'Disabled':
      return 'border-rose-500/25 bg-rose-500/10 text-rose-300';
  }
}

function formatTimeAgo(iso?: string | null): string {
  if (!iso) return 'Never run';
  const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (Number.isNaN(diff)) return '—';
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export function PipelinesPage() {
  const { projects } = useApp();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [pipelines, setPipelines] = useState<ApiPipeline[]>([]);
  const [webhookEvents, setWebhookEvents] = useState<ApiWebhookEvent[]>([]);
  const [search, setSearch] = useState('');
  const [triggeringId, setTriggeringId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    projectId: '',
    name: '',
    branch: 'main',
    environment: 'production' as ApiEnvScope,
    installCommand: 'npm ci',
    lintCommand: 'npm run lint --if-present',
    testCommand: 'npm test --if-present',
    buildCommand: 'npm run build',
    startCommand: 'npm start',
    outputDir: 'dist',
    autoDeploy: true,
    prPreviews: false,
  });

  const loadData = useCallback(async () => {
    try {
      const [pipeRes, hookRes] = await Promise.all([pipelinesApi.list(), webhooksApi.events(20)]);
      setPipelines(pipeRes.pipelines);
      setWebhookEvents(hookRes.events);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to load CI/CD pipelines';
      toast.error('Load error', msg);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (projects.length > 0 && !form.projectId) {
      setForm((prev) => ({
        ...prev,
        projectId: projects[0].id,
        branch: projects[0].branch || 'main',
        name: `${projects[0].name} CI/CD`,
      }));
    }
  }, [projects, form.projectId]);

  const filteredPipelines = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return pipelines;
    return pipelines.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.branch.toLowerCase().includes(q) ||
        (p.project?.name || '').toLowerCase().includes(q) ||
        (p.repository?.fullName || '').toLowerCase().includes(q)
    );
  }, [pipelines, search]);

  const stats = useMemo(() => {
    const active = pipelines.filter((p) => p.status === 'Active').length;
    const running = pipelines.filter((p) => {
      const latest = p.executions?.[0]?.status;
      return latest === 'Running' || latest === 'Queued';
    }).length;
    const verifiedHooks = webhookEvents.filter((e) => e.signatureValid).length;
    return { total: pipelines.length, active, running, verifiedHooks };
  }, [pipelines, webhookEvents]);

  const handleTrigger = async (pipeline: ApiPipeline) => {
    setTriggeringId(pipeline.id);
    try {
      const res = await pipelinesApi.trigger(pipeline.id);
      toast.success(
        'Pipeline started',
        `Execution queued on branch ${res.execution.branch} (${res.execution.commitHash.slice(0, 7)})`
      );
      await loadData();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to trigger pipeline';
      toast.error('Trigger failed', msg);
    } finally {
      setTriggeringId(null);
    }
  };

  const handleToggleStatus = async (pipeline: ApiPipeline) => {
    const nextStatus: ApiPipelineStatus = pipeline.status === 'Active' ? 'Paused' : 'Active';
    setTogglingId(pipeline.id);
    try {
      await pipelinesApi.update(pipeline.id, { status: nextStatus });
      toast.info('Pipeline updated', `"${pipeline.name}" is now ${nextStatus}.`);
      await loadData();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to update pipeline status';
      toast.error('Update failed', msg);
    } finally {
      setTogglingId(null);
    }
  };

  const handleCreatePipeline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.projectId) {
      toast.error('Project required', 'Create or select a project before adding a CI/CD pipeline.');
      return;
    }
    setCreating(true);
    try {
      const res = await pipelinesApi.create({
        projectId: form.projectId,
        name: form.name.trim() || undefined,
        branch: form.branch.trim() || 'main',
        environment: form.environment,
        installCommand: form.installCommand.trim(),
        lintCommand: form.lintCommand.trim(),
        testCommand: form.testCommand.trim(),
        buildCommand: form.buildCommand.trim(),
        startCommand: form.startCommand.trim(),
        outputDir: form.outputDir.trim(),
        autoDeploy: form.autoDeploy,
        prPreviews: form.prPreviews,
      });
      toast.success('Pipeline created', `"${res.pipeline.name}" is ready for automated runs.`);
      setCreateOpen(false);
      await loadData();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to create CI/CD pipeline';
      toast.error('Creation failed', msg);
    } finally {
      setCreating(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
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
      {/* Top Stats */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="dz-card p-4">
          <p className="text-xs text-slate-400">Configured Pipelines</p>
          <p className="mt-1.5 text-2xl font-bold text-white">{stats.total}</p>
        </div>
        <div className="dz-card p-4">
          <p className="text-xs text-slate-400">Active Pipelines</p>
          <p className="mt-1.5 text-2xl font-bold text-emerald-400">{stats.active}</p>
        </div>
        <div className="dz-card p-4">
          <p className="text-xs text-slate-400">Running / Queued</p>
          <p className="mt-1.5 text-2xl font-bold text-indigo-400">{stats.running}</p>
        </div>
        <div className="dz-card p-4">
          <p className="text-xs text-slate-400">Verified Webhook Events</p>
          <p className="mt-1.5 text-2xl font-bold text-violet-300">{stats.verifiedHooks}</p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search pipelines, repos, branches..."
            className="h-9.5 w-full rounded-xl border border-slate-800 bg-[#0d1527] pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-2.5">
          <Button variant="secondary" size="sm" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={loadData}>
            Refresh
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={<Plus className="h-4 w-4" />}
            onClick={() => setCreateOpen(true)}
          >
            New Pipeline
          </Button>
        </div>
      </div>

      {/* Pipelines List */}
      {filteredPipelines.length === 0 ? (
        <EmptyState
          icon={<Workflow className="h-5 w-5" />}
          title="No CI/CD pipelines found"
          description="Import a GitHub repository or create a CI/CD pipeline for an existing DeployZen project."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Link to="/github">
                <Button variant="secondary" size="sm">
                  Connect GitHub Repo
                </Button>
              </Link>
              <Button variant="primary" size="sm" onClick={() => setCreateOpen(true)}>
                Create Pipeline
              </Button>
            </div>
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredPipelines.map((pipeline) => {
            const latestExec = pipeline.executions?.[0];
            return (
              <div
                key={pipeline.id}
                className="dz-card flex flex-col justify-between gap-4 p-5 transition hover:border-indigo-500/40 lg:flex-row lg:items-center"
              >
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/pipelines/${pipeline.id}`}
                      className="text-base font-semibold text-white transition hover:text-indigo-300"
                    >
                      {pipeline.name}
                    </Link>
                    <span
                      className={cn(
                        'rounded-full border px-2 py-0.5 text-[10px] font-medium',
                        pipelineBadgeClass(pipeline.status)
                      )}
                    >
                      {pipeline.status}
                    </span>
                    <EnvBadge env={pipeline.environment} />
                    {pipeline.autoDeploy && (
                      <span className="rounded-full border border-indigo-500/25 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-medium text-indigo-300">
                        Auto-Deploy
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                    <span className="font-mono text-slate-300">
                      {pipeline.repository?.fullName || pipeline.project?.name || 'Linked Project'}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-indigo-300">
                      <GitBranch className="h-3.5 w-3.5" />
                      {pipeline.branch}
                    </span>
                    {latestExec ? (
                      <span className="inline-flex items-center gap-1.5">
                        <GitCommitHorizontal className="h-3.5 w-3.5 text-slate-500" />
                        <span className="font-mono text-slate-300">{latestExec.commitHash.slice(0, 7)}</span>
                        <span className="max-w-xs truncate text-slate-400">
                          {latestExec.commitMessage || latestExec.currentStage}
                        </span>
                      </span>
                    ) : (
                      <span>No executions yet</span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="text-right text-xs">
                    {latestExec ? (
                      <>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium',
                            executionBadgeClass(latestExec.status)
                          )}
                        >
                          {latestExec.status === 'Success' && <CheckCircle2 className="h-3 w-3" />}
                          {latestExec.status === 'Failed' && <XCircle className="h-3 w-3" />}
                          {latestExec.status}
                        </span>
                        <div className="mt-1 flex items-center justify-end gap-2 text-[11px] text-slate-400">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {formatDuration(latestExec.duration || 0)}
                          </span>
                          <span>· {formatTimeAgo(latestExec.startedAt)}</span>
                        </div>
                      </>
                    ) : (
                      <span className="text-[11px] text-slate-500">Idle</span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={togglingId === pipeline.id}
                      icon={pipeline.status === 'Active' ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      onClick={() => handleToggleStatus(pipeline)}
                    >
                      {pipeline.status === 'Active' ? 'Pause' : 'Enable'}
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      loading={triggeringId === pipeline.id}
                      disabled={pipeline.status !== 'Active'}
                      icon={<Play className="h-3.5 w-3.5" />}
                      onClick={() => handleTrigger(pipeline)}
                    >
                      Run
                    </Button>
                    <Link to={`/pipelines/${pipeline.id}`}>
                      <Button variant="outline" size="sm" iconRight={<ArrowRight className="h-3.5 w-3.5" />}>
                        Details
                      </Button>
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Recent Webhook Deliveries */}
      <div className="dz-card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Webhook className="h-4 w-4 text-indigo-400" />
              Recent GitHub Webhook Deliveries
            </h3>
            <p className="text-xs text-slate-400">
              Verified using HMAC-SHA256 <code className="text-indigo-300">X-Hub-Signature-256</code> with replay protection.
            </p>
          </div>
          <span className="font-mono text-[11px] text-slate-400">POST /api/webhooks/github</span>
        </div>

        {webhookEvents.length === 0 ? (
          <p className="rounded-xl border border-slate-800 bg-[#0a101f] p-4 text-xs text-slate-400">
            No GitHub webhook events received yet. Trigger a push or configure a webhook on your repository.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0a101f] text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Event</th>
                  <th className="px-4 py-2.5">Repository</th>
                  <th className="px-4 py-2.5">Branch / Commit</th>
                  <th className="px-4 py-2.5">Signature</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 bg-[#0d1527]">
                {webhookEvents.map((evt) => (
                  <tr key={evt.id}>
                    <td className="px-4 py-2.5 font-mono text-indigo-300">{evt.eventType}</td>
                    <td className="px-4 py-2.5 text-white">{evt.repositoryFullName}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-400">
                      {evt.branch || '—'} {evt.commitHash ? `(${evt.commitHash.slice(0, 7)})` : ''}
                    </td>
                    <td className="px-4 py-2.5">
                      {evt.signatureValid ? (
                        <span className="inline-flex items-center gap-1 text-emerald-300">
                          <ShieldCheck className="h-3.5 w-3.5" /> Verified
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-300">
                          <ShieldAlert className="h-3.5 w-3.5" /> Invalid
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-slate-200">{evt.status}</td>
                    <td className="max-w-xs truncate px-4 py-2.5 text-slate-400">
                      {evt.payloadSummary || evt.errorMessage || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Pipeline Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create CI/CD Pipeline"
        description="Configure install, validation, testing, build, and deployment automation for a project."
        size="lg"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="create-pipeline-form" variant="primary" size="sm" loading={creating}>
              Create Pipeline
            </Button>
          </>
        }
      >
        <form id="create-pipeline-form" onSubmit={handleCreatePipeline} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Project *</label>
              <select
                required
                value={form.projectId}
                onChange={(e) => {
                  const proj = projects.find((p) => p.id === e.target.value);
                  setForm((prev) => ({
                    ...prev,
                    projectId: e.target.value,
                    branch: proj?.branch || prev.branch,
                    name: proj ? `${proj.name} CI/CD` : prev.name,
                  }));
                }}
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 text-xs text-white focus:border-indigo-500 focus:outline-none"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.framework})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Pipeline Name</label>
              <input
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Production CI/CD"
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Target Branch</label>
              <input
                required
                value={form.branch}
                onChange={(e) => setForm((p) => ({ ...p, branch: e.target.value }))}
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Environment</label>
              <select
                value={form.environment}
                onChange={(e) => setForm((p) => ({ ...p, environment: e.target.value as ApiEnvScope }))}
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
                value={form.installCommand}
                onChange={(e) => setForm((p) => ({ ...p, installCommand: e.target.value }))}
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Lint / Validation Command</label>
              <input
                value={form.lintCommand}
                onChange={(e) => setForm((p) => ({ ...p, lintCommand: e.target.value }))}
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Test Command</label>
              <input
                value={form.testCommand}
                onChange={(e) => setForm((p) => ({ ...p, testCommand: e.target.value }))}
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Build Command</label>
              <input
                value={form.buildCommand}
                onChange={(e) => setForm((p) => ({ ...p, buildCommand: e.target.value }))}
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-5 rounded-xl border border-slate-800 bg-[#0a101f] px-4 py-3 text-xs text-slate-200">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={form.autoDeploy}
                onChange={(e) => setForm((p) => ({ ...p, autoDeploy: e.target.checked }))}
                className="rounded border-slate-600 bg-slate-900 text-indigo-500"
              />
              Auto-Deploy on Push
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={form.prPreviews}
                onChange={(e) => setForm((p) => ({ ...p, prPreviews: e.target.checked }))}
                className="rounded border-slate-600 bg-slate-900 text-indigo-500"
              />
              Pull Request Triggers
            </label>
          </div>
        </form>
      </Modal>
    </motion.div>
  );
}
