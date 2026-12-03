-- Track failed PIN attempts per email to enable rate-limit + lockout.

CREATE TABLE IF NOT EXISTS public.login_attempts (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  email_lower   TEXT        NOT NULL,
  attempted_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  succeeded     BOOLEAN     NOT NULL,
  ip_hint       TEXT,
  user_agent    TEXT
);

CREATE INDEX IF NOT EXISTS idx_login_attempts_recent
  ON public.login_attempts(email_lower, attempted_at DESC);

ALTER TABLE public.login_attempts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "backend_insert" ON public.login_attempts FOR INSERT WITH CHECK (true);
CREATE POLICY "backend_select" ON public.login_attempts FOR SELECT USING (true);
CREATE POLICY "backend_delete" ON public.login_attempts FOR DELETE USING (true);
