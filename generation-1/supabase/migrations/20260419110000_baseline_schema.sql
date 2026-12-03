-- ═══════════════════════════════════════════════════════════════════
--  Baseline schema migration — capture prod tables that drifted away
--  from local SQL source.
-- ═══════════════════════════════════════════════════════════════════
--
-- Purpose: the runtime references 44+ tables, but only ~24 are defined
-- in backend/src/db/schema.sql + concerns-schema.sql. The rest were
-- applied via Supabase MCP / dashboard and were never committed.
-- This file makes the missing tables a documented source of truth.
--
-- Strictly idempotent: CREATE TABLE IF NOT EXISTS + ALTER TABLE … ADD
-- COLUMN IF NOT EXISTS. Safe to re-apply against the current database.
-- Column definitions are a faithful dump of the live schema as of
-- 2026-04-19 via information_schema.columns.
--
-- Not captured here (already live via earlier targeted migrations):
--   - api_sessions (20260419090000_api_sessions.sql)
--   - clinical_review_packets (applied inline)
--   - audit_events / audit_day_roots
--   - concerns / concerns-schema.sql
--   - caregiver_* (shipped in caregiver pairing work)
--   - sentry_holds / sentry_audit_log / sentry_clinical_reviews
-- Each of those has its own prior migration or schema file.

-- ────────────────────────────────────────────────────────────────────
-- providers — central provider registry. The previous schema had only
-- ALTER TABLE statements; no CREATE. Adding it now.

