-- Phase 4: GitHub Integration and Automated CI/CD Pipeline Migration
-- Safely extends Phase 1-3 tables without dropping existing user or project data.

-- 1. Create Phase 4 enums
DO $$ BEGIN
  CREATE TYPE "PipelineStatus" AS ENUM ('Active', 'Paused', 'Disabled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "PipelineExecutionStatus" AS ENUM ('Queued', 'Running', 'Success', 'Failed', 'Canceled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "PipelineStageStatus" AS ENUM ('Pending', 'Running', 'Success', 'Failed', 'Skipped', 'Canceled');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. GitHubConnection table
CREATE TABLE IF NOT EXISTS "github_connections" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "githubUserId" VARCHAR(64),
  "githubUsername" VARCHAR(120) NOT NULL,
  "githubName" VARCHAR(160),
  "avatarUrl" TEXT,
  "profileUrl" VARCHAR(500),
  "scopes" VARCHAR(255) NOT NULL DEFAULT 'read:user,repo',
  "encryptedAccessToken" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "github_connections_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "github_connections_userId_key" UNIQUE ("userId"),
  CONSTRAINT "github_connections_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "github_connections_githubUsername_idx" ON "github_connections"("githubUsername");

-- 3. Repository table
CREATE TABLE IF NOT EXISTS "repositories" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "githubConnectionId" TEXT,
  "githubRepositoryId" VARCHAR(120) NOT NULL,
  "name" VARCHAR(160) NOT NULL,
  "fullName" VARCHAR(255) NOT NULL,
  "repositoryUrl" VARCHAR(500) NOT NULL,
  "defaultBranch" VARCHAR(120) NOT NULL DEFAULT 'main',
  "visibility" VARCHAR(20) NOT NULL DEFAULT 'public',
  "description" TEXT,
  "language" VARCHAR(60),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "repositories_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "repositories_userId_fullName_key" UNIQUE ("userId", "fullName"),
  CONSTRAINT "repositories_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "repositories_githubConnectionId_fkey"
    FOREIGN KEY ("githubConnectionId") REFERENCES "github_connections"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "repositories_userId_createdAt_idx" ON "repositories"("userId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "repositories_fullName_idx" ON "repositories"("fullName");

-- 4. Pipeline table
CREATE TABLE IF NOT EXISTS "pipelines" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "repositoryId" TEXT NOT NULL,
  "name" VARCHAR(140) NOT NULL DEFAULT 'CI/CD Pipeline',
  "branch" VARCHAR(120) NOT NULL DEFAULT 'main',
  "installCommand" VARCHAR(255) NOT NULL DEFAULT 'npm ci',
  "lintCommand" VARCHAR(255) NOT NULL DEFAULT 'npm run lint --if-present',
  "testCommand" VARCHAR(255) NOT NULL DEFAULT 'npm test --if-present',
  "buildCommand" VARCHAR(255) NOT NULL DEFAULT 'npm run build',
  "startCommand" VARCHAR(255) NOT NULL DEFAULT 'npm start',
  "outputDir" VARCHAR(120) NOT NULL DEFAULT 'dist',
  "environment" "EnvScope" NOT NULL DEFAULT 'production',
  "autoDeploy" BOOLEAN NOT NULL DEFAULT true,
  "prPreviews" BOOLEAN NOT NULL DEFAULT false,
  "status" "PipelineStatus" NOT NULL DEFAULT 'Active',
  "webhookSecretEncrypted" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pipelines_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "pipelines_projectId_branch_key" UNIQUE ("projectId", "branch"),
  CONSTRAINT "pipelines_projectId_fkey"
    FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "pipelines_repositoryId_fkey"
    FOREIGN KEY ("repositoryId") REFERENCES "repositories"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "pipelines_repositoryId_branch_idx" ON "pipelines"("repositoryId", "branch");
CREATE INDEX IF NOT EXISTS "pipelines_projectId_createdAt_idx" ON "pipelines"("projectId", "createdAt" DESC);

-- 5. PipelineExecution table
CREATE TABLE IF NOT EXISTS "pipeline_executions" (
  "id" TEXT NOT NULL,
  "pipelineId" TEXT NOT NULL,
  "deploymentId" TEXT,
  "commitHash" VARCHAR(64) NOT NULL,
  "commitMessage" VARCHAR(500) NOT NULL DEFAULT 'Manual trigger',
  "commitAuthor" VARCHAR(120) NOT NULL DEFAULT 'DeployZen CI',
  "branch" VARCHAR(120) NOT NULL DEFAULT 'main',
  "triggerType" VARCHAR(40) NOT NULL DEFAULT 'manual',
  "deliveryId" VARCHAR(128),
  "status" "PipelineExecutionStatus" NOT NULL DEFAULT 'Queued',
  "currentStage" VARCHAR(80) NOT NULL DEFAULT 'Pipeline Created',
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "duration" INTEGER NOT NULL DEFAULT 0,
  "failureReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pipeline_executions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "pipeline_executions_deploymentId_key" UNIQUE ("deploymentId"),
  CONSTRAINT "pipeline_executions_deliveryId_key" UNIQUE ("deliveryId"),
  CONSTRAINT "pipeline_executions_pipelineId_fkey"
    FOREIGN KEY ("pipelineId") REFERENCES "pipelines"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "pipeline_executions_deploymentId_fkey"
    FOREIGN KEY ("deploymentId") REFERENCES "deployments"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "pipeline_executions_pipelineId_createdAt_idx" ON "pipeline_executions"("pipelineId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "pipeline_executions_status_idx" ON "pipeline_executions"("status");

-- 6. PipelineStage table
CREATE TABLE IF NOT EXISTS "pipeline_stages" (
  "id" TEXT NOT NULL,
  "executionId" TEXT NOT NULL,
  "stageOrder" INTEGER NOT NULL,
  "stageName" VARCHAR(80) NOT NULL,
  "status" "PipelineStageStatus" NOT NULL DEFAULT 'Pending',
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "errorMessage" TEXT,
  CONSTRAINT "pipeline_stages_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "pipeline_stages_executionId_stageOrder_key" UNIQUE ("executionId", "stageOrder"),
  CONSTRAINT "pipeline_stages_executionId_fkey"
    FOREIGN KEY ("executionId") REFERENCES "pipeline_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "pipeline_stages_executionId_stageOrder_idx" ON "pipeline_stages"("executionId", "stageOrder");

-- 7. PipelineLog table
CREATE TABLE IF NOT EXISTS "pipeline_logs" (
  "id" TEXT NOT NULL,
  "executionId" TEXT NOT NULL,
  "stageId" TEXT,
  "logLevel" VARCHAR(20) NOT NULL DEFAULT 'info',
  "message" TEXT NOT NULL,
  "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "pipeline_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "pipeline_logs_executionId_fkey"
    FOREIGN KEY ("executionId") REFERENCES "pipeline_executions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "pipeline_logs_stageId_fkey"
    FOREIGN KEY ("stageId") REFERENCES "pipeline_stages"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "pipeline_logs_executionId_timestamp_idx" ON "pipeline_logs"("executionId", "timestamp" ASC);

-- 8. WebhookEvent table
CREATE TABLE IF NOT EXISTS "webhook_events" (
  "id" TEXT NOT NULL,
  "deliveryId" VARCHAR(128) NOT NULL,
  "eventType" VARCHAR(60) NOT NULL,
  "repositoryFullName" VARCHAR(255) NOT NULL,
  "branch" VARCHAR(120),
  "commitHash" VARCHAR(64),
  "signatureValid" BOOLEAN NOT NULL DEFAULT false,
  "status" VARCHAR(40) NOT NULL DEFAULT 'Processed',
  "payloadSummary" TEXT,
  "errorMessage" TEXT,
  "repositoryId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "webhook_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "webhook_events_deliveryId_key" UNIQUE ("deliveryId"),
  CONSTRAINT "webhook_events_repositoryId_fkey"
    FOREIGN KEY ("repositoryId") REFERENCES "repositories"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "webhook_events_repositoryFullName_createdAt_idx" ON "webhook_events"("repositoryFullName", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "webhook_events_createdAt_idx" ON "webhook_events"("createdAt" DESC);
