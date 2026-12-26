import { z } from 'zod';

export const registerSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
    email: z.string().trim().email('Please provide a valid email address').max(255).toLowerCase(),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128)
      .regex(/[A-Za-z]/, 'Password must contain at least one letter')
      .regex(/\d/, 'Password must contain at least one number'),
    company: z.string().trim().max(120).optional(),
    role: z.string().trim().max(120).optional(),
  }),
});

export const loginSchema = z.object({
  body: z.object({
    email: z.string().trim().email('Please provide a valid email address').toLowerCase(),
    password: z.string().min(1, 'Password is required'),
  }),
});

export const updateProfileSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(120).optional(),
    avatar: z.string().trim().url('Avatar must be a valid URL').max(500).nullable().optional(),
    role: z.string().trim().max(120).optional(),
    company: z.string().trim().max(120).optional(),
    username: z
      .string()
      .trim()
      .min(2)
      .max(60)
      .regex(/^[a-zA-Z0-9_-]+$/, 'Username may only contain letters, numbers, _ and -')
      .nullable()
      .optional(),
    bio: z.string().trim().max(500).nullable().optional(),
    timezone: z.string().trim().max(80).optional(),
  }),
});
