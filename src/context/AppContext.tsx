import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  INITIAL_ACTIVITY,
  INITIAL_API_TOKENS,
  INITIAL_DEPLOYMENTS,
  INITIAL_ENV_VARS,
  INITIAL_LOGS,
  INITIAL_NOTIFICATIONS,
  INITIAL_PROJECTS,
} from '../data/mockData';
import type {
  ActivityEvent,
  ApiToken,
  BuildLogLine,
  BuildStage,
  Deployment,
  EnvironmentType,
  EnvVariable,
  Framework,
  NotificationItem,
  Project,
  UserSettings,
} from '../types';
import { useToast } from './ToastContext';

const STORAGE_KEY = 'deployzen_state_v1';

interface PersistedState {
  projects: Project[];
  deployments: Deployment[];
  logs: BuildLogLine[];
  envVars: EnvVariable[];
  activity: ActivityEvent[];
  notifications: NotificationItem[];
  apiTokens: ApiToken[];
  settings: UserSettings;
}

function loadState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) throw new Error('empty');
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    return {
      projects: parsed.projects?.length ? parsed.projects : INITIAL_PROJECTS,
      deployments: parsed.deployments?.length ? parsed.deployments : INITIAL_DEPLOYMENTS,
      logs: parsed.logs?.length ? parsed.logs : INITIAL_LOGS,
      envVars: parsed.envVars?.length ? parsed.envVars : INITIAL_ENV_VARS,
      activity: parsed.activity?.length ? parsed.activity : INITIAL_ACTIVITY,
      notifications: parsed.notifications ?? INITIAL_NOTIFICATIONS,
      apiTokens: parsed.apiTokens ?? INITIAL_API_TOKENS,
      settings: parsed.settings
        ? {
            profile: { ...DEFAULT_SETTINGS.profile, ...parsed.settings.profile },
            appearance: { ...DEFAULT_SETTINGS.appearance, ...parsed.settings.appearance },
            account: { ...DEFAULT_SETTINGS.account, ...parsed.settings.account },
            notifications: { ...DEFAULT_SETTINGS.notifications, ...parsed.settings.notifications },
          }
        : DEFAULT_SETTINGS,
    };
  } catch {
    return {
      projects: INITIAL_PROJECTS,
      deployments: INITIAL_DEPLOYMENTS,
      logs: INITIAL_LOGS,
      envVars: INITIAL_ENV_VARS,
      activity: INITIAL_ACTIVITY,
      notifications: INITIAL_NOTIFICATIONS,
      apiTokens: INITIAL_API_TOKENS,
      settings: DEFAULT_SETTINGS,
    };
  }
}

