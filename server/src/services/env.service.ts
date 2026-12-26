import type { EnvScope } from '@prisma/client';
import { prisma } from '../config/database';
import { decryptSecret, encryptSecret, maskSecretValue } from '../utils/crypto';
import { ConflictError, NotFoundError } from '../utils/errors';
import { logActivity } from './activity.service';
import { assertProjectOwnership } from './project.service';

interface CreateEnvInput {
  key: string;
  value: string;
  environment: EnvScope;
  isSensitive?: boolean;
  note?: string | null;
}

interface UpdateEnvInput {
  key?: string;
  value?: string;
  environment?: EnvScope;
  isSensitive?: boolean;
  note?: string | null;
}

function serializeEnvVar(record: {
  id: string;
  projectId: string;
  key: string;
  encryptedValue: string;
  environment: EnvScope;
  isSensitive: boolean;
  note: string | null;
  updatedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  let maskedValue = '••••••••••••';
  let plainValue: string | undefined;

  if (!record.isSensitive) {
    try {
      plainValue = decryptSecret(record.encryptedValue);
      maskedValue = plainValue;
    } catch {
      maskedValue = '••••••••••••';
    }
  } else {
    try {
      const decrypted = decryptSecret(record.encryptedValue);
      maskedValue = maskSecretValue(decrypted);
    } catch {
      maskedValue = '••••••••••••';
    }
  }

  return {
    id: record.id,
    projectId: record.projectId,
    key: record.key,
    environment: record.environment,
    isSensitive: record.isSensitive,
    maskedValue,
    // Never return raw plaintext for sensitive variables in list/create/update responses
    value: record.isSensitive ? maskedValue : (plainValue ?? maskedValue),
    note: record.note,
    updatedBy: record.updatedBy,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function listProjectEnvVars(
  userId: string,
  projectId: string,
  environment?: EnvScope
) {
  await assertProjectOwnership(userId, projectId);

  const records = await prisma.environmentVariable.findMany({
    where: {
      projectId,
      ...(environment ? { environment } : {}),
    },
    orderBy: [{ environment: 'asc' }, { key: 'asc' }],
  });

  return records.map(serializeEnvVar);
}

export async function createProjectEnvVar(
  userId: string,
  actorName: string,
  projectId: string,
  input: CreateEnvInput
) {
  const project = await assertProjectOwnership(userId, projectId);

  const duplicate = await prisma.environmentVariable.findFirst({
    where: {
      projectId,
      key: input.key,
      environment: input.environment,
    },
  });
  if (duplicate) {
    throw new ConflictError(
      `Variable "${input.key}" already exists in the ${input.environment} environment`
    );
  }

  const encryptedValue = encryptSecret(input.value);

  const created = await prisma.environmentVariable.create({
    data: {
      projectId,
      key: input.key,
      encryptedValue,
      environment: input.environment,
      isSensitive: input.isSensitive ?? true,
      note: input.note ?? null,
      updatedBy: actorName,
    },
  });

  await logActivity({
    userId,
    projectId,
    action: 'env.added',
    description: `Added variable ${created.key} (${created.environment}) to "${project.name}"`,
  });

  return serializeEnvVar(created);
}

export async function updateProjectEnvVar(
  userId: string,
  actorName: string,
  projectId: string,
  envId: string,
  input: UpdateEnvInput
) {
  const project = await assertProjectOwnership(userId, projectId);

  const existing = await prisma.environmentVariable.findFirst({
    where: { id: envId, projectId },
  });
  if (!existing) {
    throw new NotFoundError('Environment variable not found');
  }

  const data: Record<string, unknown> = {
    updatedBy: actorName,
  };
  if (input.key !== undefined) data.key = input.key;
  if (input.environment !== undefined) data.environment = input.environment;
  if (input.isSensitive !== undefined) data.isSensitive = input.isSensitive;
  if (input.note !== undefined) data.note = input.note;
  if (input.value !== undefined) data.encryptedValue = encryptSecret(input.value);

  const updated = await prisma.environmentVariable.update({
    where: { id: existing.id },
    data,
  });

  await logActivity({
    userId,
    projectId,
    action: 'env.updated',
    description: `Updated variable ${updated.key} (${updated.environment}) on "${project.name}"`,
  });

  return serializeEnvVar(updated);
}

export async function deleteProjectEnvVar(userId: string, projectId: string, envId: string) {
  const project = await assertProjectOwnership(userId, projectId);

  const existing = await prisma.environmentVariable.findFirst({
    where: { id: envId, projectId },
  });
  if (!existing) {
    throw new NotFoundError('Environment variable not found');
  }

  await prisma.environmentVariable.delete({
    where: { id: existing.id },
  });

  await logActivity({
    userId,
    projectId,
    action: 'env.deleted',
    description: `Deleted variable ${existing.key} (${existing.environment}) from "${project.name}"`,
  });

  return { id: envId, deleted: true };
}

export async function revealProjectEnvVar(userId: string, projectId: string, envId: string) {
  await assertProjectOwnership(userId, projectId);

  const existing = await prisma.environmentVariable.findFirst({
    where: { id: envId, projectId },
  });
  if (!existing) {
    throw new NotFoundError('Environment variable not found');
  }

  return {
    id: existing.id,
    key: existing.key,
    environment: existing.environment,
    value: decryptSecret(existing.encryptedValue),
  };
}
