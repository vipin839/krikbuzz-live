import type { NextFunction, Request, Response } from 'express';
import type { Role } from '@krikbuzz/shared';
import type { AuthService } from '../modules/auth/auth.service.js';
import { forbidden, unauthorized } from '../utils/errors.js';

export interface AuthUser {
  id: string;
  role: Role;
  name: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

function bearer(req: Request): string | null {
  const h = req.headers.authorization;
  if (!h) return null;
  const [scheme, token] = h.split(' ');
  return scheme?.toLowerCase() === 'bearer' && token ? token : null;
}

/**
 * Verifies the bearer token, then loads the user from the database so a deleted user or a changed
 * role takes effect immediately; the role in the token is never trusted on its own.
 */
export function authMiddleware(auth: AuthService) {
  const resolve = async (req: Request): Promise<AuthUser | null> => {
    const token = bearer(req);
    if (!token) return null;
    let claims;
    try {
      claims = auth.verify(token);
    } catch {
      throw unauthorized('Invalid or expired token');
    }
    const u = await auth.getUser(claims.sub);
    if (!u) throw unauthorized('Account no longer exists');
    return { id: u.id, role: u.role, name: u.name };
  };

  return {
    optionalAuth: async (req: Request, _res: Response, next: NextFunction) => {
      const token = bearer(req);
      if (!token) return next();
      try {
        req.user = (await resolve(req)) ?? undefined;
      } catch {
        // An invalid token on a public endpoint is treated as anonymous.
      }
      next();
    },
    requireAuth: async (req: Request, _res: Response, next: NextFunction) => {
      const u = await resolve(req);
      if (!u) throw unauthorized();
      req.user = u;
      next();
    },
    requireRole:
      (role: Role) =>
      (req: Request, _res: Response, next: NextFunction) => {
        if (!req.user) throw unauthorized();
        if (req.user.role !== role) throw forbidden(`${role} role required`);
        next();
      },
  };
}

export type AuthGuards = ReturnType<typeof authMiddleware>;
