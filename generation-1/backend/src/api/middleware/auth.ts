import type { Request, Response, NextFunction } from 'express';
import { createClient } from '@supabase/supabase-js';

/**
 * Identity, established rather than asserted.
 *
 * The previous model read `x-user-role` and `x-user-id` off the request and believed them,
 * which meant anyone could claim to be a clinician and read the whole roster. Here identity
 * comes from a Supabase-issued JWT the server verifies against Supabase, so the client can
 * state who it *claims* to be but cannot decide what it *is*.
 *
 * ── Transition ──────────────────────────────────────────────────────────────────────────
 * No accounts exist yet, so header identity is still accepted while sign-in is being built.
 * That is a hole, deliberately left open, and it is closed by one environment variable:
 *
 *     REQUIRE_AUTH=true
 *
 * Until that is set the server prints a warning on every boot. When it is set, a request
 * without a valid token is rejected — no header fallback, no exceptions. Flipping it is the
 * actual security fix; everything else here is plumbing for that moment.
 */

export type UserRole = 'patient' | 'provider';

export interface AuthedRequest extends Request {
  /**
   * Express 5 types a route parameter as `string | string[]`, because a repeated wildcard
   * segment yields an array. No route here declares one, so every parameter is one string.
   */
  params: Record<string, string>;
  auth?: {
    userId: string;
    role: UserRole;
    email?: string;
    /** false when identity came from unverified headers during the transition */
    verified: boolean;
  };
}

export const REQUIRE_AUTH = process.env.REQUIRE_AUTH === 'true';

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_ANON_KEY;
const supabase = supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey) : null;

export function warnIfUnauthenticated() {
  if (REQUIRE_AUTH) {
    console.log('Auth: REQUIRE_AUTH=true — every request must carry a verified token.');
    return;
  }
  console.warn(
    'Auth: REQUIRE_AUTH is not set. Unverified x-user-role headers are still accepted, ' +
    'so any caller can claim to be a provider. Set REQUIRE_AUTH=true once sign-in exists.'
  );
}

function bearer(req: Request): string | null {
  const h = req.headers.authorization;
  if (!h?.startsWith('Bearer ')) return null;
  const t = h.slice(7).trim();
  return t.length ? t : null;
}

/**
 * Role lives in the token's app_metadata, not user_metadata.
 *
 * user_metadata is writable by the user during sign-up, so trusting it would hand every
 * patient a self-service promotion to clinician. app_metadata can only be set server-side.
 */
function roleFrom(user: any): UserRole {
  return user?.app_metadata?.role === 'provider' ? 'provider' : 'patient';
}

/**
 * Populates req.auth. Does not reject on its own — `requireRole` decides what access a
 * given identity buys. Kept separate so a route can be authenticated but open to any role.
 */
export async function authenticate(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = bearer(req);

  if (token && supabase) {
    const { data, error } = await supabase.auth.getUser(token);
    if (!error && data?.user) {
      req.auth = {
        userId: data.user.id,
        role: roleFrom(data.user),
        email: data.user.email ?? undefined,
        verified: true,
      };
      return next();
    }
    // A token that was sent and failed is a real failure, never a silent downgrade to
    // header identity — that would make an expired session escalate to trusted.
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }

  if (REQUIRE_AUTH) {
    return res.status(401).json({ error: 'Authentication required.' });
  }

  const headerRole = req.headers['x-user-role'];
  const headerId = req.headers['x-user-id'];
  if (typeof headerId === 'string' && headerId) {
    req.auth = {
      userId: headerId,
      role: headerRole === 'provider' ? 'provider' : 'patient',
      verified: false,
    };
  }
  next();
}

/** Route guard. Reads only from req.auth, which the client cannot write. */
export function requireRole(...allowed: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.auth) return res.status(401).json({ error: 'Authentication required.' });
    if (!allowed.includes(req.auth.role)) {
      return res.status(403).json({ error: 'Access denied for this role.' });
    }
    next();
  };
}

/**
 * A patient may only ever address their own record; a clinician may address a named one.
 *
 * This is the rule the header model could not express at all, and the one that matters
 * most: without it, an authenticated patient could still read any other patient by passing
 * a different id. Route-level roles alone never caught that.
 */
export function resolveTargetPatient(req: AuthedRequest, requested?: string): string | null {
  if (!req.auth) return null;
  if (req.auth.role === 'provider') return requested || null;
  if (requested && requested !== req.auth.userId) return null;
  return req.auth.userId;
}
