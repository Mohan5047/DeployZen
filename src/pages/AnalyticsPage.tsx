import { useState } from 'react';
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
import {
  BUILD_DURATION_PERCENTILES,
  DEPLOYMENT_TREND_14D,
  DEPLOYMENT_TREND_30D,
  DEPLOYMENT_TREND_7D,
  FAILURE_BREAKDOWN_DATA,
  REGION_TRAFFIC_DATA,
} from '../data/mockData';
import { Card } from '../components/ui/Card';
import { StatCard } from '../components/ui/StatCard';

export function AnalyticsPage() {
  const [range, setRange] = useState<'7d' | '14d' | '30d'>('14d');

  const data =
    range === '7d'
      ? DEPLOYMENT_TREND_7D
      : range === '30d'
        ? DEPLOYMENT_TREND_30D
        : DEPLOYMENT_TREND_14D;

  const totalDeploys = data.reduce((acc, d) => acc + d.successful + d.failed, 0);
  const totalFailed = data.reduce((acc, d) => acc + d.failed, 0);
  const avgRequests = (
    data.reduce((acc, d) => acc + d.requests, 0) / Math.max(1, data.length)
  ).toFixed(1);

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
          value={totalDeploys}
          delta="+14.2%"
          deltaPositive
          subtitle={`${totalFailed} failed`}
          icon={<TrendingUp className="h-5 w-5" />}
          accent="indigo"
        />
        <StatCard
          title="Daily Edge Requests"
          value={`${avgRequests}M`}
          delta="+22.6%"
          deltaPositive
          subtitle="avg per day"
          icon={<Globe2 className="h-5 w-5" />}
          accent="cyan"
        />
        <StatCard
          title="P50 Build Time"
          value="33s"
          delta="-5.7%"
          deltaPositive
          subtitle="P99 at 91s"
          icon={<Clock className="h-5 w-5" />}
          accent="violet"
        />
        <StatCard
          title="Build Cache Hit Rate"
          value="94.6%"
          delta="+3.1%"
          deltaPositive
          subtitle="saves ~19s / build"
          icon={<Zap className="h-5 w-5" />}
          accent="emerald"
        />
      </div>

      {/* Main Analytics Charts */}
      <div className="grid gap-5 xl:grid-cols-2">
        <Card padding="lg">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-white">Edge Request Volume (Millions)</h3>
            <p className="text-xs text-slate-400">Aggregated HTTPS traffic across all POPs</p>
          </div>
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <defs>
                  <linearGradient id="dzReqGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#06b6d4" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#06b6d4" stopOpacity={0.02} />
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
                  formatter={(v: number) => [`${v}M`, 'Requests']}
                />
                <Area
                  type="monotone"
                  dataKey="requests"
                  stroke="#22d3ee"
                  strokeWidth={2}
                  fill="url(#dzReqGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card padding="lg">
          <div className="mb-4">
            <h3 className="text-sm font-semibold text-white">Build Duration Percentiles (s)</h3>
            <p className="text-xs text-slate-400">P50, P90, and P99 end-to-end pipeline times</p>
          </div>
          <div className="h-[270px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={BUILD_DURATION_PERCENTILES} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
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
                <Line type="monotone" dataKey="p50" name="P50" stroke="#34d399" strokeWidth={2} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="p90" name="P90" stroke="#818cf8" strokeWidth={2} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="p99" name="P99" stroke="#f43f5e" strokeWidth={2} dot={{ r: 3 }} />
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
              <BarChart data={REGION_TRAFFIC_DATA} layout="vertical" margin={{ top: 4, right: 20, left: 20, bottom: 4 }}>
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
            <h3 className="text-sm font-semibold text-white">Failure Root Causes</h3>
            <p className="text-xs text-slate-400">Categorized build errors (last 90d)</p>
          </div>
          <div className="h-[190px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={FAILURE_BREAKDOWN_DATA}
                  dataKey="count"
                  nameKey="category"
                  innerRadius={52}
                  outerRadius={78}
                  paddingAngle={3}
                >
                  {FAILURE_BREAKDOWN_DATA.map((entry) => (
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
            {FAILURE_BREAKDOWN_DATA.map((item) => (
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
