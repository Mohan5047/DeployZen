import { apiRequest, getStoredToken } from './apiClient';

export interface ApiUser {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
  role: string;
  company: string;
  username: string | null;
  bio: string | null;
  timezone: string;
  createdAt: string;
  updatedAt: string;
}

export type ApiDeploymentStatus =
  | 'Queued'
  | 'SourceRetrieval'
  | 'Configuration'
  | 'DockerBuild'
  | 'ImageValidation'
  | 'ContainerStartup'
  | 'HealthCheck'
  | 'Building'
  | 'Deploying'
  | 'Success'
  | 'Failed'
  | 'Canceled';

export type ApiEnvScope = 'development' | 'preview' | 'production';

export interface ApiDockerSystemStatus {
  available: boolean;
  daemonRunning: boolean;
  clientVersion: string | null;
  serverVersion: string | null;
  os: string | null;
  architecture: string | null;
  cpus: number | null;
  memoryTotalBytes: number | null;
  containersRunning: number | null;
  containersTotal: number | null;
  imagesCount: number | null;
  driver: string | null;
  error?: string;
}

export interface ApiDockerImage {
  id: string;
  projectId: string;
  imageName: string;
  imageTag: string;
  digest: string | null;
  sizeBytes: number;
  buildStatus: 'Pending' | 'Building' | 'Ready' | 'Failed';
  createdAt: string;
}

export interface ApiContainer {
  id: string;
  deploymentId: string;
  containerId: string;
  imageName: string;
  internalPort: number;
  hostPort: number;
  status: 'Created' | 'Running' | 'Stopped' | 'Exited' | 'Removing' | 'Failed';
  healthStatus: 'Unknown' | 'Starting' | 'Healthy' | 'Unhealthy';
  cpuPercent: number;
  memoryUsageMb: number;
  memoryLimitMb: number;
  createdAt: string;
  updatedAt: string;
  deployment?: {
    id: string;
    projectId: string;
    status: ApiDeploymentStatus;
    environment: ApiEnvScope;
    deploymentUrl: string | null;
    commitHash: string;
    project?: {
      id: string;
      name: string;
      slug: string;
      framework: string;
      region: string;
    };
  };
}

export interface ApiRepoInspection {
  repository: {
    repositoryUrl: string;
    normalizedUrl: string;
    accessible: boolean;
    defaultBranch: string;
    branches: string[];
    latestCommit: string | null;
    error?: string;
  };
  detection: {
    framework: string;
    runtime: string;
    buildCommand: string;
    startCommand: string;
    outputDir: string;
    internalPort: number;
    healthCheckPath: string;
    hasCustomDockerfile: boolean;
    dependencies: string[];
    notes: string[];
  } | null;
}

export interface ApiLogEntry {
  id: string;
  deploymentId?: string;
  timestamp: string;
  stage: string;
  level: 'info' | 'success' | 'warn' | 'error' | 'cmd';
  message: string;
}

export interface ApiDeployment {
  id: string;
  projectId: string;
  imageId?: string | null;
  containerId?: string | null;
  status: ApiDeploymentStatus;
  environment: ApiEnvScope;
  branch: string;
  commitHash: string;
  commitMessage: string;
  trigger: string;
  author: string;
  buildDuration: number;
  internalPort?: number | null;
  healthCheckPath?: string;
  deploymentUrl: string | null;
  failingStage?: string | null;
  errorMessage?: string | null;
  errorSummary: string | null;
  logs: ApiLogEntry[];
  deploymentLogs?: ApiLogEntry[];
  dockerImage?: ApiDockerImage | null;
  container?: ApiContainer | null;
  createdAt: string;
  updatedAt: string;
  project?: {
    id: string;
    name: string;
    slug: string;
    framework: string;
    region: string;
    repositoryUrl: string;
    branch?: string;
  };
}

export interface ApiProject {
  id: string;
  name: string;
  slug: string;
  description: string;
  framework: string;
  repositoryUrl: string;
  branch: string;
  region: string;
  buildCommand: string;
  startCommand?: string;
  outputDir: string;
  dockerfilePath?: string;
  healthCheckPath?: string;
  autoDeploy: boolean;
  userId: string;
  createdAt: string;
  updatedAt: string;
  dockerImages?: ApiDockerImage[];
  deployments?: Array<Partial<ApiDeployment> & { id: string; status: ApiDeploymentStatus; createdAt: string }>;
  stats?: {
    totalDeployments: number;
    envVarCount: number;
    successRate: number;
    avgBuildDuration: number;
    lastDeployment: {
      id: string;
      status: ApiDeploymentStatus;
      commitHash: string;
      commitMessage: string;
      buildDuration: number;
      deploymentUrl: string | null;
      createdAt: string;
    } | null;
  };
}

