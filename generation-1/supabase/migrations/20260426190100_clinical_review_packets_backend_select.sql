-- Add the missing backend_select policy on clinical_review_packets.
--
-- Same shape as the gap fixed for `concerns` and `risk_assessments`.
-- The anon-key backend has no JWT, so auth.uid() is null and the
-- patient_read_own policy returns nothing. The provider reliability
-- dashboard read every packet via the anon key, so it always saw
-- totalFlags=0 even though packets existed.
--
-- Discovered during Sprint 1 verification: GET /api/provider/reliability
-- returned the empty-shape response because both the count() and the
-- pair query came back empty under RLS.
--
-- Compatibility bridge — dropped post SUPABASE_SERVICE_KEY cutover.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy
    WHERE polrelid = 'public.clinical_review_packets'::regclass
      AND polname = 'backend_select'
  ) THEN
    EXECUTE 'CREATE POLICY "backend_select" ON public.clinical_review_packets FOR SELECT USING (true)';
  END IF;
END $$;
