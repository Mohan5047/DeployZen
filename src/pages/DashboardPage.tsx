import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Cloud,
  FolderKanban,
  GitCommitHorizontal,
  KeyRound,
  Plus,
  RotateCcw,
  Server,
  ShieldCheck,
  Terminal,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { awsApi, type ApiAwsOverview } from '../services/api';
import { REGIONS } from '../data/mockData';
import { EnvBadge, FrameworkBadge, StatusBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { StatCard } from '../components/ui/StatCard';
import { formatDuration } from '../utils/format';

interface ShellContext {
  openCreateProject: () => void;
}

export function DashboardPage() {
  const {
    projects,
    deployments,
    activity,
    dashboardStats,
    dockerStatus,
    containers,
    isSyncing,
    apiError,
    refreshData,
    triggerDeployment,
  } = useApp();
  const { openCreateProject } = useOutletContext<ShellContext>();
  const navigate = useNavigate();
  const [range, setRange] = useState<'7d' | '14d'>('14d');
  const [awsOverview, setAwsOverview] = useState<ApiAwsOverview | null>(null);

  useEffect(() => {
    awsApi.status().then(setAwsOverview).catch(() => {});
  }, []);

  const stats = useMemo(() => {
    if (dashboardStats) {
      return {
        totalProjects: dashboardStats.totalProjects,
        successCount: dashboardStats.successfulDeployments,
        failedCount: dashboardStats.failedDeployments,
        successRate: dashboardStats.successRate.toFixed(1),
        avgDuration: dashboardStats.avgBuildDuration,
        buildingCount: dashboardStats.activeDeployments,
      };
    }
    const totalProjects = projects.length;
    const successCount = deployments.filter((d) => d.status === 'ready').length;
    const failedCount = deployments.filter((d) => d.status === 'failed').length;
    const finished = successCount + failedCount;
    const successRate = finished > 0 ? ((successCount / finished) * 100).toFixed(1) : '100.0';
    const avgDuration =
      deployments.filter((d) => d.durationSec > 0).reduce((acc, d) => acc + d.durationSec, 0) /
      Math.max(1, deployments.filter((d) => d.durationSec > 0).length);

    return {
      totalProjects,
      successCount,
      failedCount,
      successRate,
      avgDuration: Math.round(avgDuration),
      buildingCount: deployments.filter((d) => d.status === 'building' || d.status === 'queued').length,
    };
  }, [dashboardStats, projects, deployments]);

  const trend14 = dashboardStats?.trend ?? [];
  const chartData = range === '7d' ? trend14.slice(-7) : trend14;
  const barChartData = trend14.slice(-7);
  const recentDeployments = deployments.slice(0, 6);

  return (
    <div className="space-y-6">
      {apiError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          <span>{apiError}</span>
          <Button variant="secondary" size="xs" onClick={() => void refreshData()}>
            Retry
          </Button>
        </div>
      )}
      {isSyncing && projects.length === 0 && (
        <div className="rounded-2xl border border-indigo-500/20 bg-indigo-500/10 px-4 py-2.5 text-xs text-indigo-200">
          Loading workspace telemetry from DeployZen API...
        </div>
      )}
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">Platform Overview</h2>
          <p className="mt-1 text-sm text-slate-400">
            Real-time health, deployment velocity, and pipeline activity across your cloud workspace.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            size="sm"
            icon={<Terminal className="h-3.5 w-3.5" />}
            onClick={() => navigate('/logs')}
          >
            Live Logs
          </Button>
          <Button
            variant="primary"
            size="sm"
            icon={<Plus className="h-3.5 w-3.5" />}
            onClick={openCreateProject}
          >
            New Project
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Total Projects"
          value={stats.totalProjects}
          delta="+2 this month"
          deltaPositive
          subtitle={`${projects.filter((p) => p.status === 'healthy').length} healthy`}
          icon={<FolderKanban className="h-5 w-5" />}
          accent="indigo"
          sparkline={[5, 5, 6, 6, 7, 7, 8]}
          delay={0}
        />
        <StatCard
          title="Successful Deployments"
          value={stats.successCount}
          delta="+18.4%"
          deltaPositive
          subtitle={stats.buildingCount > 0 ? `${stats.buildingCount} building now` : 'last 30d'}
          icon={<CheckCircle2 className="h-5 w-5" />}
          accent="emerald"
          sparkline={[18, 22, 26, 25, 31, 33, 38]}
          delay={0.05}
        />
        <StatCard
          title="Failed Deployments"
          value={stats.failedCount}
          delta="-24.0%"
          deltaPositive
          subtitle="vs previous window"
          icon={<XCircle className="h-5 w-5" />}
          accent="rose"
          sparkline={[4, 3, 2, 3, 2, 1, 2]}
          delay={0.1}
        />
        <StatCard
          title="Success Rate"
          value={`${stats.successRate}%`}
          delta="+1.2%"
          deltaPositive
          subtitle={`Avg ${stats.avgDuration}s build`}
          icon={<Activity className="h-5 w-5" />}
          accent="violet"
          sparkline={[92, 94, 93, 95, 96, 97, 98]}
          delay={0.15}
        />
      </div>

      {/* Charts Row */}
      <div className="grid gap-5 xl:grid-cols-3">
        {/* Deployment Velocity Area Chart */}
        <Card className="xl:col-span-2" padding="lg">
          <div className="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-sm font-semibold text-white">Deployment Activity</h3>
              <p className="text-xs text-slate-400">Successful vs failed builds per day</p>
            </div>
            <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-[#080e1d] p-1">
              {(['7d', '14d'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
                  className={`cursor-pointer rounded-lg px-3 py-1 text-xs font-medium transition ${
                    range === r ? 'bg-indigo-500/20 text-indigo-200' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {r === '7d' ? 'Last 7 days' : 'Last 14 days'}
                </button>
              ))}
            </div>
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="dzSuccessGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6366f1" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#6366f1" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="dzFailGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f43f5e" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#f43f5e" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.08)" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0e1628',
                    borderColor: 'rgba(148,163,184,0.2)',
                    borderRadius: 12,
                    fontSize: 12,
                    color: '#f1f5f9',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="successful"
                  name="Successful"
                  stroke="#818cf8"
                  strokeWidth={2}
                  fill="url(#dzSuccessGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="failed"
                  name="Failed"
                  stroke="#fb7185"
                  strokeWidth={2}
                  fill="url(#dzFailGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Avg Build Duration Bar Chart */}
        <Card padding="lg">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Build Duration Trend</h3>
              <p className="text-xs text-slate-400">Daily average seconds</p>
            </div>
            <Link
              to="/analytics"
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-400 hover:text-indigo-300"
            >
              Details
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="h-[260px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barChartData} margin={{ top: 8, right: 4, left: -22, bottom: 0 }}>
                <defs>
                  <linearGradient id="dzBarGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#8b5cf6" />
                    <stop offset="100%" stopColor="#4f46e5" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.08)" vertical={false} />
                <XAxis
                  dataKey="date"
                  tick={{ fill: '#64748b', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#64748b', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(99,102,241,0.08)' }}
                  contentStyle={{
                    backgroundColor: '#0e1628',
                    borderColor: 'rgba(148,163,184,0.2)',
                    borderRadius: 12,
                    fontSize: 12,
                    color: '#f1f5f9',
                  }}
                  formatter={(v: number) => [`${v}s`, 'Avg Duration']}
                />
                <Bar dataKey="avgSec" fill="url(#dzBarGrad)" radius={[6, 6, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Main Content Split: Recent Deployments + System Overview & Activity */}
      <div className="grid gap-5 xl:grid-cols-3">
        {/* Recent Deployments Table */}
        <Card padding="none" className="overflow-hidden xl:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4">
            <div>
              <h3 className="text-sm font-semibold text-white">Recent Deployments</h3>
              <p className="text-xs text-slate-400">Latest builds across all connected repositories</p>
            </div>
            <Link
              to="/deployments"
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-400 hover:text-indigo-300"
            >
              View all
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className="border-b border-slate-800/70 bg-[#0a1020] text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Project</th>
                  <th className="px-4 py-3 font-medium">Commit</th>
                  <th className="px-4 py-3 font-medium">Env</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Duration</th>
                  <th className="px-5 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {recentDeployments.map((dep) => (
                  <tr
                    key={dep.id}
                    onClick={() => navigate(`/deployments/${dep.id}`)}
                    className="cursor-pointer transition hover:bg-slate-800/35"
                  >
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2.5">
                        <div>
                          <p className="font-semibold text-white">{dep.projectName}</p>
                          <div className="mt-0.5 flex items-center gap-1.5">
                            <span className="font-mono text-[10px] text-indigo-300">{dep.id}</span>
                            <span className="text-slate-600">·</span>
                            <span className="text-[11px] text-slate-500">{dep.createdAt}</span>
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="max-w-[210px] px-4 py-3.5">
                      <p className="truncate text-slate-300">{dep.commitMessage}</p>
                      <p className="mt-0.5 inline-flex items-center gap-1 font-mono text-[10px] text-slate-500">
                        <GitCommitHorizontal className="h-3 w-3" />
                        {dep.commitHash} · {dep.branch}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <EnvBadge env={dep.environment} />
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={dep.status} />
                    </td>
                    <td className="px-4 py-3.5 font-mono text-slate-300 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3 text-slate-500" />
                        {formatDuration(dep.durationSec)}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                      <Button
                        variant="ghost"
                        size="xs"
                        icon={<RotateCcw className="h-3 w-3" />}
                        onClick={() =>
                          triggerDeployment({
                            projectId: dep.projectId,
                            environment: dep.environment,
                            branch: dep.branch,
                            trigger: 'Manual',
                          })
                        }
                      >
                        Redeploy
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        {/* System Overview & Activity */}
        <div className="space-y-5">
          <Card padding="md">
            <div className="mb-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Server className="h-4 w-4 text-indigo-400" />
                <h3 className="text-sm font-semibold text-white">System Overview</h3>
              </div>
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                  dockerStatus?.daemonRunning ? 'text-emerald-400' : 'text-amber-300'
                }`}
                title={dockerStatus?.error || 'Docker Engine status'}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {dockerStatus
                  ? dockerStatus.daemonRunning
                    ? `Docker ${dockerStatus.serverVersion || 'Online'}`
                    : 'Docker Offline'
                  : 'Operational'}
              </span>
            </div>

            {dockerStatus && (
              <div className="mb-3 flex items-center justify-between rounded-xl border border-slate-800/80 bg-[#080e1d] px-3 py-2 text-[11px]">
                <span className="text-slate-400">
                  {dockerStatus.daemonRunning
                    ? `${containers.filter((c) => c.status === 'Running').length} active containers`
                    : dockerStatus.error || 'Docker daemon not running'}
                </span>
                <span className="font-mono text-indigo-300">
                  {dockerStatus.daemonRunning ? `${dockerStatus.imagesCount ?? 0} images` : 'standby'}
                </span>
              </div>
            )}

            <div className="space-y-3">
              {REGIONS.slice(0, 4).map((r) => (
                <div key={r.id}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-mono text-[11px] text-slate-300">{r.id}</span>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {r.latencyMs}ms · {r.load}% load
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full dz-gradient-bg transition-all duration-500"
                      style={{ width: `${r.load}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-800/80 pt-3.5">
              <Link
                to="/env"
                className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#0a1120] px-3 py-2 text-xs text-slate-300 transition hover:border-slate-700 hover:text-white"
              >
                <KeyRound className="h-3.5 w-3.5 text-violet-400" />
                Env Vars
              </Link>
              <Link
                to="/aws"
                className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#0a1120] px-3 py-2 text-xs text-slate-300 transition hover:border-slate-700 hover:text-white"
              >
                <Cloud className="h-3.5 w-3.5 text-indigo-400" />
                {awsOverview?.connected ? `AWS · ${awsOverview.region}` : 'AWS Cloud'}
              </Link>
            </div>
            {awsOverview && (
              <div className="mt-3 rounded-xl border border-slate-800/80 bg-[#080e1d] px-3 py-2 text-[11px] text-slate-400">
                AWS Cloud: {awsOverview.connected ? `Connected (${awsOverview.region})` : 'Not linked'} ·{' '}
                {awsOverview.counts.liveClusters} ECS cluster(s) · {awsOverview.counts.liveEcrRepos} ECR repo(s) ·{' '}
                {awsOverview.counts.cloudDeployments} cloud deploy(s)
              </div>
            )}
          </Card>

          <Card padding="md">
            <h3 className="mb-3.5 text-sm font-semibold text-white">Recent Activity</h3>
            <div className="space-y-3.5">
              {activity.slice(0, 5).map((item) => (
                <div key={item.id} className="flex items-start gap-3">
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      item.type === 'error'
                        ? 'bg-rose-400'
                        : item.type === 'env'
                          ? 'bg-violet-400'
                          : item.type === 'rollback'
                            ? 'bg-amber-400'
                            : item.type === 'system'
                              ? 'bg-cyan-400'
                              : 'bg-emerald-400'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-medium text-slate-100">{item.title}</p>
                      <span className="shrink-0 text-[10px] text-slate-500">{item.timestamp}</span>
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-[11px] text-slate-400">{item.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      {/* Active Projects Strip */}
      <Card padding="md">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Top Services</h3>
          <Link
            to="/projects"
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-400 hover:text-indigo-300"
          >
            Manage projects
            <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {projects.slice(0, 4).map((p) => (
            <Link
              key={p.id}
              to={`/projects/${p.id}`}
              className="group rounded-xl border border-slate-800/90 bg-[#0a1120] p-3.5 transition hover:border-indigo-500/40"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-xs font-semibold text-white group-hover:text-indigo-200">
                  {p.name}
                </p>
                <StatusBadge status={p.status} />
              </div>
              <div className="mt-2.5 flex items-center justify-between">
                <FrameworkBadge framework={p.framework} />
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {p.uptimePercent}% up
                </span>
              </div>
            </Link>
          ))}
        </div>
      </Card>
    </div>
  );
}
