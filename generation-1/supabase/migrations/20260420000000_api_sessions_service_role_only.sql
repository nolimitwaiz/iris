-- api_sessions — restrict to service_role only.
--
-- Supersedes the permissive backend_* policies created in the original
-- api_sessions migration. Those policies allowed the Supabase anon key
-- to read every token_hash + principal JSONB, which is a high-severity
-- residual hole.
--
-- DEPLOY ORDER (identical to 20260419120000_drop_permissive_backend_policies):
--   1. Set SUPABASE_SERVICE_KEY on Railway.
--   2. Deploy backend. Verify /api/health shows
--      posture.supabaseKeyInUse: 'service_role'.
--   3. Smoke-test login / logout / session verification — these go
--      through the service-role-bypass path and should work.
--   4. Apply THIS migration.
--   5. Post-apply verify: using the anon key, attempt
--        SELECT * FROM api_sessions
--      → expect 0 rows (RLS policy excludes anon).
--
-- ROLLBACK: re-apply the original api_sessions migration block that
-- created backend_insert/update/select/delete permissive policies.

DROP POLICY IF EXISTS "backend_insert" ON public.api_sessions;
DROP POLICY IF EXISTS "backend_update" ON public.api_sessions;
DROP POLICY IF EXISTS "backend_select" ON public.api_sessions;
DROP POLICY IF EXISTS "backend_delete" ON public.api_sessions;

-- service_role has implicit bypass, so the policy is defensive — it
-- ensures no future non-service-role path accidentally has access.
CREATE POLICY "service_role_full" ON public.api_sessions
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Intentionally: no policy for anon / authenticated roles. With RLS
-- enabled and no permissive policies, those roles get deny-by-default.
