import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_SETTINGS, INITIAL_API_TOKENS } from '../data/mockData';
import {
  containersApi,
  dashboardApi,
  deploymentsApi,
  dockerApi,
  envApi,
  projectsApi,
  type ApiActivity,
  type ApiContainer,
  type ApiDashboardStats,
  type ApiDeployment,
  type ApiDeploymentStatus,
  type ApiDockerSystemStatus,
  type ApiEnvScope,
  type ApiEnvVariable,
  type ApiProject,
} from '../services/api';
import { ApiError } from '../services/apiClient';
import type {
  ActivityEvent,
  ApiToken,
  BuildLogLine,
  BuildStage,
  Deployment,
  DeploymentStageStep,
  DeploymentStatus,
  EnvironmentType,
  EnvVariable,
  Framework,
  NotificationItem,
  Project,
  ProjectStatus,
  UserSettings,
} from '../types';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

const SETTINGS_STORAGE_KEY = 'deployzen_ui_settings_v2';

const KNOWN_FRAMEWORKS: Framework[] = [
  'Next.js',
  'React',
  'Vite',
  'Express',
  'Node.js',
  'Static',
  'FastAPI',
  'Go',
  'Docker',
  'Astro',
];

function asFramework(value: string): Framework {
  return KNOWN_FRAMEWORKS.includes(value as Framework) ? (value as Framework) : 'Node.js';
}

function formatRelativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 'recently';
  const diffSec = Math.max(0, Math.floor((Date.now() - then) / 1000));
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function mapDeploymentStatus(status: ApiDeploymentStatus): DeploymentStatus {
  switch (status) {
    case 'Success':
      return 'ready';
    case 'Failed':
      return 'failed';
    case 'Canceled':
      return 'canceled';
    case 'SourceRetrieval':
    case 'Configuration':
    case 'DockerBuild':
    case 'ImageValidation':
    case 'ContainerStartup':
    case 'HealthCheck':
    case 'Building':
    case 'Deploying':
      return 'building';
    case 'Queued':
    default:
      return 'queued';
  }
}

const DOCKER_PIPELINE_STAGES: BuildStage[] = [
  'SourceRetrieval',
  'Configuration',
  'DockerBuild',
  'ImageValidation',
  'ContainerStartup',
  'HealthCheck',
];

function mapStages(
  status: ApiDeploymentStatus,
  totalDuration: number,
  failingStage?: string | null
): DeploymentStageStep[] {
  const stepDur = totalDuration > 0 ? Math.max(1, Math.round(totalDuration / 6)) : 0;
  if (status === 'Success') {
    return DOCKER_PIPELINE_STAGES.map((stage) => ({
      stage,
      status: 'completed',
      durationSec: stepDur,
    }));
  }

  if (status === 'Failed' || status === 'Canceled') {
    const failIdx = failingStage
      ? DOCKER_PIPELINE_STAGES.indexOf(failingStage as BuildStage)
      : 2;
    const resolvedFailIdx = failIdx >= 0 ? failIdx : 2;
    return DOCKER_PIPELINE_STAGES.map((stage, i) => ({
      stage,
      status:
        i < resolvedFailIdx
          ? 'completed'
          : i === resolvedFailIdx
            ? 'failed'
            : 'pending',
      durationSec: i <= resolvedFailIdx ? stepDur : 0,
    }));
  }

  const activeIdxMap: Partial<Record<ApiDeploymentStatus, number>> = {
    SourceRetrieval: 0,
    Configuration: 1,
    DockerBuild: 2,
    Building: 2,
    ImageValidation: 3,
    ContainerStartup: 4,
    Deploying: 4,
    HealthCheck: 5,
  };
  const activeIdx = activeIdxMap[status] ?? -1;

  return DOCKER_PIPELINE_STAGES.map((stage, i) => ({
    stage,
    status: i < activeIdx ? 'completed' : i === activeIdx ? 'running' : 'pending',
    durationSec: i <= activeIdx ? stepDur : 0,
  }));
}

