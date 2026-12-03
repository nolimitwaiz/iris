-- Server-issued session tokens for /api/auth/login and /api/auth/register.
-- Tokens are opaque random bytes; backend only stores SHA-256 hash.
-- Principal is JSONB so we can evolve without new migrations:
--   { kind: 'patient',  userId, patientId }
--   { kind: 'provider', userId }
--
-- SECURITY NOTE (residual — see follow-up migration
-- 20260420000000_api_sessions_service_role_only.sql):
-- The `backend_*` policies below are permissive ( USING (true) /
-- WITH CHECK (true) ) and apply to the `public` role, which means
-- the Supabase anon key can read / write / delete any row in this
-- table. They exist here only as a compatibility bridge while the
-- backend still authenticates as anon. Once SUPABASE_SERVICE_KEY is
-- in production (see /api/health → posture.supabaseKeyInUse), apply
-- the follow-up migration to drop these and replace them with a
-- service_role-only policy. Do NOT treat this table as hardened
-- against anon clients until that migration is applied.

CREATE TABLE IF NOT EXISTS public.api_sessions (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash    TEXT        NOT NULL UNIQUE,
  principal     JSONB       NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at    TIMESTAMPTZ NOT NULL,
  revoked_at    TIMESTAMPTZ,
  last_seen_at  TIMESTAMPTZ,
  user_agent    TEXT,
  ip_hint       TEXT
);

CREATE INDEX IF NOT EXISTS idx_api_sessions_token_hash_active
  ON public.api_sessions(token_hash)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_api_sessions_expiry_cleanup
  ON public.api_sessions(expires_at)
  WHERE revoked_at IS NULL;

ALTER TABLE public.api_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "backend_insert" ON public.api_sessions
  FOR INSERT WITH CHECK (true);
CREATE POLICY "backend_update" ON public.api_sessions
  FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "backend_select" ON public.api_sessions
  FOR SELECT USING (true);
CREATE POLICY "backend_delete" ON public.api_sessions
  FOR DELETE USING (true);
