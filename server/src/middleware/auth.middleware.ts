import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../config/database';
import { UnauthorizedError } from '../utils/errors';
import { verifyAccessToken } from '../utils/jwt';
import { toPublicUser } from '../utils/format';

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
  role: string;
  company: string;
  username: string | null;
  bio: string | null;
  timezone: string;
  createdAt: Date;
  updatedAt: Date;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      token?: string;
    }
  }
}

export const AUTH_COOKIE_NAME = 'dz_access_token';

function extractToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }
  // EventSource cannot send custom Authorization headers for SSE endpoints
  if (
    req.method === 'GET' &&
    req.path.endsWith('/logs/stream') &&
    typeof req.query.token === 'string' &&
    req.query.token.length > 0
  ) {
    return req.query.token;
  }
  return null;
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = extractToken(req);
    if (!token) {
      throw new UnauthorizedError('Missing authentication token');
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      throw new UnauthorizedError('Invalid or expired session token');
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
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
      },
    });

    if (!user) {
      throw new UnauthorizedError('User account no longer exists');
    }

    req.user = toPublicUser(user);
    req.token = token;
    next();
  } catch (err) {
    next(err);
  }
}