function mapApiProject(p: ApiProject): Project {
  const last = p.stats?.lastDeployment ?? null;
  let status: ProjectStatus = 'healthy';
  if (last?.status === 'Failed') status = 'degraded';
  else if (
    last?.status &&
    !['Success', 'Failed', 'Canceled'].includes(last.status)
  ) {
    status = 'building';
  }

  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    description: p.description || '',
    repo: p.repositoryUrl.replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/\.git$/i, ''),
    branch: p.branch,
    framework: asFramework(p.framework),
    status,
    region: p.region,
    url: last?.deploymentUrl || `/apps/${p.slug}`,
    lastDeployedAt: last ? formatRelativeTime(last.createdAt) : 'Not deployed yet',
    lastCommitMessage: last?.commitMessage || 'Initial repository connection',
    lastCommitHash: last?.commitHash?.slice(0, 7) || '—',
    avgBuildDurationSec: p.stats?.avgBuildDuration ?? 0,
    successRate: p.stats?.successRate ?? 100,
    totalDeployments: p.stats?.totalDeployments ?? 0,
    autoDeploy: p.autoDeploy,
    buildCommand: p.buildCommand,
    startCommand: p.startCommand,
    outputDir: p.outputDir,
    dockerfilePath: p.dockerfilePath,
    healthCheckPath: p.healthCheckPath,
    nodeVersion: p.framework === 'FastAPI' ? 'Python 3.12' : p.framework === 'Go' ? 'Go 1.23' : 'Node 20',
    monthlyRequests: '—',
    uptimePercent: status === 'degraded' ? 98.9 : 99.98,
    createdAt: p.createdAt.slice(0, 10),
    dockerImages: p.dockerImages ?? [],
  };
}

function mapApiDeployment(d: ApiDeployment): Deployment {
  const initials = (d.author || 'DZ')
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return {
    id: d.id,
    projectId: d.projectId,
    projectName: d.project?.name || 'Unknown Project',
    projectSlug: d.project?.slug || 'project',
    framework: asFramework(d.project?.framework || 'Node.js'),
    environment: d.environment,
    status: mapDeploymentStatus(d.status),
    rawStatus: d.status,
    commitHash: d.commitHash.slice(0, 7),
    commitMessage: d.commitMessage,
    branch: d.branch,
    author: d.author,
    authorInitials: initials,
    durationSec: d.buildDuration,
    createdAt: formatRelativeTime(d.createdAt),
    region: d.project?.region || 'us-east-1',
    previewUrl: d.deploymentUrl || `/apps/${d.project?.slug || 'app'}`,
    trigger: (['Git Push', 'Manual', 'PR Preview', 'Rollback', 'API'].includes(d.trigger)
      ? d.trigger
      : 'Manual') as Deployment['trigger'],
    stages: mapStages(d.status, d.buildDuration, d.failingStage),
    buildCacheHit: true,
    failingStage: d.failingStage ?? undefined,
    errorSummary: d.errorMessage ?? d.errorSummary ?? undefined,
    dockerImage: d.dockerImage ?? null,
    container: d.container ?? null,
  };
}

function mapApiLogs(d: ApiDeployment): BuildLogLine[] {
  const entries =
    Array.isArray(d.deploymentLogs) && d.deploymentLogs.length > 0
      ? d.deploymentLogs
      : Array.isArray(d.logs)
        ? d.logs
        : [];
  return entries.map((entry, idx) => ({
    id: entry.id || `${d.id}-log-${idx}`,
    deploymentId: d.id,
    timestamp: entry.timestamp || '00:00:00.000',
    stage: (entry.stage || 'DockerBuild') as BuildStage,
    level: entry.level || 'info',
    message: entry.message || '',
  }));
}

function mapApiEnv(v: ApiEnvVariable): EnvVariable {
  return {
    id: v.id,
    projectId: v.projectId,
    key: v.key,
    value: v.value,
    environments: [v.environment],
    isSensitive: v.isSensitive,
    updatedAt: formatRelativeTime(v.updatedAt),
    updatedBy: v.updatedBy || 'System',
    note: v.note ?? undefined,
  };
}

function mapApiActivity(a: ApiActivity): ActivityEvent {
  let type: ActivityEvent['type'] = 'system';
  if (a.action.includes('failed')) type = 'error';
  else if (a.action.includes('deployment')) type = 'deploy';
  else if (a.action.includes('env')) type = 'env';
  else if (a.action.includes('project')) type = 'project';
  else if (a.action.includes('rollback')) type = 'rollback';

  return {
    id: a.id,
    title: a.action
      .split('.')
      .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
      .join(' '),
    description: a.description,
    timestamp: formatRelativeTime(a.createdAt),
    type,
    projectName: a.project?.name,
  };
}

