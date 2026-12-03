# Backend environment variables

| Variable | Required | Default | What it controls |
|---|---|---|---|
| `PORT` | no | `3001` | HTTP port Express listens on. Railway sets this. |
| `SUPABASE_URL` | yes (prod) | — | Postgres connection. When unset, backend runs in in-memory mode (local dev only). |
| `SUPABASE_ANON_KEY` | yes (prod) | — | Publishable key for the Supabase client. |
| `GEMINI_API_KEY` | yes | — | Google Generative AI key. |
| `RISK_SERVICE_URL` | no | — | If set, calls the Python risk-service for validated HF/stroke scores. Feature-flagged — absence means the hand-rolled Risk Engine is the only source. |
| `RISK_SERVICE_SECRET` | no | — | Shared-secret bearer sent as `X-Risk-Service-Key` to risk-service. |
| `RISK_SERVICE_TIMEOUT_MS` | no | `2000` | Hard timeout on risk-service calls; graceful fallback on timeout. |
| `ADMIN_API_KEY` | conditional | — | Required to call `/api/admin/*` and `/api/test/*` routes (`Authorization: Bearer <key>`). Unset → those routes return 503. |
| `SESSION_TTL_HOURS` | no | `168` | Session token lifetime (default 7 days). |
| `LEGACY_HEADER_AUTH_ENABLED` | no | `true` | When `true`, accepts `x-user-role` + `x-user-id` as fallback identity with deprecation logging. Set `false` to hard-kill legacy headers (only do this AFTER clients migrate to session tokens). |
| `SENTRY_FAIL_MODE` | no | `strict_by_tier` | How the supervisory gate behaves when the evaluator is uncertain or crashes. Options: `strict_by_tier` (per-tier: low passes, medium holds, high→safe fallback, critical→escalate), `fail_open` (legacy behavior; everything passes), `strict_all` (paranoid; any uncertainty → hold or fallback). |
| `RISK_ENGINE_SHADOW_MODE` | no | `true` | Risk Engine V2 logs without creating user-visible events. Set `false` to go live. |
| `RISK_ENGINE_LIVE_ACTIONS` | no | `false` | Gate on the live-action path inside the engine. Must be `true` AND `RISK_ENGINE_SHADOW_MODE=false` for escalations to fire. |

## Fail-safe matrix (supervisory gate)

| Tier | `SENTRY_FAIL_MODE` | Evaluator verdict | Patient sees | Side-effect |
|---|---|---|---|---|
| low | strict_by_tier | uncertain | unchanged text | audit only |
| medium | strict_by_tier | uncertain | text + hold footer | sentry_holds row |
| high | strict_by_tier | uncertain | safe fallback | sentry_holds row, original response preserved |
| critical | strict_by_tier | evaluation_failed | emergency fallback | sentry_holds + urgent escalation |
| any | fail_open | any | unchanged | none (rollback mode) |

## Rotating secrets

* `ADMIN_API_KEY` — rotate by updating Railway env, no deploy needed (middleware reads env per-request).
* `RISK_SERVICE_SECRET` — rotate on both backend and risk-service simultaneously.
* Session tokens — revoked individually via `POST /api/auth/logout` (future) or bulk `UPDATE api_sessions SET revoked_at = NOW()`.

## Auth migration timeline

### Honest framing of "legacy-header mode"

When `LEGACY_HEADER_AUTH_ENABLED=true` (the current default), the
backend accepts `x-user-role` + `x-user-id` headers in place of a
session token. The server does not verify either value — nothing is
signed, no token is looked up, no server-side state is consulted.

**Legacy-header mode is compatibility-only, not authenticated
identity.** Scope checks performed in this mode (e.g.
`requirePatientScope` on a patient-role request) are really
self-consistency checks against a number the caller supplied. A
legacy-header caller who picks `x-user-id=<someone-else>` IS that
patient in every downstream code path. Likewise, any caller who
sends `x-user-role=provider` is a provider as far as the backend is
concerned.

This is an acceptable temporary state because the web and iOS
clients haven't migrated yet — breaking them mid-session would be
worse than keeping this door open. It is NOT an acceptable
steady-state posture.

### Timeline

1. **Now (grace period):** clients send `x-user-role` + `x-user-id`.
   Every such request emits a rate-limited deprecation warning
   (`[AUTH] legacy-header auth used`). The session-token path is
   preferred whenever both are present.
2. **Phase 2 (next):** frontend + iOS start calling
   `/api/auth/login`, storing `sessionToken`, and sending it as
   `Authorization: Bearer <token>`. Legacy headers still accepted.
3. **Phase 3 (future):** set `LEGACY_HEADER_AUTH_ENABLED=false`.
   Header auth becomes a hard 401. Requires all clients to be on
   the session flow.

Routes already enforced to session-only (reject legacy-header):
- `POST /api/auth/logout-all`
- `GET /api/auth/sessions`
- `POST /api/admin/*`, `POST /api/test/*` (via `requireAdmin()`)

Everything else (including the patient/provider product routes) is
dual-mode. Do not describe those routes as "cross-patient scope
enforced" without qualifying "against the client's stated identity,
which in legacy mode is not verified."
