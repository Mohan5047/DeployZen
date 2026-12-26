import { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, Clock, Globe2, TrendingUp, Zap } from 'lucide-react';
import { dashboardApi, type ApiDashboardStats } from '../services/api';
import { Card } from '../components/ui/Card';
import { StatCard } from '../components/ui/StatCard';

export function AnalyticsPage() {
  const [range, setRange] = useState<'7d' | '14d' | '30d'>('14d');
  const [stats, setStats] = useState<ApiDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const days = range === '7d' ? 7 : range === '30d' ? 30 : 14;
    let active = true;
    setLoading(true);
    dashboardApi
      .stats(days)
      .then((res) => {
        if (active) setStats(res);
      })
      .catch(() => {
        // leave previous stats intact on error
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [range]);

  const data = stats?.trend ?? [];
  const totalDeploys = data.reduce((acc, d) => acc + d.successful + d.failed, 0);
  const totalFailed = data.reduce((acc, d) => acc + d.failed, 0);
  const regionData = (stats?.regionDistribution ?? []).map((r) => ({
    region: r.region,
    traffic: r.share,
  }));
  const statusPie = [
    { category: 'Success', count: stats?.statusBreakdown.Success ?? 0, color: '#10b981' },
    { category: 'Building', count: stats?.statusBreakdown.Building ?? 0, color: '#6366f1' },
    { category: 'Deploying', count: stats?.statusBreakdown.Deploying ?? 0, color: '#8b5cf6' },
    { category: 'Queued', count: stats?.statusBreakdown.Queued ?? 0, color: '#f59e0b' },
    { category: 'Failed', count: stats?.statusBreakdown.Failed ?? 0, color: '#f43f5e' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">Analytics</h2>
          <p className="mt-1 text-sm text-slate-400">
            Deployment throughput, build duration percentiles, regional traffic, and failure root causes.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-[#0d1527] p-1">
          {(['7d', '14d', '30d'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                range === r
                  ? 'dz-gradient-bg text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {r.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title={`Total Builds (${range})`}
          value={loading && !stats ? '—' : totalDeploys}
          delta={`${stats?.successRate ?? 100}% ok`}
          deltaPositive
          subtitle={`${totalFailed} failed`}
          icon={<TrendingUp className="h-5 w-5" />}
          accent="indigo"
        />
        <StatCard
          title="Total Projects"
          value={stats?.totalProjects ?? 0}
          delta={`${stats?.activeDeployments ?? 0} active`}
          deltaPositive
          subtitle="across regions"
          icon={<Globe2 className="h-5 w-5" />}
          accent="cyan"
        />
        <StatCard
          title="Avg Build Time"
          value={`${stats?.avgBuildDuration ?? 0}s`}
          delta={range}
          deltaPositive
          subtitle="completed builds"
          icon={<Clock className="h-5 w-5" />}
          accent="violet"
        />
        <StatCard
          title="Success Rate"
          value={`${stats?.successRate ?? 100}%`}
          delta={`${stats?.successfulDeployments ?? 0} live`}
          deltaPositive
          subtitle="overall workspace"
          icon={<Zap className="h-5 w-5" />}
          accent="emerald"
        />
      </div>

      {/* Main Analytics Charts */}
      <div className="grid gap-5 xl:grid-cols-2">
        <Card padding="lg">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-white">Deployments Per Day</h3>
            <p className="text-xs text-slate-400">Successful vs failed builds from PostgreSQL</p>
          </div>
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="dzReqGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6366f1" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#6366f1" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.08)" vertical={false} />
                <XAxis dataKey="date" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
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
                  fill="url(#dzReqGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="failed"
                  name="Failed"
                  stroke="#fb7185"
                  strokeWidth={2}
                  fill="transparent"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card padding="lg">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-white">Average Build Duration (s)</h3>
            <p className="text-xs text-slate-400">Daily mean end-to-end pipeline times</p>
          </div>
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.08)" vertical={false} />
                <XAxis dataKey="date" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0e1628',
                    borderColor: 'rgba(148,163,184,0.2)',
                    borderRadius: 12,
                    fontSize: 12,
                    color: '#f1f5f9',
                  }}
                  formatter={(v: number) => [`${v}s`, 'Avg Build']}
                />
                <Line type="monotone" dataKey="avgSec" name="Avg Duration" stroke="#34d399" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Regions & Failure Breakdown */}
      <div className="grid gap-5 xl:grid-cols-3">
        <Card padding="lg" className="xl:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Traffic Distribution by Region</h3>
              <p className="text-xs text-slate-400">Share of requests and average edge latency</p>
            </div>
            <Activity className="h-4 w-4 text-indigo-400" />
          </div>
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={regionData} layout="vertical" margin={{ top: 4, right: 20, left: 20, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.08)" horizontal={false} />
                <XAxis type="number" tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} unit="%" />
                <YAxis
                  type="category"
                  dataKey="region"
                  tick={{ fill: '#cbd5e1', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  axisLine={false}
                  tickLine={false}
                  width={108}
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
                  formatter={(v: number) => [`${v}%`, 'Traffic Share']}
                />
                <Bar dataKey="traffic" fill="#6366f1" radius={[0, 6, 6, 0]} barSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card padding="lg">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-white">Deployment Status Breakdown</h3>
            <p className="text-xs text-slate-400">Distribution across lifecycle statuses</p>
          </div>
          <div className="h-[190px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={statusPie.filter((s) => s.count > 0)}
                  dataKey="count"
                  nameKey="category"
                  innerRadius={52}
                  outerRadius={78}
                  paddingAngle={3}
                >
                  {statusPie
                    .filter((s) => s.count > 0)
                    .map((entry) => (
                      <Cell key={entry.category} fill={entry.color} stroke="transparent" />
                    ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0e1628',
                    borderColor: 'rgba(148,163,184,0.2)',
                    borderRadius: 12,
                    fontSize: 12,
                    color: '#f1f5f9',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 space-y-1.5">
            {statusPie.map((item) => (
              <div key={item.category} className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-2 text-slate-300">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item.color }} />
                  {item.category}
                </span>
                <span className="font-mono text-slate-400 tabular-nums">{item.count}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
