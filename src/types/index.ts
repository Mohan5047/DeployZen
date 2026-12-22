export type DeploymentStatus = 'ready' | 'building' | 'failed' | 'queued' | 'canceled';

export type ProjectStatus = 'healthy' | 'building' | 'degraded' | 'paused';

export type EnvironmentType = 'production' | 'preview' | 'development';

export type Framework =
  | 'Next.js'
  | 'React'
  | 'Vite'
  | 'Node.js'
  | 'FastAPI'
  | 'Go'
  | 'Docker'
  | 'Astro';

export type LogLevel = 'info' | 'success' | 'warn' | 'error' | 'cmd';

export type BuildStage =
  | 'Clone'
  | 'Install'
  | 'Build'
  | 'Test'
  | 'Containerize'
  | 'Deploy';

export interface Project {
  id: string;
  name: string;
  slug: string;
  description: string;
  repo: string;
  branch: string;
  framework: Framework;
  status: ProjectStatus;
  region: string;
  url: string;
  lastDeployedAt: string;
  lastCommitMessage: string;
  lastCommitHash: string;
  avgBuildDurationSec: number;
  successRate: number;
  totalDeployments: number;
  autoDeploy: boolean;
  buildCommand: string;
  outputDir: string;
  nodeVersion: string;
  monthlyRequests: string;
  uptimePercent: number;
  createdAt: string;
}

export interface DeploymentStageStep {
  stage: BuildStage;
  status: 'completed' | 'running' | 'failed' | 'pending';
  durationSec: number;
  startedAt?: string;
}

export interface Deployment {
  id: string;
  projectId: string;
  projectName: string;
  projectSlug: string;
  framework: Framework;
  environment: EnvironmentType;
  status: DeploymentStatus;
  commitHash: string;
  commitMessage: string;
  branch: string;
  author: string;
  authorInitials: string;
  durationSec: number;
  createdAt: string;
  region: string;
  previewUrl: string;
  trigger: 'Git Push' | 'Manual' | 'PR Preview' | 'Rollback' | 'API';
  stages: DeploymentStageStep[];
  buildCacheHit: boolean;
  bundleSizeKb?: number;
  errorSummary?: string;
}

export interface BuildLogLine {
  id: string;
  deploymentId: string;
  timestamp: string;
  stage: BuildStage;
  level: LogLevel;
  message: string;
}

export interface EnvVariable {
  id: string;
  projectId: string; // 'all' for shared/global or specific project id
  key: string;
  value: string;
  environments: EnvironmentType[];
  isSensitive: boolean;
  updatedAt: string;
  updatedBy: string;
  note?: string;
}

export interface ActivityEvent {
  id: string;
  title: string;
  description: string;
  timestamp: string;
  type: 'deploy' | 'error' | 'env' | 'project' | 'rollback' | 'system';
  projectName?: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
  kind: 'success' | 'error' | 'info' | 'warning';
  link?: string;
}

export interface ApiToken {
  id: string;
  name: string;
  prefix: string;
  scope: 'Full Access' | 'Read Only' | 'Deploy Only';
  createdAt: string;
  lastUsed: string;
}

export type ThemePreset = 'navy' | 'obsidian' | 'midnight';
export type AccentPreset = 'indigo' | 'cyan' | 'emerald' | 'rose';
export type DensityPreset = 'comfortable' | 'compact';

export interface UserSettings {
  profile: {
    name: string;
    email: string;
    role: string;
    company: string;
    username: string;
    bio: string;
    timezone: string;
  };
  appearance: {
    theme: ThemePreset;
    accent: AccentPreset;
    density: DensityPreset;
    reducedMotion: boolean;
    sidebarDefaultCollapsed: boolean;
    logFontSize: 'sm' | 'base' | 'lg';
  };
  account: {
    defaultRegion: string;
    defaultBranch: string;
    autoCancelBuilds: boolean;
    requireRollbackConfirm: boolean;
    twoFactorEnabled: boolean;
    defaultBuildTimeoutMin: number;
  };
  notifications: {
    deploySucceeded: boolean;
    deployFailed: boolean;
    previewReady: boolean;
    weeklyDigest: boolean;
    securityAlerts: boolean;
    slackIntegration: boolean;
    emailDigestDay: string;
  };
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  title: string;
  description?: string;
  duration?: number;
}