export interface ApiEnvVariable {
  id: string;
  projectId: string;
  key: string;
  environment: ApiEnvScope;
  isSensitive: boolean;
  maskedValue: string;
  value: string;
  note: string | null;
  updatedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiActivity {
  id: string;
  userId: string;
  projectId: string | null;
  action: string;
  description: string;
  createdAt: string;
  project?: { id: string; name: string } | null;
}

export interface ApiDashboardStats {
  totalProjects: number;
  totalDeployments: number;
  successfulDeployments: number;
  failedDeployments: number;
  activeDeployments: number;
  successRate: number;
  avgBuildDuration: number;
  statusBreakdown: Record<ApiDeploymentStatus, number>;
  trend: Array<{
    date: string;
    successful: number;
    failed: number;
    avgSec: number;
  }>;
  regionDistribution: Array<{
    region: string;
    projects: number;
    share: number;
  }>;
  recentActivity: ApiActivity[];
}

export const authApi = {
  register(payload: { name: string; email: string; password: string; company?: string; role?: string }) {
    return apiRequest<{ user: ApiUser; token: string }>('/auth/register', {
      method: 'POST',
      body: payload,
      skipAuth: true,
      silentUnauthorized: true,
    });
  },
  login(payload: { email: string; password: string }) {
    return apiRequest<{ user: ApiUser; token: string }>('/auth/login', {
      method: 'POST',
      body: payload,
      skipAuth: true,
      silentUnauthorized: true,
    });
  },
  logout() {
    return apiRequest<{ message: string }>('/auth/logout', { method: 'POST', silentUnauthorized: true });
  },
  me() {
    return apiRequest<{ user: ApiUser }>('/auth/me', { silentUnauthorized: true });
  },
  updateProfile(payload: {
    name?: string;
    role?: string;
    company?: string;
    username?: string | null;
    bio?: string | null;
    timezone?: string;
    avatar?: string | null;
  }) {
    return apiRequest<{ user: ApiUser }>('/auth/me', {
      method: 'PUT',
      body: payload,
    });
  },
};

export const projectsApi = {
  list(params?: { search?: string; framework?: string; region?: string; sort?: string }) {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.framework && params.framework !== 'all') qs.set('framework', params.framework);
    if (params?.region && params.region !== 'all') qs.set('region', params.region);
    if (params?.sort) qs.set('sort', params.sort);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{ projects: ApiProject[]; total: number }>(`/projects${suffix}`);
  },
  get(id: string) {
    return apiRequest<{ project: ApiProject }>(`/projects/${id}`);
  },
  create(payload: {
    name: string;
    description?: string;
    framework: string;
    repositoryUrl: string;
    branch?: string;
    region?: string;
    buildCommand?: string;
    startCommand?: string;
    outputDir?: string;
    dockerfilePath?: string;
    healthCheckPath?: string;
    autoDeploy?: boolean;
  }) {
    return apiRequest<{ project: ApiProject }>('/projects', {
      method: 'POST',
      body: payload,
    });
  },
  images(projectId: string) {
    return apiRequest<{ images: ApiDockerImage[]; total: number }>(`/projects/${projectId}/images`);
  },
  update(
    id: string,
    payload: Partial<{
      name: string;
      description: string;
      framework: string;
      repositoryUrl: string;
      branch: string;
      region: string;
      buildCommand: string;
      startCommand: string;
      outputDir: string;
      dockerfilePath: string;
      healthCheckPath: string;
      autoDeploy: boolean;
    }>
  ) {
    return apiRequest<{ project: ApiProject }>(`/projects/${id}`, {
      method: 'PUT',
      body: payload,
    });
  },
  remove(id: string) {
    return apiRequest<{ id: string; deleted: boolean }>(`/projects/${id}`, {
      method: 'DELETE',
    });
  },
};

