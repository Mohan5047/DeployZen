import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  Box,
  CheckCircle2,
  Cloud,
  Cpu,
  DollarSign,
  ExternalLink,
  FileCode2,
  Globe2,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Square,
  Terminal,
  Unlink,
  UploadCloud,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useToast } from '../context/ToastContext';
import { ApiError } from '../services/apiClient';
import {
  awsApi,
  type ApiAwsOverview,
  type ApiCloudDeployment,
  type ApiCloudResource,
  type ApiEcrImage,
  type ApiEcrRepository,
  type ApiEnvScope,
} from '../services/api';
import { EnvBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { CopyButton } from '../components/ui/CopyButton';
import { EmptyState } from '../components/ui/EmptyState';
import { Modal } from '../components/ui/Modal';
import { CardGridSkeleton } from '../components/ui/Skeleton';
import { cn } from '../utils/format';

const AWS_REGIONS = [
  'us-east-1',
  'us-east-2',
  'us-west-2',
  'eu-west-1',
  'eu-central-1',
  'ap-south-1',
  'ap-southeast-1',
];

function cloudStatusPill(status: string): string {
  switch (status) {
    case 'Active':
    case 'Connected':
    case 'ISSUED':
      return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300';
    case 'VerifyingHttps':
    case 'VerifyingHealth':
    case 'DeployingService':
    case 'RegisteringTask':
    case 'PermissionWarning':
    case 'PENDING_VALIDATION':
      return 'border-amber-500/30 bg-amber-500/10 text-amber-300';
    case 'Failed':
    case 'Degraded':
    case 'Error':
      return 'border-rose-500/30 bg-rose-500/10 text-rose-300';
    default:
      return 'border-slate-700 bg-slate-800/80 text-slate-300';
  }
}

export function AwsCloudPage() {
  const { projects } = useApp();
  const toast = useToast();

  const [tab, setTab] = useState<'overview' | 'deployments' | 'monitoring' | 'domains' | 'infra'>('overview');
  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<ApiAwsOverview | null>(null);
  const [cloudDeployments, setCloudDeployments] = useState<ApiCloudDeployment[]>([]);
  const [ecrRepos, setEcrRepos] = useState<ApiEcrRepository[]>([]);
  const [selectedEcrRepo, setSelectedEcrRepo] = useState('');
  const [ecrImages, setEcrImages] = useState<ApiEcrImage[]>([]);

  // Connect form (IAM Role / STS — never secret keys!)
  const [regionInput, setRegionInput] = useState('us-east-1');
  const [roleArnInput, setRoleArnInput] = useState('');
  const [externalIdInput, setExternalIdInput] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);

  // ECR push form
  const [ecrModalOpen, setEcrModalOpen] = useState(false);
  const [ecrForm, setEcrForm] = useState({
    projectId: '',
    repositoryName: '',
    tag: 'latest',
    confirmBillableCharges: false,
  });
  const [pushingEcr, setPushingEcr] = useState(false);

  // ECS Deploy modal (with Dry Run + Billable confirmation)
  const [deployModalOpen, setDeployModalOpen] = useState(false);
  const [deployingEcs, setDeployingEcs] = useState(false);
  const [dryRunPreview, setDryRunPreview] = useState<{
    ecsCluster: string;
    ecsService: string;
    region: string;
    billableResources: string[];
    costNotice: string;
  } | null>(null);
  const [deployForm, setDeployForm] = useState({
    projectId: '',
    ecrImageUri: '',
    ecsCluster: 'deployzen-cluster',
    ecsService: '',
    region: 'us-east-1',
    environment: 'production' as ApiEnvScope,
    cpuUnits: 256,
    memoryMb: 512,
    desiredCount: 1,
    containerPort: 3000,
    subnets: '',
    securityGroups: '',
    targetGroupArn: '',
    loadBalancerArn: '',
    certificateArn: '',
    customDomain: '',
    requireHttps: true,
    confirmBillableCharges: false,
  });

  // CloudWatch Monitoring state
  const [selectedMonitorDepId, setSelectedMonitorDepId] = useState('');
  const [monitorData, setMonitorData] = useState<{
    metrics: {
      cpu: Array<{ timestamp: string; average: number; maximum: number }>;
      memory: Array<{ timestamp: string; average: number; maximum: number }>;
    };
    tasks: Array<{
      taskArn: string;
      lastStatus: string;
      desiredStatus: string;
      healthStatus: string;
      cpu: string;
      memory: string;
    }>;
  } | null>(null);
  const [cwLogs, setCwLogs] = useState<Array<{ timestamp: string; logStreamName: string; message: string }>>([]);
  const [cwLogGroup, setCwLogGroup] = useState('');
  const [cwFilter, setCwFilter] = useState('');
  const [loadingMonitor, setLoadingMonitor] = useState(false);

  // Domains, ALB & ACM state
  const [albData, setAlbData] = useState<Awaited<ReturnType<typeof awsApi.listAlb>> | null>(null);
  const [domainsData, setDomainsData] = useState<Awaited<ReturnType<typeof awsApi.listDomains>> | null>(null);
  const [targetHealthResult, setTargetHealthResult] = useState<Awaited<ReturnType<typeof awsApi.targetHealth>> | null>(null);
  const [certForm, setCertForm] = useState({ projectId: '', domainName: '', confirmBillableCharges: false });
  const [requestingCert, setRequestingCert] = useState(false);

  // Costs & Terraform state
  const [costData, setCostData] = useState<Awaited<ReturnType<typeof awsApi.costSummary>> | null>(null);
  const [tfData, setTfData] = useState<Awaited<ReturnType<typeof awsApi.terraformOverview>> | null>(null);
  const [trackedResources, setTrackedResources] = useState<ApiCloudResource[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, deps, costs, tf] = await Promise.all([
        awsApi.status(),
        awsApi.listDeployments(),
        awsApi.costSummary(),
        awsApi.terraformOverview(),
      ]);
      setOverview(ov);
      setRegionInput(ov.region || 'us-east-1');
      if (ov.connection?.roleArn) setRoleArnInput(ov.connection.roleArn);
      setCloudDeployments(deps.cloudDeployments);
      setCostData(costs);
      setTrackedResources(costs.inventory.resources);
      setTfData(tf);

      if (deps.cloudDeployments[0]) {
        setSelectedMonitorDepId((prev) => prev || deps.cloudDeployments[0].id);
      }

      if (ov.connected) {
        const [ecrRes, albRes, domRes] = await Promise.all([
          awsApi.listEcrRepos(ov.region).catch(() => ({ region: ov.region, repositories: [] })),
          awsApi.listAlb(ov.region).catch(() => null),
          awsApi.listDomains(ov.region).catch(() => null),
        ]);
        setEcrRepos(ecrRes.repositories);
        setSelectedEcrRepo((prev) => prev || ecrRes.repositories[0]?.repositoryName || '');
        setAlbData(albRes);
        setDomainsData(domRes);
      } else {
        setEcrRepos([]);
        setAlbData(null);
        setDomainsData(null);
      }
    } catch (err) {
      toast.error('AWS Cloud Error', err instanceof ApiError ? err.message : 'Unable to fetch AWS state');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (projects.length > 0) {
      setEcrForm((p) => (p.projectId ? p : { ...p, projectId: projects[0].id }));
      setCertForm((p) => (p.projectId ? p : { ...p, projectId: projects[0].id }));
      setDeployForm((p) =>
        p.projectId
          ? p
          : {
              ...p,
              projectId: projects[0].id,
              ecsService: `${projects[0].slug}-production-svc`,
              customDomain: `${projects[0].slug}.deployzen.example`,
            }
      );
    }
  }, [projects]);

  useEffect(() => {
    if (!selectedEcrRepo || !overview?.connected) {
      setEcrImages([]);
      return;
    }
    awsApi
      .listEcrImages(selectedEcrRepo, overview.region)
      .then((res) => setEcrImages(res.images))
      .catch(() => setEcrImages([]));
  }, [selectedEcrRepo, overview?.connected, overview?.region]);

  const loadMonitoring = useCallback(
    async (depId: string) => {
      if (!depId) return;
      setLoadingMonitor(true);
      const dep = cloudDeployments.find((d) => d.id === depId);
      try {
        const [mRes, lRes] = await Promise.all([
          awsApi.cloudWatchMetrics(depId).catch(() => null),
          awsApi
            .cloudWatchLogs({
              projectId: dep?.projectId,
              logGroup: dep?.logGroupName || undefined,
              filter: cwFilter || undefined,
              limit: 80,
            })
            .catch(() => null),
        ]);
        if (mRes) setMonitorData({ metrics: mRes.metrics, tasks: mRes.tasks });
        if (lRes) {
          setCwLogGroup(lRes.logGroupName);
          setCwLogs(lRes.events);
        }
      } finally {
        setLoadingMonitor(false);
      }
    },
    [cloudDeployments, cwFilter]
  );

  useEffect(() => {
    if (tab === 'monitoring' && selectedMonitorDepId && overview?.connected) {
      void loadMonitoring(selectedMonitorDepId);
    }
  }, [tab, selectedMonitorDepId, overview?.connected, loadMonitoring]);

  const chartSeries = useMemo(() => {
    if (!monitorData) return [];
    const byTs = new Map<string, { time: string; cpu: number; memory: number }>();
    for (const pt of monitorData.metrics.cpu) {
      const time = new Date(pt.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      byTs.set(pt.timestamp, { time, cpu: pt.average, memory: 0 });
    }
    for (const pt of monitorData.metrics.memory) {
      const cur = byTs.get(pt.timestamp) || {
        time: new Date(pt.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        cpu: 0,
        memory: 0,
      };
      cur.memory = pt.average;
      byTs.set(pt.timestamp, cur);
    }
    return Array.from(byTs.values());
  }, [monitorData]);

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    setConnecting(true);
    try {
      const res = await awsApi.connect({
        region: regionInput,
        roleArn: roleArnInput.trim() || null,
        externalId: externalIdInput.trim() || null,
        environment: 'production',
      });
      toast.success(
        'AWS Connected via STS',
        `Account ${res.identity.accountId} (${res.identity.authMode}) verified in ${regionInput}.`
      );
      await loadAll();
    } catch (err) {
      toast.error('AWS Connection Failed', err instanceof ApiError ? err.message : 'Unable to authenticate');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    try {
      await awsApi.disconnect();
      toast.info('AWS Disconnected', 'Removed AWS connection profile from DeployZen.');
      await loadAll();
    } catch (err) {
      toast.error('Disconnect Failed', err instanceof ApiError ? err.message : 'Failed');
    }
  };

  const handlePushEcr = async (e: React.FormEvent) => {
    e.preventDefault();
    setPushingEcr(true);
    try {
      const res = await awsApi.pushEcr({
        projectId: ecrForm.projectId,
        repositoryName: ecrForm.repositoryName.trim() || undefined,
        tag: ecrForm.tag.trim() || 'latest',
        region: regionInput,
        confirmBillableCharges: ecrForm.confirmBillableCharges,
      });
      toast.success('Pushed to Amazon ECR', `${res.ecrImageUri} (${res.digest.slice(0, 18)})`);
      setEcrModalOpen(false);
      await loadAll();
    } catch (err) {
      toast.error('ECR Push Failed', err instanceof ApiError ? err.message : 'Push blocked or failed');
    } finally {
      setPushingEcr(false);
    }
  };

  const handleDeployEcs = async (dryRun: boolean) => {
    setDeployingEcs(true);
    try {
      const payload = {
        projectId: deployForm.projectId,
        ecrImageUri: deployForm.ecrImageUri.trim() || undefined,
        ecsCluster: deployForm.ecsCluster.trim() || 'deployzen-cluster',
        ecsService: deployForm.ecsService.trim() || undefined,
        region: deployForm.region,
        environment: deployForm.environment,
        cpuUnits: deployForm.cpuUnits,
        memoryMb: deployForm.memoryMb,
        desiredCount: deployForm.desiredCount,
        containerPort: deployForm.containerPort,
        subnets: deployForm.subnets.split(',').map((s) => s.trim()).filter(Boolean),
        securityGroups: deployForm.securityGroups.split(',').map((s) => s.trim()).filter(Boolean),
        targetGroupArn: deployForm.targetGroupArn.trim() || undefined,
        loadBalancerArn: deployForm.loadBalancerArn.trim() || undefined,
        certificateArn: deployForm.certificateArn.trim() || undefined,
        customDomain: deployForm.customDomain.trim() || undefined,
        requireHttps: deployForm.requireHttps,
        confirmBillableCharges: deployForm.confirmBillableCharges,
        dryRun,
      };
      const res = await awsApi.deployEcs(payload);
      if (res.dryRun && res.preflight) {
        setDryRunPreview(res.preflight);
        toast.info('Preflight Plan Generated', 'Review billable AWS resources before confirming deployment.');
      } else if (res.cloudDeployment) {
        toast.success(
          'ECS Deployment Triggered',
          `${res.cloudDeployment.ecsService}: ${res.cloudDeployment.deploymentStatus}`
        );
        if (res.warnings?.length) {
          toast.warning('HTTPS Verification Notice', res.warnings[0]);
        }
        setDeployModalOpen(false);
        setDryRunPreview(null);
        await loadAll();
      }
    } catch (err) {
      toast.error('ECS Deploy Failed', err instanceof ApiError ? err.message : 'Unable to deploy');
    } finally {
      setDeployingEcs(false);
    }
  };

  const handleRequestCert = async (e: React.FormEvent) => {
    e.preventDefault();
    setRequestingCert(true);
    try {
      const res = await awsApi.requestCert({
        projectId: certForm.projectId,
        domainName: certForm.domainName,
        region: regionInput,
        confirmBillableCharges: certForm.confirmBillableCharges,
      });
      toast.success('ACM Certificate Requested', `Status: ${res.certificate.status}`);
      await loadAll();
    } catch (err) {
      toast.error('Certificate Error', err instanceof ApiError ? err.message : 'Unable to request cert');
    } finally {
      setRequestingCert(false);
    }
  };

  if (loading && !overview) {
    return (
      <div className="space-y-6">
        <div className="h-36 animate-pulse rounded-2xl border border-slate-800 bg-[#0d1527]" />
        <CardGridSkeleton count={4} />
      </div>
    );
  }

  const perms = overview?.connection?.validatedPermissions;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="space-y-6"
    >
      {/* Header & Cost Awareness Warning */}
      <div className="dz-card p-6 space-y-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-indigo-500/30 bg-indigo-500/12 text-indigo-300">
              <Cloud className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg font-semibold text-white">AWS Cloud Infrastructure</h2>
                {overview?.connected && overview.connection ? (
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium',
                      cloudStatusPill(overview.connection.connectionStatus)
                    )}
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-current" />
                    {overview.connection.connectionStatus} · Account {overview.connection.accountIdentifier}
                  </span>
                ) : (
                  <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[11px] text-slate-300">
                    Not Connected
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-400">
                {overview?.connected && overview.connection
                  ? `Caller: ${overview.connection.callerArn} · Auth: ${overview.connection.authMode} (zero stored IAM secret keys)`
                  : 'Connect using AWS SDK IAM Role (STS AssumeRole), ECS Task Role, or AWS SSO credentials. Root credentials are strictly blocked.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={loadAll}>
              Refresh AWS
            </Button>
            {overview?.connected && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<UploadCloud className="h-3.5 w-3.5" />}
                  onClick={() => setEcrModalOpen(true)}
                >
                  Push Image to ECR
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  icon={<Play className="h-3.5 w-3.5" />}
                  onClick={() => setDeployModalOpen(true)}
                >
                  Deploy to ECS Fargate
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  icon={<Unlink className="h-3.5 w-3.5" />}
                  onClick={() => setDisconnectOpen(true)}
                >
                  Disconnect
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Connect Form */}
        <form
          onSubmit={handleConnect}
          className="grid gap-3 rounded-xl border border-slate-800/80 bg-[#0a101f] p-4 lg:grid-cols-12"
        >
          <div className="lg:col-span-3">
            <label className="mb-1 block text-[11px] font-medium text-slate-400">AWS Region</label>
            <select
              value={regionInput}
              onChange={(e) => setRegionInput(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-700 bg-[#080e1d] px-2.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
            >
              {AWS_REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div className="lg:col-span-4">
            <label className="mb-1 block text-[11px] font-medium text-slate-400">
              IAM Role ARN (optional STS AssumeRole)
            </label>
            <input
              value={roleArnInput}
              onChange={(e) => setRoleArnInput(e.target.value)}
              placeholder="arn:aws:iam::123456789012:role/deployzen-deployer"
              className="h-9 w-full rounded-lg border border-slate-700 bg-[#080e1d] px-3 font-mono text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div className="lg:col-span-3">
            <label className="mb-1 block text-[11px] font-medium text-slate-400">
              STS External ID (optional)
            </label>
            <input
              value={externalIdInput}
              onChange={(e) => setExternalIdInput(e.target.value)}
              placeholder="deployzen-external-id"
              className="h-9 w-full rounded-lg border border-slate-700 bg-[#080e1d] px-3 font-mono text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div className="flex items-end lg:col-span-2">
            <Button type="submit" variant="primary" size="sm" loading={connecting} className="h-9 w-full">
              {overview?.connected ? 'Re-Verify STS' : 'Connect AWS'}
            </Button>
          </div>
        </form>

        {/* Cost Warning Banner */}
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/25 bg-amber-500/8 px-4 py-3 text-xs text-amber-200">
          <DollarSign className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div className="space-y-1">
            <p className="font-semibold text-amber-100">
              AWS Billing & Cost Safety Notice
            </p>
            <p className="text-amber-200/85">
              ECS Fargate tasks, ALBs, Route 53 hosted zones, ECR storage past 500 MB, and CloudWatch Logs may incur ongoing AWS charges. DeployZen never provisions billable resources automatically without your confirmation.
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-t border-slate-800/80 pt-4">
          {[
            { id: 'overview', label: 'AWS Overview & ECR', icon: Server },
            { id: 'deployments', label: 'ECS Cloud Deployments', icon: Box },
            { id: 'monitoring', label: 'CloudWatch Monitoring', icon: Activity },
            { id: 'domains', label: 'ALB, Domains & HTTPS', icon: Lock },
            { id: 'infra', label: 'Terraform & Cost Governance', icon: FileCode2 },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as typeof tab)}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition',
                  tab === item.id
                    ? 'border border-indigo-500/35 bg-indigo-500/15 text-indigo-200'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-white'
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab 1: Overview & ECR */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card padding="sm">
              <p className="text-xs text-slate-400">Active Region</p>
              <p className="mt-1.5 text-xl font-bold text-white">{overview?.region || 'us-east-1'}</p>
            </Card>
            <Card padding="sm">
              <p className="text-xs text-slate-400">Live ECS Clusters / Services</p>
              <p className="mt-1.5 text-xl font-bold text-indigo-300">
                {overview?.counts.liveClusters ?? 0} / {overview?.counts.liveServices ?? 0}
              </p>
            </Card>
            <Card padding="sm">
              <p className="text-xs text-slate-400">ECR Repositories</p>
              <p className="mt-1.5 text-xl font-bold text-emerald-300">
                {overview?.counts.liveEcrRepos ?? 0}
              </p>
            </Card>
            <Card padding="sm">
              <p className="text-xs text-slate-400">Tracked Cloud Resources</p>
              <p className="mt-1.5 text-xl font-bold text-violet-300">
                {overview?.counts.trackedResources ?? 0}
              </p>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* IAM Permissions Card */}
            <div className="dz-card p-6 lg:col-span-5 space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                <ShieldCheck className="h-4 w-4 text-indigo-400" />
                Least-Privilege IAM Validation
              </h3>
              {!overview?.connected ? (
                <p className="text-xs text-slate-400">
                  Connect AWS STS above to validate least-privilege permissions for ECR, ECS, ALB, ACM, and CloudWatch.
                </p>
              ) : (
                <div className="space-y-3 text-xs">
                  <p className="text-slate-300">
                    Method: <span className="font-mono text-indigo-300">{perms?.method || 'dry_probe'}</span> ·
                    Granted: <span className="text-emerald-300">{perms?.grantedActions?.length ?? 0}</span> ·
                    Missing: <span className="text-rose-300">{perms?.missingActions?.length ?? 0}</span>
                  </p>
                  {perms?.warnings?.map((w, i) => (
                    <div key={i} className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-200">
                      {w}
                    </div>
                  ))}
                  <div className="flex flex-wrap gap-1.5">
                    {(perms?.grantedActions ?? []).slice(0, 10).map((act) => (
                      <span
                        key={act}
                        className="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300"
                      >
                        {act}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Amazon ECR Repositories & Images */}
            <div className="dz-card p-6 lg:col-span-7 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-white">Amazon ECR Repositories & Images</h3>
                  <p className="text-xs text-slate-400">
                    Authenticated securely via temporary ECR tokens piped to <code className="text-indigo-300">--password-stdin</code>.
                  </p>
                </div>
                {overview?.connected && (
                  <Button variant="secondary" size="xs" onClick={() => setEcrModalOpen(true)}>
                    Push Project Image
                  </Button>
                )}
              </div>

              {ecrRepos.length === 0 ? (
                <EmptyState
                  icon={<Box className="h-5 w-5" />}
                  title="No ECR repositories listed"
                  description="Connect AWS or push a Phase 3/4 built image to create your first private Amazon ECR repository."
                />
              ) : (
                <div className="space-y-3">
                  <select
                    value={selectedEcrRepo}
                    onChange={(e) => setSelectedEcrRepo(e.target.value)}
                    className="h-9 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white focus:border-indigo-500 focus:outline-none"
                  >
                    {ecrRepos.map((r) => (
                      <option key={r.repositoryName} value={r.repositoryName}>
                        {r.repositoryUri}
                      </option>
                    ))}
                  </select>

                  <div className="divide-y divide-slate-800 overflow-hidden rounded-xl border border-slate-800 bg-[#0a101f]">
                    {ecrImages.length === 0 ? (
                      <p className="p-4 text-xs text-slate-400">No images pushed to {selectedEcrRepo} yet.</p>
                    ) : (
                      ecrImages.map((img, i) => (
                        <div key={img.imageDigest || i} className="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                          <div className="min-w-0">
                            <p className="font-mono font-medium text-indigo-300">
                              {img.imageTags.join(', ')}
                            </p>
                            <p className="truncate font-mono text-[11px] text-slate-400">{img.imageDigest}</p>
                          </div>
                          <span className="shrink-0 font-mono text-slate-400">
                            {(img.imageSizeInBytes / (1024 * 1024)).toFixed(1)} MB
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Cloud Deployments (ECS Fargate) */}
      {tab === 'deployments' && (
        <div className="dz-card p-6 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">AWS ECS Fargate Cloud Deployments</h3>
              <p className="text-xs text-slate-400">
                Production deployments enforce ACM SSL + ALB HTTPS listener verification before marking active.
              </p>
            </div>
            <Button
              variant="primary"
              size="sm"
              disabled={!overview?.connected}
              icon={<Play className="h-3.5 w-3.5" />}
              onClick={() => setDeployModalOpen(true)}
            >
              Deploy to ECS Fargate
            </Button>
          </div>

          {cloudDeployments.length === 0 ? (
            <EmptyState
              icon={<Cloud className="h-5 w-5" />}
              title="No AWS Cloud Deployments yet"
              description="Preview a deployment plan or push an image to ECR and launch your first ECS Fargate service."
            />
          ) : (
            <div className="space-y-3">
              {cloudDeployments.map((cd) => (
                <div
                  key={cd.id}
                  className="rounded-xl border border-slate-800/90 bg-[#0a101f] p-4 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-white">
                        {cd.project?.name || cd.ecsService}
                      </span>
                      <EnvBadge env={cd.environment} />
                      <span className={cn('rounded-full border px-2 py-0.5 text-[10px] font-medium', cloudStatusPill(cd.deploymentStatus))}>
                        {cd.deploymentStatus}
                      </span>
                      {cd.httpsVerified ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-300">
                          <Lock className="h-3 w-3" /> HTTPS Verified
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-300">
                          <ShieldAlert className="h-3 w-3" /> HTTPS Unverified
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-[11px] text-slate-400">
                      Region: {cd.region} · Cluster: {cd.ecsCluster} · Service: {cd.ecsService} · Tasks: {cd.runningCount}/{cd.desiredCount} ({cd.cpuUnits} CPU / {cd.memoryMb} MiB)
                    </p>
                    {cd.deploymentUrl && (
                      <a
                        href={cd.deploymentUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-xs text-indigo-300 hover:underline"
                      >
                        {cd.deploymentUrl}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {cd.failureReason && (
                      <p className="text-xs text-amber-300">{cd.failureReason}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!cd.httpsVerified && cd.certificateArn && (
                      <Button
                        variant="secondary"
                        size="xs"
                        icon={<CheckCircle2 className="h-3 w-3" />}
                        onClick={async () => {
                          try {
                            await awsApi.verifyHttps(cd.id);
                            toast.success('HTTPS Verified', 'Deployment marked Active for production HTTPS.');
                            await loadAll();
                          } catch (err) {
                            toast.error('HTTPS Gate Blocked', err instanceof ApiError ? err.message : 'Not issued');
                          }
                        }}
                      >
                        Verify HTTPS
                      </Button>
                    )}
                    {cd.previousTaskDef && (
                      <Button
                        variant="secondary"
                        size="xs"
                        icon={<RotateCcw className="h-3 w-3" />}
                        onClick={async () => {
                          try {
                            await awsApi.rollbackDeployment(cd.id);
                            toast.info('Rolled Back', `Reverted ${cd.ecsService} to previous task definition.`);
                            await loadAll();
                          } catch (err) {
                            toast.error('Rollback Failed', err instanceof ApiError ? err.message : 'Failed');
                          }
                        }}
                      >
                        Rollback
                      </Button>
                    )}
                    {cd.desiredCount > 0 && (
                      <Button
                        variant="outline"
                        size="xs"
                        icon={<Square className="h-3 w-3" />}
                        onClick={async () => {
                          try {
                            await awsApi.stopDeployment(cd.id);
                            toast.info('Service Stopped', 'Scaled desired tasks to 0 to pause compute spend.');
                            await loadAll();
                          } catch (err) {
                            toast.error('Stop Failed', err instanceof ApiError ? err.message : 'Failed');
                          }
                        }}
                      >
                        Scale to 0
                      </Button>
                    )}
                    <Button
                      variant="primary"
                      size="xs"
                      onClick={() => {
                        setSelectedMonitorDepId(cd.id);
                        setTab('monitoring');
                      }}
                    >
                      Monitor
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: CloudWatch Monitoring */}
      {tab === 'monitoring' && (
        <div className="space-y-6">
          <div className="dz-card p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <Cpu className="h-4 w-4 text-indigo-400" />
              <select
                value={selectedMonitorDepId}
                onChange={(e) => setSelectedMonitorDepId(e.target.value)}
                className="h-9 rounded-xl border border-slate-700 bg-[#0a101f] px-3 text-xs text-white focus:border-indigo-500 focus:outline-none"
              >
                {cloudDeployments.map((cd) => (
                  <option key={cd.id} value={cd.id}>
                    {cd.ecsService} ({cd.ecsCluster} · {cd.region})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <input
                value={cwFilter}
                onChange={(e) => setCwFilter(e.target.value)}
                placeholder="CloudWatch filter pattern..."
                className="h-9 rounded-xl border border-slate-700 bg-[#0a101f] px-3 text-xs text-white placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
              <Button
                variant="secondary"
                size="sm"
                loading={loadingMonitor}
                onClick={() => loadMonitoring(selectedMonitorDepId)}
              >
                Query CloudWatch
              </Button>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="dz-card p-5 lg:col-span-7">
              <h3 className="mb-3 text-sm font-semibold text-white">ECS CPU & Memory Utilization (%)</h3>
              {chartSeries.length === 0 ? (
                <p className="py-12 text-center text-xs text-slate-500">
                  Connect AWS and select an active ECS service to stream CloudWatch metrics.
                </p>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartSeries}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="time" stroke="#64748b" fontSize={11} />
                      <YAxis stroke="#64748b" fontSize={11} unit="%" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0a101f',
                          borderColor: '#334155',
                          borderRadius: '0.75rem',
                          fontSize: '12px',
                        }}
                      />
                      <Area type="monotone" dataKey="cpu" name="CPU %" stroke="#6366f1" fill="#6366f1" fillOpacity={0.2} />
                      <Area type="monotone" dataKey="memory" name="Memory %" stroke="#a855f7" fill="#a855f7" fillOpacity={0.18} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="dz-card p-5 lg:col-span-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">Running ECS Tasks</h3>
              {!monitorData?.tasks?.length ? (
                <p className="text-xs text-slate-400">No active Fargate tasks returned for this service.</p>
              ) : (
                <div className="space-y-2">
                  {monitorData.tasks.map((t) => (
                    <div key={t.taskArn} className="rounded-xl border border-slate-800 bg-[#0a101f] p-3 text-xs">
                      <p className="truncate font-mono text-indigo-300">{t.taskArn.split('/').pop()}</p>
                      <p className="mt-1 text-slate-400">
                        Status: <span className="text-white">{t.lastStatus}</span> · Health:{' '}
                        <span className="text-emerald-300">{t.healthStatus}</span> · {t.cpu} CPU / {t.memory} MiB
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="dz-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-800 bg-[#0a101f] px-4 py-3 text-xs">
              <span className="flex items-center gap-2 font-semibold text-white">
                <Terminal className="h-4 w-4 text-indigo-400" />
                CloudWatch Logs ({cwLogGroup || '/ecs/deployzen'})
              </span>
              <span className="text-slate-400">{cwLogs.length} events</span>
            </div>
            <div className="h-64 overflow-y-auto bg-[#060a14] p-4 font-mono text-[12px] leading-relaxed">
              {cwLogs.length === 0 ? (
                <p className="text-slate-500">No CloudWatch log events fetched yet.</p>
              ) : (
                cwLogs.map((ev, i) => (
                  <div key={i} className="flex gap-3 py-0.5">
                    <span className="shrink-0 text-slate-600">{new Date(ev.timestamp).toLocaleTimeString()}</span>
                    <span className="text-slate-300 break-all">{ev.message}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: ALB, Domains & HTTPS */}
      {tab === 'domains' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="dz-card p-6 lg:col-span-6 space-y-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Globe2 className="h-4 w-4 text-indigo-400" />
              Application Load Balancers & Target Health
            </h3>
            {!albData?.loadBalancers?.length ? (
              <p className="text-xs text-slate-400">
                No ALBs discovered in {overview?.region}. Provision an ALB with Terraform or select an existing VPC ALB.
              </p>
            ) : (
              <div className="space-y-3">
                {albData.loadBalancers.map((lb) => (
                  <div key={lb.arn} className="rounded-xl border border-slate-800 bg-[#0a101f] p-3.5 text-xs">
                    <p className="font-semibold text-white">{lb.name}</p>
                    <p className="mt-0.5 font-mono text-indigo-300">{lb.dnsName}</p>
                    <p className="mt-0.5 text-slate-400">
                      Scheme: {lb.scheme} · State: {lb.state}
                    </p>
                  </div>
                ))}
                {albData.targetGroups.map((tg) => (
                  <div key={tg.arn} className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0a101f] p-3 text-xs">
                    <div>
                      <p className="font-medium text-white">{tg.name}</p>
                      <p className="text-slate-400">
                        Port {tg.port} · Health: {tg.healthCheckPath}
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={async () => {
                        const res = await awsApi.targetHealth(tg.arn, overview?.region);
                        setTargetHealthResult(res);
                      }}
                    >
                      Check Health
                    </Button>
                  </div>
                ))}
                {targetHealthResult && (
                  <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-3 text-xs text-indigo-100">
                    Healthy: {targetHealthResult.healthyCount} · Unhealthy: {targetHealthResult.unhealthyCount} · Initial:{' '}
                    {targetHealthResult.initialCount}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="dz-card p-6 lg:col-span-6 space-y-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Lock className="h-4 w-4 text-emerald-400" />
              AWS Certificate Manager (SSL/TLS)
            </h3>

            <form onSubmit={handleRequestCert} className="space-y-3 rounded-xl border border-slate-800 bg-[#0a101f] p-4">
              <div className="grid gap-2 sm:grid-cols-2">
                <select
                  value={certForm.projectId}
                  onChange={(e) => setCertForm((p) => ({ ...p, projectId: e.target.value }))}
                  className="h-9 rounded-lg border border-slate-700 bg-[#080e1d] px-2.5 text-xs text-white"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <input
                  required
                  value={certForm.domainName}
                  onChange={(e) => setCertForm((p) => ({ ...p, domainName: e.target.value }))}
                  placeholder="app.yourdomain.com"
                  className="h-9 rounded-lg border border-slate-700 bg-[#080e1d] px-3 text-xs text-white"
                />
              </div>
              <label className="flex items-center gap-2 text-[11px] text-slate-300">
                <input
                  type="checkbox"
                  checked={certForm.confirmBillableCharges}
                  onChange={(e) => setCertForm((p) => ({ ...p, confirmBillableCharges: e.target.checked }))}
                />
                Confirm domain certificate request (Public ACM certificates are free for ALB; Route 53 zones cost ~$0.50/mo)
              </label>
              <Button type="submit" variant="primary" size="xs" loading={requestingCert}>
                Request ACM TLS Certificate
              </Button>
            </form>

            {domainsData?.certificates?.map((c) => (
              <div key={c.certificateArn} className="rounded-xl border border-slate-800 bg-[#0a101f] p-3.5 text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">{c.domainName}</span>
                  <span className={cn('rounded-full border px-2 py-0.5 text-[10px]', cloudStatusPill(c.status))}>
                    {c.status}
                  </span>
                </div>
                {c.validationRecords.map((vr, i) => (
                  <div key={i} className="flex items-center justify-between gap-2 rounded bg-[#080e1d] p-2 font-mono text-[10px] text-slate-300">
                    <span className="truncate">
                      {vr.type} {vr.name} → {vr.value}
                    </span>
                    <CopyButton value={`${vr.name} ${vr.value}`} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 5: Terraform & Cost Governance */}
      {tab === 'infra' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="dz-card p-6 lg:col-span-6 space-y-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <FileCode2 className="h-4 w-4 text-indigo-400" />
              Modular Terraform Infrastructure ({tfData?.rootPath})
            </h3>
            <p className="rounded-xl border border-indigo-500/25 bg-indigo-500/10 p-3 text-xs text-indigo-100">
              {tfData?.safetyNotice}
            </p>
            <div className="space-y-2 text-xs">
              <p className="text-slate-400">
                Modules ({tfData?.modules.length ?? 0}):{' '}
                <span className="font-mono text-indigo-300">{tfData?.modules.join(', ')}</span>
              </p>
              <p className="text-slate-400">
                Environments:{' '}
                <span className="font-mono text-emerald-300">{tfData?.environments.join(', ')}</span>
              </p>
              <p className="text-slate-400">
                Validation:{' '}
                <span className="text-white">{tfData?.validationStatus.message}</span>
              </p>
            </div>

            <div className="space-y-2 pt-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Tracked Cloud Resources ({trackedResources.length})
              </h4>
              {trackedResources.map((r) => (
                <div key={r.id} className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0a101f] px-3 py-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-mono text-white truncate">{r.resourceIdentifier}</p>
                    <p className="text-[11px] text-slate-400">
                      {r.resourceType} · {r.region}
                    </p>
                  </div>
                  <span className="text-[11px] text-emerald-300">{r.status}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="dz-card p-6 lg:col-span-6 space-y-4">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <DollarSign className="h-4 w-4 text-amber-400" />
              Cost Governance & Budgets
            </h3>
            <p className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-xs text-amber-200">
              {costData?.disclaimer}
            </p>
            {costData?.budgets.accessible ? (
              <div className="space-y-2">
                {costData.budgets.budgets.map((b) => (
                  <div key={b.budgetName} className="rounded-xl border border-slate-800 bg-[#0a101f] p-3 text-xs">
                    <p className="font-semibold text-white">{b.budgetName}</p>
                    <p className="text-slate-400">
                      Actual: {b.actualSpend} {b.limitUnit} / Limit: {b.limitAmount} {b.limitUnit} (Forecast:{' '}
                      {b.forecastedSpend})
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400">{costData?.budgets.note}</p>
            )}

            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Cleanup & Optimization Recommendations (Manual Approval Required)
              </h4>
              {costData?.recommendations.length === 0 ? (
                <p className="text-xs text-slate-400">No active billable services flagged.</p>
              ) : (
                costData?.recommendations.map((rec, i) => (
                  <div key={i} className="rounded-xl border border-slate-800 bg-[#0a101f] p-3 text-xs">
                    <p className="font-medium text-white flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                      {rec.resource}
                    </p>
                    <p className="mt-1 text-slate-400">{rec.action}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Push Image to ECR Modal */}
      <Modal
        open={ecrModalOpen}
        onClose={() => setEcrModalOpen(false)}
        title="Push Docker Image to Amazon ECR"
        description="Tags your locally built project container image and pushes it via secure stdin ECR authentication."
        size="md"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setEcrModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="ecr-push-form" variant="primary" size="sm" loading={pushingEcr}>
              Push to ECR
            </Button>
          </>
        }
      >
        <form id="ecr-push-form" onSubmit={handlePushEcr} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">Project</label>
            <select
              value={ecrForm.projectId}
              onChange={(e) => setEcrForm((p) => ({ ...p, projectId: e.target.value }))}
              className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 text-xs text-white"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.framework})
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Repository Name (optional)</label>
              <input
                value={ecrForm.repositoryName}
                onChange={(e) => setEcrForm((p) => ({ ...p, repositoryName: e.target.value }))}
                placeholder="deployzen/my-app"
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Image Tag</label>
              <input
                value={ecrForm.tag}
                onChange={(e) => setEcrForm((p) => ({ ...p, tag: e.target.value }))}
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white"
              />
            </div>
          </div>
          <label className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-100">
            <input
              type="checkbox"
              checked={ecrForm.confirmBillableCharges}
              onChange={(e) => setEcrForm((p) => ({ ...p, confirmBillableCharges: e.target.checked }))}
              className="mt-0.5"
            />
            I understand Amazon ECR private storage exceeding 500 MB/month Free Tier incurs storage fees (~$0.10/GB-mo).
          </label>
        </form>
      </Modal>

      {/* Deploy to AWS ECS Fargate Modal */}
      <Modal
        open={deployModalOpen}
        onClose={() => setDeployModalOpen(false)}
        title="Deploy Container to Amazon ECS Fargate"
        description="Preview resource charges first with Dry Run, then confirm explicitly to register Fargate tasks."
        size="lg"
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setDeployModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="secondary" size="sm" loading={deployingEcs} onClick={() => void handleDeployEcs(true)}>
              Dry Run / Preview Plan
            </Button>
            <Button variant="primary" size="sm" loading={deployingEcs} onClick={() => void handleDeployEcs(false)}>
              Confirm & Deploy ECS
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Project</label>
              <select
                value={deployForm.projectId}
                onChange={(e) => {
                  const p = projects.find((pr) => pr.id === e.target.value);
                  setDeployForm((prev) => ({
                    ...prev,
                    projectId: e.target.value,
                    ecsService: p ? `${p.slug}-${prev.environment}-svc` : prev.ecsService,
                    customDomain: p ? `${p.slug}.deployzen.example` : prev.customDomain,
                  }));
                }}
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 text-xs text-white"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Environment</label>
              <select
                value={deployForm.environment}
                onChange={(e) => setDeployForm((p) => ({ ...p, environment: e.target.value as ApiEnvScope }))}
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 text-xs text-white"
              >
                <option value="production">Production (HTTPS Required)</option>
                <option value="preview">Preview</option>
                <option value="development">Development</option>
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">ECS Cluster</label>
              <input
                value={deployForm.ecsCluster}
                onChange={(e) => setDeployForm((p) => ({ ...p, ecsCluster: e.target.value }))}
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">ECS Service Name</label>
              <input
                value={deployForm.ecsService}
                onChange={(e) => setDeployForm((p) => ({ ...p, ecsService: e.target.value }))}
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Fargate CPU</label>
              <select
                value={deployForm.cpuUnits}
                onChange={(e) => setDeployForm((p) => ({ ...p, cpuUnits: Number(e.target.value) }))}
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 text-xs text-white"
              >
                <option value={256}>256 (0.25 vCPU)</option>
                <option value={512}>512 (0.5 vCPU)</option>
                <option value={1024}>1024 (1 vCPU)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Memory (MiB)</label>
              <select
                value={deployForm.memoryMb}
                onChange={(e) => setDeployForm((p) => ({ ...p, memoryMb: Number(e.target.value) }))}
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 text-xs text-white"
              >
                <option value={512}>512 MiB</option>
                <option value={1024}>1024 MiB</option>
                <option value={2048}>2048 MiB</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Desired Tasks</label>
              <input
                type="number"
                min={0}
                max={10}
                value={deployForm.desiredCount}
                onChange={(e) => setDeployForm((p) => ({ ...p, desiredCount: Number(e.target.value) }))}
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 text-xs text-white"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">ECR Image URI (optional if pushed)</label>
              <input
                value={deployForm.ecrImageUri}
                onChange={(e) => setDeployForm((p) => ({ ...p, ecrImageUri: e.target.value }))}
                placeholder="123456789012.dkr.ecr.us-east-1.amazonaws.com/..."
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">Custom Domain / Subdomain</label>
              <input
                value={deployForm.customDomain}
                onChange={(e) => setDeployForm((p) => ({ ...p, customDomain: e.target.value }))}
                className="h-9.5 w-full rounded-xl border border-slate-700 bg-[#0a101f] px-3 font-mono text-xs text-white"
              />
            </div>
          </div>

          {dryRunPreview && (
            <div className="rounded-xl border border-indigo-500/35 bg-indigo-500/10 p-3 text-xs space-y-1">
              <p className="font-semibold text-indigo-200">Preflight Resource Preview ({dryRunPreview.region})</p>
              <ul className="list-disc pl-4 text-slate-300">
                {dryRunPreview.billableResources.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
              <p className="text-amber-300">{dryRunPreview.costNotice}</p>
            </div>
          )}

          <label className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-100">
            <input
              type="checkbox"
              checked={deployForm.confirmBillableCharges}
              onChange={(e) => setDeployForm((p) => ({ ...p, confirmBillableCharges: e.target.checked }))}
              className="mt-0.5"
            />
            I acknowledge ECS Fargate tasks, Load Balancers, and CloudWatch Logs accrue ongoing AWS charges until stopped/destroyed.
          </label>
        </div>
      </Modal>

      <ConfirmDialog
        open={disconnectOpen}
        onClose={() => setDisconnectOpen(false)}
        onConfirm={handleDisconnect}
        title="Disconnect AWS Account Profile?"
        description="Removes your AWS IAM Role / region link from DeployZen. Running AWS resources in your AWS account are NEVER automatically deleted."
        confirmLabel="Disconnect Profile"
      />
    </motion.div>
  );
}
