-- Add the missing backend_select policy on risk_assessments.
--
-- Existing policies:
--   patient_read_own (SELECT, USING auth.uid() = patient_id)
--   backend_insert   (INSERT, WITH CHECK true)
--   backend_update   (UPDATE, USING/CHECK true)
--   backend_delete   (DELETE, USING true)
--
-- Same shape as the gap fixed for `concerns` in
-- 20260420010000_concerns_backend_select.sql. The anon-key backend has
-- no JWT, so auth.uid() is null and patient_read_own returns nothing.
-- That silently broke db.getLatestRiskAssessment() — every clinical
-- review packet has predicted_probability=null because the read failed,
-- not because risk_score is missing.
--
-- Discovered during Sprint 1 verification: packet generator wires up
-- calibration fields correctly, but the upstream read never returns
-- a row.
--
-- Compatibility bridge — dropped post SUPABASE_SERVICE_KEY cutover
-- alongside the other backend_* policies.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy
    WHERE polrelid = 'public.risk_assessments'::regclass
      AND polname = 'backend_select'
  ) THEN
    EXECUTE 'CREATE POLICY "backend_select" ON public.risk_assessments FOR SELECT USING (true)';
  END IF;
END $$;
