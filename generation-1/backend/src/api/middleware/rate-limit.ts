import type { Request, Response, NextFunction } from 'express';

/**
 * Attempt throttling for credential endpoints.
 *
 * Measured before writing this: 8 guesses against /api/patient/verify-code completed in 3
 * seconds with nothing in the way. An unthrottled numeric code is not a credential — it is
 * a countdown, and the count is small enough to finish over a lunch break.
 *
 * Deliberately in-process and dependency-free. It is a stopgap until Supabase Auth owns
 * sign-in, and a single-instance backend is the only thing it has to protect. If this ever
 * runs behind more than one process, the counters stop being shared and this needs to move
 * to Redis or to the auth provider's own limiter — which is the actual plan.
 */

interface Bucket {
  hits: number;
  /** epoch ms when the window resets */
  resets: number;
  /** epoch ms until which the caller is locked out, 0 if not */
  lockedUntil: number;
}

const buckets = new Map<string, Bucket>();

/** Stops the map growing without bound on a long-lived process. */
function sweep(now: number) {
  if (buckets.size < 5000) return;
  for (const [k, b] of buckets) {
    if (b.resets < now && b.lockedUntil < now) buckets.delete(k);
  }
}

export interface RateLimitOptions {
  /** attempts permitted inside the window */
  max: number;
  /** window length, ms */
  windowMs: number;
  /** how long a caller is frozen out once they exceed max, ms */
  lockoutMs: number;
}

export function rateLimit(name: string, opts: RateLimitOptions) {
  return (req: Request, res: Response, next: NextFunction) => {
    const now = Date.now();
    sweep(now);

    // req.ip honours trust proxy; the fallback keeps this working behind neither.
    const who = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${name}:${who}`;

    let b = buckets.get(key);
    if (!b || b.resets < now) {
      b = { hits: 0, resets: now + opts.windowMs, lockedUntil: b?.lockedUntil ?? 0 };
      buckets.set(key, b);
    }

    if (b.lockedUntil > now) {
      const secs = Math.ceil((b.lockedUntil - now) / 1000);
      res.setHeader('Retry-After', String(secs));
      return res.status(429).json({ error: `Too many attempts. Try again in ${secs}s.` });
    }

    b.hits++;
    if (b.hits > opts.max) {
      b.lockedUntil = now + opts.lockoutMs;
      const secs = Math.ceil(opts.lockoutMs / 1000);
      res.setHeader('Retry-After', String(secs));
      return res.status(429).json({ error: `Too many attempts. Try again in ${secs}s.` });
    }

    next();
  };
}

/**
 * Sign-in and code-redemption. Tight, because each attempt is a guess at a secret.
 *
 * `scope` must differ per route: sharing one bucket means a patient burning their attempts
 * redeeming a clinic code also locks them out of signing in, which reads as a broken app
 * rather than as a defence.
 */
export const credentialLimit = (scope: string) =>
  rateLimit(`credential:${scope}`, { max: 8, windowMs: 60_000, lockoutMs: 15 * 60_000 });

/** Account creation. Looser, but not free — this endpoint writes rows. */
export const signupLimit = () =>
  rateLimit('signup', { max: 5, windowMs: 60 * 60_000, lockoutMs: 60 * 60_000 });

/**
 * Every API route, per caller. Generous: the app polls every 30 seconds and a page load makes
 * a handful of calls, so only a script hammering the API reaches it. The credential limits
 * above still apply on top of this one.
 */
export const apiLimit = () =>
  rateLimit('api', { max: 300, windowMs: 60_000, lockoutMs: 60_000 });
