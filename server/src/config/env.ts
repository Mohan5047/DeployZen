import dotenv from 'dotenv';
import os from 'os';
import path from 'path';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('7d'),
  JWT_ISSUER: z.string().default('deployzen-api'),
  JWT_AUDIENCE: z.string().default('deployzen-client'),
  ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, 'ENCRYPTION_KEY must be a 64-character hex string (32 bytes)'),
  CORS_ORIGIN: z.string().default('http://localhost:5173,http://127.0.0.1:5173'),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  DEPLOY_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30),
  SIMULATE_DEPLOYMENTS: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  DEPLOYMENT_MODE: z.enum(['docker', 'auto']).default('docker'),
  BUILD_WORKSPACES_DIR: z
    .string()
    .optional()
    .transform((v) => (v && v.trim() ? path.resolve(v) : path.join(os.tmpdir(), 'deployzen-builds'))),
  PORT_RANGE_START: z.coerce.number().int().min(1024).max(65000).default(31000),
  PORT_RANGE_END: z.coerce.number().int().min(1025).max(65535).default(39999),
  BUILD_TIMEOUT_MS: z.coerce.number().int().min(5000).max(900000).default(300_000),
  GIT_TIMEOUT_MS: z.coerce.number().int().min(5000).max(180000).default(60_000),
  HEALTHCHECK_TIMEOUT_MS: z.coerce.number().int().min(2000).max(180000).default(30_000),
  CONTAINER_MEMORY_LIMIT: z.string().default('512m'),
  CONTAINER_CPU_LIMIT: z.string().default('0.5'),
  CONTAINER_PIDS_LIMIT: z.coerce.number().int().min(16).max(1024).default(128),
  PROXY_BASE_URL: z.string().default('http://localhost:4000'),
  FRONTEND_URL: z.string().default('http://localhost:5173'),
  ALLOW_LOCAL_REPOS: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  GITHUB_CLIENT_ID: z.string().optional().default(''),
  GITHUB_CLIENT_SECRET: z.string().optional().default(''),
  GITHUB_CALLBACK_URL: z.string().default('http://localhost:4000/api/github/callback'),
  GITHUB_OAUTH_SCOPES: z.string().default('read:user,repo'),
  GITHUB_WEBHOOK_SECRET: z.string().optional().default(''),
  PIPELINE_TIMEOUT_MS: z.coerce.number().int().min(10000).max(900000).default(420_000),
  COMMAND_TIMEOUT_MS: z.coerce.number().int().min(5000).max(300000).default(120_000),
  // Phase 5 AWS Cloud Infrastructure
  AWS_DEFAULT_REGION: z.string().default('us-east-1'),
  AWS_ROLE_ARN: z.string().optional().default(''),
  AWS_EXTERNAL_ID: z.string().optional().default(''),
  AWS_ECS_CLUSTER: z.string().default('deployzen-cluster'),
  AWS_ECR_REPOSITORY_PREFIX: z.string().default('deployzen'),
  AWS_VPC_ID: z.string().optional().default(''),
  AWS_SUBNET_IDS: z.string().optional().default(''),
  AWS_SECURITY_GROUP_IDS: z.string().optional().default(''),
  AWS_ALB_ARN: z.string().optional().default(''),
  AWS_HTTPS_LISTENER_ARN: z.string().optional().default(''),
  AWS_EXECUTION_ROLE_ARN: z.string().optional().default(''),
  AWS_TASK_ROLE_ARN: z.string().optional().default(''),
  AWS_CLOUDWATCH_LOG_GROUP: z.string().default('/ecs/deployzen'),
  AWS_BASE_DOMAIN: z.string().default('deployzen.example'),
  AWS_REQUIRE_BILLABLE_CONFIRM: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Invalid backend environment configuration:');
  for (const issue of parsed.error.issues) {
    console.error(`   - ${issue.path.join('.')}: ${issue.message}`);
  }
  console.error('Copy server/.env.example to server/.env and fill in the required values.');
  process.exit(1);
}

export const env = {
  ...parsed.data,
  corsOrigins: parsed.data.CORS_ORIGIN.split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  isProduction: parsed.data.NODE_ENV === 'production',
  isTest: parsed.data.NODE_ENV === 'test',
};
