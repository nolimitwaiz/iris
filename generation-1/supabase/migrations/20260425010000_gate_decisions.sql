-- Sprint 1 workflow engine observability.
-- Every decision the LLM gate makes (template / structured_query /
-- subagent_continue / llm) gets logged so we can measure the gate's
-- hit rate and false-route rate over time.

CREATE TABLE IF NOT EXISTS public.gate_decisions (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id  UUID,
  route       TEXT        NOT NULL,
  intent      TEXT,
  template_id TEXT,
  decided_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gate_decisions_recent
  ON public.gate_decisions(decided_at DESC);

CREATE INDEX IF NOT EXISTS idx_gate_decisions_route_recent
  ON public.gate_decisions(route, decided_at DESC);

ALTER TABLE public.gate_decisions ENABLE ROW LEVEL SECURITY;

-- Permissive backend policies for the grace period (anon-key backend);
-- replaced with TO service_role policies once SUPABASE_SERVICE_KEY is
-- the live key, same pattern as audit_events / sentry_holds / etc.
CREATE POLICY "backend_insert" ON public.gate_decisions
  FOR INSERT WITH CHECK (true);
CREATE POLICY "backend_select" ON public.gate_decisions
  FOR SELECT USING (true);
