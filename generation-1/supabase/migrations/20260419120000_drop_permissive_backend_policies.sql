-- DROP PERMISSIVE BACKEND POLICIES — run ONLY after backend is verified
-- to be using SUPABASE_SERVICE_KEY (see GET /api/health → posture.supabaseKeyInUse).
--
-- Background: earlier migrations (backend_write_policies_on_newly_protected,
-- baseline_schema) added permissive `backend_*` and `backend_all` policies
-- because the backend was authenticated as anon. That let anon clients
-- bypass RLS for writes — acceptable only as a temporary bridge.
--
-- Once the backend uses service_role, it bypasses RLS entirely and those
-- permissive policies are both unnecessary and a security hole (anon
-- attacker can still write). This migration removes them.
--
-- DEPLOY ORDER:
--   1. Set SUPABASE_SERVICE_KEY on Railway.
--   2. Deploy backend. Verify /api/health shows posture.supabaseKeyInUse: 'service_role'.
--   3. Smoke-test a clinical turn — writes should succeed (via service role bypass).
--   4. Apply THIS migration.
--   5. Re-test with anon key: cross-patient insert should now 42501 / RLS violation.
--
-- ROLLBACK: re-apply backend_write_policies_on_newly_protected migration
-- (and its equivalents in baseline_schema) to restore anon-write ability.

-- Tables where we added FOR INSERT/UPDATE/DELETE permissive backend_* policies
DROP POLICY IF EXISTS "backend_insert" ON public.audit_events;
DROP POLICY IF EXISTS "backend_update" ON public.audit_events;

DROP POLICY IF EXISTS "backend_insert" ON public.audit_day_roots;
DROP POLICY IF EXISTS "backend_update" ON public.audit_day_roots;
DROP POLICY IF EXISTS "backend_select" ON public.audit_day_roots;

DROP POLICY IF EXISTS "backend_insert" ON public.caregiver_links;
DROP POLICY IF EXISTS "backend_update" ON public.caregiver_links;
DROP POLICY IF EXISTS "backend_delete" ON public.caregiver_links;

DROP POLICY IF EXISTS "backend_insert" ON public.caregiver_pairing_invites;
DROP POLICY IF EXISTS "backend_update" ON public.caregiver_pairing_invites;
DROP POLICY IF EXISTS "backend_delete" ON public.caregiver_pairing_invites;

DROP POLICY IF EXISTS "backend_insert" ON public.concerns;
DROP POLICY IF EXISTS "backend_update" ON public.concerns;
DROP POLICY IF EXISTS "backend_delete" ON public.concerns;
DROP POLICY IF EXISTS "backend_select" ON public.concerns;

DROP POLICY IF EXISTS "backend_insert" ON public.pending_fhir_extractions;
DROP POLICY IF EXISTS "backend_update" ON public.pending_fhir_extractions;
DROP POLICY IF EXISTS "backend_delete" ON public.pending_fhir_extractions;

DROP POLICY IF EXISTS "backend_insert" ON public.risk_assessments;
DROP POLICY IF EXISTS "backend_update" ON public.risk_assessments;
DROP POLICY IF EXISTS "backend_delete" ON public.risk_assessments;

DROP POLICY IF EXISTS "backend_insert" ON public.sentry_clinical_reviews;
DROP POLICY IF EXISTS "backend_update" ON public.sentry_clinical_reviews;

DROP POLICY IF EXISTS "backend_insert" ON public.subagent_sessions;
DROP POLICY IF EXISTS "backend_update" ON public.subagent_sessions;
DROP POLICY IF EXISTS "backend_delete" ON public.subagent_sessions;

DROP POLICY IF EXISTS "backend_insert" ON public.clinical_review_packets;
DROP POLICY IF EXISTS "backend_update" ON public.clinical_review_packets;

-- FOR ALL permissive policies
DROP POLICY IF EXISTS "backend_all" ON public.caregivers;
DROP POLICY IF EXISTS "backend_all" ON public.clinical_warnings;
DROP POLICY IF EXISTS "backend_all" ON public.provider_outcomes;
DROP POLICY IF EXISTS "backend_all" ON public.providers;
DROP POLICY IF EXISTS "backend_all" ON public.session_summaries;
DROP POLICY IF EXISTS "backend_all" ON public.patient_goals;
DROP POLICY IF EXISTS "backend_all" ON public.patient_insurance;
DROP POLICY IF EXISTS "backend_all" ON public.patient_messages;
DROP POLICY IF EXISTS "backend_all" ON public.patient_thresholds;
DROP POLICY IF EXISTS "backend_all" ON public.provider_corrections;
DROP POLICY IF EXISTS "backend_all" ON public.provider_instructions;
DROP POLICY IF EXISTS "backend_all" ON public.learned_reasoning_patterns;

-- api_sessions — keep the backend_* policies here because session verification
-- must work from any path. With service_role they're bypassed anyway; for
-- anon they prevent session token lookup entirely without a principal.
-- Leave those in place intentionally.
