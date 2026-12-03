-- Sprint 3a — model registry for risk-service Cox PH models.
--
-- One row per training run per class. status='active' is unique per
-- class_label (partial unique index). risk-service reads from this
-- table at boot to know which model to load; can be promoted without
-- a code redeploy by updating the row.
--
-- Pickle artifacts live in Supabase Storage (private bucket
-- `risk-models`); this table holds the pointer + metadata only.
--
-- features: ordered list of covariate names the model expects.
-- metrics: { brier, calibration_slope, calibration_intercept, c_index,
--            conformal_coverage, n_test }
-- cohort_summary: { real_n, synthetic_n, real_event_rate,
--                   synthetic_event_rate, real_min_threshold }

CREATE TABLE IF NOT EXISTS public.risk_models (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  class_label     TEXT        NOT NULL,
  model_version   TEXT        NOT NULL,
  status          TEXT        NOT NULL CHECK (status IN
                    ('active','validation_failed','superseded','training')),
  storage_path    TEXT        NOT NULL,
  features        JSONB       NOT NULL,
  metrics         JSONB       NOT NULL,
  cohort_summary  JSONB       NOT NULL,
  validation_passed BOOLEAN   NOT NULL,
  trained_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  promoted_at     TIMESTAMPTZ,
  superseded_at   TIMESTAMPTZ,
  notes           TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_risk_models_active_per_class
  ON public.risk_models(class_label) WHERE status = 'active';

CREATE INDEX IF NOT EXISTS idx_risk_models_history
  ON public.risk_models(class_label, trained_at DESC);

ALTER TABLE public.risk_models ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.risk_models'::regclass AND polname = 'backend_insert') THEN
    EXECUTE 'CREATE POLICY "backend_insert" ON public.risk_models FOR INSERT WITH CHECK (true)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.risk_models'::regclass AND polname = 'backend_select') THEN
    EXECUTE 'CREATE POLICY "backend_select" ON public.risk_models FOR SELECT USING (true)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.risk_models'::regclass AND polname = 'backend_update') THEN
    EXECUTE 'CREATE POLICY "backend_update" ON public.risk_models FOR UPDATE USING (true) WITH CHECK (true)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.risk_models'::regclass AND polname = 'backend_delete') THEN
    EXECUTE 'CREATE POLICY "backend_delete" ON public.risk_models FOR DELETE USING (true)';
  END IF;
END $$;