function formatNowTime() {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  const ms = String(d.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

function randomHash() {
  return Math.random().toString(16).slice(2, 9);
}

interface CreateProjectInput {
  name: string;
  description: string;
  repo: string;
  branch: string;
  framework: Framework;
  region: string;
  buildCommand: string;
  outputDir: string;
  autoDeploy: boolean;
}

interface TriggerDeployInput {
  projectId: string;
  environment?: EnvironmentType;
  branch?: string;
  commitMessage?: string;
  trigger?: Deployment['trigger'];
}

interface AppContextValue {
  projects: Project[];
  deployments: Deployment[];
  logs: BuildLogLine[];
  envVars: EnvVariable[];
  activity: ActivityEvent[];
  notifications: NotificationItem[];
  apiTokens: ApiToken[];
  settings: UserSettings;
  unreadCount: number;
  createProject: (input: CreateProjectInput) => Project;
  deleteProject: (projectId: string) => void;
  toggleProjectAutoDeploy: (projectId: string) => void;
  triggerDeployment: (input: TriggerDeployInput) => Deployment | null;
  cancelDeployment: (deploymentId: string) => void;
  rollbackDeployment: (deploymentId: string) => void;
  addEnvVar: (input: Omit<EnvVariable, 'id' | 'updatedAt' | 'updatedBy'>) => void;
  updateEnvVar: (id: string, input: Partial<Omit<EnvVariable, 'id'>>) => void;
  deleteEnvVar: (id: string) => void;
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
  const [state, setState] = useState<PersistedState>(() => loadState());
  const toast = useToast();
  const timersRef = useRef<number[]>([]);

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore quota errors
    }
  }, [state]);

  // Apply appearance preferences to <html>
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', state.settings.appearance.theme);
    root.setAttribute('data-accent', state.settings.appearance.accent);
    root.setAttribute('data-density', state.settings.appearance.density);
    root.setAttribute('data-reduced-motion', String(state.settings.appearance.reducedMotion));
  }, [state.settings.appearance]);

  // Clean up simulated deploy timers on unmount
  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const appendLog = useCallback(
    (deploymentId: string, stage: BuildStage, level: BuildLogLine['level'], message: string) => {
      const line: BuildLogLine = {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        deploymentId,
        timestamp: formatNowTime(),
        stage,
        level,
        message,
      };
      setState((prev) => ({ ...prev, logs: [...prev.logs, line] }));
    },
    []
  );

  const simulateBuildPipeline = useCallback(
    (deploymentId: string, project: Project, commitHash: string, environment: EnvironmentType) => {
      const steps: Array<{
        delayMs: number;
        stage: BuildStage;
        duration: number;
        logs: Array<[BuildLogLine['level'], string]>;
        finalize?: boolean;
      }> = [
        {
          delayMs: 800,
          stage: 'Clone',
          duration: 3,
          logs: [
            ['cmd', `$ git clone --depth=1 --branch ${project.branch} https://github.com/${project.repo}.git`],
            ['info', `Checked out commit ${commitHash} from origin/${project.branch}`],
            ['success', 'Repository cloned cleanly in 2.6s'],
          ],
        },
        {
          delayMs: 2400,
          stage: 'Install',
          duration: 9,
          logs: [
            ['info', `Restoring build cache for ${project.framework} (${project.region})... HIT`],
            ['cmd', '$ npm ci --prefer-offline --no-audit'],
            ['success', 'Dependencies synced in 8.8s (cache hit: 96.4%)'],
          ],
        },
        {
          delayMs: 4200,
          stage: 'Build',
          duration: 14,
          logs: [
            ['cmd', `$ ${project.buildCommand}`],
            ['info', `Compiling ${project.framework} bundle for ${environment}...`],
            ['success', `Output emitted to ${project.outputDir}/ (274 kB gzipped)`],
          ],
        },
        {
          delayMs: 6000,
          stage: 'Test',
          duration: 6,
          logs: [
            ['cmd', '$ npm run test:smoke'],
            ['success', 'PASS 16/16 checks in 5.4s'],
          ],
        },
        {
          delayMs: 7400,
          stage: 'Containerize',
          duration: 5,
          logs: [
            ['cmd', `$ docker buildx build -t registry.deployzen.io/${project.slug}:${commitHash} .`],
            ['success', 'Image pushed and signed with Cosign'],
          ],
        },
        {
          delayMs: 9000,
          stage: 'Deploy',
          duration: 4,
          finalize: true,
          logs: [
            ['info', `Rolling out zero-downtime update to ${project.region}...`],
            ['success', `Deployment ${deploymentId} is LIVE at ${project.url}`],
          ],
        },
      ];

      steps.forEach((step, idx) => {
        const t = window.setTimeout(() => {
          // Stop if deployment was canceled
          let wasCanceled = false;
          setState((prev) => {
            const target = prev.deployments.find((d) => d.id === deploymentId);
            if (!target || target.status === 'canceled') {
              wasCanceled = true;
              return prev;
            }
            const nextStages = target.stages.map((s, sIdx) => {
              if (sIdx < idx) return { ...s, status: 'completed' as const };
              if (sIdx === idx) {
                return {
                  ...s,
                  status: step.finalize ? ('completed' as const) : ('running' as const),
                  durationSec: step.duration,
                  startedAt: formatNowTime().slice(0, 8),
                };
              }
              return s;
            });
            const totalDur = nextStages.reduce((sum, s) => sum + s.durationSec, 0);
            const nextDeployments = prev.deployments.map((d) =>
              d.id === deploymentId
                ? {
                    ...d,
                    status: step.finalize ? ('ready' as const) : ('building' as const),
                    durationSec: totalDur,
                    bundleSizeKb: step.finalize ? 274 : d.bundleSizeKb,
                    stages: nextStages,
                  }
                : d
            );
            const nextProjects = step.finalize
              ? prev.projects.map((p) =>
                  p.id === project.id
                    ? {
                        ...p,
                        status: 'healthy' as const,
                        lastDeployedAt: 'Just now',
                        lastCommitHash: commitHash,
                        totalDeployments: p.totalDeployments + 1,
                      }
                    : p
                )
              : prev.projects;

            const nextNotifications = step.finalize
              ? [
                  {
                    id: `n-${Date.now()}`,
                    title: `${environment === 'production' ? 'Production' : 'Preview'} live: ${project.name}`,
                    message: `${deploymentId} (${commitHash}) finished in ${totalDur}s.`,
                    time: 'Just now',
                    read: false,
                    kind: 'success' as const,
                    link: `/deployments/${deploymentId}`,
                  },
                  ...prev.notifications,
                ]
              : prev.notifications;

            const nextActivity = step.finalize
              ? [
                  {
                    id: `act-${Date.now()}`,
                    title: 'Deployment live',
                    description: `${deploymentId} promoted to ${project.url} (${totalDur}s)`,
                    timestamp: 'Just now',
                    type: 'deploy' as const,
                    projectName: project.name,
                  },
                  ...prev.activity,
                ]
              : prev.activity;

            return {
              ...prev,
              deployments: nextDeployments,
              projects: nextProjects,
              notifications: nextNotifications,
              activity: nextActivity,
            };
          });

          if (!wasCanceled) {
            step.logs.forEach(([level, msg]) => appendLog(deploymentId, step.stage, level, msg));
            if (step.finalize) {
              toast.success(`${project.name} deployed`, `${deploymentId} is now live in ${project.region}.`);
            }
          }
        }, step.delayMs);
        timersRef.current.push(t);
      });
    },
    [appendLog, toast]
  );

  const triggerDeployment = useCallback(
    ({ projectId, environment = 'production', branch, commitMessage, trigger = 'Manual' }: TriggerDeployInput) => {
      const project = state.projects.find((p) => p.id === projectId);
      if (!project) return null;
      const hash = randomHash();
      const depId = `dep-${Math.floor(9483 + Math.random() * 500)}`;
      const usedBranch = branch || project.branch;
      const msg = commitMessage || `chore(deploy): trigger ${environment} build from ${usedBranch}`;
      const initials = state.settings.profile.name
        .split(' ')
        .map((n) => n[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();

      const newDep: Deployment = {
        id: depId,
        projectId: project.id,
        projectName: project.name,
        projectSlug: project.slug,
        framework: project.framework,
        environment,
        status: 'queued',
        commitHash: hash,
        commitMessage: msg,
        branch: usedBranch,
        author: state.settings.profile.name,
        authorInitials: initials || 'DZ',
        durationSec: 0,
        createdAt: 'Just now',
        region: project.region,
        previewUrl:
          environment === 'production'
            ? project.url
            : `https://${project.slug}-${hash}.deployzen.app`,
        trigger,
        buildCacheHit: true,
        stages: [
          { stage: 'Clone', status: 'pending', durationSec: 0 },
          { stage: 'Install', status: 'pending', durationSec: 0 },
          { stage: 'Build', status: 'pending', durationSec: 0 },
          { stage: 'Test', status: 'pending', durationSec: 0 },
          { stage: 'Containerize', status: 'pending', durationSec: 0 },
          { stage: 'Deploy', status: 'pending', durationSec: 0 },
        ],
      };

      setState((prev) => ({
        ...prev,
        deployments: [newDep, ...prev.deployments],
        projects: prev.projects.map((p) =>
          p.id === project.id ? { ...p, status: 'building' as const, lastDeployedAt: 'Just now' } : p
        ),
        activity: [
          {
            id: `act-${Date.now()}`,
            title: `${trigger} build queued`,
            description: `${depId} queued for ${project.name} (${environment})`,
            timestamp: 'Just now',
            type: 'deploy',
            projectName: project.name,
          },
          ...prev.activity,
        ],
        logs: [
          ...prev.logs,
          {
            id: `log-init-${Date.now()}`,
            deploymentId: depId,
            timestamp: formatNowTime(),
            stage: 'Clone',
            level: 'info',
            message: `Runner assigned in ${project.region} (ubuntu-24.04-arm64 · 4 vCPU / 8 GB RAM)`,
          },
        ],
      }));

      toast.info(`Deployment ${depId} queued`, `Building ${project.name} (${environment})...`);
      simulateBuildPipeline(depId, project, hash, environment);
      return newDep;
    },
    [state.projects, state.settings.profile.name, simulateBuildPipeline, toast]
  );

  const createProject = useCallback(
    (input: CreateProjectInput): Project => {
      const slug = input.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      const project: Project = {
        id: `proj-${slug}-${Date.now().toString(36).slice(-4)}`,
        name: input.name.trim(),
        slug: slug || 'new-project',
        description:
          input.description.trim() ||
          `Cloud-deployed ${input.framework} service managed with DeployZen CI/CD.`,
        repo: input.repo.trim() || `acme-cloud/${slug || 'service'}`,
        branch: input.branch.trim() || 'main',
        framework: input.framework,
        status: 'building',
        region: input.region,
        url: `https://${slug || 'app'}.deployzen.app`,
        lastDeployedAt: 'Just now',
        lastCommitMessage: 'chore: initial repository import & pipeline setup',
        lastCommitHash: randomHash(),
        avgBuildDurationSec: 42,
        successRate: 100,
        totalDeployments: 1,
        autoDeploy: input.autoDeploy,
        buildCommand: input.buildCommand.trim() || 'npm run build',
        outputDir: input.outputDir.trim() || 'dist',
        nodeVersion: input.framework === 'FastAPI' ? 'Python 3.12' : input.framework === 'Go' ? 'Go 1.23' : '22.x',
        monthlyRequests: '0',
        uptimePercent: 100,
        createdAt: new Date().toISOString().slice(0, 10),
      };

      const depId = `dep-${Math.floor(9483 + Math.random() * 500)}`;
      const initDep: Deployment = {
        id: depId,
        projectId: project.id,
        projectName: project.name,
        projectSlug: project.slug,
        framework: project.framework,
        environment: 'production',
        status: 'queued',
        commitHash: project.lastCommitHash,
        commitMessage: project.lastCommitMessage,
        branch: project.branch,
        author: state.settings.profile.name,
        authorInitials: state.settings.profile.name
          .split(' ')
          .map((n) => n[0])
          .join('')
          .slice(0, 2)
          .toUpperCase(),
        durationSec: 0,
        createdAt: 'Just now',
        region: project.region,
        previewUrl: project.url,
        trigger: 'Manual',
        buildCacheHit: false,
        stages: [
          { stage: 'Clone', status: 'pending', durationSec: 0 },
          { stage: 'Install', status: 'pending', durationSec: 0 },
          { stage: 'Build', status: 'pending', durationSec: 0 },
          { stage: 'Test', status: 'pending', durationSec: 0 },
          { stage: 'Containerize', status: 'pending', durationSec: 0 },
          { stage: 'Deploy', status: 'pending', durationSec: 0 },
        ],
      };

      setState((prev) => ({
        ...prev,
        projects: [project, ...prev.projects],
        deployments: [initDep, ...prev.deployments],
        activity: [
          {
            id: `act-${Date.now()}`,
            title: 'Project created',
            description: `${project.name} connected to ${project.repo}`,
            timestamp: 'Just now',
            type: 'project',
            projectName: project.name,
          },
          ...prev.activity,
        ],
      }));

      toast.success(`Project "${project.name}" created`, `Initial deployment ${depId} started.`);
      simulateBuildPipeline(depId, project, project.lastCommitHash, 'production');
      return project;
    },
    [simulateBuildPipeline, state.settings.profile.name, toast]
  );

  const deleteProject = useCallback(
    (projectId: string) => {
      const target = state.projects.find((p) => p.id === projectId);
      setState((prev) => ({
        ...prev,
        projects: prev.projects.filter((p) => p.id !== projectId),
        deployments: prev.deployments.filter((d) => d.projectId !== projectId),
        envVars: prev.envVars.filter((e) => e.projectId !== projectId),
      }));
      if (target) toast.success('Project deleted', `${target.name} has been removed.`);
    },
    [state.projects, toast]
  );

  const toggleProjectAutoDeploy = useCallback(
    (projectId: string) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId ? { ...p, autoDeploy: !p.autoDeploy } : p
        ),
      }));
    },
    []
  );

  const cancelDeployment = useCallback(
    (deploymentId: string) => {
      setState((prev) => ({
        ...prev,
        deployments: prev.deployments.map((d) =>
          d.id === deploymentId ? { ...d, status: 'canceled' as const } : d
        ),
      }));
      appendLog(deploymentId, 'Build', 'warn', 'Deployment canceled manually by user.');
      toast.warning(`Deployment ${deploymentId} canceled`, 'The running pipeline has been halted.');
    },
    [appendLog, toast]
  );

  const rollbackDeployment = useCallback(
    (deploymentId: string) => {
      const target = state.deployments.find((d) => d.id === deploymentId);
      if (!target) return;
      triggerDeployment({
        projectId: target.projectId,
        environment: 'production',
        branch: target.branch,
        commitMessage: `chore(rollback): restore commit ${target.commitHash}`,
        trigger: 'Rollback',
      });
    },
    [state.deployments, triggerDeployment]
  );

  const addEnvVar = useCallback(
    (input: Omit<EnvVariable, 'id' | 'updatedAt' | 'updatedBy'>) => {
      const item: EnvVariable = {
        ...input,
        id: `env-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        updatedAt: 'Just now',
        updatedBy: state.settings.profile.name,
      };
      setState((prev) => ({
        ...prev,
        envVars: [item, ...prev.envVars],
        activity: [
          {
            id: `act-${Date.now()}`,
            title: 'Environment variable added',
            description: `${item.key} added to ${item.environments.join(', ')}`,
            timestamp: 'Just now',
            type: 'env',
          },
          ...prev.activity,
        ],
      }));
      toast.success(`Added ${item.key}`, `Scoped to ${item.environments.join(', ')}.`);
    },
    [state.settings.profile.name, toast]
  );

  const updateEnvVar = useCallback(
    (id: string, input: Partial<Omit<EnvVariable, 'id'>>) => {
      setState((prev) => ({
        ...prev,
        envVars: prev.envVars.map((item) =>
          item.id === id
            ? { ...item, ...input, updatedAt: 'Just now', updatedBy: prev.settings.profile.name }
            : item
        ),
      }));
      toast.success('Environment variable updated');
    },
    [toast]
  );

  const deleteEnvVar = useCallback(
    (id: string) => {
      const target = state.envVars.find((e) => e.id === id);
      setState((prev) => ({
        ...prev,
        envVars: prev.envVars.filter((e) => e.id !== id),
      }));
      if (target) toast.success(`Deleted ${target.key}`, 'Redeploy affected services to apply.');
    },
    [state.envVars, toast]
  );

  const bulkImportEnvVars = useCallback(
    (projectId: string, environments: EnvironmentType[], rawText: string) => {
      const lines = rawText
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#') && l.includes('='));
      const created: EnvVariable[] = lines.map((line, i) => {
        const eqIdx = line.indexOf('=');
        const key = line.slice(0, eqIdx).trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
        const value = line.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
        const looksSensitive = /SECRET|KEY|TOKEN|PASSWORD|DATABASE_URL|DSN/i.test(key);
        return {
          id: `env-bulk-${Date.now()}-${i}`,
          projectId,
          key,
          value,
          environments,
          isSensitive: looksSensitive,
          updatedAt: 'Just now',
          updatedBy: state.settings.profile.name,
        };
      });
      if (created.length > 0) {
        setState((prev) => ({ ...prev, envVars: [...created, ...prev.envVars] }));
        toast.success(`Imported ${created.length} variables`, `Applied to ${environments.join(', ')}.`);
      }
      return created.length;
    },
    [state.settings.profile.name, toast]
  );

  const updateSettings = useCallback((updater: (prev: UserSettings) => UserSettings) => {
    setState((prev) => ({ ...prev, settings: updater(prev.settings) }));
  }, []);

  const markNotificationRead = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
    }));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
    toast.info('All notifications marked as read');
  }, [toast]);

  const clearNotifications = useCallback(() => {
    setState((prev) => ({ ...prev, notifications: [] }));
  }, []);

  const createApiToken = useCallback(
    (name: string, scope: ApiToken['scope']) => {
      const secret = `dz_live_${randomHash()}${randomHash()}${randomHash()}`;
      const token: ApiToken = {
        id: `tok-${Date.now()}`,
        name: name.trim(),
        prefix: `${secret.slice(0, 12)}••••••${secret.slice(-4)}`,
        scope,
        createdAt: 'Dec 22, 2026',
        lastUsed: 'Never',
      };
      setState((prev) => ({ ...prev, apiTokens: [token, ...prev.apiTokens] }));
      toast.success('API token created', 'Copy it now — it will not be shown again.');
      return secret;
    },
    [toast]
  );

  const revokeApiToken = useCallback(
    (id: string) => {
      setState((prev) => ({ ...prev, apiTokens: prev.apiTokens.filter((t) => t.id !== id) }));
      toast.warning('API token revoked', 'Requests using this token will now fail.');
    },
    [toast]
  );

  const resetDemoData = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    localStorage.removeItem(STORAGE_KEY);
    setState({
      projects: INITIAL_PROJECTS,
      deployments: INITIAL_DEPLOYMENTS,
      logs: INITIAL_LOGS,
      envVars: INITIAL_ENV_VARS,
      activity: INITIAL_ACTIVITY,
      notifications: INITIAL_NOTIFICATIONS,
      apiTokens: INITIAL_API_TOKENS,
      settings: DEFAULT_SETTINGS,
    });
    toast.success('Demo data restored', 'Workspace reset to default DeployZen sample state.');
  }, [toast]);

  const unreadCount = useMemo(
    () => state.notifications.filter((n) => !n.read).length,
    [state.notifications]
  );

  const value: AppContextValue = {
    projects: state.projects,
    deployments: state.deployments,
    logs: state.logs,
    envVars: state.envVars,
    activity: state.activity,
    notifications: state.notifications,
    apiTokens: state.apiTokens,
    settings: state.settings,
    unreadCount,
    createProject,
    deleteProject,
    toggleProjectAutoDeploy,
    triggerDeployment,
    cancelDeployment,
    rollbackDeployment,
    addEnvVar,
    updateEnvVar,
    deleteEnvVar,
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