export const deploymentsApi = {
  list(params?: { projectId?: string; status?: ApiDeploymentStatus; environment?: ApiEnvScope; search?: string; limit?: number }) {
    const qs = new URLSearchParams();
    if (params?.projectId) qs.set('projectId', params.projectId);
    if (params?.status) qs.set('status', params.status);
    if (params?.environment) qs.set('environment', params.environment);
    if (params?.search) qs.set('search', params.search);
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{ deployments: ApiDeployment[]; total: number }>(`/deployments${suffix}`);
  },
  get(id: string) {
    return apiRequest<{ deployment: ApiDeployment }>(`/deployments/${id}`);
  },
  create(payload: {
    projectId: string;
    environment?: ApiEnvScope;
    branch?: string;
    commitHash?: string;
    commitMessage?: string;
    healthCheckPath?: string;
    trigger?: string;
    runEngine?: boolean;
  }) {
    return apiRequest<{ deployment: ApiDeployment }>('/deployments', {
      method: 'POST',
      body: payload,
    });
  },
  cancel(id: string) {
    return apiRequest<{ deployment: ApiDeployment }>(`/deployments/${id}/cancel`, {
      method: 'POST',
    });
  },
  logs(id: string) {
    return apiRequest<{ logs: ApiLogEntry[]; total: number }>(`/deployments/${id}/logs`);
  },
  streamUrl(id: string) {
    const base = ((import.meta.env.VITE_API_URL as string | undefined) || '/api').replace(/\/$/, '');
    const token = getStoredToken();
    const qs = token ? `?token=${encodeURIComponent(token)}` : '';
    return `${base}/deployments/${id}/logs/stream${qs}`;
  },
  updateStatus(
    id: string,
    payload: {
      status: ApiDeploymentStatus;
      buildDuration?: number;
      deploymentUrl?: string | null;
      errorSummary?: string | null;
    }
  ) {
    return apiRequest<{ deployment: ApiDeployment }>(`/deployments/${id}/status`, {
      method: 'PATCH',
      body: payload,
    });
  },
};

export const envApi = {
  list(projectId: string, environment?: ApiEnvScope) {
    const qs = environment ? `?environment=${environment}` : '';
    return apiRequest<{ variables: ApiEnvVariable[]; total: number }>(`/projects/${projectId}/env${qs}`);
  },
  create(
    projectId: string,
    payload: {
      key: string;
      value: string;
      environment: ApiEnvScope;
      isSensitive?: boolean;
      note?: string | null;
    }
  ) {
    return apiRequest<{ variable: ApiEnvVariable }>(`/projects/${projectId}/env`, {
      method: 'POST',
      body: payload,
    });
  },
  update(
    projectId: string,
    envId: string,
    payload: Partial<{
      key: string;
      value: string;
      environment: ApiEnvScope;
      isSensitive: boolean;
      note: string | null;
    }>
  ) {
    return apiRequest<{ variable: ApiEnvVariable }>(`/projects/${projectId}/env/${envId}`, {
      method: 'PUT',
      body: payload,
    });
  },
  remove(projectId: string, envId: string) {
    return apiRequest<{ id: string; deleted: boolean }>(`/projects/${projectId}/env/${envId}`, {
      method: 'DELETE',
    });
  },
  reveal(projectId: string, envId: string) {
    return apiRequest<{ id: string; key: string; environment: ApiEnvScope; value: string }>(
      `/projects/${projectId}/env/${envId}/reveal`
    );
  },
};

export const dashboardApi = {
  stats(days = 14) {
    return apiRequest<ApiDashboardStats>(`/dashboard/stats?days=${days}`);
  },
  activity(limit = 30) {
    return apiRequest<{ activities: ApiActivity[]; total: number }>(`/activity?limit=${limit}`);
  },
};

export const dockerApi = {
  status() {
    return apiRequest<{ docker: ApiDockerSystemStatus }>('/docker/status');
  },
};

export const repoApi = {
  inspect(payload: { repositoryUrl: string; branch?: string; detectFramework?: boolean }) {
    return apiRequest<ApiRepoInspection>('/repositories/inspect', {
      method: 'POST',
      body: payload,
    });
  },
};

export const containersApi = {
  list(projectId?: string) {
    const qs = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
    return apiRequest<{ containers: ApiContainer[]; total: number }>(`/containers${qs}`);
  },
  get(id: string) {
    return apiRequest<{ container: ApiContainer }>(`/containers/${id}`);
  },
  start(id: string) {
    return apiRequest<{ container: ApiContainer }>(`/containers/${id}/start`, { method: 'POST' });
  },
  stop(id: string) {
    return apiRequest<{ container: ApiContainer }>(`/containers/${id}/stop`, { method: 'POST' });
  },
  restart(id: string) {
    return apiRequest<{ container: ApiContainer }>(`/containers/${id}/restart`, { method: 'POST' });
  },
  logs(id: string, tail = 120) {
    return apiRequest<{ containerId: string; status: string; lines: string[] }>(
      `/containers/${id}/logs?tail=${tail}`
    );
  },
  remove(id: string) {
    return apiRequest<{ id: string; containerId: string; removed: boolean }>(`/containers/${id}`, {
      method: 'DELETE',
    });
  },
};

