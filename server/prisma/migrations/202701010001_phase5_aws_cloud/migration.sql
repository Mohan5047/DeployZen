-- DeployZen Phase 5: Non-destructive AWS Cloud Infrastructure Extension

DO $$ BEGIN
  CREATE TYPE "AWSConnectionStatus" AS ENUM ('Connected', 'Disconnected', 'PermissionWarning', 'Error');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "CloudResourceType" AS ENUM (
    'ECR_REPOSITORY',
    'ECS_CLUSTER',
    'ECS_SERVICE',
    'ECS_TASK_DEF',
    'ALB',
    'TARGET_GROUP',
    'ACM_CERTIFICATE',
    'ROUTE53_RECORD',
    'CLOUDWATCH_LOG_GROUP',
    'IAM_ROLE',
    'VPC_NETWORK'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "CloudDeploymentStatus" AS ENUM (
    'Provisioning',
    'PushingImage',
    'RegisteringTask',
    'DeployingService',
    'VerifyingHealth',
    'VerifyingHttps',
    'Active',
    'Degraded',
    'Stopped',
    'Failed',
    'RolledBack'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "docker_images"
  ADD COLUMN IF NOT EXISTS "registryType" VARCHAR(32) NOT NULL DEFAULT 'local',
  ADD COLUMN IF NOT EXISTS "ecrRepositoryUri" VARCHAR(500),
  ADD COLUMN IF NOT EXISTS "ecrDigest" VARCHAR(160);

CREATE TABLE IF NOT EXISTS "aws_connections" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "region" VARCHAR(40) NOT NULL DEFAULT 'us-east-1',
  "accountIdentifier" VARCHAR(32) NOT NULL,
  "authMode" VARCHAR(40) NOT NULL DEFAULT 'iam_role',
  "roleArn" VARCHAR(255),
  "externalId" VARCHAR(128),
  "callerArn" VARCHAR(255),
  "environment" "EnvScope" NOT NULL DEFAULT 'production',
  "connectionStatus" "AWSConnectionStatus" NOT NULL DEFAULT 'Connected',
  "validatedPermissions" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "lastCheckedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "aws_connections_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "aws_connections_userId_key" UNIQUE ("userId"),
  CONSTRAINT "aws_connections_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "aws_connections_accountIdentifier_idx" ON "aws_connections"("accountIdentifier");
CREATE INDEX IF NOT EXISTS "aws_connections_region_idx" ON "aws_connections"("region");

CREATE TABLE IF NOT EXISTS "cloud_resources" (
  "id" TEXT NOT NULL,
  "projectId" TEXT NOT NULL,
  "resourceType" "CloudResourceType" NOT NULL,
  "resourceIdentifier" VARCHAR(255) NOT NULL,
  "resourceArn" VARCHAR(500),
  "region" VARCHAR(40) NOT NULL DEFAULT 'us-east-1',
  "status" VARCHAR(60) NOT NULL DEFAULT 'Active',
  "estimatedMonthlyNote" VARCHAR(300),
  "metadata" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cloud_resources_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "cloud_resources_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "cloud_resources_projectId_resourceType_resourceIdentifier_key"
  ON "cloud_resources"("projectId", "resourceType", "resourceIdentifier");
CREATE INDEX IF NOT EXISTS "cloud_resources_projectId_createdAt_idx" ON "cloud_resources"("projectId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "cloud_resources_resourceType_idx" ON "cloud_resources"("resourceType");

CREATE TABLE IF NOT EXISTS "cloud_deployments" (
  "id" TEXT NOT NULL,
  "deploymentId" TEXT,
  "projectId" TEXT NOT NULL,
  "imageId" TEXT,
  "ecsCluster" VARCHAR(160) NOT NULL,
  "ecsService" VARCHAR(160) NOT NULL,
  "taskDefinition" VARCHAR(255) NOT NULL,
  "previousTaskDef" VARCHAR(255),
  "targetGroupArn" VARCHAR(500),
  "listenerArn" VARCHAR(500),
  "certificateArn" VARCHAR(500),
  "customDomain" VARCHAR(255),
  "logGroupName" VARCHAR(255),
  "region" VARCHAR(40) NOT NULL DEFAULT 'us-east-1',
  "environment" "EnvScope" NOT NULL DEFAULT 'production',
  "deploymentStatus" "CloudDeploymentStatus" NOT NULL DEFAULT 'Provisioning',
  "deploymentUrl" VARCHAR(500),
  "httpsVerified" BOOLEAN NOT NULL DEFAULT false,
  "desiredCount" INTEGER NOT NULL DEFAULT 1,
  "runningCount" INTEGER NOT NULL DEFAULT 0,
  "cpuUnits" INTEGER NOT NULL DEFAULT 256,
  "memoryMb" INTEGER NOT NULL DEFAULT 512,
  "failureReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cloud_deployments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "cloud_deployments_deploymentId_key" UNIQUE ("deploymentId"),
  CONSTRAINT "cloud_deployments_deploymentId_fkey" FOREIGN KEY ("deploymentId") REFERENCES "deployments"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "cloud_deployments_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "cloud_deployments_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "docker_images"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "cloud_deployments_projectId_createdAt_idx" ON "cloud_deployments"("projectId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "cloud_deployments_ecsCluster_ecsService_idx" ON "cloud_deployments"("ecsCluster", "ecsService");
CREATE INDEX IF NOT EXISTS "cloud_deployments_deploymentStatus_idx" ON "cloud_deployments"("deploymentStatus");

CREATE TABLE IF NOT EXISTS "cloud_metrics" (
  "id" TEXT NOT NULL,
  "cloudDeploymentId" TEXT NOT NULL,
  "metricName" VARCHAR(80) NOT NULL,
  "metricValue" DOUBLE PRECISION NOT NULL,
  "unit" VARCHAR(40) NOT NULL DEFAULT 'Percent',
  "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cloud_metrics_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "cloud_metrics_cloudDeploymentId_fkey" FOREIGN KEY ("cloudDeploymentId") REFERENCES "cloud_deployments"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "cloud_metrics_cloudDeploymentId_metricName_recordedAt_idx"
  ON "cloud_metrics"("cloudDeploymentId", "metricName", "recordedAt" DESC);
