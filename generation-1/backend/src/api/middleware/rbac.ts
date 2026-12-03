import type { Response, NextFunction } from 'express';
import { authenticate, requireRole, resolveTargetPatient, type AuthedRequest, type UserRole } from './auth.js';

export type { UserRole };

/**
 * Kept so existing `rbac(['provider'])` call sites keep working, but it no longer decides
 * anything itself — it runs the real authentication first and then checks the role that
 * came back. Previously this function *was* the security boundary and it read the role
 * straight off a request header, so asserting `x-user-role: provider` was enough to be one.
 *
 * New routes should compose `authenticate` + `requireRole` directly; this exists to make
 * the change safe to land in one step rather than route by route.
 */
export interface AuthenticatedRequest extends AuthedRequest {
  userRole?: UserRole;
  userId?: string;
  patientId?: string;
}

export function rbac(allowedRoles: UserRole[]) {
  const guard = requireRole(...allowedRoles);

  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    authenticate(req, res, (err?: any) => {
      if (err) return next(err);
      if (res.headersSent) return; // authenticate already rejected

      guard(req, res, () => {
        const requested =
          req.body?.patientId || (req.query?.patientId as string) || (req.params?.patientId as string);

        // Legacy fields the routes still read.
        req.userRole = req.auth!.role;
        req.userId = req.auth!.userId;

        // A patient asking about someone else resolves to null rather than to that person.
        const target = resolveTargetPatient(req, requested);
        if (target === null && req.auth!.role === 'patient') {
          return res.status(403).json({ error: 'You can only access your own record.' });
        }
        req.patientId = target ?? undefined;

        next();
      });
    });
  };
}