function loadUiSettings(): UserSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    return {
      profile: { ...DEFAULT_SETTINGS.profile, ...parsed.profile },
      appearance: { ...DEFAULT_SETTINGS.appearance, ...parsed.appearance },
      account: { ...DEFAULT_SETTINGS.account, ...parsed.account },
      notifications: { ...DEFAULT_SETTINGS.notifications, ...parsed.notifications },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

interface CreateProjectInput {
  name: string;
  description: string;
  repo: string;
  branch: string;
  framework: Framework;
  region: string;
  buildCommand: string;
  startCommand?: string;
  outputDir: string;
  healthCheckPath?: string;
  autoDeploy: boolean;
}

interface TriggerDeployInput {
  projectId: string;
  environment?: EnvironmentType;
  branch?: string;
  commitHash?: string;
  commitMessage?: string;
  healthCheckPath?: string;
  trigger?: Deployment['trigger'];
}

interface AppContextValue {
  projects: Project[];
  deployments: Deployment[];
  logs: BuildLogLine[];
  envVars: EnvVariable[];
  activity: ActivityEvent[];
  dashboardStats: ApiDashboardStats | null;
  dockerStatus: ApiDockerSystemStatus | null;
  containers: ApiContainer[];
  notifications: NotificationItem[];
  apiTokens: ApiToken[];
  settings: UserSettings;
  unreadCount: number;
  isSyncing: boolean;
  apiError: string | null;
  refreshData: () => Promise<void>;
  startContainer: (containerId: string) => Promise<void>;
  stopContainer: (containerId: string) => Promise<void>;
  restartContainer: (containerId: string) => Promise<void>;
  removeContainer: (containerId: string) => Promise<void>;
  fetchContainerLogs: (containerId: string) => Promise<string[]>;
  createProject: (input: CreateProjectInput) => Project | null;
  createProjectAsync: (input: CreateProjectInput) => Promise<Project>;
  updateProjectAsync: (
    projectId: string,
    patch: Partial<{
      name: string;
      description: string;
      framework: Framework;
      repositoryUrl: string;
      branch: string;
      region: string;
      buildCommand: string;
      outputDir: string;
      autoDeploy: boolean;
    }>
  ) => Promise<void>;
  deleteProject: (projectId: string) => void;
  toggleProjectAutoDeploy: (projectId: string) => void;
  triggerDeployment: (input: TriggerDeployInput) => Deployment | null;
  cancelDeployment: (deploymentId: string) => void;
  rollbackDeployment: (deploymentId: string) => void;
  addEnvVar: (input: Omit<EnvVariable, 'id' | 'updatedAt' | 'updatedBy'>) => void;
  updateEnvVar: (id: string, input: Partial<Omit<EnvVariable, 'id'>>) => void;
  deleteEnvVar: (id: string) => void;
  revealEnvVar: (projectId: string, envId: string) => Promise<string | null>;
  bulkImportEnvVars: (projectId: string, environments: EnvironmentType[], rawText: string) => number;
  updateSettings: (updater: (prev: UserSettings) => UserSettings) => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  clearNotifications: () => void;
  createApiToken: (name: string, scope: ApiToken['scope']) => string;
  revokeApiToken: (id: string) => void;
  resetDemoData: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated } = useAuth();
  const toast = useToast();

  const [projects, setProjects] = useState<Project[]>([]);
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [logs, setLogs] = useState<BuildLogLine[]>([]);
  const [envVars, setEnvVars] = useState<EnvVariable[]>([]);
  const [activity, setActivity] = useState<ActivityEvent[]>([]);
  const [dashboardStats, setDashboardStats] = useState<ApiDashboardStats | null>(null);
  const [dockerStatus, setDockerStatus] = useState<ApiDockerSystemStatus | null>(null);
  const [containers, setContainers] = useState<ApiContainer[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [apiTokens, setApiTokens] = useState<ApiToken[]>(INITIAL_API_TOKENS);
  const [settings, setSettings] = useState<UserSettings>(() => loadUiSettings());
  const [isSyncing, setIsSyncing] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

  // Sync settings profile with authenticated user
  useEffect(() => {
    if (!user) return;
    setSettings((prev) => ({
      ...prev,
      profile: {
        name: user.name,
        email: user.email,
        role: user.role,
        company: user.company,
        username: user.username || prev.profile.username,
        bio: user.bio || '',
        timezone: user.timezone || prev.profile.timezone,
      },
    }));
  }, [user]);

  // Persist UI appearance/preferences locally
  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore quota
    }
  }, [settings]);

  // Apply appearance preferences to <html>
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', settings.appearance.theme);
    root.setAttribute('data-accent', settings.appearance.accent);
    root.setAttribute('data-density', settings.appearance.density);
    root.setAttribute('data-reduced-motion', String(settings.appearance.reducedMotion));
  }, [settings.appearance]);

  const fetchAllData = useCallback(async (quiet = false) => {
    if (!isAuthenticated) {
      setProjects([]);
      setDeployments([]);
      setLogs([]);
      setEnvVars([]);
      setActivity([]);
      setDashboardStats(null);
      setDockerStatus(null);
      setContainers([]);
      return;
    }

    if (!quiet) setIsSyncing(true);
    try {
      const [projRes, depRes, statsRes, actRes, dockerRes, containersRes] = await Promise.all([
        projectsApi.list(),
        deploymentsApi.list({ limit: 100 }),
        dashboardApi.stats(14),
        dashboardApi.activity(30),
        dockerApi.status().catch(() => ({ docker: null })),
        containersApi.list().catch(() => ({ containers: [], total: 0 })),
      ]);

      const mappedProjects = projRes.projects.map(mapApiProject);
      const mappedDeps = depRes.deployments.map(mapApiDeployment);
      const mappedLogs = depRes.deployments.flatMap(mapApiLogs);
      const mappedActivity = actRes.activities.map(mapApiActivity);

      setProjects(mappedProjects);
      setDeployments(mappedDeps);
      setLogs(mappedLogs);
      setDashboardStats(statsRes);
      setActivity(mappedActivity);
      if (dockerRes.docker) setDockerStatus(dockerRes.docker);
      setContainers(containersRes.containers);
      setApiError(null);

      // Derive notifications from recent activity
      setNotifications((prev) => {
        const readSet = new Set(prev.filter((n) => n.read).map((n) => n.id));
        return actRes.activities.slice(0, 8).map((a) => ({
          id: a.id,
          title: a.project?.name ? `${a.project.name}: ${a.action.split('.').pop()}` : a.action,
          message: a.description,
          time: formatRelativeTime(a.createdAt),
          read: readSet.has(a.id),
          kind: a.action.includes('failed')
            ? 'error'
            : a.action.includes('succeeded')
              ? 'success'
              : a.action.includes('env')
                ? 'warning'
                : 'info',
          link: a.projectId ? `/projects/${a.projectId}` : '/dashboard',
        }));
      });

      // Load encrypted env var metadata per project
      const envResults = await Promise.all(
        projRes.projects.map((p) =>
          envApi
            .list(p.id)
            .then((r) => r.variables.map(mapApiEnv))
            .catch(() => [] as EnvVariable[])
        )
      );
      setEnvVars(envResults.flat());
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : 'Failed to load data from DeployZen API.';
      setApiError(message);
      if (!quiet && !(err instanceof ApiError && err.status === 401)) {
        toast.error('API Error', message);
      }
    } finally {
      if (!quiet) setIsSyncing(false);
    }
  }, [isAuthenticated, toast]);

  useEffect(() => {
    void fetchAllData(false);
  }, [fetchAllData]);

  // Poll while any deployment is actively running
  useEffect(() => {
    const hasActive = deployments.some((d) => d.status === 'building' || d.status === 'queued');
    if (pollRef.current) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
    if (isAuthenticated && hasActive) {
      pollRef.current = window.setInterval(() => {
        void fetchAllData(true);
      }, 2000);
    }
    return () => {
      if (pollRef.current) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [deployments, isAuthenticated, fetchAllData]);

  const createProjectAsync = useCallback(
    async (input: CreateProjectInput): Promise<Project> => {
      const repoUrl = input.repo.trim() || `https://github.com/acme-cloud/${input.name.toLowerCase().replace(/\s+/g, '-')}`;
      const { project: createdApi } = await projectsApi.create({
        name: input.name.trim(),
        description: input.description.trim(),
        framework: input.framework,
        repositoryUrl: repoUrl,
        branch: input.branch.trim() || 'main',
        region: input.region,
        buildCommand: input.buildCommand.trim() || 'npm run build',
        startCommand: input.startCommand?.trim() || 'npm start',
        outputDir: input.outputDir.trim() || 'dist',
        healthCheckPath: input.healthCheckPath?.trim() || '/',
        autoDeploy: input.autoDeploy,
      });

      const mapped = mapApiProject(createdApi);
      setProjects((prev) => [mapped, ...prev]);
      toast.success(`Project "${mapped.name}" created`, 'Launching Docker deployment pipeline...');

      // Automatically trigger initial deployment record
      try {
        await deploymentsApi.create({
          projectId: createdApi.id,
          environment: 'production',
          branch: createdApi.branch,
          commitMessage: 'chore: initial repository import & pipeline setup',
          trigger: 'Manual',
        });
      } catch {
        // non-fatal
      }

      void fetchAllData(true);
      return mapped;
    },
    [fetchAllData, toast]
  );

  // Sync wrapper preserved for existing modal signature
  const createProject = useCallback(
    (input: CreateProjectInput): Project | null => {
      void createProjectAsync(input).catch((err) => {
        toast.error(
          'Failed to create project',
          err instanceof ApiError ? err.message : 'Unexpected error'
        );
      });
      return null;
    },
    [createProjectAsync, toast]
  );

  const updateProjectAsync = useCallback(
    async (
      projectId: string,
      patch: Partial<{
        name: string;
        description: string;
        framework: Framework;
        repositoryUrl: string;
        branch: string;
        region: string;
        buildCommand: string;
        outputDir: string;
        autoDeploy: boolean;
      }>
    ) => {
      const { project: updated } = await projectsApi.update(projectId, patch);
      setProjects((prev) => prev.map((p) => (p.id === projectId ? mapApiProject(updated) : p)));
      toast.success('Project updated', `Saved changes to "${updated.name}".`);
      void fetchAllData(true);
    },
    [fetchAllData, toast]
  );

  const deleteProject = useCallback(
    (projectId: string) => {
      const target = projects.find((p) => p.id === projectId);
      void projectsApi
        .remove(projectId)
        .then(() => {
          setProjects((prev) => prev.filter((p) => p.id !== projectId));
          setDeployments((prev) => prev.filter((d) => d.projectId !== projectId));
          setEnvVars((prev) => prev.filter((e) => e.projectId !== projectId));
          if (target) toast.success('Project deleted', `${target.name} removed from PostgreSQL.`);
          void fetchAllData(true);
        })
        .catch((err) => {
          toast.error('Delete failed', err instanceof ApiError ? err.message : 'Unable to delete project');
        });
    },
    [projects, fetchAllData, toast]
  );

  const toggleProjectAutoDeploy = useCallback(
    (projectId: string) => {
      const current = projects.find((p) => p.id === projectId);
      if (!current) return;
      void projectsApi
        .update(projectId, { autoDeploy: !current.autoDeploy })
        .then(({ project }) => {
          setProjects((prev) => prev.map((p) => (p.id === projectId ? mapApiProject(project) : p)));
          toast.info(`Auto-deploy ${project.autoDeploy ? 'enabled' : 'disabled'}`);
        })
        .catch((err) => {
          toast.error('Update failed', err instanceof ApiError ? err.message : 'Could not update project');
        });
    },
    [projects, toast]
  );

  const triggerDeployment = useCallback(
    (input: TriggerDeployInput): Deployment | null => {
      const targetProj = projects.find((p) => p.id === input.projectId);
      const envScope: ApiEnvScope = input.environment || 'production';

      void deploymentsApi
        .create({
          projectId: input.projectId,
          environment: envScope,
          branch: input.branch || targetProj?.branch,
          commitHash: input.commitHash,
          commitMessage: input.commitMessage,
          healthCheckPath: input.healthCheckPath,
          trigger: input.trigger || 'Manual',
        })
        .then(({ deployment }) => {
          const mapped = mapApiDeployment(deployment);
          setDeployments((prev) => [mapped, ...prev]);
          setLogs((prev) => [...prev, ...mapApiLogs(deployment)]);
          toast.info(
            `Deployment queued`,
            `Docker pipeline started for ${targetProj?.name || 'project'} (${envScope}).`
          );
          void fetchAllData(true);
        })
        .catch((err) => {
          toast.error(
            'Deployment failed to queue',
            err instanceof ApiError ? err.message : 'Unexpected error'
          );
        });
      return null;
    },
    [projects, fetchAllData, toast]
  );

  const cancelDeployment = useCallback(
    (deploymentId: string) => {
      void deploymentsApi
        .cancel(deploymentId)
        .then(() => {
          toast.warning('Deployment canceled', 'Build pipeline halted and temporary resources cleaned up.');
          void fetchAllData(true);
        })
        .catch((err) => {
          toast.error('Action failed', err instanceof ApiError ? err.message : 'Unable to cancel deployment');
        });
    },
    [fetchAllData, toast]
  );

  const startContainer = useCallback(
    async (containerId: string) => {
      await containersApi.start(containerId);
      toast.success('Container started');
      await fetchAllData(true);
    },
    [fetchAllData, toast]
  );

  const stopContainer = useCallback(
    async (containerId: string) => {
      await containersApi.stop(containerId);
      toast.info('Container stopped');
      await fetchAllData(true);
    },
    [fetchAllData, toast]
  );

  const restartContainer = useCallback(
    async (containerId: string) => {
      await containersApi.restart(containerId);
      toast.success('Container restarted');
      await fetchAllData(true);
    },
    [fetchAllData, toast]
  );

  const removeContainer = useCallback(
    async (containerId: string) => {
      await containersApi.remove(containerId);
      toast.warning('Container removed');
      await fetchAllData(true);
    },
    [fetchAllData, toast]
  );

  const fetchContainerLogs = useCallback(async (containerId: string) => {
    const res = await containersApi.logs(containerId, 120);
    return res.lines;
  }, []);

  const rollbackDeployment = useCallback(
    (deploymentId: string) => {
      const target = deployments.find((d) => d.id === deploymentId);
      if (!target) return;
      triggerDeployment({
        projectId: target.projectId,
        environment: 'production',
        branch: target.branch,
        commitMessage: `chore(rollback): restore commit ${target.commitHash}`,
        trigger: 'Rollback',
      });
    },
    [deployments, triggerDeployment]
  );

  const addEnvVar = useCallback(
    (input: Omit<EnvVariable, 'id' | 'updatedAt' | 'updatedBy'>) => {
      const targetProjectId = input.projectId === 'all' ? projects[0]?.id : input.projectId;
      if (!targetProjectId) {
        toast.error('Create a project first', 'Environment variables are scoped to a project.');
        return;
      }

      const envs = input.environments.length > 0 ? input.environments : (['production'] as EnvironmentType[]);
      void Promise.all(
        envs.map((env) =>
          envApi.create(targetProjectId, {
            key: input.key,
            value: input.value,
            environment: env,
            isSensitive: input.isSensitive,
            note: input.note ?? null,
          })
        )
      )
        .then((results) => {
          setEnvVars((prev) => [...results.map((r) => mapApiEnv(r.variable)), ...prev]);
          toast.success(`Added ${input.key}`, `Encrypted & saved for ${envs.join(', ')}.`);
          void fetchAllData(true);
        })
        .catch((err) => {
          toast.error('Failed to add variable', err instanceof ApiError ? err.message : 'Unexpected error');
        });
    },
    [projects, fetchAllData, toast]
  );

  const updateEnvVar = useCallback(
    (id: string, input: Partial<Omit<EnvVariable, 'id'>>) => {
      const existing = envVars.find((v) => v.id === id);
      if (!existing) return;
      void envApi
        .update(existing.projectId, id, {
          key: input.key,
          value: input.value,
          environment: input.environments?.[0],
          isSensitive: input.isSensitive,
          note: input.note ?? null,
        })
        .then(({ variable }) => {
          setEnvVars((prev) => prev.map((v) => (v.id === id ? mapApiEnv(variable) : v)));
          toast.success('Environment variable updated');
          void fetchAllData(true);
        })
        .catch((err) => {
          toast.error('Update failed', err instanceof ApiError ? err.message : 'Unexpected error');
        });
    },
    [envVars, fetchAllData, toast]
  );

  const deleteEnvVar = useCallback(
    (id: string) => {
      const existing = envVars.find((v) => v.id === id);
      if (!existing) return;
      void envApi
        .remove(existing.projectId, id)
        .then(() => {
          setEnvVars((prev) => prev.filter((v) => v.id !== id));
          toast.success(`Deleted ${existing.key}`, 'Redeploy affected services to apply.');
          void fetchAllData(true);
        })
        .catch((err) => {
          toast.error('Delete failed', err instanceof ApiError ? err.message : 'Unexpected error');
        });
    },
    [envVars, fetchAllData, toast]
  );

  const revealEnvVar = useCallback(
    async (projectId: string, envId: string): Promise<string | null> => {
      try {
        const res = await envApi.reveal(projectId, envId);
        return res.value;
      } catch (err) {
        toast.error('Unable to decrypt secret', err instanceof ApiError ? err.message : 'Unexpected error');
        return null;
      }
    },
    [toast]
  );

  const bulkImportEnvVars = useCallback(
    (projectId: string, environments: EnvironmentType[], rawText: string) => {
      const targetProjectId = projectId === 'all' ? projects[0]?.id : projectId;
      if (!targetProjectId) {
        toast.error('Select a project', 'Create a project before importing .env variables.');
        return 0;
      }
      const lines = rawText
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#') && l.includes('='));

      if (lines.length === 0) return 0;

      const ops: Array<Promise<unknown>> = [];
      for (const line of lines) {
        const eqIdx = line.indexOf('=');
        const key = line.slice(0, eqIdx).trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
        const value = line.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
        if (!key || !value) continue;
        const isSensitive = /SECRET|KEY|TOKEN|PASSWORD|DATABASE_URL|DSN/i.test(key);
        for (const env of environments) {
          ops.push(
            envApi.create(targetProjectId, { key, value, environment: env, isSensitive }).catch(() => null)
          );
        }
      }

      void Promise.all(ops).then(() => {
        toast.success(`Imported ${lines.length} variable(s)`, `Encrypted for ${environments.join(', ')}.`);
        void fetchAllData(true);
      });

      return lines.length;
    },
    [projects, fetchAllData, toast]
  );

  const updateSettings = useCallback((updater: (prev: UserSettings) => UserSettings) => {
    setSettings((prev) => updater(prev));
  }, []);

  const markNotificationRead = useCallback((id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    toast.info('All notifications marked as read');
  }, [toast]);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
  }, []);

  const createApiToken = useCallback(
    (name: string, scope: ApiToken['scope']) => {
      const secret = `dz_live_${Math.random().toString(16).slice(2, 10)}${Math.random().toString(16).slice(2, 10)}`;
      const token: ApiToken = {
        id: `tok-${Date.now()}`,
        name: name.trim(),
        prefix: `${secret.slice(0, 12)}••••••${secret.slice(-4)}`,
        scope,
        createdAt: new Date().toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }),
        lastUsed: 'Never',
      };
      setApiTokens((prev) => [token, ...prev]);
      toast.success('API token created', 'Copy it now — it will not be shown again.');
      return secret;
    },
    [toast]
  );

  const revokeApiToken = useCallback(
    (id: string) => {
      setApiTokens((prev) => prev.filter((t) => t.id !== id));
      toast.warning('API token revoked');
    },
    [toast]
  );

  const resetDemoData = useCallback(() => {
    localStorage.removeItem(SETTINGS_STORAGE_KEY);
    setSettings(DEFAULT_SETTINGS);
    void fetchAllData(false);
    toast.success('Preferences reset', 'Reloaded latest workspace state from the API.');
  }, [fetchAllData, toast]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const value: AppContextValue = {
    projects,
    deployments,
    logs,
    envVars,
    activity,
    dashboardStats,
    dockerStatus,
    containers,
    notifications,
    apiTokens,
    settings,
    unreadCount,
    isSyncing,
    apiError,
    refreshData: () => fetchAllData(false),
    startContainer,
    stopContainer,
    restartContainer,
    removeContainer,
    fetchContainerLogs,
    createProject,
    createProjectAsync,
    updateProjectAsync,
    deleteProject,
    toggleProjectAutoDeploy,
    triggerDeployment,
    cancelDeployment,
    rollbackDeployment,
    addEnvVar,
    updateEnvVar,
    deleteEnvVar,
    revealEnvVar,
    bulkImportEnvVars,
    updateSettings,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
    createApiToken,
    revokeApiToken,
    resetDemoData,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
