-- M7 Track E — alerts engine substrate.
--
-- Replaces med reminders + mandatory check-ins. Alerts only fire when
-- a signal, module, or differential entry crosses an evidence-bearing
-- threshold. Every alert carries provenance + confidence + cohort.

CREATE TABLE IF NOT EXISTS public.alerts (
  id                 UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id         UUID         NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  source_run_id      UUID         REFERENCES public.agent_runs(id) ON DELETE SET NULL,
  source_packet_id   UUID         REFERENCES public.cv_differential_packets(id) ON DELETE SET NULL,
  source_module      TEXT,
  alert_type         TEXT         NOT NULL,                       -- e.g. 'cant_miss_acs', 'bp_variability_high', 'k_drift'
  condition          TEXT         NOT NULL,                       -- ontology slug
  priority           TEXT         NOT NULL CHECK (priority IN ('low','normal','high','urgent')),
  status             TEXT         NOT NULL DEFAULT 'open'
                     CHECK (status IN ('open','acknowledged','dismissed','escalated')),
  confidence_class   TEXT         NOT NULL CHECK (confidence_class IN ('low','medium','high')),
  model_provenance   TEXT         CHECK (model_provenance IS NULL OR model_provenance IN ('synthetic','mixed','real','heuristic')),
  title              TEXT         NOT NULL,
  patient_message    TEXT         NOT NULL,
  provider_message   TEXT,
  evidence_stack     JSONB        NOT NULL DEFAULT '[]',
  metadata           JSONB        NOT NULL DEFAULT '{}',
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  acknowledged_at    TIMESTAMPTZ,
  dismissed_at       TIMESTAMPTZ,
  escalated_at       TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_alerts_patient_status_recent
  ON public.alerts(patient_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_packet
  ON public.alerts(source_packet_id);

ALTER TABLE public.alerts ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid='public.alerts'::regclass AND polname='backend_insert') THEN
    EXECUTE 'CREATE POLICY "backend_insert" ON public.alerts FOR INSERT WITH CHECK (true)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid='public.alerts'::regclass AND polname='backend_select') THEN
    EXECUTE 'CREATE POLICY "backend_select" ON public.alerts FOR SELECT USING (true)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid='public.alerts'::regclass AND polname='backend_update') THEN
    EXECUTE 'CREATE POLICY "backend_update" ON public.alerts FOR UPDATE USING (true) WITH CHECK (true)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid='public.alerts'::regclass AND polname='backend_delete') THEN
    EXECUTE 'CREATE POLICY "backend_delete" ON public.alerts FOR DELETE USING (true)';
  END IF;
END $$;
