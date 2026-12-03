-- Sprint 3a — calibration columns on gap_detections.
--
-- Sprint 1 already added predicted_probability + signal_attribution to
-- gap_detections. Sprint 3a adds the conformal CI bounds plus model
-- provenance (model_id / model_version / calibration_method) so a
-- provider seeing a probability can also see what produced it and how
-- much we trust it.
--
-- Existing rows (all heuristic from Sprint 2 / Sprint 2.5) leave these
-- columns NULL. Going forward, every Cox-served gap row populates them.
-- Sprint 1's predicted_probability column name is intentionally
-- preserved as a compatibility shim — see backend/docs/sprint-2.5-rollout.md.

ALTER TABLE public.gap_detections
  ADD COLUMN IF NOT EXISTS predicted_ci_low      NUMERIC,
  ADD COLUMN IF NOT EXISTS predicted_ci_high     NUMERIC,
  ADD COLUMN IF NOT EXISTS model_id              TEXT,
  ADD COLUMN IF NOT EXISTS model_version         TEXT,
  ADD COLUMN IF NOT EXISTS calibration_method    TEXT;

-- Partial index so the reliability dashboard's "rows with conformal CI"
-- query stays fast as the table grows.
CREATE INDEX IF NOT EXISTS idx_gap_detections_with_ci
  ON public.gap_detections(detected_at DESC)
  WHERE predicted_ci_low IS NOT NULL;
