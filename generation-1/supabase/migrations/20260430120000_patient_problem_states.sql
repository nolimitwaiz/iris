-- M5.5 — PatientProblemState substrate.
--
-- One current row per patient + a history table mirror so every
-- problem-state evolution is auditable. The body is JSONB with a
-- known shape (see backend/src/problem-state/types.ts) so we can
-- evolve without migrations until we need indexable fields.

CREATE TABLE IF NOT EXISTS public.patient_problem_states (
  patient_id      UUID        PRIMARY KEY REFERENCES public.patients(id) ON DELETE CASCADE,
  active_problems          JSONB        NOT NULL DEFAULT '[]',
  cvd_differential         JSONB        NOT NULL DEFAULT '{"most_likely":[],"cant_miss":[],"monitor":[]}',
  symptom_timeline         JSONB        NOT NULL DEFAULT '[]',
  data_sources             JSONB        NOT NULL DEFAULT '{}',
  missing_inputs           JSONB        NOT NULL DEFAULT '[]',
  risk_signals             JSONB        NOT NULL DEFAULT '{}',
  baseline_deviations      JSONB        NOT NULL DEFAULT '{}',
  provenance               JSONB        NOT NULL DEFAULT '{}',
  computed_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.patient_problem_states_history (
  id                       UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id               UUID         NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  active_problems          JSONB        NOT NULL DEFAULT '[]',
  cvd_differential         JSONB        NOT NULL DEFAULT '{"most_likely":[],"cant_miss":[],"monitor":[]}',
  symptom_timeline         JSONB        NOT NULL DEFAULT '[]',
  data_sources             JSONB        NOT NULL DEFAULT '{}',
  missing_inputs           JSONB        NOT NULL DEFAULT '[]',
  risk_signals             JSONB        NOT NULL DEFAULT '{}',
  baseline_deviations      JSONB        NOT NULL DEFAULT '{}',
  provenance               JSONB        NOT NULL DEFAULT '{}',
  diff_summary             JSONB        NOT NULL DEFAULT '{}',
  source_run_id            UUID         REFERENCES public.agent_runs(id) ON DELETE SET NULL,
  computed_at              TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_patient_problem_states_history_patient_recent
  ON public.patient_problem_states_history(patient_id, computed_at DESC);

CREATE INDEX IF NOT EXISTS idx_patient_problem_states_history_run
  ON public.patient_problem_states_history(source_run_id);

ALTER TABLE public.patient_problem_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.patient_problem_states_history ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['patient_problem_states', 'patient_problem_states_history']
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid=('public.' || table_name)::regclass AND polname='backend_insert') THEN
      EXECUTE format('CREATE POLICY "backend_insert" ON public.%I FOR INSERT WITH CHECK (true)', table_name);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid=('public.' || table_name)::regclass AND polname='backend_select') THEN
      EXECUTE format('CREATE POLICY "backend_select" ON public.%I FOR SELECT USING (true)', table_name);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid=('public.' || table_name)::regclass AND polname='backend_update') THEN
      EXECUTE format('CREATE POLICY "backend_update" ON public.%I FOR UPDATE USING (true) WITH CHECK (true)', table_name);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid=('public.' || table_name)::regclass AND polname='backend_delete') THEN
      EXECUTE format('CREATE POLICY "backend_delete" ON public.%I FOR DELETE USING (true)', table_name);
    END IF;
  END LOOP;
END $$;
