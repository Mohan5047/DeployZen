import { z } from 'zod';
import { ENV_SCOPES } from './deployment.validator';

const envKeySchema = z
  .string()
  .trim()
  .min(1, 'Key is required')
  .max(128)
  .transform((v) => v.toUpperCase())
  .refine((v) => /^[A-Z_][A-Z0-9_]*$/.test(v), {
    message: 'Key must contain only uppercase letters, numbers, and underscores, and cannot start with a number',
  });

export const createEnvSchema = z.object({
  params: z.object({
    id: z.string().min(1),
  }),
  body: z.object({
    key: envKeySchema,
    value: z.string().min(1, 'Value is required').max(10000),
    environment: z.enum(ENV_SCOPES).default('production'),
    isSensitive: z.boolean().optional().default(true),
    note: z.string().trim().max(300).nullable().optional(),
  }),
});

export const updateEnvSchema = z.object({
  params: z.object({
    id: z.string().min(1),
    envId: z.string().min(1),
  }),
  body: z
    .object({
      key: envKeySchema.optional(),
      value: z.string().min(1).max(10000).optional(),
      environment: z.enum(ENV_SCOPES).optional(),
      isSensitive: z.boolean().optional(),
      note: z.string().trim().max(300).nullable().optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one field must be provided for update',
    }),
});

export const envIdParamsSchema = z.object({
  params: z.object({
    id: z.string().min(1),
    envId: z.string().min(1),
  }),
});

export const listEnvQuerySchema = z.object({
  params: z.object({
    id: z.string().min(1),
  }),
  query: z.object({
    environment: z.enum(ENV_SCOPES).optional(),
  }),
});
