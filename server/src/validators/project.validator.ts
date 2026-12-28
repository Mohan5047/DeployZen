import { z } from 'zod';

const FRAMEWORKS = [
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
] as const;

export const createProjectSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2, 'Project name must be at least 2 characters').max(120),
    description: z.string().trim().max(1000).optional().default(''),
    framework: z.enum(FRAMEWORKS).default('Next.js'),
    repositoryUrl: z
      .string()
      .trim()
      .min(3, 'Repository URL or owner/repo is required')
      .max(500),
    branch: z.string().trim().min(1).max(120).optional().default('main'),
    region: z.string().trim().min(2).max(40).optional().default('us-east-1'),
    buildCommand: z.string().trim().min(1).max(255).optional().default('npm run build'),
    startCommand: z.string().trim().min(1).max(255).optional().default('npm start'),
    outputDir: z.string().trim().min(1).max(120).optional().default('dist'),
    dockerfilePath: z.string().trim().min(1).max(255).optional().default('Dockerfile'),
    healthCheckPath: z.string().trim().min(1).max(255).optional().default('/'),
    autoDeploy: z.boolean().optional().default(true),
  }),
});

export const updateProjectSchema = z.object({
  params: z.object({
    id: z.string().min(1),
  }),
  body: z
    .object({
      name: z.string().trim().min(2).max(120).optional(),
      description: z.string().trim().max(1000).optional(),
      framework: z.enum(FRAMEWORKS).optional(),
      repositoryUrl: z.string().trim().min(3).max(500).optional(),
      branch: z.string().trim().min(1).max(120).optional(),
      region: z.string().trim().min(2).max(40).optional(),
      buildCommand: z.string().trim().min(1).max(255).optional(),
      startCommand: z.string().trim().min(1).max(255).optional(),
      outputDir: z.string().trim().min(1).max(120).optional(),
      dockerfilePath: z.string().trim().min(1).max(255).optional(),
      healthCheckPath: z.string().trim().min(1).max(255).optional(),
      autoDeploy: z.boolean().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update',
    }),
});

export const listProjectsQuerySchema = z.object({
  query: z.object({
    search: z.string().trim().max(120).optional(),
    framework: z.string().trim().max(40).optional(),
    region: z.string().trim().max(40).optional(),
    sort: z.enum(['newest', 'oldest', 'name']).optional().default('newest'),
  }),
});

export const projectIdParamSchema = z.object({
  params: z.object({
    id: z.string().min(1),
  }),
});
