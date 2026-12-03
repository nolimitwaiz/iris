-- Milestone 4 — Track B: continuous affect time series.
--
-- One row per patient turn. valence ∈ [-1, 1], arousal/dominance ∈ [0, 1].
-- distress_index ∈ [0, 1] is derived from VAD + HRV + recent symptom load
-- (see backend/src/nlu/affect-scorer.ts). source identifies the fusion
-- recipe ('text', 'text+hrv', 'text+hrv+voice'); voice arrives in the
-- next milestone.
--
-- changepoint_fired marks rows where the online changepoint detector
-- emitted a shift — used by the pre-LLM triage path in loop.ts.
--
-- No raw audio retained anywhere in this table. Aggregates only.

CREATE TABLE IF NOT EXISTS public.affect_observations (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id      UUID        NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  observed_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  valence         NUMERIC     NOT NULL CHECK (valence BETWEEN -1 AND 1),
  arousal         NUMERIC     NOT NULL CHECK (arousal BETWEEN 0 AND 1),
  dominance       NUMERIC     NOT NULL CHECK (dominance BETWEEN 0 AND 1),
  distress_index  NUMERIC     NOT NULL CHECK (distress_index BETWEEN 0 AND 1),
  source          TEXT        NOT NULL,
  confidence      NUMERIC     NOT NULL CHECK (confidence BETWEEN 0 AND 1),
  signal_attribution JSONB    NOT NULL DEFAULT '{}',
  changepoint_fired BOOLEAN   NOT NULL DEFAULT FALSE,
  source_message_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_affect_obs_patient_recent
  ON public.affect_observations(patient_id, observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_affect_obs_changepoint
  ON public.affect_observations(patient_id, observed_at DESC)
  WHERE changepoint_fired = TRUE;

ALTER TABLE public.affect_observations ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid='public.affect_observations'::regclass AND polname='backend_insert') THEN
    EXECUTE 'CREATE POLICY "backend_insert" ON public.affect_observations FOR INSERT WITH CHECK (true)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid='public.affect_observations'::regclass AND polname='backend_select') THEN
    EXECUTE 'CREATE POLICY "backend_select" ON public.affect_observations FOR SELECT USING (true)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid='public.affect_observations'::regclass AND polname='backend_update') THEN
    EXECUTE 'CREATE POLICY "backend_update" ON public.affect_observations FOR UPDATE USING (true) WITH CHECK (true)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid='public.affect_observations'::regclass AND polname='backend_delete') THEN
    EXECUTE 'CREATE POLICY "backend_delete" ON public.affect_observations FOR DELETE USING (true)';
  END IF;
END $$;