export type ApiPipelineStatus = 'Active' | 'Paused' | 'Disabled';
export type ApiPipelineExecutionStatus = 'Queued' | 'Running' | 'Success' | 'Failed' | 'Canceled';
export type ApiPipelineStageStatus = 'Pending' | 'Running' | 'Success' | 'Failed' | 'Skipped' | 'Canceled';

export interface ApiGitHubConnection {
  id: string;
  githubUserId: string;
  githubUsername: string;
  githubName: string | null;
  avatarUrl: string | null;
  profileUrl: string | null;
  scopes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ApiGitHubRepoItem {
  githubRepositoryId: string;
  name: string;
  fullName: string;
  repositoryUrl: string;
  defaultBranch: string;
  visibility: 'public' | 'private';
  description: string | null;
  language: string | null;
  updatedAt: string;
  imported: boolean;
  importedRepositoryId: string | null;
}

export interface ApiGitHubCommitItem {
  hash: string;
  shortHash: string;
  message: string;
  author: string;
  date: string;
  url?: string;
}

export interface ApiConnectedRepository {
  id: string;
  userId: string;
  githubConnectionId: string | null;
  githubRepositoryId: string;
  name: string;
  fullName: string;
  repositoryUrl: string;
  defaultBranch: string;
  visibility: 'public' | 'private';
  description: string | null;
  language: string | null;
  createdAt: string;
  updatedAt: string;
  pipelines?: Array<{
    id: string;
    name: string;
    branch: string;
    status: ApiPipelineStatus;
    autoDeploy: boolean;
    project?: {
      id: string;
      name: string;
      slug: string;
      framework: string;
    };
  }>;
}

export interface ApiPipelineStage {
  id: string;
  executionId: string;
  stageOrder: number;
  stageName: string;
  status: ApiPipelineStageStatus;
  startedAt: string | null;
  completedAt: string | null;
  errorMessage: string | null;
}

export interface ApiPipelineLog {
  id: string;
  executionId: string;
  stageId: string | null;
  logLevel: string;
  message: string;
  timestamp: string;
}

export interface ApiPipelineExecution {
  id: string;
  pipelineId: string;
  deploymentId: string | null;
  commitHash: string;
  commitMessage: string | null;
  commitAuthor: string | null;
  branch: string;
  triggerType: string;
  deliveryId: string | null;
  status: ApiPipelineExecutionStatus;
  currentStage: string | null;
  startedAt: string;
  completedAt: string | null;
  duration: number | null;
  failureReason: string | null;
  createdAt: string;
  pipeline?: {
    id: string;
    name: string;
    branch: string;
    environment?: ApiEnvScope;
    projectId: string;
    project?: { id: string; name: string; slug: string; framework: string; region?: string };
    repository?: { id: string; fullName: string; repositoryUrl?: string };
  };
  stages: ApiPipelineStage[];
  logs?: ApiPipelineLog[];
  deployment?: {
    id: string;
    status: ApiDeploymentStatus;
    deploymentUrl: string | null;
    container?: ApiContainer | null;
    dockerImage?: ApiDockerImage | null;
  } | null;
}

export interface ApiPipeline {
  id: string;
  projectId: string;
  repositoryId: string | null;
  name: string;
  branch: string;
  installCommand: string;
  lintCommand: string;
  testCommand: string;
  buildCommand: string;
  startCommand: string;
  outputDir: string;
  environment: ApiEnvScope;
  autoDeploy: boolean;
  prPreviews: boolean;
  status: ApiPipelineStatus;
  createdAt: string;
  updatedAt: string;
  project?: {
    id: string;
    name: string;
    slug: string;
    framework: string;
    region?: string;
    repositoryUrl?: string;
  };
  repository?: {
    id: string;
    name: string;
    fullName: string;
    repositoryUrl: string;
    visibility: 'public' | 'private';
  } | null;
  executions?: ApiPipelineExecution[];
}

export interface ApiWebhookEvent {
  id: string;
  deliveryId: string;
  eventType: string;
  repositoryFullName: string;
  branch: string | null;
  commitHash: string | null;
  signatureValid: boolean;
  status: string;
  payloadSummary: string | null;
  errorMessage: string | null;
  createdAt: string;
  repository?: { id: string; name: string; fullName: string } | null;
}

export const githubApi = {
  status() {
    return apiRequest<{
      oauthConfigured: boolean;
      connected: boolean;
      connection: ApiGitHubConnection | null;
    }>('/github/status');
  },
  oauthUrl() {
    return apiRequest<{ url: string; state: string }>('/github/oauth/url');
  },
  oauthExchange(payload: { code: string; state: string }) {
    return apiRequest<{ connection: ApiGitHubConnection }>('/github/oauth/exchange', {
      method: 'POST',
      body: payload,
    });
  },
  disconnect() {
    return apiRequest<{ disconnected: boolean }>('/github/disconnect', {
      method: 'DELETE',
    });
  },
  listRemoteRepos(search?: string) {
    const qs = search?.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
    return apiRequest<{ repositories: ApiGitHubRepoItem[]; total: number }>(`/github/repos${qs}`);
  },
  listConnectedRepos(search?: string) {
    const qs = search?.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
    return apiRequest<{ repositories: ApiConnectedRepository[]; total: number }>(
      `/github/repositories${qs}`
    );
  },
  getRepositoryMetadata(id: string, branch?: string) {
    const qs = branch ? `?branch=${encodeURIComponent(branch)}` : '';
    return apiRequest<{
      repository: ApiConnectedRepository;
      branches: string[];
      commits: ApiGitHubCommitItem[];
      activeBranch: string;
    }>(`/github/repositories/${id}${qs}`);
  },
  importRepository(payload: {
    githubRepositoryId?: string;
    name: string;
    fullName: string;
    repositoryUrl: string;
    defaultBranch?: string;
    visibility?: 'public' | 'private';
    description?: string | null;
    language?: string | null;
    projectName?: string;
    framework?: string;
    region?: string;
    branch?: string;
    installCommand?: string;
    lintCommand?: string;
    testCommand?: string;
    buildCommand?: string;
    startCommand?: string;
    outputDir?: string;
    environment?: ApiEnvScope;
    autoDeploy?: boolean;
    prPreviews?: boolean;
    registerWebhook?: boolean;
  }) {
    return apiRequest<{
      repository: ApiConnectedRepository;
      project: ApiProject;
      pipeline: ApiPipeline;
      webhook: {
        registered: boolean;
        url: string;
        secretPreview: string;
        message: string;
      };
    }>('/github/repositories/import', {
      method: 'POST',
      body: payload,
    });
  },
};

export const pipelinesApi = {
  list(projectId?: string) {
    const qs = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
    return apiRequest<{ pipelines: ApiPipeline[]; total: number }>(`/pipelines${qs}`);
  },
  get(id: string) {
    return apiRequest<{ pipeline: ApiPipeline }>(`/pipelines/${id}`);
  },
  create(payload: {
    projectId: string;
    repositoryId?: string;
    name?: string;
    branch?: string;
    installCommand?: string;
    lintCommand?: string;
    testCommand?: string;
    buildCommand?: string;
    startCommand?: string;
    outputDir?: string;
    environment?: ApiEnvScope;
    autoDeploy?: boolean;
    prPreviews?: boolean;
  }) {
    return apiRequest<{ pipeline: ApiPipeline }>('/pipelines', {
      method: 'POST',
      body: payload,
    });
  },
  update(
    id: string,
    payload: Partial<{
      name: string;
      branch: string;
      installCommand: string;
      lintCommand: string;
      testCommand: string;
      buildCommand: string;
      startCommand: string;
      outputDir: string;
      environment: ApiEnvScope;
      autoDeploy: boolean;
      prPreviews: boolean;
      status: ApiPipelineStatus;
    }>
  ) {
    return apiRequest<{ pipeline: ApiPipeline }>(`/pipelines/${id}`, {
      method: 'PUT',
      body: payload,
    });
  },
  workflowYaml(id: string) {
    return apiRequest<{ filename: string; yaml: string }>(`/pipelines/${id}/workflow`);
  },
  trigger(
    id: string,
    payload?: { branch?: string; commitHash?: string; commitMessage?: string; runEngine?: boolean }
  ) {
    return apiRequest<{ execution: ApiPipelineExecution }>(`/pipelines/${id}/trigger`, {
      method: 'POST',
      body: payload ?? {},
    });
  },
  listExecutions(params?: { pipelineId?: string; limit?: number }) {
    const qs = new URLSearchParams();
    if (params?.pipelineId) qs.set('pipelineId', params.pipelineId);
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{ executions: ApiPipelineExecution[]; total: number }>(
      `/pipelines/executions${suffix}`
    );
  },
  getExecution(executionId: string) {
    return apiRequest<{ execution: ApiPipelineExecution }>(`/pipelines/executions/${executionId}`);
  },
  getExecutionLogs(executionId: string) {
    return apiRequest<{ logs: ApiPipelineLog[]; total: number }>(
      `/pipelines/executions/${executionId}/logs`
    );
  },
  executionStreamUrl(executionId: string) {
    const base = ((import.meta.env.VITE_API_URL as string | undefined) || '/api').replace(/\/$/, '');
    const token = getStoredToken();
    const qs = token ? `?token=${encodeURIComponent(token)}` : '';
    return `${base}/pipelines/executions/${executionId}/logs/stream${qs}`;
  },
  retryExecution(executionId: string) {
    return apiRequest<{ execution: ApiPipelineExecution }>(
      `/pipelines/executions/${executionId}/retry`,
      { method: 'POST', body: {} }
    );
  },
  cancelExecution(executionId: string) {
    return apiRequest<{ execution: ApiPipelineExecution }>(
      `/pipelines/executions/${executionId}/cancel`,
      { method: 'POST' }
    );
  },
};

export const webhooksApi = {
  events(limit = 30) {
    return apiRequest<{ events: ApiWebhookEvent[]; total: number }>(
      `/webhooks/events?limit=${limit}`
    );
  },
};

export interface ApiAwsConnection {
  id: string;
  userId: string;
  region: string;
  accountIdentifier: string;
  authMode: string;
  roleArn: string | null;
  externalId: string | null;
  callerArn: string | null;
  environment: ApiEnvScope;
  connectionStatus: 'Connected' | 'Disconnected' | 'PermissionWarning' | 'Error';
  validatedPermissions: {
    verified?: boolean;
    method?: string;
    grantedActions?: string[];
    missingActions?: string[];
    warnings?: string[];
  };
  lastCheckedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface ApiCloudResource {
  id: string;
  projectId: string;
  resourceType: string;
  resourceIdentifier: string;
  resourceArn: string | null;
  region: string;
  status: string;
  estimatedMonthlyNote: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  project?: { id: string; name: string; slug: string };
}

export interface ApiCloudMetric {
  id: string;
  cloudDeploymentId: string;
  metricName: string;
  metricValue: number;
  unit: string;
  recordedAt: string;
}

export interface ApiCloudDeployment {
  id: string;
  deploymentId: string | null;
  projectId: string;
  imageId: string | null;
  ecsCluster: string;
  ecsService: string;
  taskDefinition: string;
  previousTaskDef: string | null;
  targetGroupArn: string | null;
  listenerArn: string | null;
  certificateArn: string | null;
  customDomain: string | null;
  logGroupName: string | null;
  region: string;
  environment: ApiEnvScope;
  deploymentStatus: string;
  deploymentUrl: string | null;
  httpsVerified: boolean;
  desiredCount: number;
  runningCount: number;
  cpuUnits: number;
  memoryMb: number;
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
  project?: { id: string; name: string; slug: string; framework?: string };
  dockerImage?: {
    id: string;
    imageName: string;
    imageTag: string;
    ecrRepositoryUri?: string | null;
    ecrDigest?: string | null;
  } | null;
  metrics?: ApiCloudMetric[];
}

export interface ApiAwsOverview {
  connected: boolean;
  sdkReachable: boolean;
  region: string;
  connection: ApiAwsConnection | null;
  defaultCluster: string;
  baseDomain: string;
  requireBillableConfirm: boolean;
  cli: {
    aws: { installed: boolean; version: string | null };
    terraform: { installed: boolean; version: string | null };
  };
  counts: {
    trackedResources: number;
    cloudDeployments: number;
    liveClusters: number;
    liveServices: number;
    liveEcrRepos: number;
  };
  recentDeployments: ApiCloudDeployment[];
  costWarnings: string[];
  liveError?: string;
}

export interface ApiEcrRepository {
  repositoryName: string;
  repositoryArn: string;
  repositoryUri: string;
  registryId: string;
  createdAt?: string;
}

export interface ApiEcrImage {
  repositoryName: string;
  imageTags: string[];
  imageDigest: string;
  imageSizeInBytes: number;
  imagePushedAt?: string;
}

export const awsApi = {
  status() {
    return apiRequest<ApiAwsOverview>('/aws/status');
  },
  connect(payload: {
    region?: string;
    roleArn?: string | null;
    externalId?: string | null;
    environment?: ApiEnvScope;
  }) {
    return apiRequest<{
      connection: ApiAwsConnection;
      identity: { accountId: string; arn: string; userId: string; authMode: string };
      permissions: {
        verified: boolean;
        method: string;
        grantedActions: string[];
        missingActions: string[];
        warnings: string[];
      };
    }>('/aws/connect', {
      method: 'POST',
      body: payload,
    });
  },
  disconnect() {
    return apiRequest<{ disconnected: boolean }>('/aws/disconnect', { method: 'DELETE' });
  },
  listEcrRepos(region?: string) {
    const qs = region ? `?region=${encodeURIComponent(region)}` : '';
    return apiRequest<{ region: string; repositories: ApiEcrRepository[] }>(`/aws/ecr/repositories${qs}`);
  },
  createEcrRepo(payload: {
    projectId: string;
    repositoryName?: string;
    region?: string;
    confirmBillableCharges?: boolean;
  }) {
    return apiRequest<{ region: string; repository: ApiEcrRepository }>('/aws/ecr/repositories', {
      method: 'POST',
      body: payload,
    });
  },
  listEcrImages(repositoryName: string, region?: string) {
    const qs = new URLSearchParams({ repositoryName });
    if (region) qs.set('region', region);
    return apiRequest<{ region: string; repositoryName: string; images: ApiEcrImage[] }>(
      `/aws/ecr/images?${qs.toString()}`
    );
  },
  pushEcr(payload: {
    projectId: string;
    imageId?: string;
    localImageRef?: string;
    repositoryName?: string;
    tag?: string;
    region?: string;
    confirmBillableCharges?: boolean;
  }) {
    return apiRequest<{ ecrImageUri: string; digest: string; repository: ApiEcrRepository }>(
      '/aws/ecr/push',
      { method: 'POST', body: payload }
    );
  },
  listEcsOverview(cluster?: string, region?: string) {
    const qs = new URLSearchParams();
    if (cluster) qs.set('cluster', cluster);
    if (region) qs.set('region', region);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{
      region: string;
      clusters: Array<{
        clusterArn: string;
        clusterName: string;
        status: string;
        runningTasksCount: number;
        pendingTasksCount: number;
        activeServicesCount: number;
      }>;
      activeCluster: string;
      services: Array<{
        serviceArn: string;
        serviceName: string;
        status: string;
        taskDefinition: string;
        desiredCount: number;
        runningCount: number;
        pendingCount: number;
      }>;
    }>(`/aws/ecs/overview${suffix}`);
  },
  deployEcs(payload: {
    projectId: string;
    imageId?: string;
    ecrImageUri?: string;
    ecsCluster?: string;
    ecsService?: string;
    region?: string;
    environment?: ApiEnvScope;
    cpuUnits?: number;
    memoryMb?: number;
    desiredCount?: number;
    containerPort?: number;
    subnets?: string[];
    securityGroups?: string[];
    targetGroupArn?: string;
    loadBalancerArn?: string;
    certificateArn?: string;
    customDomain?: string;
    requireHttps?: boolean;
    confirmBillableCharges?: boolean;
    dryRun?: boolean;
  }) {
    return apiRequest<{
      dryRun: boolean;
      preflight?: {
        ecsCluster: string;
        ecsService: string;
        region: string;
        billableResources: string[];
        costNotice: string;
      };
      cloudDeployment?: ApiCloudDeployment;
      warnings?: string[];
    }>('/aws/ecs/deploy', { method: 'POST', body: payload });
  },
  listDeployments(projectId?: string) {
    const qs = projectId ? `?projectId=${encodeURIComponent(projectId)}` : '';
    return apiRequest<{ cloudDeployments: ApiCloudDeployment[]; total: number }>(
      `/aws/deployments${qs}`
    );
  },
  rollbackDeployment(id: string) {
    return apiRequest<{ cloudDeployment: ApiCloudDeployment }>(`/aws/deployments/${id}/rollback`, {
      method: 'POST',
    });
  },
  stopDeployment(id: string) {
    return apiRequest<{ cloudDeployment: ApiCloudDeployment }>(`/aws/deployments/${id}/stop`, {
      method: 'POST',
    });
  },
  verifyHttps(id: string) {
    return apiRequest<{ verified: boolean; cloudDeployment: ApiCloudDeployment }>(
      `/aws/deployments/${id}/verify-https`,
      { method: 'POST' }
    );
  },
  listAlb(region?: string) {
    const qs = region ? `?region=${encodeURIComponent(region)}` : '';
    return apiRequest<{
      region: string;
      loadBalancers: Array<{ arn: string; name: string; dnsName: string; scheme: string; state: string; vpcId: string }>;
      targetGroups: Array<{ arn: string; name: string; port: number; protocol: string; healthCheckPath: string }>;
      listeners: Array<{ arn: string; loadBalancerArn: string; port: number; protocol: string; certificateArns: string[] }>;
    }>(`/aws/alb${qs}`);
  },
  targetHealth(targetGroupArn: string, region?: string) {
    const qs = new URLSearchParams({ targetGroupArn });
    if (region) qs.set('region', region);
    return apiRequest<{
      targetGroupArn: string;
      healthyCount: number;
      unhealthyCount: number;
      drainingCount: number;
      initialCount: number;
      targets: Array<{ id: string; port: number; state: string; reason?: string }>;
    }>(`/aws/alb/target-health?${qs.toString()}`);
  },
  listDomains(region?: string) {
    const qs = region ? `?region=${encodeURIComponent(region)}` : '';
    return apiRequest<{
      region: string;
      certificates: Array<{
        certificateArn: string;
        domainName: string;
        status: string;
        renewalEligibility: string;
        notAfter?: string;
        validationRecords: Array<{ name: string; type: string; value: string; validationStatus: string }>;
      }>;
      hostedZones: Array<{ id: string; name: string; privateZone: boolean }>;
    }>(`/aws/domains${qs}`);
  },
  requestCert(payload: {
    projectId: string;
    domainName: string;
    region?: string;
    confirmBillableCharges?: boolean;
  }) {
    return apiRequest<{ certificate: { certificateArn: string; domainName: string; status: string } }>(
      '/aws/domains/certificate',
      { method: 'POST', body: payload }
    );
  },
  cloudWatchLogs(params?: {
    projectId?: string;
    logGroup?: string;
    filter?: string;
    limit?: number;
    region?: string;
  }) {
    const qs = new URLSearchParams();
    if (params?.projectId) qs.set('projectId', params.projectId);
    if (params?.logGroup) qs.set('logGroup', params.logGroup);
    if (params?.filter) qs.set('filter', params.filter);
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.region) qs.set('region', params.region);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{
      region: string;
      logGroupName: string;
      events: Array<{ timestamp: string; logStreamName: string; message: string }>;
    }>(`/aws/monitoring/logs${suffix}`);
  },
  cloudWatchMetrics(cloudDeploymentId: string) {
    return apiRequest<{
      cloudDeploymentId: string;
      ecsCluster: string;
      ecsService: string;
      metrics: {
        cpu: Array<{ timestamp: string; average: number; maximum: number; unit: string }>;
        memory: Array<{ timestamp: string; average: number; maximum: number; unit: string }>;
      };
      tasks: Array<{
        taskArn: string;
        lastStatus: string;
        desiredStatus: string;
        healthStatus: string;
        cpu: string;
        memory: string;
        startedAt?: string;
      }>;
    }>(`/aws/monitoring/metrics/${cloudDeploymentId}`);
  },
  costSummary() {
    return apiRequest<{
      disclaimer: string;
      budgets: {
        accessible: boolean;
        budgets: Array<{
          budgetName: string;
          limitAmount: number;
          limitUnit: string;
          actualSpend: number;
          forecastedSpend: number;
        }>;
        note: string;
      };
      inventory: {
        totalTrackedResources: number;
        activeCloudServices: number;
        totalRunningTasks: number;
        idleOrStoppedDeployments: number;
        resources: ApiCloudResource[];
      };
      recommendations: Array<{ severity: 'warning' | 'tip'; resource: string; action: string }>;
      costWarnings: string[];
    }>('/aws/costs/summary');
  },
  terraformOverview() {
    return apiRequest<{
      rootPath: string;
      autoApplyDisabled: boolean;
      safetyNotice: string;
      cli: { installed: boolean; version: string | null };
      modules: string[];
      environments: string[];
      validationStatus: { ran: boolean; valid: boolean; message: string };
    }>('/aws/terraform/overview');
  },
};
