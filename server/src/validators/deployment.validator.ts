import { z } from 'zod';

export const DEPLOYMENT_STATUSES = [
  'Queued',
  'SourceRetrieval',
  'Configuration',
  'DockerBuild',
  'ImageValidation',
  'ContainerStartup',
  'HealthCheck',
  'Building',
  'Deploying',
  'Success',
  'Failed',
  'Canceled',
] as const;

export const ENV_SCOPES = ['development', 'preview', 'production'] as const;

export const createDeploymentSchema = z.object({
  body: z.object({
    projectId: z.string().min(1, 'projectId is required'),
    environment: z.enum(ENV_SCOPES).optional().default('production'),
    branch: z.string().trim().min(1).max(120).optional(),
    commitHash: z.string().trim().min(4).max(64).optional(),
    commitMessage: z.string().trim().min(1).max(500).optional(),
    healthCheckPath: z.string().trim().min(1).max(255).optional(),
    trigger: z
      .enum(['Git Push', 'Manual', 'PR Preview', 'Rollback', 'API'])
      .optional()
      .default('Manual'),
    runEngine: z.boolean().optional(),
    simulate: z.boolean().optional(),
    simulateOutcome: z.enum(['Success', 'Failed']).optional(),
  }),
});

export const updateDeploymentStatusSchema = z.object({
  params: z.object({
    id: z.string().min(1),
  }),
  body: z.object({
    status: z.enum(DEPLOYMENT_STATUSES),
    buildDuration: z.number().int().min(0).max(86400).optional(),
    deploymentUrl: z.string().trim().max(500).nullable().optional(),
    errorSummary: z.string().trim().max(1000).nullable().optional(),
  }),
});

export const listDeploymentsQuerySchema = z.object({
  query: z.object({
    projectId: z.string().trim().optional(),
    status: z.enum(DEPLOYMENT_STATUSES).optional(),
    environment: z.enum(ENV_SCOPES).optional(),
    search: z.string().trim().max(120).optional(),
    limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  }),
});

export const deploymentIdParamSchema = z.object({
  params: z.object({
    id: z.string().min(1),
  }),
});
