import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Box,
  Clock,
  ExternalLink,
  GitBranch,
  Globe2,
  KeyRound,
  Layers,
  Play,
  Rocket,
  RotateCw,
  Square,
  Terminal,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { EnvBadge, FrameworkBadge, StatusBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { CopyButton } from '../components/ui/CopyButton';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { Toggle } from '../components/ui/Toggle';
import { formatDuration } from '../utils/format';

export function ProjectDetailPage() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const {
    projects,
    deployments,
    envVars,
    containers,
    triggerDeployment,
    toggleProjectAutoDeploy,
    deleteProject,
    startContainer,
    stopContainer,
    restartContainer,
    removeContainer,
    fetchContainerLogs,
  } = useApp();

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [containerLogsOpen, setContainerLogsOpen] = useState(false);
  const [containerLogLines, setContainerLogLines] = useState<string[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  const project = projects.find((p) => p.id === projectId);

  if (!project) {
    return (
      <EmptyState
        icon={<GitBranch className="h-6 w-6" />}
        title="Project not found"
        description="This project may have been deleted or moved."
        action={
          <Link to="/projects">
            <Button variant="primary" size="sm">
              Back to Projects
            </Button>
          </Link>
        }
      />
    );
  }

  const projectDeps = deployments.filter((d) => d.projectId === project.id);
  const projectEnvCount = envVars.filter(
    (e) => e.projectId === project.id || e.projectId === 'all'
  ).length;
  const projectContainers = containers.filter((c) => c.deployment?.projectId === project.id);
  const activeContainer = projectContainers[0] || projectDeps.find((d) => d.container)?.container || null;
  const projectImages = project.dockerImages ?? [];

  const handleContainerOp = async (op: 'start' | 'stop' | 'restart' | 'remove', containerId: string) => {
    setBusyAction(op);
    try {
      if (op === 'start') await startContainer(containerId);
      else if (op === 'stop') await stopContainer(containerId);
      else if (op === 'restart') await restartContainer(containerId);
      else await removeContainer(containerId);
    } catch (err) {
      toast.error(`Container ${op} failed`, err instanceof Error ? err.message : 'Unexpected error');
    } finally {
      setBusyAction(null);
    }
  };

  const openContainerLogs = async (containerId: string) => {
    setContainerLogsOpen(true);
    setLoadingLogs(true);
    try {
      const lines = await fetchContainerLogs(containerId);
      setContainerLogLines(lines);
    } catch (err) {
      setContainerLogLines([
        err instanceof Error ? err.message : 'Unable to fetch runtime container logs.',
      ]);
    } finally {
      setLoadingLogs(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
        <div>
          <Link
            to="/projects"
            className="mb-2 inline-flex items-center gap-1.5 text-xs text-slate-400 transition hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Projects
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-bold tracking-tight text-white">{project.name}</h2>
            <StatusBadge status={project.status} />
            <FrameworkBadge framework={project.framework} />
          </div>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">{project.description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a href={project.url} target="_blank" rel="noreferrer">
            <Button variant="secondary" size="sm" iconRight={<ExternalLink className="h-3.5 w-3.5" />}>
              Visit Live
            </Button>
          </a>
          <Button
            variant="primary"
            size="sm"
            icon={<Rocket className="h-3.5 w-3.5" />}
            onClick={() => triggerDeployment({ projectId: project.id })}
          >
            Deploy Now
          </Button>
        </div>
      </div>

      {/* Overview Stats */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card padding="sm">
          <p className="text-[11px] text-slate-500">Total Deployments</p>
          <p className="mt-1 text-xl font-bold text-white tabular-nums">{project.totalDeployments}</p>
        </Card>
        <Card padding="sm">
          <p className="text-[11px] text-slate-500">Container Health</p>
          <p className="mt-1 text-xl font-bold text-emerald-400 tabular-nums">
            {activeContainer ? activeContainer.healthStatus : 'None'}
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-[11px] text-slate-500">Success Rate</p>
          <p className="mt-1 text-xl font-bold text-indigo-300 tabular-nums">
            {project.successRate}%
          </p>
        </Card>
        <Card padding="sm">
          <p className="text-[11px] text-slate-500">Avg Build Time</p>
          <p className="mt-1 text-xl font-bold text-white tabular-nums">
            {formatDuration(project.avgBuildDurationSec)}
          </p>
        </Card>
      </div>

      {/* Container Runtime & Docker Images Row */}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card padding="md" className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Box className="h-4 w-4 text-indigo-400" />
              <h3 className="text-sm font-semibold text-white">Running Container</h3>
            </div>
            {activeContainer && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                  activeContainer.status === 'Running'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : 'border-slate-700 bg-slate-800/60 text-slate-300'
                }`}
              >
                <Activity className="h-3 w-3" />
                {activeContainer.status} · {activeContainer.healthStatus}
              </span>
            )}
          </div>

          {!activeContainer ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-[#080e1d] px-4 py-7 text-center text-xs text-slate-500">
              No active container yet. Click <span className="text-slate-300">Deploy Now</span> to build
              and start a Docker container.
            </div>
          ) : (
            <div className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-800 bg-[#080e1d] p-3">
                  <p className="text-[10px] text-slate-500">Container ID</p>
                  <p className="mt-1 font-mono text-slate-200">{activeContainer.containerId}</p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#080e1d] p-3">
                  <p className="text-[10px] text-slate-500">Image</p>
                  <p className="mt-1 truncate font-mono text-indigo-300">{activeContainer.imageName}</p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#080e1d] p-3">
                  <p className="text-[10px] text-slate-500">CPU / Memory</p>
                  <p className="mt-1 font-mono text-slate-200 tabular-nums">
                    {activeContainer.cpuPercent}% · {activeContainer.memoryUsageMb} /{' '}
                    {activeContainer.memoryLimitMb} MB
                  </p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#080e1d] p-3">
                  <p className="text-[10px] text-slate-500">Internal Port</p>
                  <p className="mt-1 font-mono text-slate-200 tabular-nums">
                    :{activeContainer.internalPort} (proxied)
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {activeContainer.status !== 'Running' ? (
                  <Button
                    variant="primary"
                    size="xs"
                    loading={busyAction === 'start'}
                    icon={<Play className="h-3 w-3" />}
                    onClick={() => void handleContainerOp('start', activeContainer.id)}
                  >
                    Start
                  </Button>
                ) : (
                  <Button
                    variant="secondary"
                    size="xs"
                    loading={busyAction === 'stop'}
                    icon={<Square className="h-3 w-3" />}
                    onClick={() => void handleContainerOp('stop', activeContainer.id)}
                  >
                    Stop
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="xs"
                  loading={busyAction === 'restart'}
                  icon={<RotateCw className="h-3 w-3" />}
                  onClick={() => void handleContainerOp('restart', activeContainer.id)}
                >
                  Restart
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  icon={<Terminal className="h-3 w-3" />}
                  onClick={() => void openContainerLogs(activeContainer.id)}
                >
                  Container Logs
                </Button>
                <Button
                  variant="danger"
                  size="xs"
                  loading={busyAction === 'remove'}
                  icon={<Trash2 className="h-3 w-3" />}
                  onClick={() => void handleContainerOp('remove', activeContainer.id)}
                >
                  Remove
                </Button>
              </div>
            </div>
          )}
        </Card>

        <Card padding="md" className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-violet-400" />
              <h3 className="text-sm font-semibold text-white">Docker Images</h3>
            </div>
            <span className="font-mono text-[11px] text-slate-500">{projectImages.length} builds</span>
          </div>

          {projectImages.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-[#080e1d] px-4 py-7 text-center text-xs text-slate-500">
              No Docker images built yet for this project.
            </div>
          ) : (
            <div className="max-h-[210px] space-y-2 overflow-y-auto pr-1">
              {projectImages.map((img) => (
                <div
                  key={img.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-[#080e1d] px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono font-medium text-white">
                      {img.imageName}:{img.imageTag}
                    </p>
                    <p className="mt-0.5 text-[10px] text-slate-500">
                      {img.sizeBytes > 0 ? `${(img.sizeBytes / (1024 * 1024)).toFixed(1)} MB` : '—'} ·{' '}
                      {new Date(img.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                      img.buildStatus === 'Ready'
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                        : img.buildStatus === 'Failed'
                          ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                          : 'border-indigo-500/30 bg-indigo-500/10 text-indigo-300'
                    }`}
                  >
                    {img.buildStatus}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Config & Deployments Split */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card padding="md" className="space-y-4">
          <h3 className="text-sm font-semibold text-white">Service Configuration</h3>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
              <span className="text-slate-500">Repository</span>
              <span className="inline-flex items-center gap-1 font-mono text-slate-200">
                {project.repo}
                <CopyButton value={project.repo} />
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
              <span className="text-slate-500">Branch</span>
              <span className="font-mono text-slate-200">{project.branch}</span>
            </div>
            <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
              <span className="text-slate-500">Region</span>
              <span className="inline-flex items-center gap-1 font-mono text-slate-200">
                <Globe2 className="h-3 w-3 text-slate-400" />
                {project.region}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
              <span className="text-slate-500">Build Command</span>
              <span className="font-mono text-indigo-300">{project.buildCommand}</span>
            </div>
            <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
              <span className="text-slate-500">Health Check</span>
              <span className="font-mono text-slate-200">{project.healthCheckPath || '/'}</span>
            </div>
            <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
              <span className="text-slate-500">Output Dir</span>
              <span className="font-mono text-slate-200">{project.outputDir}</span>
            </div>
            <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
              <span className="text-slate-500">Runtime</span>
              <span className="font-mono text-slate-200">{project.nodeVersion}</span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              <div>
                <p className="font-medium text-white">Auto-Deploy on Push</p>
                <p className="text-[11px] text-slate-500">Trigger CI/CD on {project.branch}</p>
              </div>
              <Toggle
                checked={project.autoDeploy}
                onChange={() => toggleProjectAutoDeploy(project.id)}
                label="Auto-deploy on push"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2">
            <Link to={`/env?project=${project.id}`}>
              <Button variant="secondary" size="sm" icon={<KeyRound className="h-3.5 w-3.5" />} className="w-full">
                Env ({projectEnvCount})
              </Button>
            </Link>
            <Button
              variant="danger"
              size="sm"
              icon={<Trash2 className="h-3.5 w-3.5" />}
              onClick={() => setConfirmDelete(true)}
              className="w-full"
            >
              Delete
            </Button>
          </div>
        </Card>

        <Card padding="none" className="overflow-hidden lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4">
            <div>
              <h3 className="text-sm font-semibold text-white">Deployment History</h3>
              <p className="text-xs text-slate-400">
                {projectDeps.length} deployments recorded for {project.name}
              </p>
            </div>
            <Button
              variant="ghost"
              size="xs"
              icon={<Terminal className="h-3.5 w-3.5" />}
              onClick={() =>
                navigate(projectDeps[0] ? `/logs?deployment=${projectDeps[0].id}` : '/logs')
              }
            >
              Latest Logs
            </Button>
          </div>

          {projectDeps.length === 0 ? (
            <div className="p-10 text-center text-xs text-slate-400">
              No deployments yet. Click "Deploy Now" to start your first pipeline.
            </div>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {projectDeps.map((dep) => (
                <Link
                  key={dep.id}
                  to={`/deployments/${dep.id}`}
                  className="flex flex-col gap-3 px-5 py-4 transition hover:bg-slate-800/35 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-indigo-300">
                        {dep.id}
                      </span>
                      <EnvBadge env={dep.environment} />
                      <StatusBadge status={dep.status} />
                      {dep.container && (
                        <span className="rounded-md border border-slate-800 bg-[#080e1d] px-2 py-0.5 font-mono text-[10px] text-slate-400">
                          {dep.container.status}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 truncate text-xs text-slate-200">{dep.commitMessage}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                      {dep.commitHash} · {dep.branch} · {dep.author} · {dep.createdAt}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <Clock className="h-3.5 w-3.5 text-slate-500" />
                      {formatDuration(dep.durationSec)}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Container Runtime Logs Modal */}
      <Modal
        open={containerLogsOpen}
        onClose={() => setContainerLogsOpen(false)}
        title={`Container Logs · ${activeContainer?.containerId || ''}`}
        description="Stdout & stderr tail from the running Docker container"
        size="xl"
      >
        <div className="max-h-[420px] overflow-y-auto rounded-xl border border-slate-800 bg-[#050912] p-4 font-mono text-xs leading-relaxed text-slate-300">
          {loadingLogs ? (
            <p className="py-8 text-center text-slate-500">Fetching container logs...</p>
          ) : containerLogLines.length === 0 ? (
            <p className="py-8 text-center text-slate-500">No container output captured yet.</p>
          ) : (
            containerLogLines.map((line, i) => (
              <div key={i} className="py-0.5 whitespace-pre-wrap break-words">
                {line}
              </div>
            ))
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => {
          deleteProject(project.id);
          navigate('/projects');
        }}
        title={`Delete ${project.name}?`}
        description="All deployment history and project-specific environment variables will be removed from this workspace."
        confirmLabel="Delete Project"
      />
    </div>
  );
}
