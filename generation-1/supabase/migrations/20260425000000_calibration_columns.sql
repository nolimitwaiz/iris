-- Sprint 1 calibration infrastructure.
-- Every clinical_review_packets row now logs the predicted probability,
-- the conformal CI bounds, the prediction horizon, and the top-3 signal
-- attribution from Risk Engine V2. A daily cron later attributes the
-- observed outcome at horizon, which is what enables Brier score,
-- calibration curves, and FP-burden tracking.

ALTER TABLE public.clinical_review_packets
  ADD COLUMN IF NOT EXISTS predicted_probability NUMERIC,
  ADD COLUMN IF NOT EXISTS predicted_ci_low      NUMERIC,
  ADD COLUMN IF NOT EXISTS predicted_ci_high     NUMERIC,
  ADD COLUMN IF NOT EXISTS horizon_days          INTEGER,
  ADD COLUMN IF NOT EXISTS signal_attribution    JSONB,
  ADD COLUMN IF NOT EXISTS observed_outcome      TEXT,
  ADD COLUMN IF NOT EXISTS observed_at           TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS outcome_attribution   JSONB;

CREATE INDEX IF NOT EXISTS idx_packets_horizon_due
  ON public.clinical_review_packets(created_at, horizon_days)
  WHERE observed_outcome IS NULL;

CREATE INDEX IF NOT EXISTS idx_packets_calibration_window
  ON public.clinical_review_packets(observed_at)
  WHERE observed_outcome IS NOT NULL;
