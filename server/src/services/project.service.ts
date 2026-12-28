import { prisma } from '../config/database';
import { NotFoundError } from '../utils/errors';
import { slugify } from '../utils/format';
import { logActivity } from './activity.service';

interface CreateProjectInput {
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
}

interface UpdateProjectInput {
  name?: string;
  description?: string;
  framework?: string;
  repositoryUrl?: string;
  branch?: string;
  region?: string;
  buildCommand?: string;
  startCommand?: string;
  outputDir?: string;
  dockerfilePath?: string;
  healthCheckPath?: string;
  autoDeploy?: boolean;
}

interface ListProjectsFilter {
  search?: string;
  framework?: string;
  region?: string;
  sort?: 'newest' | 'oldest' | 'name';
}

function summarizeProject<
  T extends {
    deployments?: Array<{
      id: string;
      status: string;
      commitHash: string;
      commitMessage: string;
      buildDuration: number;
      deploymentUrl: string | null;
      createdAt: Date;
    }>;
    _count?: { deployments: number; envVariables: number };
  },
>(project: T) {
  const deployments = project.deployments ?? [];
  const totalDeployments = project._count?.deployments ?? deployments.length;
  const completed = deployments.filter((d) => d.status === 'Success' || d.status === 'Failed');
  const successes = completed.filter((d) => d.status === 'Success').length;
  const successRate = completed.length > 0 ? Number(((successes / completed.length) * 100).toFixed(1)) : 100;
  const durations = deployments.filter((d) => d.buildDuration > 0).map((d) => d.buildDuration);
  const avgBuildDuration =
    durations.length > 0 ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;
  const latest = deployments[0] ?? null;

  return {
    ...project,
    stats: {
      totalDeployments,
      envVarCount: project._count?.envVariables ?? 0,
      successRate,
      avgBuildDuration,
      lastDeployment: latest,
    },
  };
}

export async function listProjects(userId: string, filters: ListProjectsFilter) {
  const where: Record<string, unknown> = { userId };

  if (filters.framework && filters.framework !== 'all') {
    where.framework = filters.framework;
  }
  if (filters.region && filters.region !== 'all') {
    where.region = filters.region;
  }
  if (filters.search) {
    where.OR = [
      { name: { contains: filters.search, mode: 'insensitive' } },
      { description: { contains: filters.search, mode: 'insensitive' } },
      { repositoryUrl: { contains: filters.search, mode: 'insensitive' } },
      { framework: { contains: filters.search, mode: 'insensitive' } },
    ];
  }

  const orderBy =
    filters.sort === 'name'
      ? { name: 'asc' as const }
      : filters.sort === 'oldest'
        ? { createdAt: 'asc' as const }
        : { createdAt: 'desc' as const };

  const projects = await prisma.project.findMany({
    where,
    orderBy,
    include: {
      deployments: {
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: {
          id: true,
          status: true,
          commitHash: true,
          commitMessage: true,
          buildDuration: true,
          deploymentUrl: true,
          createdAt: true,
        },
      },
      _count: {
        select: { deployments: true, envVariables: true },
      },
    },
  });

  return projects.map(summarizeProject);
}

export async function getProjectById(userId: string, projectId: string) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId },
    include: {
      deployments: {
        orderBy: { createdAt: 'desc' },
        take: 25,
        select: {
          id: true,
          status: true,
          environment: true,
          branch: true,
          commitHash: true,
          commitMessage: true,
          trigger: true,
          author: true,
          buildDuration: true,
          deploymentUrl: true,
          failingStage: true,
          errorMessage: true,
          errorSummary: true,
          containerId: true,
          imageId: true,
          createdAt: true,
          updatedAt: true,
          dockerImage: {
            select: {
              id: true,
              imageName: true,
              imageTag: true,
              sizeBytes: true,
              buildStatus: true,
              createdAt: true,
            },
          },
          container: {
            select: {
              id: true,
              containerId: true,
              imageName: true,
              status: true,
              healthStatus: true,
              internalPort: true,
              hostPort: true,
              cpuPercent: true,
              memoryUsageMb: true,
              memoryLimitMb: true,
              createdAt: true,
            },
          },
        },
      },
      dockerImages: {
        orderBy: { createdAt: 'desc' },
        take: 15,
      },
      _count: {
        select: { deployments: true, envVariables: true },
      },
    },
  });

  if (!project) {
    throw new NotFoundError('Project not found');
  }

  return summarizeProject(project);
}

export async function assertProjectOwnership(userId: string, projectId: string) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, userId },
  });
  if (!project) {
    throw new NotFoundError('Project not found');
  }
  return project;
}

export async function createProject(userId: string, input: CreateProjectInput) {
  let slug = slugify(input.name);
  const existing = await prisma.project.findFirst({ where: { userId, slug } });
  if (existing) {
    slug = `${slug}-${Math.random().toString(36).slice(2, 6)}`;
  }

  const project = await prisma.project.create({
    data: {
      userId,
      name: input.name,
      slug,
      description: input.description ?? '',
      framework: input.framework,
      repositoryUrl: input.repositoryUrl,
      branch: input.branch ?? 'main',
      region: input.region ?? 'us-east-1',
      buildCommand: input.buildCommand ?? 'npm run build',
      startCommand: input.startCommand ?? 'npm start',
      outputDir: input.outputDir ?? 'dist',
      dockerfilePath: input.dockerfilePath ?? 'Dockerfile',
      healthCheckPath: input.healthCheckPath ?? '/',
      autoDeploy: input.autoDeploy ?? true,
    },
    include: {
      deployments: { orderBy: { createdAt: 'desc' }, take: 5 },
      _count: { select: { deployments: true, envVariables: true } },
    },
  });

  await logActivity({
    userId,
    projectId: project.id,
    action: 'project.created',
    description: `Created project "${project.name}" (${project.framework}) connected to ${project.repositoryUrl}`,
  });

  return summarizeProject(project);
}

export async function updateProject(userId: string, projectId: string, input: UpdateProjectInput) {
  await assertProjectOwnership(userId, projectId);

  const project = await prisma.project.update({
    where: { id: projectId },
    data: input,
    include: {
      deployments: { orderBy: { createdAt: 'desc' }, take: 10 },
      _count: { select: { deployments: true, envVariables: true } },
    },
  });

  await logActivity({
    userId,
    projectId: project.id,
    action: 'project.updated',
    description: `Updated settings for "${project.name}"`,
  });

  return summarizeProject(project);
}

export async function deleteProject(userId: string, projectId: string) {
  const existing = await assertProjectOwnership(userId, projectId);

  await prisma.project.delete({
    where: { id: projectId },
  });

  await logActivity({
    userId,
    projectId: null,
    action: 'project.deleted',
    description: `Deleted project "${existing.name}"`,
  });

  return { id: projectId, deleted: true };
}
