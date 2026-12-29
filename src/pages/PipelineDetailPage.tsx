import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeft,
  Box,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCode2,
  GitBranch,
  GitCommitHorizontal,
  Loader2,
  Play,
  RotateCcw,
  Save,
  Search,
  Settings,
  Terminal,
  XCircle,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { ApiError } from '../services/apiClient';
import {
  pipelinesApi,
  type ApiEnvScope,
  type ApiPipeline,
  type ApiPipelineExecution,
  type ApiPipelineLog,
  type ApiPipelineStage,
  type ApiPipelineStageStatus,
  type ApiPipelineStatus,
} from '../services/api';
import { EnvBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { CopyButton } from '../components/ui/CopyButton';
import { EmptyState } from '../components/ui/EmptyState';
import { CardGridSkeleton } from '../components/ui/Skeleton';
import { cn, downloadTextFile, formatDuration } from '../utils/format';

function stageBadge(status: ApiPipelineStageStatus) {
  switch (status) {
    case 'Success':
      return {
        icon: <CheckCircle2 className="h-4 w-4 text-emerald-400" />,
        ring: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200',
      };
    case 'Running':
      return {
        icon: <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />,
        ring: 'border-indigo-500/40 bg-indigo-500/15 text-indigo-200',
      };
    case 'Failed':
      return {
        icon: <XCircle className="h-4 w-4 text-rose-400" />,
        ring: 'border-rose-500/40 bg-rose-500/12 text-rose-200',
      };
    case 'Canceled':
      return {
        icon: <XCircle className="h-4 w-4 text-amber-400" />,
        ring: 'border-amber-500/35 bg-amber-500/10 text-amber-200',
      };
    case 'Skipped':
      return {
        icon: <Clock className="h-4 w-4 text-slate-500" />,
        ring: 'border-slate-700 bg-slate-900/60 text-slate-400',
      };
    default:
      return {
        icon: <Clock className="h-4 w-4 text-slate-500" />,
        ring: 'border-slate-800 bg-[#0a101f] text-slate-400',
      };
  }
}

export function PipelineDetailPage() {
  const { pipelineId } = useParams<{ pipelineId: string }>();
  const toast = useToast();

  const [loading, setLoading] = useState(true);
  const [pipeline, setPipeline] = useState<ApiPipeline | null>(null);
  const [selectedExecutionId, setSelectedExecutionId] = useState<string>('');
  const [selectedExecution, setSelectedExecution] = useState<ApiPipelineExecution | null>(null);
  const [liveStages, setLiveStages] = useState<ApiPipelineStage[]>([]);
  const [liveLogs, setLiveLogs] = useState<ApiPipelineLog[]>([]);
  const [streamConnected, setStreamConnected] = useState(false);

  const [activeTab, setActiveTab] = useState<'executions' | 'config'>('executions');
  const [logSearch, setLogSearch] = useState('');
  const [logLevelFilter, setLogLevelFilter] = useState<string>('all');
  const [autoScroll, setAutoScroll] = useState(true);
  const terminalRef = useRef<HTMLDivElement>(null);

  const [workflowYaml, setWorkflowYaml] = useState('');
  const [workflowFilename, setWorkflowFilename] = useState('.github/workflows/deployzen-ci.yml');

  const [triggering, setTriggering] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  const [configForm, setConfigForm] = useState({
    name: '',
    branch: 'main',
    environment: 'production' as ApiEnvScope,
    status: 'Active' as ApiPipelineStatus,
    autoDeploy: true,
    prPreviews: false,
    installCommand: 'npm ci',
    lintCommand: 'npm run lint --if-present',
    testCommand: 'npm test --if-present',
    buildCommand: 'npm run build',
    startCommand: 'npm start',
    outputDir: 'dist',
  });

  const loadPipeline = useCallback(async () => {
    if (!pipelineId) return;
    try {
      const [pipeRes, yamlRes] = await Promise.all([
        pipelinesApi.get(pipelineId),
        pipelinesApi.workflowYaml(pipelineId),
      ]);
      const p = pipeRes.pipeline;
      setPipeline(p);
      setWorkflowYaml(yamlRes.yaml);
      setWorkflowFilename(yamlRes.filename);
      setConfigForm({
        name: p.name,
        branch: p.branch,
        environment: p.environment,
        status: p.status,
        autoDeploy: p.autoDeploy,
        prPreviews: p.prPreviews,
        installCommand: p.installCommand,
        lintCommand: p.lintCommand,
        testCommand: p.testCommand,
        buildCommand: p.buildCommand,
        startCommand: p.startCommand,
        outputDir: p.outputDir,
      });

      const execs = p.executions ?? [];
      if (execs.length > 0) {
        setSelectedExecutionId((prev) =>
          prev && execs.some((ex) => ex.id === prev) ? prev : execs[0].id
        );
      } else {
        setSelectedExecutionId('');
        setSelectedExecution(null);
      }
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to fetch pipeline details';
      toast.error('Load error', msg);
    } finally {
      setLoading(false);
    }
  }, [pipelineId, toast]);

  useEffect(() => {
    void loadPipeline();
  }, [loadPipeline]);

  const loadSelectedExecution = useCallback(async (execId: string) => {
    if (!execId) return;
    try {
      const res = await pipelinesApi.getExecution(execId);
      setSelectedExecution(res.execution);
      setLiveStages(res.execution.stages || []);
      setLiveLogs(res.execution.logs || []);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to load execution details';
      toast.error('Execution error', msg);
    }
  }, [toast]);

  useEffect(() => {
    if (selectedExecutionId) {
      void loadSelectedExecution(selectedExecutionId);
    }
  }, [selectedExecutionId, loadSelectedExecution]);

  // Real-time SSE pipeline log & stage stream
  useEffect(() => {
    if (!selectedExecutionId) {
      setStreamConnected(false);
      return;
    }

    const es = new EventSource(pipelinesApi.executionStreamUrl(selectedExecutionId));
    setStreamConnected(true);

    es.addEventListener('stage', (evt) => {
      try {
        const update = JSON.parse((evt as MessageEvent).data) as {
          stageId: string;
          stageOrder: number;
          stageName: string;
          status: ApiPipelineStageStatus;
          errorMessage?: string | null;
        };
        setLiveStages((prev) => {
          const exists = prev.some((s) => s.stageName === update.stageName);
          if (!exists) return prev;
          return prev.map((s) =>
            s.stageName === update.stageName
              ? { ...s, status: update.status, errorMessage: update.errorMessage ?? s.errorMessage }
              : s
          );
        });
      } catch {
        // ignore malformed stage payload
      }
    });

    es.addEventListener('status', (evt) => {
      try {
        const payload = JSON.parse((evt as MessageEvent).data) as {
          status: ApiPipelineExecution['status'];
          currentStage?: string | null;
          failureReason?: string | null;
        };
        setSelectedExecution((prev) =>
          prev
            ? {
                ...prev,
                status: payload.status,
                currentStage: payload.currentStage ?? prev.currentStage,
                failureReason: payload.failureReason ?? prev.failureReason,
              }
            : prev
        );
      } catch {
        // ignore
      }
    });

    es.addEventListener('log', (evt) => {
      try {
        const entry = JSON.parse((evt as MessageEvent).data) as ApiPipelineLog;
        setLiveLogs((prev) => (prev.some((l) => l.id === entry.id) ? prev : [...prev, entry]));
      } catch {
        // ignore
      }
    });

    es.addEventListener('done', () => {
      setStreamConnected(false);
      es.close();
      void loadSelectedExecution(selectedExecutionId);
      void loadPipeline();
    });

    es.onerror = () => {
      setStreamConnected(false);
      es.close();
    };

    return () => {
      setStreamConnected(false);
      es.close();
    };
  }, [selectedExecutionId, loadPipeline, loadSelectedExecution]);

  useEffect(() => {
    if (autoScroll && terminalRef.current) {
      terminalRef.current.scrollTop = terminalRef.current.scrollHeight;
    }
  }, [liveLogs, autoScroll]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return liveLogs.filter((l) => {
      if (logLevelFilter !== 'all' && l.logLevel !== logLevelFilter) return false;
      if (!q) return true;
      return l.message.toLowerCase().includes(q);
    });
  }, [liveLogs, logSearch, logLevelFilter]);

  const handleTrigger = async () => {
    if (!pipeline) return;
    setTriggering(true);
    try {
      const res = await pipelinesApi.trigger(pipeline.id);
      toast.success('Pipeline triggered', `Run started on branch "${res.execution.branch}".`);
      await loadPipeline();
      setSelectedExecutionId(res.execution.id);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to trigger pipeline run';
      toast.error('Trigger failed', msg);
    } finally {
      setTriggering(false);
    }
  };

  const handleRetry = async () => {
    if (!selectedExecution) return;
    setRetrying(true);
    try {
      const res = await pipelinesApi.retryExecution(selectedExecution.id);
      toast.success('Execution retried', 'Queued a new pipeline run.');
      await loadPipeline();
      setSelectedExecutionId(res.execution.id);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to retry execution';
      toast.error('Retry failed', msg);
    } finally {
      setRetrying(false);
    }
  };

  const handleCancel = async () => {
    if (!selectedExecution) return;
    setCanceling(true);
    try {
      await pipelinesApi.cancelExecution(selectedExecution.id);
      toast.info('Cancellation requested', 'Pipeline execution canceled.');
      await loadSelectedExecution(selectedExecution.id);
      await loadPipeline();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to cancel execution';
      toast.error('Cancel failed', msg);
    } finally {
      setCanceling(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pipeline) return;
    setSavingConfig(true);
    try {
      await pipelinesApi.update(pipeline.id, {
        name: configForm.name.trim(),
        branch: configForm.branch.trim(),
        environment: configForm.environment,
        status: configForm.status,
        autoDeploy: configForm.autoDeploy,
        prPreviews: configForm.prPreviews,
        installCommand: configForm.installCommand.trim(),
        lintCommand: configForm.lintCommand.trim(),
        testCommand: configForm.testCommand.trim(),
        buildCommand: configForm.buildCommand.trim(),
        startCommand: configForm.startCommand.trim(),
        outputDir: configForm.outputDir.trim(),
      });
      toast.success('Pipeline updated', 'CI/CD configuration and workflow template updated.');
      await loadPipeline();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Failed to update pipeline configuration';
      toast.error('Save failed', msg);
    } finally {
      setSavingConfig(false);
    }
  };

  const testStage = liveStages.find((s) => s.stageName === 'Automated Testing');
  const buildStage = liveStages.find((s) => s.stageName === 'Application Build');
  const dockerStage = liveStages.find((s) => s.stageName === 'Docker Image Build');
  const healthStage = liveStages.find((s) => s.stageName === 'Health Check');

  if (loading) {
    return (
      <div className="space-y-6">
        <CardGridSkeleton count={3} />
      </div>
    );
  }

  if (!pipeline) {
    return (
      <EmptyState
        icon={<AlertTriangle className="h-5 w-5" />}
        title="Pipeline not found"
        description="The requested CI/CD pipeline does not exist or belongs to another account."
        action={
          <Link to="/pipelines">
            <Button variant="primary" size="sm">
              Back to Pipelines
            </Button>
          </Link>
        }
      />
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-6"
    >
      {/* Top Header */}
      <div className="dz-card p-6">
        <div className="mb-3">
          <Link
            to="/pipelines"
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 transition hover:text-indigo-300"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to CI/CD Pipelines
          </Link>
        </div>

        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-xl font-bold text-white">{pipeline.name}</h2>
              <EnvBadge env={pipeline.environment} />
              <span className="inline-flex items-center gap-1 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 font-mono text-[11px] text-indigo-300">
                <GitBranch className="h-3 w-3" />
                {pipeline.branch}
              </span>
              <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-200">
                {pipeline.status}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              {pipeline.repository?.fullName || pipeline.project?.name} ·{' '}
              {pipeline.autoDeploy ? 'Webhook Auto-Deploy Enabled' : 'Manual Trigger Only'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedExecution?.deployment?.id && (
              <Link to={`/deployments/${selectedExecution.deployment.id}`}>
                <Button variant="secondary" size="sm" iconRight={<ExternalLink className="h-3.5 w-3.5" />}>
                  View Deployment
                </Button>
              </Link>
            )}
            <Button
              variant="primary"
              size="sm"
              loading={triggering}
              disabled={pipeline.status !== 'Active'}
              icon={<Play className="h-3.5 w-3.5" />}
              onClick={handleTrigger}
            >
              Run Pipeline
            </Button>
          </div>
        </div>

        {/* Tabs */}
        <div className="mt-5 flex gap-2 border-t border-slate-800/80 pt-4">
          <button
            type="button"
            onClick={() => setActiveTab('executions')}
            className={cn(
              'inline-flex cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition',
              activeTab === 'executions'
                ? 'bg-indigo-500/15 text-indigo-200 border border-indigo-500/30'
                : 'text-slate-400 hover:bg-slate-800/60 hover:text-white'
            )}
          >
            <Terminal className="h-3.5 w-3.5" />
            Executions & Live Logs
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('config')}
            className={cn(
              'inline-flex cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition',
              activeTab === 'config'
                ? 'bg-indigo-500/15 text-indigo-200 border border-indigo-500/30'
                : 'text-slate-400 hover:bg-slate-800/60 hover:text-white'
            )}
          >
            <Settings className="h-3.5 w-3.5" />
            Configuration & GitHub Actions
          </button>
        </div>
      </div>

      {activeTab === 'executions' ? (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Execution History Sidebar */}
          <div className="dz-card p-4 lg:col-span-4 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Execution History ({pipeline.executions?.length ?? 0})
            </h3>
            {!pipeline.executions || pipeline.executions.length === 0 ? (
              <EmptyState
                icon={<Play className="h-5 w-5" />}
                title="No executions yet"
                description="Trigger your first pipeline run to inspect stage progress and live logs."
                action={
                  <Button variant="primary" size="sm" onClick={handleTrigger} loading={triggering}>
                    Run Pipeline
                  </Button>
                }
              />
            ) : (
              <div className="space-y-2 max-h-[680px] overflow-y-auto pr-1">
                {pipeline.executions.map((exec) => {
                  const selected = exec.id === selectedExecutionId;
                  return (
                    <button
                      key={exec.id}
                      type="button"
                      onClick={() => setSelectedExecutionId(exec.id)}
                      className={cn(
                        'w-full cursor-pointer rounded-xl border p-3 text-left transition',
                        selected
                          ? 'border-indigo-500/50 bg-indigo-500/12'
                          : 'border-slate-800/80 bg-[#0a101f] hover:border-slate-700'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-indigo-300">
                          {exec.commitHash.slice(0, 7)}
                        </span>
                        <span
                          className={cn(
                            'rounded-full border px-2 py-0.5 text-[10px] font-medium',
                            exec.status === 'Success'
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                              : exec.status === 'Failed'
                                ? 'border-rose-500/30 bg-rose-500/10 text-rose-300'
                                : exec.status === 'Running'
                                  ? 'border-indigo-500/30 bg-indigo-500/15 text-indigo-300'
                                  : 'border-slate-700 bg-slate-800 text-slate-300'
                          )}
                        >
                          {exec.status}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs text-white">
                        {exec.commitMessage || 'CI/CD Pipeline Execution'}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {exec.commitAuthor || 'DeployZen'} · {exec.triggerType} ·{' '}
                        {formatDuration(exec.duration || 0)}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Pane: Stages, Summary Cards & Real-Time SSE Terminal */}
          <div className="space-y-6 lg:col-span-8">
            {!selectedExecution ? (
              <div className="dz-card p-10 text-center text-xs text-slate-400">
                Select or trigger a pipeline execution to monitor stages and live logs.
              </div>
            ) : (
              <>
                {/* Selected Execution Commit + Actions Card */}
                <div className="dz-card p-5 space-y-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <GitCommitHorizontal className="h-4 w-4 text-indigo-400" />
                        <span className="font-mono text-xs font-semibold text-indigo-300">
                          {selectedExecution.commitHash.slice(0, 7)}
                        </span>
                        <span className="truncate text-sm font-semibold text-white">
                          {selectedExecution.commitMessage || 'CI/CD Execution'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">
                        Author: {selectedExecution.commitAuthor || 'DeployZen'} · Branch:{' '}
                        <span className="font-mono text-slate-300">{selectedExecution.branch}</span> · Trigger:{' '}
                        <span className="capitalize">{selectedExecution.triggerType}</span> · Duration:{' '}
                        {formatDuration(selectedExecution.duration || 0)}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {(selectedExecution.status === 'Queued' || selectedExecution.status === 'Running') && (
                        <Button
                          variant="danger"
                          size="sm"
                          loading={canceling}
                          icon={<XCircle className="h-3.5 w-3.5" />}
                          onClick={handleCancel}
                        >
                          Cancel Run
                        </Button>
                      )}
                      {selectedExecution.status !== 'Running' && selectedExecution.status !== 'Queued' && (
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={retrying}
                          icon={<RotateCcw className="h-3.5 w-3.5" />}
                          onClick={handleRetry}
                        >
                          Retry Pipeline
                        </Button>
                      )}
                    </div>
                  </div>

                  {selectedExecution.failureReason && (
                    <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
                      <strong className="font-semibold">Failure Reason:</strong> {selectedExecution.failureReason}
                    </div>
                  )}

                  {/* Quick Subsystem Status Pills */}
                  <div className="grid gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-slate-800 bg-[#0a101f] p-3">
                      <p className="text-[11px] text-slate-400">Tests</p>
                      <p className="mt-1 text-xs font-semibold text-white">{testStage?.status || 'Pending'}</p>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-[#0a101f] p-3">
                      <p className="text-[11px] text-slate-400">App Build</p>
                      <p className="mt-1 text-xs font-semibold text-white">{buildStage?.status || 'Pending'}</p>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-[#0a101f] p-3">
                      <p className="text-[11px] text-slate-400">Docker Image</p>
                      <p className="mt-1 flex items-center gap-1 truncate text-xs font-semibold text-white">
                        <Box className="h-3.5 w-3.5 text-indigo-400" />
                        {selectedExecution.deployment?.dockerImage?.imageTag || dockerStage?.status || 'Pending'}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-[#0a101f] p-3">
                      <p className="text-[11px] text-slate-400">Health Check</p>
                      <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-white">
                        <Activity className="h-3.5 w-3.5 text-emerald-400" />
                        {selectedExecution.deployment?.container?.healthStatus ||
                          healthStage?.status ||
                          'Pending'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* 11-Stage Pipeline Graph */}
                <div className="dz-card p-5 space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Pipeline Stages ({liveStages.length})
                  </h3>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {liveStages.map((stage) => {
                      const badge = stageBadge(stage.status);
                      return (
                        <div
                          key={stage.id}
                          className={cn(
                            'flex items-start justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs',
                            badge.ring
                          )}
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span className="mt-0.5 shrink-0">{badge.icon}</span>
                            <div className="min-w-0">
                              <p className="truncate font-medium">
                                {stage.stageOrder}. {stage.stageName}
                              </p>
                              {stage.errorMessage && (
                                <p className="mt-0.5 line-clamp-1 text-[11px] text-rose-300">
                                  {stage.errorMessage}
                                </p>
                              )}
                            </div>
                          </div>
                          <span className="shrink-0 text-[10px] uppercase tracking-wider opacity-85">
                            {stage.status}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Real-Time SSE Log Terminal */}
                <div className="dz-card overflow-hidden">
                  <div className="flex flex-col gap-3 border-b border-slate-800 bg-[#0a101f] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-2.5">
                      <Terminal className="h-4 w-4 text-indigo-400" />
                      <h3 className="text-xs font-semibold text-white">Pipeline Execution Logs</h3>
                      {streamConnected ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-indigo-500/30 bg-indigo-500/15 px-2 py-0.5 text-[10px] font-medium text-indigo-300">
                          <span className="h-1.5 w-1.5 animate-ping rounded-full bg-indigo-400" />
                          Live SSE
                        </span>
                      ) : (
                        <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] text-slate-400">
                          {selectedExecution.status}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
                        <input
                          value={logSearch}
                          onChange={(e) => setLogSearch(e.target.value)}
                          placeholder="Search logs..."
                          className="h-7.5 w-36 rounded-lg border border-slate-700 bg-[#0d1527] pl-7 pr-2 text-[11px] text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                      <select
                        value={logLevelFilter}
                        onChange={(e) => setLogLevelFilter(e.target.value)}
                        className="h-7.5 rounded-lg border border-slate-700 bg-[#0d1527] px-2 text-[11px] text-slate-200 focus:border-indigo-500 focus:outline-none"
                      >
                        <option value="all">All Levels</option>
                        <option value="info">info</option>
                        <option value="cmd">cmd</option>
                        <option value="success">success</option>
                        <option value="warn">warn</option>
                        <option value="error">error</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setAutoScroll((v) => !v)}
                        className={cn(
                          'inline-flex h-7.5 cursor-pointer items-center gap-1 rounded-lg border px-2 text-[11px]',
                          autoScroll
                            ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300'
                            : 'border-slate-700 bg-[#0d1527] text-slate-400'
                        )}
                      >
                        <ArrowDownToLine className="h-3 w-3" />
                        Auto
                      </button>
                      <Button
                        variant="ghost"
                        size="xs"
                        icon={<Download className="h-3 w-3" />}
                        onClick={() =>
                          downloadTextFile(
                            `pipeline-${selectedExecution.id}.log`,
                            filteredLogs.map((l) => `[${l.timestamp}] [${l.logLevel}] ${l.message}`).join('\n')
                          )
                        }
                      >
                        Export
                      </Button>
                    </div>
                  </div>

                  <div
                    ref={terminalRef}
                    className="h-80 overflow-y-auto bg-[#060a14] p-4 font-mono text-[12px] leading-relaxed"
                  >
                    {filteredLogs.length === 0 ? (
                      <p className="text-slate-500">Waiting for pipeline output...</p>
                    ) : (
                      filteredLogs.map((line) => (
                        <div key={line.id} className="flex gap-3 py-0.5 hover:bg-white/[0.02]">
                          <span className="shrink-0 text-slate-600 select-none">
                            {new Date(line.timestamp).toLocaleTimeString()}
                          </span>
                          <span
                            className={cn(
                              'break-all',
                              line.logLevel === 'error'
                                ? 'text-rose-400'
                                : line.logLevel === 'warn'
                                  ? 'text-amber-300'
                                  : line.logLevel === 'success'
                                    ? 'text-emerald-400'
                                    : line.logLevel === 'cmd'
                                      ? 'text-indigo-300'
                                      : 'text-slate-300'
                            )}
                          >
                            {line.message}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        /* Tab 2: Pipeline Configuration & GitHub Actions YAML */
        <div className="grid gap-6 lg:grid-cols-12">
          <form onSubmit={handleSaveConfig} className="dz-card p-6 lg:col-span-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-semibold text-white">Pipeline Settings</h3>
                <p className="text-xs text-slate-400">Configure automated build, test, and deployment rules.</p>
              </div>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={savingConfig}
                icon={<Save className="h-3.5 w-3.5" />}
              >
                Save Changes
              </Button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Pipeline Name</label>
                <input
                  required
                  value={configForm.name}
                  onChange={(e) => setConfigForm((p) => ({ ...p, name: e.target.value }))}
                  className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 text-xs text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Branch</label>
                <input
                  required
                  value={configForm.branch}
                  onChange={(e) => setConfigForm((p) => ({ ...p, branch: e.target.value }))}
                  className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Environment</label>
                <select
                  value={configForm.environment}
                  onChange={(e) =>
                    setConfigForm((p) => ({ ...p, environment: e.target.value as ApiEnvScope }))
                  }
                  className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 text-xs text-white focus:border-indigo-500 focus:outline-none"
                >
                  <option value="production">Production</option>
                  <option value="preview">Preview</option>
                  <option value="development">Development</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Pipeline State</label>
                <select
                  value={configForm.status}
                  onChange={(e) =>
                    setConfigForm((p) => ({ ...p, status: e.target.value as ApiPipelineStatus }))
                  }
                  className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 text-xs text-white focus:border-indigo-500 focus:outline-none"
                >
                  <option value="Active">Active</option>
                  <option value="Paused">Paused</option>
                  <option value="Disabled">Disabled</option>
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Install Command</label>
                <input
                  value={configForm.installCommand}
                  onChange={(e) => setConfigForm((p) => ({ ...p, installCommand: e.target.value }))}
                  className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Code Validation / Lint</label>
                <input
                  value={configForm.lintCommand}
                  onChange={(e) => setConfigForm((p) => ({ ...p, lintCommand: e.target.value }))}
                  className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Test Command</label>
                <input
                  value={configForm.testCommand}
                  onChange={(e) => setConfigForm((p) => ({ ...p, testCommand: e.target.value }))}
                  className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Build Command</label>
                <input
                  value={configForm.buildCommand}
                  onChange={(e) => setConfigForm((p) => ({ ...p, buildCommand: e.target.value }))}
                  className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Start Command</label>
                <input
                  value={configForm.startCommand}
                  onChange={(e) => setConfigForm((p) => ({ ...p, startCommand: e.target.value }))}
                  className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">Output Directory</label>
                <input
                  value={configForm.outputDir}
                  onChange={(e) => setConfigForm((p) => ({ ...p, outputDir: e.target.value }))}
                  className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-5 rounded-xl border border-slate-800 bg-[#0a101f] px-4 py-3 text-xs text-slate-200">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={configForm.autoDeploy}
                  onChange={(e) => setConfigForm((p) => ({ ...p, autoDeploy: e.target.checked }))}
                  className="rounded border-slate-600 bg-slate-900 text-indigo-500"
                />
                Auto-Deploy on Webhook Push
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={configForm.prPreviews}
                  onChange={(e) => setConfigForm((p) => ({ ...p, prPreviews: e.target.checked }))}
                  className="rounded border-slate-600 bg-slate-900 text-indigo-500"
                />
                Trigger on Pull Requests
              </label>
            </div>
          </form>

          {/* Generated GitHub Actions Workflow */}
          <div className="dz-card p-6 lg:col-span-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <FileCode2 className="h-4 w-4 text-indigo-400" />
                  {workflowFilename}
                </h3>
                <p className="text-xs text-slate-400">
                  Generated secure workflow using <code className="text-indigo-300">${'{{ secrets.* }}'}</code>{' '}
                  without embedded credentials.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <CopyButton value={workflowYaml} label="Copy YAML" size="sm" />
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Download className="h-3.5 w-3.5" />}
                  onClick={() => downloadTextFile('deployzen-ci.yml', workflowYaml, 'text/yaml;charset=utf-8')}
                >
                  Download
                </Button>
              </div>
            </div>

            <pre className="max-h-[420px] overflow-auto rounded-xl border border-slate-800 bg-[#060a14] p-4 font-mono text-[11px] leading-relaxed text-slate-300">
              {workflowYaml || '# Loading workflow...'}
            </pre>
          </div>
        </div>
      )}
    </motion.div>
  );
}
