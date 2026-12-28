-- Phase 3: Docker Containerization and Deployment Engine Migration
-- Safely extends existing Phase 2 tables without dropping user or project data.

-- 1. Extend DeploymentStatus enum non-destructively
ALTER TYPE "DeploymentStatus" ADD VALUE IF NOT EXISTS 'SourceRetrieval';
ALTER TYPE "DeploymentStatus" ADD VALUE IF NOT EXISTS 'Configuration';
ALTER TYPE "DeploymentStatus" ADD VALUE IF NOT EXISTS 'DockerBuild';
ALTER TYPE "DeploymentStatus" ADD VALUE IF NOT EXISTS 'ImageValidation';
ALTER TYPE "DeploymentStatus" ADD VALUE IF NOT EXISTS 'ContainerStartup';
ALTER TYPE "DeploymentStatus" ADD VALUE IF NOT EXISTS 'HealthCheck';
ALTER TYPE "DeploymentStatus" ADD VALUE IF NOT EXISTS 'Canceled';

-- 2. Add Phase 3 enums
DO $$ BEGIN
  CREATE TYPE "DockerBuildStatus" AS ENUM ('Pending', 'Building', 'Ready', 'Failed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ContainerRuntimeStatus" AS ENUM ('Created', 'Running', 'Stopped', 'Exited', 'Removing', 'Failed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ContainerHealthStatus" AS ENUM ('Unknown', 'Starting', 'Healthy', 'Unhealthy');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 3. Extend projects table with build/start/health metadata
ALTER TABLE "projects"
  ADD COLUMN IF NOT EXISTS "startCommand" VARCHAR(255) NOT NULL DEFAULT 'npm start',
  ADD COLUMN IF NOT EXISTS "dockerfilePath" VARCHAR(255) NOT NULL DEFAULT 'Dockerfile',
  ADD COLUMN IF NOT EXISTS "healthCheckPath" VARCHAR(255) NOT NULL DEFAULT '/';

-- 4. Create docker_images table
CREATE TABLE IF NOT EXISTS "docker_images" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "imageName" VARCHAR(255) NOT NULL,
  "imageTag" VARCHAR(128) NOT NULL,
  "digest" VARCHAR(128),
  "sizeBytes" INTEGER NOT NULL DEFAULT 0,
  "buildStatus" "DockerBuildStatus" NOT NULL DEFAULT 'Pending',
  "dockerfileUsed" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "docker_images_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "docker_images_projectId_fkey"
    FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "docker_images_projectId_createdAt_idx" ON "docker_images"("projectId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "docker_images_imageName_imageTag_idx" ON "docker_images"("imageName", "imageTag");

-- 5. Extend deployments table
ALTER TABLE "deployments"
  ADD COLUMN IF NOT EXISTS "imageId" TEXT,
  ADD COLUMN IF NOT EXISTS "containerId" VARCHAR(128),
  ADD COLUMN IF NOT EXISTS "internalPort" INTEGER,
  ADD COLUMN IF NOT EXISTS "healthCheckPath" VARCHAR(255) NOT NULL DEFAULT '/',
  ADD COLUMN IF NOT EXISTS "failingStage" VARCHAR(80),
  ADD COLUMN IF NOT EXISTS "errorMessage" TEXT,
  ADD COLUMN IF NOT EXISTS "startedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "completedAt" TIMESTAMP(3);

DO $$ BEGIN
  ALTER TABLE "deployments"
    ADD CONSTRAINT "deployments_imageId_fkey"
    FOREIGN KEY ("imageId") REFERENCES "docker_images"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS "deployments_imageId_idx" ON "deployments"("imageId");

-- 6. Create deployment_logs table
CREATE TABLE IF NOT EXISTS "deployment_logs" (
  "id" TEXT NOT NULL,
  "deploymentId" TEXT NOT NULL,
  "stage" VARCHAR(60) NOT NULL,
  "level" VARCHAR(20) NOT NULL DEFAULT 'info',
  "message" TEXT NOT NULL,
  "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "deployment_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "deployment_logs_deploymentId_fkey"
    FOREIGN KEY ("deploymentId") REFERENCES "deployments"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "deployment_logs_deploymentId_timestamp_idx" ON "deployment_logs"("deploymentId", "timestamp" ASC);

-- 7. Create containers table
CREATE TABLE IF NOT EXISTS "containers" (
  "id" TEXT NOT NULL,
  "deploymentId" TEXT NOT NULL,
  "containerId" VARCHAR(128) NOT NULL,
  "imageName" VARCHAR(255) NOT NULL,
  "internalPort" INTEGER NOT NULL DEFAULT 3000,
  "hostPort" INTEGER NOT NULL,
  "status" "ContainerRuntimeStatus" NOT NULL DEFAULT 'Created',
  "healthStatus" "ContainerHealthStatus" NOT NULL DEFAULT 'Unknown',
  "cpuPercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "memoryUsageMb" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "memoryLimitMb" DOUBLE PRECISION NOT NULL DEFAULT 512,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "containers_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "containers_deploymentId_key" UNIQUE ("deploymentId"),
  CONSTRAINT "containers_containerId_key" UNIQUE ("containerId"),
  CONSTRAINT "containers_hostPort_key" UNIQUE ("hostPort"),
  CONSTRAINT "containers_deploymentId_fkey"
    FOREIGN KEY ("deploymentId") REFERENCES "deployments"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "containers_status_idx" ON "containers"("status");
CREATE INDEX IF NOT EXISTS "containers_healthStatus_idx" ON "containers"("healthStatus");
