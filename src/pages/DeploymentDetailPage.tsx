import { Link, useParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Box,
  CheckCircle2,
  Clock,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  Globe2,
  RotateCcw,
  StopCircle,
  Terminal,
  XCircle,
  Zap,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { EnvBadge, FrameworkBadge, StatusBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { CopyButton } from '../components/ui/CopyButton';
import { EmptyState } from '../components/ui/EmptyState';
import { formatDuration } from '../utils/format';

export function DeploymentDetailPage() {
  const { deploymentId } = useParams();
  const { deployments, logs, rollbackDeployment, cancelDeployment, triggerDeployment } = useApp();

  const dep = deployments.find((d) => d.id === deploymentId);
  if (!dep) {
    return (
      <EmptyState
        icon={<Terminal className="h-6 w-6" />}
        title="Deployment not found"
        description="We couldn't find a deployment with that identifier."
        action={
          <Link to="/deployments">
            <Button variant="primary" size="sm">
              Back to Deployments
            </Button>
          </Link>
        }
      />
    );
  }

  const depLogs = logs.filter((l) => l.deploymentId === dep.id);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <Link
            to="/deployments"
            className="mb-2 inline-flex items-center gap-1.5 text-xs text-slate-400 transition hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Deployments
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-mono text-2xl font-bold tracking-tight text-white">{dep.id}</h2>
            <StatusBadge status={dep.status} />
            {dep.rawStatus && (
              <span className="rounded-md border border-slate-700/80 bg-[#0d1527] px-2 py-0.5 font-mono text-[11px] text-indigo-300">
                {dep.rawStatus}
              </span>
            )}
            <EnvBadge env={dep.environment} />
            <FrameworkBadge framework={dep.framework} />
          </div>
          <p className="mt-1 text-sm text-slate-300">{dep.commitMessage}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a href={dep.previewUrl} target="_blank" rel="noreferrer">
            <Button variant="secondary" size="sm" iconRight={<ExternalLink className="h-3.5 w-3.5" />}>
              Open Preview
            </Button>
          </a>
          {dep.status === 'building' || dep.status === 'queued' ? (
            <Button
              variant="danger"
              size="sm"
              icon={<StopCircle className="h-3.5 w-3.5" />}
              onClick={() => cancelDeployment(dep.id)}
            >
              Cancel Build
            </Button>
          ) : (
            <>
              <Button
                variant="outline"
                size="sm"
                icon={<RotateCcw className="h-3.5 w-3.5" />}
                onClick={() => rollbackDeployment(dep.id)}
              >
                Rollback
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() =>
                  triggerDeployment({
                    projectId: dep.projectId,
                    environment: dep.environment,
                    branch: dep.branch,
                  })
                }
              >
                Redeploy
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Metadata strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card padding="sm">
          <p className="text-[11px] text-slate-500">Project</p>
          <Link
            to={`/projects/${dep.projectId}`}
            className="mt-1 block truncate text-sm font-semibold text-white hover:text-indigo-300"
          >
            {dep.projectName}
          </Link>
        </Card>
        <Card padding="sm">
          <p className="text-[11px] text-slate-500">Commit & Branch</p>
          <div className="mt-1 flex items-center gap-2 font-mono text-xs text-slate-200">
            <GitCommitHorizontal className="h-3.5 w-3.5 text-indigo-400" />
            <span>{dep.commitHash}</span>
            <CopyButton value={dep.commitHash} />
            <span className="text-slate-600">·</span>
            <GitBranch className="h-3 w-3 text-slate-500" />
            <span>{dep.branch}</span>
          </div>
        </Card>
        <Card padding="sm">
          <p className="text-[11px] text-slate-500">Duration & Cache</p>
          <div className="mt-1 flex items-center gap-2 text-xs font-medium text-white tabular-nums">
            <Clock className="h-3.5 w-3.5 text-slate-400" />
            <span className="font-mono">{formatDuration(dep.durationSec)}</span>
            {dep.buildCacheHit && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] text-emerald-300">
                <Zap className="h-2.5 w-2.5" />
                Cache HIT
              </span>
            )}
          </div>
        </Card>
        <Card padding="sm">
          <p className="text-[11px] text-slate-500">Region & Trigger</p>
          <div className="mt-1 flex items-center gap-2 text-xs text-slate-200">
            <Globe2 className="h-3.5 w-3.5 text-slate-400" />
            <span className="font-mono">{dep.region}</span>
            <span className="text-slate-600">·</span>
            <span>{dep.trigger}</span>
          </div>
        </Card>
      </div>

      {(dep.dockerImage || dep.container) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {dep.dockerImage && (
            <Card padding="sm">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                  <Box className="h-3.5 w-3.5 text-indigo-400" />
                  Docker Image
                </span>
                <span className="font-mono text-[11px] text-slate-400">
                  {dep.dockerImage.buildStatus}
                </span>
              </div>
              <p className="mt-1.5 truncate font-mono text-xs text-indigo-300">
                {dep.dockerImage.imageName}:{dep.dockerImage.imageTag}
              </p>
            </Card>
          )}
          {dep.container && (
            <Card padding="sm">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                  <Activity className="h-3.5 w-3.5 text-emerald-400" />
                  Container {dep.container.containerId}
                </span>
                <span className="font-mono text-[11px] text-emerald-300">
                  {dep.container.status} · {dep.container.healthStatus}
                </span>
              </div>
              <p className="mt-1.5 font-mono text-xs text-slate-400">
                Internal :{dep.container.internalPort} · {dep.container.memoryUsageMb}/
                {dep.container.memoryLimitMb} MB
              </p>
            </Card>
          )}
        </div>
      )}

      {dep.errorSummary && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200">
          <p className="flex items-center gap-2 font-semibold text-rose-300">
            <XCircle className="h-4 w-4" />
            Pipeline Error Diagnostic {dep.failingStage ? `(${dep.failingStage})` : ''}
          </p>
          <p className="mt-1.5 font-mono text-[12px] leading-relaxed">{dep.errorSummary}</p>
        </div>
      )}

      {/* Visual Horizontal Stage Timeline */}
      <Card padding="md">
        <h3 className="mb-4 text-sm font-semibold text-white">Pipeline Stages</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          {dep.stages.map((s) => (
            <div
              key={s.stage}
              className={`rounded-xl border p-3 ${
                s.status === 'completed'
                  ? 'border-emerald-500/25 bg-emerald-500/[0.06]'
                  : s.status === 'failed'
                    ? 'border-rose-500/30 bg-rose-500/[0.08]'
                    : s.status === 'running'
                      ? 'border-indigo-500/35 bg-indigo-500/[0.08]'
                      : 'border-slate-800 bg-[#090f1d]'
              }`}
            >
              <div className="flex items-center justify-between">
                {s.status === 'completed' ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : s.status === 'failed' ? (
                  <XCircle className="h-4 w-4 text-rose-400" />
                ) : s.status === 'running' ? (
                  <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-indigo-400 border-t-transparent" />
                ) : (
                  <span className="h-3.5 w-3.5 rounded-full border border-slate-600" />
                )}
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {s.status === 'pending' ? '—' : formatDuration(s.durationSec)}
                </span>
              </div>
              <p className="mt-2.5 text-xs font-semibold text-white">{s.stage}</p>
              <p className="mt-0.5 text-[10px] capitalize text-slate-400">{s.status}</p>
            </div>
          ))}
        </div>
      </Card>

      {/* Embedded Terminal Logs */}
      <Card padding="none" className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 bg-[#090f1d] px-5 py-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Terminal className="h-4 w-4 text-indigo-400" />
            <span>Build Output ({depLogs.length} lines)</span>
          </div>
          <Link to={`/logs?deployment=${dep.id}`}>
            <Button variant="ghost" size="xs">
              Open Full Log Viewer
            </Button>
          </Link>
        </div>

        <div className="max-h-[420px] overflow-y-auto bg-[#050912] p-4 font-mono text-xs leading-relaxed">
          {depLogs.length === 0 ? (
            <p className="py-8 text-center text-slate-500">
              No log lines captured yet for {dep.id}.
            </p>
          ) : (
            depLogs.map((line) => (
              <div key={line.id} className="flex gap-3 py-0.5 hover:bg-white/[0.03] rounded px-1">
                <span className="shrink-0 text-slate-600 tabular-nums">{line.timestamp}</span>
                <span className="w-22 shrink-0 text-[11px] text-slate-500">[{line.stage}]</span>
                <span
                  className={
                    line.level === 'error'
                      ? 'text-rose-400'
                      : line.level === 'warn'
                        ? 'text-amber-300'
                        : line.level === 'success'
                          ? 'text-emerald-400'
                          : line.level === 'cmd'
                            ? 'text-indigo-300'
                            : 'text-slate-300'
                  }
                >
                  {line.message}
                </span>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
