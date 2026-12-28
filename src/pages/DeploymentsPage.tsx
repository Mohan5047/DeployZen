import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  History,
  List,
  Rocket,
  RotateCcw,
  Search,
  StopCircle,
  Terminal,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Deployment, DeploymentStatus, EnvironmentType } from '../types';
import { EnvBadge, FrameworkBadge, StatusBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { CopyButton } from '../components/ui/CopyButton';
import { Drawer } from '../components/ui/Drawer';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { TableSkeleton } from '../components/ui/Skeleton';
import { formatDuration } from '../utils/format';

export function DeploymentsPage() {
  const { projects, deployments, triggerDeployment, cancelDeployment, rollbackDeployment, settings } =
    useApp();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<DeploymentStatus | 'all'>('all');
  const [envFilter, setEnvFilter] = useState<EnvironmentType | 'all'>('all');
  const [viewMode, setViewMode] = useState<'table' | 'timeline'>('table');
  const [loading, setLoading] = useState(true);
  const [selectedDep, setSelectedDep] = useState<Deployment | null>(null);
  const [deployModalOpen, setDeployModalOpen] = useState(false);
  const [rollbackTarget, setRollbackTarget] = useState<Deployment | null>(null);

  // Trigger modal state
  const [targetProjectId, setTargetProjectId] = useState(projects[0]?.id || '');
  const [targetEnv, setTargetEnv] = useState<EnvironmentType>('production');
  const [targetBranch, setTargetBranch] = useState(projects[0]?.branch || 'main');
  const [commitHash, setCommitHash] = useState('');
  const [commitMsg, setCommitMsg] = useState('');

  useEffect(() => {
    const t = window.setTimeout(() => setLoading(false), 260);
    return () => window.clearTimeout(t);
  }, []);

  // Keep drawer synced with live state updates
  const activeDrawerDep = useMemo(
    () => (selectedDep ? deployments.find((d) => d.id === selectedDep.id) || null : null),
    [selectedDep, deployments]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deployments.filter((d) => {
      const matchQ =
        !q ||
        d.id.toLowerCase().includes(q) ||
        d.projectName.toLowerCase().includes(q) ||
        d.commitMessage.toLowerCase().includes(q) ||
        d.commitHash.toLowerCase().includes(q) ||
        d.author.toLowerCase().includes(q) ||
        d.branch.toLowerCase().includes(q);
      const matchStatus = statusFilter === 'all' || d.status === statusFilter;
      const matchEnv = envFilter === 'all' || d.environment === envFilter;
      return matchQ && matchStatus && matchEnv;
    });
  }, [deployments, search, statusFilter, envFilter]);

  const handleRollback = (dep: Deployment) => {
    if (settings.account.requireRollbackConfirm) {
      setRollbackTarget(dep);
    } else {
      rollbackDeployment(dep.id);
    }
  };

  const handleManualDeploy = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetProjectId) return;
    const created = triggerDeployment({
      projectId: targetProjectId,
      environment: targetEnv,
      branch: targetBranch,
      commitHash: commitHash.trim() || undefined,
      commitMessage: commitMsg.trim() || undefined,
      trigger: 'Manual',
    });
    setDeployModalOpen(false);
    setCommitMsg('');
    setCommitHash('');
    if (created) setSelectedDep(created);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">Deployments</h2>
          <p className="mt-1 text-sm text-slate-400">
            Track deployment history, pipeline stages, commit metadata, and rollbacks.
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          icon={<Rocket className="h-3.5 w-3.5" />}
          onClick={() => {
            if (!targetProjectId && projects[0]) {
              setTargetProjectId(projects[0].id);
              setTargetBranch(projects[0].branch);
            }
            setDeployModalOpen(true);
          }}
        >
          Trigger Deployment
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="dz-surface flex flex-col gap-3 rounded-2xl p-3.5 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by deployment ID, project, commit hash, or author..."
            className="w-full rounded-xl border border-slate-800 bg-[#080e1d] py-2 pl-10 pr-4 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as DeploymentStatus | 'all')}
            className="rounded-xl border border-slate-800 bg-[#080e1d] px-3 py-2 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">All Statuses</option>
            <option value="ready">Ready</option>
            <option value="building">Building</option>
            <option value="queued">Queued</option>
            <option value="failed">Failed</option>
            <option value="canceled">Canceled</option>
          </select>

          <select
            value={envFilter}
            onChange={(e) => setEnvFilter(e.target.value as EnvironmentType | 'all')}
            className="rounded-xl border border-slate-800 bg-[#080e1d] px-3 py-2 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">All Environments</option>
            <option value="production">Production</option>
            <option value="preview">Preview</option>
            <option value="development">Development</option>
          </select>

          <div className="flex items-center rounded-xl border border-slate-800 bg-[#080e1d] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                viewMode === 'table' ? 'bg-indigo-500/20 text-indigo-300' : 'text-slate-500 hover:text-white'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('timeline')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                viewMode === 'timeline' ? 'bg-indigo-500/20 text-indigo-300' : 'text-slate-500 hover:text-white'
              }`}
            >
              <History className="h-3.5 w-3.5" />
              Timeline
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      {loading ? (
        <TableSkeleton rows={7} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Rocket className="h-6 w-6" />}
          title="No deployments found"
          description="No deployments match your active filters. Try resetting them or trigger a new build."
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
                setEnvFilter('all');
              }}
            >
              Reset Filters
            </Button>
          }
        />
      ) : viewMode === 'table' ? (
        <div className="dz-surface overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[840px] text-left text-xs">
              <thead className="border-b border-slate-800 bg-[#0a1020] text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Deployment / Project</th>
                  <th className="px-4 py-3 font-medium">Commit & Branch</th>
                  <th className="px-4 py-3 font-medium">Environment</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Duration</th>
                  <th className="px-4 py-3 font-medium">Author</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filtered.map((dep) => (
                  <tr
                    key={dep.id}
                    onClick={() => setSelectedDep(dep)}
                    className="cursor-pointer transition hover:bg-slate-800/35"
                  >
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-white">{dep.projectName}</p>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <span className="font-mono text-[11px] text-indigo-300">{dep.id}</span>
                        <span className="text-slate-600">·</span>
                        <span className="text-[11px] text-slate-500">{dep.createdAt}</span>
                      </div>
                    </td>
                    <td className="max-w-[240px] px-4 py-3.5">
                      <p className="truncate text-slate-200">{dep.commitMessage}</p>
                      <div className="mt-0.5 flex items-center gap-2 font-mono text-[10px] text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <GitCommitHorizontal className="h-3 w-3" />
                          {dep.commitHash}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <GitBranch className="h-3 w-3" />
                          {dep.branch}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <EnvBadge env={dep.environment} />
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={dep.status} />
                      {dep.container && (
                        <p className="mt-1 font-mono text-[10px] text-slate-400">
                          {dep.container.status} · {dep.container.healthStatus}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-slate-300 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-slate-500" />
                        {formatDuration(dep.durationSec)}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-800 text-[10px] font-semibold text-slate-300">
                          {dep.authorInitials}
                        </span>
                        <span className="text-slate-300">{dep.author.split(' ')[0]}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1">
                        <Link to={`/logs?deployment=${dep.id}`}>
                          <Button variant="ghost" size="xs" icon={<Terminal className="h-3 w-3" />}>
                            Logs
                          </Button>
                        </Link>
                        {dep.status === 'building' || dep.status === 'queued' ? (
                          <Button
                            variant="danger"
                            size="xs"
                            icon={<StopCircle className="h-3 w-3" />}
                            onClick={() => cancelDeployment(dep.id)}
                          >
                            Cancel
                          </Button>
                        ) : (
                          <Button
                            variant="secondary"
                            size="xs"
                            icon={<RotateCcw className="h-3 w-3" />}
                            onClick={() => handleRollback(dep)}
                          >
                            Rollback
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Timeline View */
        <div className="relative space-y-4 pl-6 before:absolute before:bottom-2 before:left-[11px] before:top-2 before:w-px before:bg-slate-800">
          {filtered.map((dep) => {
            const dotColor =
              dep.status === 'ready'
                ? 'bg-emerald-400 ring-emerald-500/20'
                : dep.status === 'failed'
                  ? 'bg-rose-400 ring-rose-500/20'
                  : dep.status === 'building'
                    ? 'bg-indigo-400 ring-indigo-500/25'
                    : dep.status === 'queued'
                      ? 'bg-amber-400 ring-amber-500/20'
                      : 'bg-slate-500 ring-slate-600/20';
            return (
              <div
                key={dep.id}
                onClick={() => setSelectedDep(dep)}
                className="dz-surface relative cursor-pointer rounded-2xl p-4 transition hover:border-indigo-500/40"
              >
                <span
                  className={`absolute -left-[22px] top-6 h-3 w-3 rounded-full ring-4 ${dotColor}`}
                />
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-indigo-300">{dep.id}</span>
                      <span className="text-sm font-semibold text-white">{dep.projectName}</span>
                      <StatusBadge status={dep.status} />
                      <EnvBadge env={dep.environment} />
                      <FrameworkBadge framework={dep.framework} />
                    </div>
                    <p className="mt-1.5 text-xs text-slate-300">{dep.commitMessage}</p>
                    <p className="mt-1 font-mono text-[11px] text-slate-500">
                      {dep.commitHash} · {dep.branch} · {dep.trigger} · {dep.author} · {dep.createdAt}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2" onClick={(e) => e.stopPropagation()}>
                    <span className="font-mono text-xs text-slate-400 tabular-nums">
                      {formatDuration(dep.durationSec)}
                    </span>
                    <Link to={`/deployments/${dep.id}`}>
                      <Button variant="secondary" size="xs">
                        Inspect
                      </Button>
                    </Link>
                  </div>
                </div>
                {/* Stage mini progress */}
                <div className="mt-3.5 grid grid-cols-6 gap-1.5">
                  {dep.stages.map((s) => (
                    <div key={s.stage} className="space-y-1">
                      <div
                        className={`h-1.5 rounded-full ${
                          s.status === 'completed'
                            ? 'bg-emerald-400'
                            : s.status === 'running'
                              ? 'animate-pulse bg-indigo-400'
                              : s.status === 'failed'
                                ? 'bg-rose-400'
                                : 'bg-slate-800'
                        }`}
                      />
                      <p className="truncate text-[10px] text-slate-500">{s.stage}</p>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Deployment Quick-Inspect Drawer */}
      <Drawer
        open={Boolean(activeDrawerDep)}
        onClose={() => setSelectedDep(null)}
        title={activeDrawerDep ? `${activeDrawerDep.projectName} · ${activeDrawerDep.id}` : ''}
        subtitle={activeDrawerDep?.commitMessage}
        headerRight={
          activeDrawerDep ? (
            <Button
              variant="secondary"
              size="xs"
              onClick={() => {
                setSelectedDep(null);
                navigate(`/deployments/${activeDrawerDep.id}`);
              }}
            >
              Full Page
            </Button>
          ) : undefined
        }
      >
        {activeDrawerDep && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={activeDrawerDep.status} />
              <EnvBadge env={activeDrawerDep.environment} />
              <FrameworkBadge framework={activeDrawerDep.framework} />
              <span className="rounded-md border border-slate-800 bg-[#080e1d] px-2 py-0.5 font-mono text-[11px] text-slate-400">
                {activeDrawerDep.trigger}
              </span>
            </div>

            {activeDrawerDep.errorSummary && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200">
                <p className="flex items-center gap-1.5 font-semibold text-rose-300">
                  <XCircle className="h-4 w-4" />
                  Build Failure Summary
                </p>
                <p className="mt-1 font-mono text-[11px] leading-relaxed">
                  {activeDrawerDep.errorSummary}
                </p>
              </div>
            )}

            {/* Metadata grid */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-slate-800 bg-[#080e1d] p-3">
                <p className="text-[10px] text-slate-500">Commit Hash</p>
                <div className="mt-1 flex items-center justify-between font-mono text-slate-200">
                  <span>{activeDrawerDep.commitHash}</span>
                  <CopyButton value={activeDrawerDep.commitHash} />
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#080e1d] p-3">
                <p className="text-[10px] text-slate-500">Duration</p>
                <p className="mt-1 font-mono text-slate-200 tabular-nums">
                  {formatDuration(activeDrawerDep.durationSec)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#080e1d] p-3">
                <p className="text-[10px] text-slate-500">Branch</p>
                <p className="mt-1 font-mono text-slate-200">{activeDrawerDep.branch}</p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#080e1d] p-3">
                <p className="text-[10px] text-slate-500">Region</p>
                <p className="mt-1 font-mono text-slate-200">{activeDrawerDep.region}</p>
              </div>
            </div>

            {/* Stage Timeline */}
            <div>
              <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Pipeline Timeline
              </h4>
              <div className="space-y-2">
                {activeDrawerDep.stages.map((s) => (
                  <div
                    key={s.stage}
                    className="flex items-center justify-between rounded-xl border border-slate-800/80 bg-[#080e1d] px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      {s.status === 'completed' ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                      ) : s.status === 'failed' ? (
                        <XCircle className="h-4 w-4 text-rose-400" />
                      ) : s.status === 'running' ? (
                        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-indigo-400 border-t-transparent" />
                      ) : (
                        <span className="h-3.5 w-3.5 rounded-full border border-slate-600" />
                      )}
                      <span className="font-medium text-slate-200">{s.stage}</span>
                    </div>
                    <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                      {s.status === 'pending' ? 'waiting' : formatDuration(s.durationSec)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Actions */}
            <div className="flex flex-wrap items-center gap-2 pt-2">
              <Link to={`/logs?deployment=${activeDrawerDep.id}`} className="flex-1">
                <Button variant="primary" size="sm" icon={<Terminal className="h-3.5 w-3.5" />} className="w-full">
                  Open Build Logs
                </Button>
              </Link>
              <a href={activeDrawerDep.previewUrl} target="_blank" rel="noreferrer">
                <Button variant="secondary" size="sm" iconRight={<ExternalLink className="h-3.5 w-3.5" />}>
                  Preview
                </Button>
              </a>
              <Button
                variant="outline"
                size="sm"
                icon={<RotateCcw className="h-3.5 w-3.5" />}
                onClick={() => handleRollback(activeDrawerDep)}
              >
                Rollback
              </Button>
            </div>
          </div>
        )}
      </Drawer>

      {/* Trigger Manual Deployment Modal */}
      <Modal
        open={deployModalOpen}
        onClose={() => setDeployModalOpen(false)}
        title="Trigger New Deployment"
        description="Start a live simulated CI/CD build for any connected project."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setDeployModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" icon={<Rocket className="h-3.5 w-3.5" />} onClick={handleManualDeploy}>
              Start Build
            </Button>
          </>
        }
      >
        <form onSubmit={handleManualDeploy} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Project</label>
            <select
              value={targetProjectId}
              onChange={(e) => {
                setTargetProjectId(e.target.value);
                const found = projects.find((p) => p.id === e.target.value);
                if (found) setTargetBranch(found.branch);
              }}
              className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.framework})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Environment</label>
              <select
                value={targetEnv}
                onChange={(e) => setTargetEnv(e.target.value as EnvironmentType)}
                className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="production">Production</option>
                <option value="preview">Preview</option>
                <option value="development">Development</option>
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Branch</label>
              <input
                value={targetBranch}
                onChange={(e) => setTargetBranch(e.target.value)}
                className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Commit Hash (optional)
            </label>
            <input
              value={commitHash}
              onChange={(e) => setCommitHash(e.target.value)}
              placeholder="Leave blank for latest commit on branch"
              className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              Deployment Note (optional)
            </label>
            <input
              value={commitMsg}
              onChange={(e) => setCommitMsg(e.target.value)}
              placeholder="e.g. feat: ship dark mode refinements"
              className="w-full rounded-xl border border-slate-700/80 bg-[#090f1d] px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(rollbackTarget)}
        onClose={() => setRollbackTarget(null)}
        onConfirm={() => {
          if (rollbackTarget) rollbackDeployment(rollbackTarget.id);
        }}
        title={`Rollback to ${rollbackTarget?.commitHash}?`}
        description={`This will trigger a production rollback deployment for ${rollbackTarget?.projectName} restoring commit ${rollbackTarget?.commitHash}.`}
        confirmLabel="Confirm Rollback"
        destructive={false}
      />
    </div>
  );
}
