import { z } from 'zod';
import { ENV_SCOPES } from './deployment.validator';

export const createPipelineSchema = z.object({
  body: z.object({
    projectId: z.string().min(1, 'projectId is required'),
    repositoryId: z.string().min(1).optional(),
    name: z.string().trim().min(2).max(140).optional(),
    branch: z.string().trim().min(1).max(120).optional(),
    installCommand: z.string().trim().min(1).max(255).optional(),
    lintCommand: z.string().trim().min(1).max(255).optional(),
    testCommand: z.string().trim().min(1).max(255).optional(),
    buildCommand: z.string().trim().min(1).max(255).optional(),
    startCommand: z.string().trim().min(1).max(255).optional(),
    outputDir: z.string().trim().min(1).max(120).optional(),
    environment: z.enum(ENV_SCOPES).optional().default('production'),
    autoDeploy: z.boolean().optional().default(true),
    prPreviews: z.boolean().optional().default(false),
  }),
});

export const updatePipelineSchema = z.object({
  params: z.object({
    id: z.string().min(1),
  }),
  body: z
    .object({
      name: z.string().trim().min(2).max(140).optional(),
      branch: z.string().trim().min(1).max(120).optional(),
      installCommand: z.string().trim().min(1).max(255).optional(),
      lintCommand: z.string().trim().min(1).max(255).optional(),
      testCommand: z.string().trim().min(1).max(255).optional(),
      buildCommand: z.string().trim().min(1).max(255).optional(),
      startCommand: z.string().trim().min(1).max(255).optional(),
      outputDir: z.string().trim().min(1).max(120).optional(),
      environment: z.enum(ENV_SCOPES).optional(),
      autoDeploy: z.boolean().optional(),
      prPreviews: z.boolean().optional(),
      status: z.enum(['Active', 'Paused', 'Disabled']).optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'At least one field must be provided for update',
    }),
});

export const pipelineIdParamSchema = z.object({
  params: z.object({
    id: z.string().min(1),
  }),
});

export const triggerPipelineSchema = z.object({
  params: z.object({
    id: z.string().min(1),
  }),
  body: z
    .object({
      branch: z.string().trim().min(1).max(120).optional(),
      commitHash: z.string().trim().min(4).max(64).optional(),
      commitMessage: z.string().trim().min(1).max(500).optional(),
      runEngine: z.boolean().optional(),
    })
    .optional()
    .default({}),
});

export const executionIdParamSchema = z.object({
  params: z.object({
    executionId: z.string().min(1),
  }),
});
