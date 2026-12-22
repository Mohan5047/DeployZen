import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Clock,
  ExternalLink,
  GitBranch,
  Globe2,
  KeyRound,
  Rocket,
  Terminal,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { EnvBadge, FrameworkBadge, StatusBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { CopyButton } from '../components/ui/CopyButton';
import { EmptyState } from '../components/ui/EmptyState';
import { Toggle } from '../components/ui/Toggle';
import { formatDuration } from '../utils/format';

export function ProjectDetailPage() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const { projects, deployments, envVars, triggerDeployment, toggleProjectAutoDeploy, deleteProject } =
    useApp();
  const [confirmDelete, setConfirmDelete] = useState(false);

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
          <p className="text-[11px] text-slate-500">Monthly Requests</p>
          <p className="mt-1 text-xl font-bold text-white tabular-nums">{project.monthlyRequests}</p>
        </Card>
        <Card padding="sm">
          <p className="text-[11px] text-slate-500">Uptime (30d)</p>
          <p className="mt-1 text-xl font-bold text-emerald-400 tabular-nums">
            {project.uptimePercent}%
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
