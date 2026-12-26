import { apiRequest } from './apiClient';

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

export type ApiDeploymentStatus = 'Queued' | 'Building' | 'Deploying' | 'Success' | 'Failed';
export type ApiEnvScope = 'development' | 'preview' | 'production';

export interface ApiLogEntry {
  id: string;
  timestamp: string;
  stage: 'Clone' | 'Install' | 'Build' | 'Test' | 'Containerize' | 'Deploy';
  level: 'info' | 'success' | 'warn' | 'error' | 'cmd';
  message: string;
}

export interface ApiDeployment {
  id: string;
  projectId: string;
  status: ApiDeploymentStatus;
  environment: ApiEnvScope;
  branch: string;
  commitHash: string;
  commitMessage: string;
  trigger: string;
  author: string;
  buildDuration: number;
  deploymentUrl: string | null;
  errorSummary: string | null;
  logs: ApiLogEntry[];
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
  outputDir: string;
  autoDeploy: boolean;
  userId: string;
  createdAt: string;
  updatedAt: string;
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
    outputDir?: string;
    autoDeploy?: boolean;
  }) {
    return apiRequest<{ project: ApiProject }>('/projects', {
      method: 'POST',
      body: payload,
    });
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
      outputDir: string;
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
    trigger?: string;
    simulate?: boolean;
    simulateOutcome?: 'Success' | 'Failed';
  }) {
    return apiRequest<{ deployment: ApiDeployment }>('/deployments', {
      method: 'POST',
      body: payload,
    });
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
