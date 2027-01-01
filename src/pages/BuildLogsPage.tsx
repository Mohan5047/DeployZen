import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownToLine,
  CheckCircle2,
  Cloud,
  Download,
  Play,
  RotateCcw,
  Search,
  Terminal,
  XCircle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { awsApi, deploymentsApi, type ApiLogEntry } from '../services/api';
import type { BuildStage, LogLevel } from '../types';
import { StatusBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { CopyButton } from '../components/ui/CopyButton';
import { downloadTextFile } from '../utils/format';

const STAGES: Array<BuildStage | 'All'> = [
  'All',
  'Queued',
  'SourceRetrieval',
  'Configuration',
  'DockerBuild',
  'ImageValidation',
  'ContainerStartup',
  'HealthCheck',
];

const LEVELS: Array<LogLevel | 'all'> = ['all', 'info', 'cmd', 'success', 'warn', 'error'];

export function BuildLogsPage() {
  const { deployments, logs, settings, triggerDeployment, refreshData } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialDepId = searchParams.get('deployment') || deployments[0]?.id || '';
  const [selectedDepId, setSelectedDepId] = useState(initialDepId);
  const [stageFilter, setStageFilter] = useState<BuildStage | 'All'>('All');
  const [levelFilter, setLevelFilter] = useState<LogLevel | 'all'>('all');
  const [search, setSearch] = useState('');
  const [autoScroll, setAutoScroll] = useState(true);
  const [streamedLogs, setStreamedLogs] = useState<ApiLogEntry[]>([]);
  const [streamConnected, setStreamConnected] = useState(false);
  const [logSource, setLogSource] = useState<'engine' | 'cloudwatch'>('engine');
  const [cwEvents, setCwEvents] = useState<Array<{ timestamp: string; logStreamName: string; message: string }>>([]);
  const [cwLogGroup, setCwLogGroup] = useState('');
  const [cwError, setCwError] = useState<string | null>(null);
  const [loadingCw, setLoadingCw] = useState(false);
  const terminalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const paramId = searchParams.get('deployment');
    if (paramId && paramId !== selectedDepId) {
      setSelectedDepId(paramId);
    }
  }, [searchParams, selectedDepId]);

  const activeDep = useMemo(
    () => deployments.find((d) => d.id === selectedDepId) || deployments[0],
    [deployments, selectedDepId]
  );

  useEffect(() => {
    if (logSource !== 'cloudwatch' || !activeDep?.projectId) return;
    let active = true;
    setLoadingCw(true);
    setCwError(null);
    awsApi
      .cloudWatchLogs({ projectId: activeDep.projectId, filter: search || undefined, limit: 100 })
      .then((res) => {
        if (!active) return;
        setCwLogGroup(res.logGroupName);
        setCwEvents(res.events);
      })
      .catch((err) => {
        if (!active) return;
        setCwEvents([]);
        setCwError(err instanceof Error ? err.message : 'Unable to query Amazon CloudWatch Logs.');
      })
      .finally(() => {
        if (active) setLoadingCw(false);
      });
    return () => {
      active = false;
    };
  }, [logSource, activeDep?.projectId, search]);

  // Subscribe to Server-Sent Events stream for real-time Docker build logs
  useEffect(() => {
    if (!activeDep?.id) {
      setStreamedLogs([]);
      setStreamConnected(false);
      return;
    }

    setStreamedLogs([]);
    const es = new EventSource(deploymentsApi.streamUrl(activeDep.id));
    setStreamConnected(true);

    es.addEventListener('log', (evt) => {
      try {
        const entry = JSON.parse((evt as MessageEvent).data) as ApiLogEntry;
        setStreamedLogs((prev) =>
          prev.some((p) => p.id === entry.id) ? prev : [...prev, entry]
        );
      } catch {
        // ignore malformed chunk
      }
    });

    es.addEventListener('done', () => {
      setStreamConnected(false);
      es.close();
      void refreshData();
    });

    es.onerror = () => {
      setStreamConnected(false);
      es.close();
    };

    return () => {
      setStreamConnected(false);
      es.close();
    };
  }, [activeDep?.id, refreshData]);

  const depLogs = useMemo(() => {
    if (streamedLogs.length > 0) {
      return streamedLogs.map((l, idx) => ({
        id: l.id || `${activeDep?.id}-${idx}`,
        deploymentId: activeDep?.id || '',
        timestamp: l.timestamp.includes('T') ? l.timestamp.slice(11, 23) : l.timestamp,
        stage: l.stage as BuildStage,
        level: l.level,
        message: l.message,
      }));
    }
    return logs.filter((l) => l.deploymentId === activeDep?.id);
  }, [streamedLogs, logs, activeDep?.id]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return depLogs.filter((l) => {
      const matchStage = stageFilter === 'All' || l.stage === stageFilter;
      const matchLevel = levelFilter === 'all' || l.level === levelFilter;
      const matchQuery = !q || l.message.toLowerCase().includes(q) || l.stage.toLowerCase().includes(q);
      return matchStage && matchLevel && matchQuery;
    });
  }, [depLogs, stageFilter, levelFilter, search]);

  useEffect(() => {
    if (autoScroll && terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [filteredLogs.length, autoScroll]);

  const counts = useMemo(
    () => ({
      errors: depLogs.filter((l) => l.level === 'error').length,
      warnings: depLogs.filter((l) => l.level === 'warn').length,
      successes: depLogs.filter((l) => l.level === 'success').length,
    }),
    [depLogs]
  );

  const fontSizeClass =
    settings.appearance.logFontSize === 'lg'
      ? 'text-[13.5px]'
      : settings.appearance.logFontSize === 'base'
        ? 'text-[12.5px]'
        : 'text-[11.5px]';

  const rawLogText = filteredLogs
    .map((l) => `${l.timestamp} [${l.stage}] [${l.level.toUpperCase()}] ${l.message}`)
    .join('\n');

  const handleSelectDeployment = (id: string) => {
    setSelectedDepId(id);
    setSearchParams({ deployment: id });
  };

  const highlightText = (text: string) => {
    if (!search.trim()) return text;
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
    return parts.map((part, i) =>
      part.toLowerCase() === search.toLowerCase() ? (
        <mark key={i} className="rounded bg-indigo-500/40 px-0.5 text-white">
          {part}
        </mark>
      ) : (
        part
      )
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">Build Logs</h2>
          <p className="mt-1 text-sm text-slate-400">
            Terminal-grade pipeline output with live stage filtering, highlights, and streaming builds.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={<Play className="h-3.5 w-3.5" />}
            onClick={() => {
              if (!activeDep) return;
              const next = triggerDeployment({
                projectId: activeDep.projectId,
                environment: activeDep.environment,
                branch: activeDep.branch,
                trigger: 'Manual',
              });
              if (next) handleSelectDeployment(next.id);
            }}
          >
            Trigger Build
          </Button>
          <Button
            variant="outline"
            size="sm"
            icon={<Download className="h-3.5 w-3.5" />}
            onClick={() =>
              downloadTextFile(`${activeDep?.id || 'deployzen'}-build.log`, rawLogText)
            }
          >
            Download
          </Button>
        </div>
      </div>

      {/* Deployment Selector & Summary Bar */}
      <div className="dz-surface flex flex-col gap-3 rounded-2xl p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-medium text-slate-400">Deployment:</label>
          <select
            value={activeDep?.id || ''}
            onChange={(e) => handleSelectDeployment(e.target.value)}
            className="min-w-[260px] rounded-xl border border-slate-700/80 bg-[#080e1d] px-3 py-2 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
          >
            {deployments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.id} — {d.projectName} ({d.status})
              </option>
            ))}
          </select>
          {activeDep && <StatusBadge status={activeDep.status} />}
          <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-[#080e1d] p-1">
            <button
              type="button"
              onClick={() => setLogSource('engine')}
              className={`cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                logSource === 'engine' ? 'bg-indigo-500/20 text-indigo-200' : 'text-slate-400 hover:text-white'
              }`}
            >
              Build Engine SSE
            </button>
            <button
              type="button"
              onClick={() => setLogSource('cloudwatch')}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                logSource === 'cloudwatch' ? 'bg-indigo-500/20 text-indigo-200' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Cloud className="h-3 w-3" />
              AWS CloudWatch
            </button>
          </div>
          <Link to="/aws" className="text-[11px] text-indigo-400 hover:text-indigo-300">
            AWS Console →
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 text-emerald-400 tabular-nums">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {counts.successes} ok
          </span>
          <span className="inline-flex items-center gap-1.5 text-amber-300 tabular-nums">
            <AlertTriangle className="h-3.5 w-3.5" />
            {counts.warnings} warn
          </span>
          <span className="inline-flex items-center gap-1.5 text-rose-400 tabular-nums">
            <XCircle className="h-3.5 w-3.5" />
            {counts.errors} error
          </span>
        </div>
      </div>

      {/* Stage Filter Chips */}
      <div className="flex flex-wrap items-center gap-2">
        {STAGES.map((stage) => {
          const stageCount =
            stage === 'All' ? depLogs.length : depLogs.filter((l) => l.stage === stage).length;
          return (
            <button
              key={stage}
              type="button"
              onClick={() => setStageFilter(stage)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                stageFilter === stage
                  ? 'border-indigo-500/50 bg-indigo-500/15 text-indigo-200'
                  : 'border-slate-800 bg-[#0d1527] text-slate-400 hover:border-slate-700 hover:text-slate-200'
              }`}
            >
              <span>{stage}</span>
              <span className="rounded bg-black/30 px-1.5 py-0.2 font-mono text-[10px] tabular-nums opacity-80">
                {stageCount}
              </span>
            </button>
          );
        })}
      </div>

      {/* Terminal Card */}
      <div className="overflow-hidden rounded-2xl border border-slate-700/70 bg-[#050912] shadow-2xl shadow-black/50">
        {/* Terminal Toolbar */}
        <div className="flex flex-col gap-3 border-b border-slate-800/90 bg-[#0a1020] px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-amber-500/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/70" />
            </div>
            <span className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-400">
              <Terminal className="h-3.5 w-3.5 text-indigo-400" />
              {activeDep?.projectSlug || 'runner'}@{activeDep?.region || 'us-east-1'}:~/{activeDep?.id}
            </span>
            {(activeDep?.status === 'building' || streamConnected) && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/15 px-2 py-0.5 text-[10px] font-medium text-indigo-300">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-indigo-400" />
                LIVE SSE STREAM
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search logs..."
                className="h-8 w-44 rounded-lg border border-slate-800 bg-[#050912] pl-8 pr-3 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none sm:w-52"
              />
            </div>

            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value as LogLevel | 'all')}
              className="h-8 rounded-lg border border-slate-800 bg-[#050912] px-2.5 text-xs text-slate-300 focus:border-indigo-500 focus:outline-none"
            >
              {LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl === 'all' ? 'All Levels' : lvl.toUpperCase()}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setAutoScroll((v) => !v)}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition ${
                autoScroll
                  ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300'
                  : 'border-slate-800 bg-[#050912] text-slate-400 hover:text-white'
              }`}
            >
              <ArrowDownToLine className="h-3.5 w-3.5" />
              Auto-scroll
            </button>

            <CopyButton
              value={rawLogText}
              label="Copy"
              toastMessage="Build logs copied"
              size="sm"
              className="h-8 border border-slate-800 bg-[#050912] px-2.5 text-slate-300"
            />
          </div>
        </div>

        {/* Log Lines */}
        <div
          ref={terminalRef}
          className={`h-[500px] overflow-y-auto px-4 py-3 font-mono leading-relaxed ${fontSizeClass}`}
        >
          {logSource === 'cloudwatch' ? (
            loadingCw ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                Fetching CloudWatch Logs from {cwLogGroup || 'AWS CloudWatch'}...
              </div>
            ) : cwError ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-xs text-amber-300">
                <Cloud className="h-6 w-6 opacity-70" />
                <p>{cwError}</p>
                <Link to="/aws" className="text-indigo-300 underline">
                  Configure AWS IAM Role on AWS Cloud page
                </Link>
              </div>
            ) : cwEvents.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-xs text-slate-400">
                <Cloud className="h-6 w-6 opacity-60" />
                <p>No CloudWatch events found in {cwLogGroup || '/ecs/deployzen'} yet.</p>
              </div>
            ) : (
              <div className="space-y-0.5">
                {cwEvents.map((ev, idx) => (
                  <div key={`${ev.timestamp}-${idx}`} className="flex items-start gap-3 rounded px-2 py-0.5 hover:bg-white/[0.035]">
                    <span className="hidden shrink-0 text-slate-600 sm:inline">
                      {new Date(ev.timestamp).toLocaleTimeString()}
                    </span>
                    <span className="w-28 shrink-0 truncate text-[10.5px] text-indigo-400">
                      [{ev.logStreamName}]
                    </span>
                    <span className="min-w-0 flex-1 break-words whitespace-pre-wrap text-slate-300">
                      {ev.message}
                    </span>
                  </div>
                ))}
              </div>
            )
          ) : filteredLogs.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-slate-500">
              <Terminal className="mb-3 h-7 w-7 opacity-50" />
              <p className="text-xs">No log lines match your active filters.</p>
              <Button
                variant="ghost"
                size="xs"
                icon={<RotateCcw className="h-3 w-3" />}
                className="mt-3"
                onClick={() => {
                  setStageFilter('All');
                  setLevelFilter('all');
                  setSearch('');
                }}
              >
                Clear filters
              </Button>
            </div>
          ) : (
            <div className="space-y-0.5">
              {filteredLogs.map((line, index) => (
                <div
                  key={line.id}
                  className={`flex items-start gap-3 rounded px-2 py-0.5 transition hover:bg-white/[0.035] ${
                    line.level === 'error' ? 'bg-rose-500/[0.07]' : line.level === 'warn' ? 'bg-amber-500/[0.04]' : ''
                  }`}
                >
                  <span className="w-7 shrink-0 select-none text-right text-slate-700 tabular-nums">
                    {index + 1}
                  </span>
                  <span className="hidden shrink-0 text-slate-600 tabular-nums sm:inline">
                    {line.timestamp}
                  </span>
                  <span className="w-24 shrink-0 text-[10.5px] font-medium text-slate-500">
                    [{line.stage}]
                  </span>
                  <span
                    className={`min-w-0 flex-1 break-words whitespace-pre-wrap ${
                      line.level === 'error'
                        ? 'text-rose-400'
                        : line.level === 'warn'
                          ? 'text-amber-300'
                          : line.level === 'success'
                            ? 'text-emerald-400'
                            : line.level === 'cmd'
                              ? 'text-indigo-300 font-medium'
                              : 'text-slate-300'
                    }`}
                  >
                    {highlightText(line.message)}
                  </span>
                </div>
              ))}
              {activeDep?.status === 'building' && (
                <div className="flex items-center gap-2 px-2 py-1 text-indigo-300">
                  <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-indigo-400" />
                  <span>Waiting for next chunk...</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
