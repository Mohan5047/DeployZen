import { prisma } from '../config/database';
import { ConflictError, NotFoundError, UnauthorizedError } from '../utils/errors';
import { toPublicUser } from '../utils/format';
import { signAccessToken } from '../utils/jwt';
import { hashPassword, verifyPassword } from '../utils/password';
import { logActivity } from './activity.service';

interface RegisterInput {
  name: string;
  email: string;
  password: string;
  company?: string;
  role?: string;
}

interface LoginInput {
  email: string;
  password: string;
}

interface UpdateProfileInput {
  name?: string;
  avatar?: string | null;
  role?: string;
  company?: string;
  username?: string | null;
  bio?: string | null;
  timezone?: string;
}

const PUBLIC_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  avatar: true,
  role: true,
  company: true,
  username: true,
  bio: true,
  timezone: true,
  createdAt: true,
  updatedAt: true,
} as const;

export async function registerUser(input: RegisterInput) {
  const existing = await prisma.user.findUnique({ where: { email: input.email } });
  if (existing) {
    throw new ConflictError('An account with this email already exists');
  }

  const passwordHash = await hashPassword(input.password);
  const baseUsername = input.email
    .split('@')[0]
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .slice(0, 40);

  const user = await prisma.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash,
      company: input.company || 'DeployZen Workspace',
      role: input.role || 'Platform Engineer',
      username: `${baseUsername}-${Math.random().toString(36).slice(2, 6)}`,
    },
    select: PUBLIC_USER_SELECT,
  });

  const token = signAccessToken(user.id, user.email);

  await logActivity({
    userId: user.id,
    action: 'account.created',
    description: `Workspace initialized for ${user.name}`,
  });

  return { user: toPublicUser(user), token };
}

export async function loginUser(input: LoginInput) {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
  });

  if (!user) {
    throw new UnauthorizedError('Invalid email or password');
  }

  const valid = await verifyPassword(input.password, user.passwordHash);
  if (!valid) {
    throw new UnauthorizedError('Invalid email or password');
  }

  const token = signAccessToken(user.id, user.email);
  return { user: toPublicUser(user), token };
}

export async function getUserProfile(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: PUBLIC_USER_SELECT,
  });
  if (!user) {
    throw new NotFoundError('User not found');
  }
  return user;
}

export async function updateUserProfile(userId: string, input: UpdateProfileInput) {
  const user = await prisma.user.update({
    where: { id: userId },
    data: input,
    select: PUBLIC_USER_SELECT,
  });

  await logActivity({
    userId,
    action: 'profile.updated',
    description: 'Updated account profile details',
  });

  return user;
}
