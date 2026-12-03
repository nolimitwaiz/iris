-- Backward-chain gap detector output.
--
-- Each clinical_review_packets row gets up to 3 surfaced gaps (top by
-- (strength, applicability)) into gap_identified JSONB so a provider sees
-- them inline with the rest of the packet. The full uncapped record lives
-- in gap_detections — one row per gap surfaced — so per-class precision
-- can be computed by joining against clinical_review_packets.observed_outcome
-- (Sprint 1's outcome-fill cron column).
--
-- Calibration tie-in: gap_detections.predicted_probability is the per-class
-- gap probability and is fed by the same outcome-fill plumbing. The packet's
-- predicted_probability column is intentionally untouched — it remains the
-- holistic Risk Engine V2 probability so Sprint 1's reliability dashboard
-- history is not invalidated.

ALTER TABLE public.clinical_review_packets
  ADD COLUMN IF NOT EXISTS gap_identified           JSONB,
  ADD COLUMN IF NOT EXISTS psg_snapshot_id          UUID
    REFERENCES public.psg_snapshots(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS guideline_citation       TEXT;

CREATE INDEX IF NOT EXISTS idx_packets_with_gaps
  ON public.clinical_review_packets((gap_identified IS NOT NULL))
  WHERE gap_identified IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.gap_detections (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id      UUID        NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  packet_id       UUID        REFERENCES public.clinical_review_packets(id) ON DELETE CASCADE,
  psg_snapshot_id UUID        REFERENCES public.psg_snapshots(id) ON DELETE SET NULL,
  indication      TEXT        NOT NULL,
  drug_class      TEXT        NOT NULL,
  recommendation  TEXT        NOT NULL,
  applicability   NUMERIC     NOT NULL,
  predicted_probability NUMERIC,
  signal_attribution    JSONB,
  ckg_edge_id     UUID        REFERENCES public.ckg_edges(id) ON DELETE SET NULL,
  citation        TEXT,
  detected_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gap_detections_patient_recent
  ON public.gap_detections(patient_id, detected_at DESC);
CREATE INDEX IF NOT EXISTS idx_gap_detections_packet
  ON public.gap_detections(packet_id);

ALTER TABLE public.gap_detections ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.gap_detections'::regclass AND polname = 'backend_insert') THEN
    EXECUTE 'CREATE POLICY "backend_insert" ON public.gap_detections FOR INSERT WITH CHECK (true)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.gap_detections'::regclass AND polname = 'backend_select') THEN
    EXECUTE 'CREATE POLICY "backend_select" ON public.gap_detections FOR SELECT USING (true)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.gap_detections'::regclass AND polname = 'backend_update') THEN
    EXECUTE 'CREATE POLICY "backend_update" ON public.gap_detections FOR UPDATE USING (true) WITH CHECK (true)';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.gap_detections'::regclass AND polname = 'backend_delete') THEN
    EXECUTE 'CREATE POLICY "backend_delete" ON public.gap_detections FOR DELETE USING (true)';
  END IF;
END $$;