CREATE TABLE IF NOT EXISTS public.providers (
  id                     UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  npi_number             TEXT,
  name                   TEXT        NOT NULL,
  specialty              TEXT        NOT NULL,
  subspecialty           TEXT,
  practice_name          TEXT,
  address                TEXT,
  city                   TEXT,
  state                  TEXT,
  zip                    TEXT,
  phone                  TEXT,
  website                TEXT,
  accepts_new_patients   BOOLEAN     DEFAULT TRUE,
  accepts_medicaid       BOOLEAN     DEFAULT FALSE,
  accepts_medicare       BOOLEAN     DEFAULT FALSE,
  sliding_scale          BOOLEAN     DEFAULT FALSE,
  insurance_accepted     TEXT[]      DEFAULT '{}'::text[],
  languages              TEXT[]      DEFAULT '{English}'::text[],
  hospital_affiliations  TEXT[]      DEFAULT '{}'::text[],
  latitude               NUMERIC,
  longitude              NUMERIC,
  rating_composite       NUMERIC,
  rating_google          NUMERIC,
  rating_healthgrades    NUMERIC,
  rating_vitals          NUMERIC,
  rating_zocdoc          NUMERIC,
  review_count_total     INTEGER     DEFAULT 0,
  rating_last_updated    TIMESTAMPTZ,
  created_at             TIMESTAMPTZ DEFAULT NOW(),
  updated_at             TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_providers_specialty ON public.providers(specialty);
CREATE INDEX IF NOT EXISTS idx_providers_city_state ON public.providers(city, state);
CREATE INDEX IF NOT EXISTS idx_providers_npi ON public.providers(npi_number) WHERE npi_number IS NOT NULL;

ALTER TABLE public.providers ENABLE ROW LEVEL SECURITY;

-- ────────────────────────────────────────────────────────────────────
-- session_summaries — per-day summaries used by clinical brief builder.

CREATE TABLE IF NOT EXISTS public.session_summaries (
  id                    UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id            UUID        NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  session_date          DATE        NOT NULL,
  summary               TEXT        NOT NULL,
  symptoms_reported     TEXT[]      DEFAULT '{}'::text[],
  vitals_recorded       JSONB       DEFAULT '{}'::jsonb,
  tools_used            TEXT[]      DEFAULT '{}'::text[],
  escalations_triggered BOOLEAN     DEFAULT FALSE,
  mood_observed         TEXT,
  key_decisions         TEXT[]      DEFAULT '{}'::text[],
  follow_up_items       TEXT[]      DEFAULT '{}'::text[],
  message_count         INTEGER,
  created_at            TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_session_summaries_patient_date
  ON public.session_summaries(patient_id, session_date DESC);

ALTER TABLE public.session_summaries ENABLE ROW LEVEL SECURITY;

-- ────────────────────────────────────────────────────────────────────
-- patient_goals

CREATE TABLE IF NOT EXISTS public.patient_goals (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id           UUID        NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  goal_type            TEXT        NOT NULL,
  description          TEXT        NOT NULL,
  target_value         TEXT,
  current_value        TEXT,
  target_date          DATE,
  status               TEXT        DEFAULT 'active',
  progress_percentage  NUMERIC     DEFAULT 0,
  milestones           JSONB       DEFAULT '[]'::jsonb,
  created_at           TIMESTAMPTZ DEFAULT NOW(),
  updated_at           TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_patient_goals_active
  ON public.patient_goals(patient_id)
  WHERE status = 'active';

ALTER TABLE public.patient_goals ENABLE ROW LEVEL SECURITY;

-- ────────────────────────────────────────────────────────────────────
-- patient_insurance — coverage + formulary lookup used by
-- InsuranceNavigator sub-agent.

CREATE TABLE IF NOT EXISTS public.patient_insurance (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id           UUID        REFERENCES public.patients(id) ON DELETE CASCADE,
  plan_name            TEXT        NOT NULL,
  plan_type            TEXT,
  insurance_company    TEXT,
  member_id            TEXT,
  group_number         TEXT,
  deductible_total     NUMERIC,
  deductible_remaining NUMERIC,
  out_of_pocket_max    NUMERIC,
  out_of_pocket_spent  NUMERIC,
  copay_primary        NUMERIC,
  copay_specialist     NUMERIC,
  copay_emergency      NUMERIC,
  in_network_providers TEXT[]      DEFAULT '{}'::text[],
  formulary_tier       JSONB,
  plan_year_end        DATE,
  is_active            BOOLEAN     DEFAULT TRUE,
  created_at           TIMESTAMPTZ DEFAULT NOW(),
  updated_at           TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_patient_insurance_active
  ON public.patient_insurance(patient_id)
  WHERE is_active = TRUE;

ALTER TABLE public.patient_insurance ENABLE ROW LEVEL SECURITY;

-- ────────────────────────────────────────────────────────────────────
-- patient_messages — patient→provider messaging queue.

CREATE TABLE IF NOT EXISTS public.patient_messages (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id        UUID        NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  category          TEXT        NOT NULL,
  message           TEXT        NOT NULL,
  provider_response TEXT,
  responded_at      TIMESTAMPTZ,
  responded_by      TEXT,
  status            TEXT        DEFAULT 'pending',
  created_at        TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_patient_messages_pending
  ON public.patient_messages(patient_id, created_at DESC)
  WHERE status = 'pending';

ALTER TABLE public.patient_messages ENABLE ROW LEVEL SECURITY;

-- ────────────────────────────────────────────────────────────────────
-- patient_thresholds — per-patient alert threshold overrides.

CREATE TABLE IF NOT EXISTS public.patient_thresholds (
  id                       UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id               UUID        NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  weight_gain_daily_lbs    NUMERIC     DEFAULT 2.0,
  weight_gain_weekly_lbs   NUMERIC     DEFAULT 5.0,
  custom_symptoms_to_watch TEXT[]      DEFAULT '{}'::text[],
  escalation_rules         JSONB,
  set_by                   TEXT,
  created_at               TIMESTAMPTZ DEFAULT NOW(),
  updated_at               TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_patient_thresholds_patient
  ON public.patient_thresholds(patient_id);

ALTER TABLE public.patient_thresholds ENABLE ROW LEVEL SECURITY;

-- ────────────────────────────────────────────────────────────────────
-- provider_corrections — provider-edited Iris replies that feed the
-- learned_reasoning_patterns loop.

CREATE TABLE IF NOT EXISTS public.provider_corrections (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id          UUID        REFERENCES public.patients(id) ON DELETE SET NULL,
  user_message        TEXT,
  original_response   TEXT,
  corrected_response  TEXT,
  correction_reason   TEXT,
  intent              TEXT,
  sentry_hold_id      UUID,
  created_at          TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.provider_corrections ENABLE ROW LEVEL SECURITY;

-- ────────────────────────────────────────────────────────────────────
-- provider_instructions — clinician-written guidance scheduled for
-- patient delivery.

CREATE TABLE IF NOT EXISTS public.provider_instructions (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id           UUID        NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  provider_id          TEXT        NOT NULL,
  instruction_type     TEXT        NOT NULL,
  clinical_instruction TEXT        NOT NULL,
  patient_translation  TEXT,
  translated_at        TIMESTAMPTZ,
  delivered            BOOLEAN     DEFAULT FALSE,
  delivered_at         TIMESTAMPTZ,
  acknowledged         BOOLEAN     DEFAULT FALSE,
  created_at           TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_provider_instructions_undelivered
  ON public.provider_instructions(patient_id, created_at)
  WHERE delivered = FALSE;

ALTER TABLE public.provider_instructions ENABLE ROW LEVEL SECURITY;

-- ────────────────────────────────────────────────────────────────────
-- learned_reasoning_patterns — agent self-improvement cache.

CREATE TABLE IF NOT EXISTS public.learned_reasoning_patterns (
  id                   UUID              PRIMARY KEY DEFAULT gen_random_uuid(),
  intent               TEXT              NOT NULL,
  pattern_description  TEXT              NOT NULL,
  reasoning_template   TEXT              NOT NULL,
  source_evaluations   UUID[],
  confidence_score     DOUBLE PRECISION  DEFAULT 0.5,
  times_used           INTEGER           DEFAULT 0,
  times_successful     INTEGER           DEFAULT 0,
  active               BOOLEAN           DEFAULT TRUE,
  created_at           TIMESTAMPTZ       DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_learned_patterns_intent_active
  ON public.learned_reasoning_patterns(intent)
  WHERE active = TRUE;

ALTER TABLE public.learned_reasoning_patterns ENABLE ROW LEVEL SECURITY;

-- ────────────────────────────────────────────────────────────────────
-- patients — add columns the runtime relies on that were never in
-- schema.sql (email, access_code). Other additive columns were
-- captured in earlier migrations; include here for idempotence.

ALTER TABLE public.patients
  ADD COLUMN IF NOT EXISTS email        TEXT,
  ADD COLUMN IF NOT EXISTS access_code  TEXT,
  ADD COLUMN IF NOT EXISTS phone        TEXT,
  ADD COLUMN IF NOT EXISTS preferred_name TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_patients_email ON public.patients(email) WHERE email IS NOT NULL;

-- ────────────────────────────────────────────────────────────────────
-- escalations — resolution columns used by runtime but missing from
-- schema.sql.

ALTER TABLE public.escalations
  ADD COLUMN IF NOT EXISTS resolved_at     TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS resolution_notes TEXT,
  ADD COLUMN IF NOT EXISTS resolved_by      TEXT,
  ADD COLUMN IF NOT EXISTS source           TEXT;

CREATE INDEX IF NOT EXISTS idx_escalations_unresolved
  ON public.escalations(patient_id, created_at DESC)
  WHERE resolved_at IS NULL;

-- ────────────────────────────────────────────────────────────────────
-- Permissive backend-access policies matching the existing pattern on
-- other runtime tables (backend uses publishable/anon key). True RLS
-- isolation requires migrating the backend to service_role — follow-up.

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'providers','session_summaries','patient_goals','patient_insurance',
    'patient_messages','patient_thresholds','provider_corrections',
    'provider_instructions','learned_reasoning_patterns'
  ] LOOP
    EXECUTE format('CREATE POLICY IF NOT EXISTS "backend_all" ON public.%I FOR ALL USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;
