import { z } from 'zod';
import { ENV_SCOPES } from './deployment.validator';

export const githubCallbackQuerySchema = z.object({
  query: z.object({
    code: z.string().min(1, 'OAuth code is required'),
    state: z.string().min(1, 'OAuth state is required'),
  }),
});

export const githubExchangeBodySchema = z.object({
  body: z.object({
    code: z.string().min(1, 'OAuth code is required'),
    state: z.string().min(1, 'OAuth state is required'),
  }),
});

export const importRepoSchema = z.object({
  body: z.object({
    githubRepositoryId: z.string().trim().max(120).optional(),
    name: z.string().trim().min(1).max(160),
    fullName: z.string().trim().min(3).max(255),
    repositoryUrl: z.string().trim().min(3).max(500),
    defaultBranch: z.string().trim().min(1).max(120).optional().default('main'),
    visibility: z.enum(['public', 'private']).optional().default('public'),
    description: z.string().trim().max(1000).nullable().optional(),
    language: z.string().trim().max(60).nullable().optional(),
    projectName: z.string().trim().min(2).max(120).optional(),
    framework: z.string().trim().max(40).optional(),
    region: z.string().trim().max(40).optional(),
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
    registerWebhook: z.boolean().optional().default(true),
  }),
});

export const repoIdParamSchema = z.object({
  params: z.object({
    id: z.string().min(1),
  }),
});
