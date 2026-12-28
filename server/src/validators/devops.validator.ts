import { z } from 'zod';

export const inspectRepositorySchema = z.object({
  body: z.object({
    repositoryUrl: z.string().trim().min(3, 'Repository URL is required').max(500),
    branch: z.string().trim().min(1).max(120).optional(),
    detectFramework: z.boolean().optional().default(true),
  }),
});

export const containerIdParamSchema = z.object({
  params: z.object({
    id: z.string().min(1),
  }),
});

export const containerLogsQuerySchema = z.object({
  params: z.object({
    id: z.string().min(1),
  }),
  query: z.object({
    tail: z.coerce.number().int().min(10).max(1000).optional().default(120),
  }),
});
