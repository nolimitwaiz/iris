-- M7 Track D — persist every CVDifferentialPacket per turn for
-- audit + clinician review. RLS + 4 backend_* policies.

CREATE TABLE IF NOT EXISTS public.cv_differential_packets (
  id                UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id        UUID         NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  source_run_id     UUID         REFERENCES public.agent_runs(id) ON DELETE SET NULL,
  most_likely       JSONB        NOT NULL DEFAULT '[]',
  cant_miss         JSONB        NOT NULL DEFAULT '[]',
  monitor           JSONB        NOT NULL DEFAULT '[]',
  overall_urgency   TEXT         NOT NULL CHECK (overall_urgency IN ('routine','attention','urgent','emergency')),
  next_best_question TEXT,
  next_best_test    TEXT,
  provider_summary  TEXT         NOT NULL DEFAULT '',
  patient_explanation TEXT       NOT NULL DEFAULT '',
  provenance        JSONB        NOT NULL DEFAULT '{}',
  generated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cv_differential_packets_patient_recent
  ON public.cv_differential_packets(patient_id, generated_at DESC);

CREATE INDEX IF NOT EXISTS idx_cv_differential_packets_run
  ON public.cv_differential_packets(source_run_id);

ALTER TABLE public.cv_differential_packets ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid='public.cv_differential_packets'::regclass AND polname='backend_insert') THEN
    EXECUTE 'CREATE POLICY "backend_insert" ON public.cv_differential_packets FOR INSERT WITH CHECK (true)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid='public.cv_differential_packets'::regclass AND polname='backend_select') THEN
    EXECUTE 'CREATE POLICY "backend_select" ON public.cv_differential_packets FOR SELECT USING (true)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid='public.cv_differential_packets'::regclass AND polname='backend_update') THEN
    EXECUTE 'CREATE POLICY "backend_update" ON public.cv_differential_packets FOR UPDATE USING (true) WITH CHECK (true)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid='public.cv_differential_packets'::regclass AND polname='backend_delete') THEN
    EXECUTE 'CREATE POLICY "backend_delete" ON public.cv_differential_packets FOR DELETE USING (true)';
  END IF;
END $$;
