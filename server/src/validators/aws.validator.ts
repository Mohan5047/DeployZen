import { z } from 'zod';
import { ENV_SCOPES } from './deployment.validator';

export const connectAwsSchema = z.object({
  body: z
    .object({
      region: z.string().trim().min(4).max(40).optional(),
      roleArn: z.string().trim().max(255).nullable().optional(),
      externalId: z.string().trim().max(128).nullable().optional(),
      environment: z.enum(ENV_SCOPES).optional().default('production'),
    })
    .default({}),
});

export const createEcrRepoSchema = z.object({
  body: z.object({
    projectId: z.string().min(1),
    repositoryName: z.string().trim().min(2).max(128).optional(),
    region: z.string().trim().min(4).max(40).optional(),
    confirmBillableCharges: z.boolean().optional(),
  }),
});

export const pushEcrSchema = z.object({
  body: z.object({
    projectId: z.string().min(1),
    imageId: z.string().min(1).optional(),
    localImageRef: z.string().trim().min(2).max(255).optional(),
    repositoryName: z.string().trim().min(2).max(128).optional(),
    tag: z.string().trim().min(1).max(128).optional(),
    region: z.string().trim().min(4).max(40).optional(),
    confirmBillableCharges: z.boolean().optional(),
  }),
});

export const pullEcrSchema = z.object({
  body: z.object({
    projectId: z.string().min(1),
    ecrImageUri: z.string().trim().min(5).max(500),
    region: z.string().trim().min(4).max(40).optional(),
  }),
});

export const deployEcsSchema = z.object({
  body: z.object({
    projectId: z.string().min(1),
    imageId: z.string().min(1).optional(),
    ecrImageUri: z.string().trim().min(5).max(500).optional(),
    ecsCluster: z.string().trim().min(2).max(160).optional(),
    ecsService: z.string().trim().min(2).max(160).optional(),
    region: z.string().trim().min(4).max(40).optional(),
    environment: z.enum(ENV_SCOPES).optional().default('production'),
    cpuUnits: z.coerce.number().int().min(256).max(4096).optional(),
    memoryMb: z.coerce.number().int().min(512).max(16384).optional(),
    desiredCount: z.coerce.number().int().min(0).max(20).optional(),
    containerPort: z.coerce.number().int().min(1).max(65535).optional(),
    subnets: z.array(z.string().trim().min(6)).optional(),
    securityGroups: z.array(z.string().trim().min(5)).optional(),
    targetGroupArn: z.string().trim().max(500).optional(),
    loadBalancerArn: z.string().trim().max(500).optional(),
    certificateArn: z.string().trim().max(500).optional(),
    customDomain: z.string().trim().max(255).optional(),
    requireHttps: z.boolean().optional(),
    confirmBillableCharges: z.boolean().optional(),
    dryRun: z.boolean().optional(),
  }),
});

export const cloudDeploymentIdParamSchema = z.object({
  params: z.object({
    id: z.string().min(1),
  }),
});

export const requestAcmCertSchema = z.object({
  body: z.object({
    projectId: z.string().min(1),
    domainName: z.string().trim().min(3).max(255),
    region: z.string().trim().min(4).max(40).optional(),
    confirmBillableCharges: z.boolean().optional(),
  }),
});

export const attachDomainSchema = z.object({
  body: z.object({
    cloudDeploymentId: z.string().min(1),
    hostedZoneId: z.string().trim().min(3).max(128),
    domainName: z.string().trim().min(3).max(255),
    albDnsName: z.string().trim().min(3).max(255),
    albHostedZoneId: z.string().trim().min(3).max(64),
    certificateArn: z.string().trim().max(500).optional(),
    confirmBillableCharges: z.boolean().optional(),
  }),
});
