-- PSG snapshots — content-addressed cache of the derived patient state graph.
--
-- The PSG (Patient State Graph) is *derived*, not authoritative. Source of
-- truth stays in patients/health_metrics/risk_assessments/concerns/escalations.
-- We compute a typed node/edge view on demand, hash the inputs, and cache
-- the materialized view here keyed by (patient_id, source_hash) so the gap
-- detector and provider UI pull consistent state for one packet.
--
-- Snapshots are write-once. The gap detector references them by id from
-- clinical_review_packets.psg_snapshot_id (added in
-- 20260427002000_gap_identified.sql).

CREATE TABLE IF NOT EXISTS public.psg_snapshots (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id   UUID        NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  source_hash  TEXT        NOT NULL,
  nodes        JSONB       NOT NULL,
  edges        JSONB       NOT NULL,
  builder_version TEXT     NOT NULL,
  built_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_psg_snapshots_patient_hash
  ON public.psg_snapshots(patient_id, source_hash);

CREATE INDEX IF NOT EXISTS idx_psg_snapshots_recent
  ON public.psg_snapshots(patient_id, built_at DESC);

ALTER TABLE public.psg_snapshots ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.psg_snapshots'::regclass AND polname = 'backend_insert') THEN
    EXECUTE 'CREATE POLICY "backend_insert" ON public.psg_snapshots FOR INSERT WITH CHECK (true)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.psg_snapshots'::regclass AND polname = 'backend_select') THEN
    EXECUTE 'CREATE POLICY "backend_select" ON public.psg_snapshots FOR SELECT USING (true)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.psg_snapshots'::regclass AND polname = 'backend_update') THEN
    EXECUTE 'CREATE POLICY "backend_update" ON public.psg_snapshots FOR UPDATE USING (true) WITH CHECK (true)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.psg_snapshots'::regclass AND polname = 'backend_delete') THEN
    EXECUTE 'CREATE POLICY "backend_delete" ON public.psg_snapshots FOR DELETE USING (true)';
  END IF;
END $$;
