-- Milestone 4 — Track A: structured symptom observations.
--
-- Per-turn extraction from local-brain + symptom NLU. One row per
-- (turn, symptom). severity_ordinal: 1=mild, 2=moderate, 3=severe.
-- Modifiers stored as JSONB array (orthopnea, PND, exertional, at_rest,
-- positional). Onset is one of the four trajectory states.
--
-- The Sprint 1 outcome-fill cron will later attribute these to
-- decompensation events at horizon for the diagnostic accuracy harness.

CREATE TABLE IF NOT EXISTS public.symptom_observations (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id      UUID        NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  observed_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  label           TEXT        NOT NULL,
  severity_ordinal INTEGER    NOT NULL CHECK (severity_ordinal BETWEEN 1 AND 3),
  modifiers       JSONB       NOT NULL DEFAULT '[]',
  onset           TEXT        CHECK (onset IN ('new','worsening','stable','improving')),
  confidence      NUMERIC     NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  source_message_id TEXT,
  signal_attribution JSONB    NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_symptom_obs_patient_recent
  ON public.symptom_observations(patient_id, observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_symptom_obs_severe
  ON public.symptom_observations(patient_id, observed_at DESC)
  WHERE severity_ordinal = 3;

ALTER TABLE public.symptom_observations ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid='public.symptom_observations'::regclass AND polname='backend_insert') THEN
    EXECUTE 'CREATE POLICY "backend_insert" ON public.symptom_observations FOR INSERT WITH CHECK (true)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid='public.symptom_observations'::regclass AND polname='backend_select') THEN
    EXECUTE 'CREATE POLICY "backend_select" ON public.symptom_observations FOR SELECT USING (true)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid='public.symptom_observations'::regclass AND polname='backend_update') THEN
    EXECUTE 'CREATE POLICY "backend_update" ON public.symptom_observations FOR UPDATE USING (true) WITH CHECK (true)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid='public.symptom_observations'::regclass AND polname='backend_delete') THEN
    EXECUTE 'CREATE POLICY "backend_delete" ON public.symptom_observations FOR DELETE USING (true)';
  END IF;
END $$;
