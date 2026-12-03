-- Add the missing backend_select policy on concerns.
--
-- The table's existing policies are:
--   patient_read_own (SELECT, WHERE auth.uid() = patient_id)
--   backend_insert   (INSERT, WITH CHECK true)
--   backend_update   (UPDATE, USING/CHECK true)
--   backend_delete   (DELETE, USING true)
--
-- Notably missing: backend_select. Under the anon-key backend (current
-- deployment), the SELECT policy requires auth.uid() to be the
-- patient_id — but the backend has no JWT, so auth.uid() is null, and
-- every SELECT returns empty. That broke /api/concerns/:id/dismiss
-- after the ownership-check rewrite, which now does a SELECT before
-- the UPDATE.
--
-- Fix: add backend_select (USING true) matching the other backend_*
-- policies. This is a compatibility bridge; it is dropped post
-- SUPABASE_SERVICE_KEY cutover by
-- 20260419120000_drop_permissive_backend_policies.sql (which has been
-- updated in this pass to also drop backend_select).

CREATE POLICY IF NOT EXISTS "backend_select" ON public.concerns
  FOR SELECT USING (true);
