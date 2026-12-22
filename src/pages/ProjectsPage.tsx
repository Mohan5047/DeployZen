import { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ExternalLink,
  FolderKanban,
  GitBranch,
  Globe2,
  LayoutGrid,
  List,
  Plus,
  Rocket,
  Search,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { Framework, ProjectStatus } from '../types';
import { FrameworkBadge, StatusBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { CardGridSkeleton } from '../components/ui/Skeleton';
import { formatDuration } from '../utils/format';

interface ShellContext {
  openCreateProject: () => void;
}

const STATUS_OPTIONS: Array<{ value: ProjectStatus | 'all'; label: string }> = [
  { value: 'all', label: 'All Statuses' },
  { value: 'healthy', label: 'Healthy' },
  { value: 'building', label: 'Building' },
  { value: 'degraded', label: 'Degraded' },
  { value: 'paused', label: 'Paused' },
];

const FRAMEWORK_OPTIONS: Array<Framework | 'all'> = [
  'all',
  'Next.js',
  'React',
  'Vite',
  'Node.js',
  'FastAPI',
  'Go',
  'Docker',
  'Astro',
];

export function ProjectsPage() {
  const { projects, triggerDeployment, deleteProject } = useApp();
  const { openCreateProject } = useOutletContext<ShellContext>();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ProjectStatus | 'all'>('all');
  const [frameworkFilter, setFrameworkFilter] = useState<Framework | 'all'>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setLoading(false), 260);
    return () => window.clearTimeout(t);
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      const matchesQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.repo.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.framework.toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
      const matchesFramework = frameworkFilter === 'all' || p.framework === frameworkFilter;
      return matchesQuery && matchesStatus && matchesFramework;
    });
  }, [projects, search, statusFilter, frameworkFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">Projects</h2>
          <p className="mt-1 text-sm text-slate-400">
            {projects.length} connected services across 5 global cloud regions.
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          icon={<Plus className="h-3.5 w-3.5" />}
          onClick={openCreateProject}
        >
          Create Project
        </Button>
      </div>

      {/* Filters Toolbar */}
      <div className="dz-surface flex flex-col gap-3 rounded-2xl p-3.5 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects by name, repository, or framework..."
            className="w-full rounded-xl border border-slate-800 bg-[#080e1d] py-2 pl-10 pr-4 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as ProjectStatus | 'all')}
            className="rounded-xl border border-slate-800 bg-[#080e1d] px-3 py-2 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            value={frameworkFilter}
            onChange={(e) => setFrameworkFilter(e.target.value as Framework | 'all')}
            className="rounded-xl border border-slate-800 bg-[#080e1d] px-3 py-2 text-xs text-slate-200 focus:border-indigo-500 focus:outline-none"
          >
            {FRAMEWORK_OPTIONS.map((fw) => (
              <option key={fw} value={fw}>
                {fw === 'all' ? 'All Frameworks' : fw}
              </option>
            ))}
          </select>

          <div className="flex items-center rounded-xl border border-slate-800 bg-[#080e1d] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`cursor-pointer rounded-lg p-1.5 transition ${
                viewMode === 'grid' ? 'bg-indigo-500/20 text-indigo-300' : 'text-slate-500 hover:text-white'
              }`}
              aria-label="Grid view"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`cursor-pointer rounded-lg p-1.5 transition ${
                viewMode === 'list' ? 'bg-indigo-500/20 text-indigo-300' : 'text-slate-500 hover:text-white'
              }`}
              aria-label="List view"
            >
              <List className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <CardGridSkeleton count={6} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="h-6 w-6" />}
          title="No matching projects"
          description="Try clearing your search or filters, or import a new repository to deploy."
          action={
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('all');
                  setFrameworkFilter('all');
                }}
              >
                Reset Filters
              </Button>
              <Button variant="primary" size="sm" onClick={openCreateProject}>
                Create Project
              </Button>
            </div>
          }
        />
      ) : viewMode === 'grid' ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((project, idx) => (
            <motion.div
              key={project.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: idx * 0.03 }}
              className="dz-surface group flex flex-col rounded-2xl p-5 transition-all duration-200 hover:border-indigo-500/40 hover:bg-[#111c33]"
            >
              {/* Card Top */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link
                    to={`/projects/${project.id}`}
                    className="block truncate text-base font-semibold text-white transition group-hover:text-indigo-200"
                  >
                    {project.name}
                  </Link>
                  <p className="mt-0.5 flex items-center gap-1.5 truncate font-mono text-[11px] text-slate-500">
                    <GitBranch className="h-3 w-3 shrink-0" />
                    <span className="truncate">{project.repo}</span>
                  </p>
                </div>
                <StatusBadge status={project.status} />
              </div>

              <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-slate-400">
                {project.description}
              </p>

              {/* Badges Row */}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <FrameworkBadge framework={project.framework} />
                <span className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-[#080e1d] px-2 py-0.5 font-mono text-[10px] text-slate-400">
                  <Globe2 className="h-3 w-3" />
                  {project.region}
                </span>
                <span className="rounded-md border border-slate-800 bg-[#080e1d] px-2 py-0.5 font-mono text-[10px] text-slate-400">
                  {project.branch}
                </span>
              </div>

              {/* Latest commit / stats */}
              <div className="mt-4 rounded-xl border border-slate-800/80 bg-[#091020] p-3 text-[11px]">
                <p className="truncate text-slate-300">{project.lastCommitMessage}</p>
                <div className="mt-1.5 flex items-center justify-between text-slate-500">
                  <span className="font-mono">{project.lastCommitHash} · {project.lastDeployedAt}</span>
                  <span className="font-mono text-emerald-400 tabular-nums">
                    {project.successRate}% ok
                  </span>
                </div>
              </div>

              {/* Footer Actions */}
              <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                <div className="flex items-center gap-1">
                  <Button
                    variant="secondary"
                    size="xs"
                    icon={<Rocket className="h-3 w-3" />}
                    onClick={() => triggerDeployment({ projectId: project.id })}
                  >
                    Deploy
                  </Button>
                  <Link to={`/projects/${project.id}`}>
                    <Button variant="ghost" size="xs">
                      Details
                    </Button>
                  </Link>
                </div>
                <div className="flex items-center gap-1">
                  <a
                    href={project.url}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-800 hover:text-slate-100"
                    title="Open preview URL"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget({ id: project.id, name: project.name })}
                    className="cursor-pointer rounded-lg p-1.5 text-slate-500 transition hover:bg-rose-500/15 hover:text-rose-400"
                    title="Delete project"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      ) : (
        <div className="dz-surface overflow-hidden rounded-2xl">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-xs">
              <thead className="border-b border-slate-800 bg-[#0a1020] text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Project</th>
                  <th className="px-4 py-3 font-medium">Framework</th>
                  <th className="px-4 py-3 font-medium">Region</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Success Rate</th>
                  <th className="px-4 py-3 font-medium">Avg Build</th>
                  <th className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filtered.map((p) => (
                  <tr key={p.id} className="transition hover:bg-slate-800/35">
                    <td className="px-5 py-3.5">
                      <Link to={`/projects/${p.id}`} className="font-semibold text-white hover:text-indigo-300">
                        {p.name}
                      </Link>
                      <p className="mt-0.5 font-mono text-[10px] text-slate-500">{p.repo}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <FrameworkBadge framework={p.framework} />
                    </td>
                    <td className="px-4 py-3.5 font-mono text-slate-400">{p.region}</td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={p.status} />
                    </td>
                    <td className="px-4 py-3.5 font-mono text-emerald-400 tabular-nums">
                      {p.successRate}%
                    </td>
                    <td className="px-4 py-3.5 font-mono text-slate-300 tabular-nums">
                      {formatDuration(p.avgBuildDurationSec)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => triggerDeployment({ projectId: p.id })}
                        >
                          Deploy
                        </Button>
                        <Link to={`/projects/${p.id}`}>
                          <Button variant="ghost" size="xs">
                            View
                          </Button>
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteProject(deleteTarget.id);
        }}
        title={`Delete ${deleteTarget?.name}?`}
        description="This will remove the project, its deployment history, and scoped environment variables from your local workspace."
        confirmLabel="Delete Project"
      />
    </div>
  );
}
