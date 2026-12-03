-- M6 Track C — multimodal data foundation. 8 new tables.
--
-- bp_readings, lab_values, symptom_diary_entries, rhythm_events,
-- lifestyle_snapshots, clinical_documents, image_captures, voice_observations.
-- All RLS + 4 backend_* policies. Manual-first sources; HealthKit/wearable
-- inputs are one of many enum source values, not a precondition.

-- bp_readings ------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bp_readings (
  id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id      UUID         NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  systolic        INTEGER      NOT NULL CHECK (systolic BETWEEN 50 AND 260),
  diastolic       INTEGER      NOT NULL CHECK (diastolic BETWEEN 30 AND 180),
  hr              INTEGER      CHECK (hr IS NULL OR (hr BETWEEN 25 AND 240)),
  position        TEXT         CHECK (position IS NULL OR position IN ('sitting','standing','supine','unknown')),
  measured_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  source          TEXT         NOT NULL CHECK (source IN ('cuff_manual','cuff_bluetooth','healthkit','clinician','image_capture','unknown')),
  quality         TEXT         CHECK (quality IS NULL OR quality IN ('high','medium','low')),
  notes           TEXT,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_bp_readings_patient_recent ON public.bp_readings(patient_id, measured_at DESC);

-- lab_values -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lab_values (
  id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id      UUID         NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  loinc_code      TEXT,
  label           TEXT         NOT NULL,
  value           NUMERIC      NOT NULL,
  unit            TEXT         NOT NULL,                          -- UCUM
  reference_range TEXT,
  collected_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  source          TEXT         NOT NULL CHECK (source IN ('manual','image_capture','document','ehr','healthkit','unknown')),
  quality         TEXT         CHECK (quality IS NULL OR quality IN ('high','medium','low')),
  notes           TEXT,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lab_values_patient_recent ON public.lab_values(patient_id, collected_at DESC);
CREATE INDEX IF NOT EXISTS idx_lab_values_patient_loinc ON public.lab_values(patient_id, loinc_code);

-- symptom_diary_entries -------------------------------------------
CREATE TABLE IF NOT EXISTS public.symptom_diary_entries (
  id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id      UUID         NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  entry_date      DATE         NOT NULL DEFAULT (NOW()::DATE),
  energy          INTEGER      CHECK (energy IS NULL OR energy BETWEEN 0 AND 10),
  breathlessness  INTEGER      CHECK (breathlessness IS NULL OR breathlessness BETWEEN 0 AND 10),
  swelling        INTEGER      CHECK (swelling IS NULL OR swelling BETWEEN 0 AND 10),
  sleep_quality   INTEGER      CHECK (sleep_quality IS NULL OR sleep_quality BETWEEN 0 AND 10),
  chest_discomfort INTEGER     CHECK (chest_discomfort IS NULL OR chest_discomfort BETWEEN 0 AND 10),
  palpitations    BOOLEAN      DEFAULT FALSE,
  missed_doses    INTEGER      DEFAULT 0,
  free_text       TEXT,
  submitted_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE (patient_id, entry_date)
);
CREATE INDEX IF NOT EXISTS idx_symptom_diary_patient_recent ON public.symptom_diary_entries(patient_id, entry_date DESC);

-- rhythm_events ----------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rhythm_events (
  id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id      UUID         NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  event_type      TEXT         NOT NULL,                          -- e.g. afib_episode, pvc_burst, brady, tachy, av_block, irregular
  started_at      TIMESTAMPTZ  NOT NULL,
  duration_s      INTEGER      CHECK (duration_s IS NULL OR duration_s >= 0),
  burden_pct      NUMERIC      CHECK (burden_pct IS NULL OR (burden_pct BETWEEN 0 AND 100)),
  source          TEXT         NOT NULL CHECK (source IN ('apple_watch','kardia','manual','clinician','wearable_other','unknown')),
  confidence      TEXT         CHECK (confidence IS NULL OR confidence IN ('low','medium','high')),
  metadata        JSONB        NOT NULL DEFAULT '{}',
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_rhythm_events_patient_recent ON public.rhythm_events(patient_id, started_at DESC);

-- lifestyle_snapshots ---------------------------------------------
CREATE TABLE IF NOT EXISTS public.lifestyle_snapshots (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id        UUID        NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  smoking_status    TEXT        CHECK (smoking_status IS NULL OR smoking_status IN ('never','former','current','unknown')),
  alcohol_units_wk  NUMERIC     CHECK (alcohol_units_wk IS NULL OR alcohol_units_wk >= 0),
  exercise_min_wk   INTEGER     CHECK (exercise_min_wk IS NULL OR exercise_min_wk >= 0),
  diet_quality_score INTEGER    CHECK (diet_quality_score IS NULL OR diet_quality_score BETWEEN 0 AND 10),
  captured_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lifestyle_patient_recent ON public.lifestyle_snapshots(patient_id, captured_at DESC);

-- clinical_documents -----------------------------------------------
CREATE TABLE IF NOT EXISTS public.clinical_documents (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id        UUID        NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  doc_type          TEXT        NOT NULL CHECK (doc_type IN ('after_visit_summary','lab_report','echo','ecg','operative_note','imaging','other')),
  storage_url       TEXT,
  extracted_text    TEXT,
  redaction_status  TEXT        DEFAULT 'pending' CHECK (redaction_status IN ('pending','clean','redacted','failed')),
  uploaded_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  metadata          JSONB       NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_clinical_documents_patient_recent ON public.clinical_documents(patient_id, uploaded_at DESC);

-- image_captures ---------------------------------------------------
CREATE TABLE IF NOT EXISTS public.image_captures (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id        UUID        NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  image_type        TEXT        NOT NULL CHECK (image_type IN ('lab_screenshot','ecg_strip','bp_monitor_photo','med_bottle','edema_photo','general_clinical')),
  storage_url       TEXT,
  ocr_text          TEXT,
  extracted_observations JSONB  NOT NULL DEFAULT '[]',           -- candidate rows for pending_fhir_extractions
  classifier_confidence NUMERIC CHECK (classifier_confidence IS NULL OR (classifier_confidence BETWEEN 0 AND 1)),
  captured_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  confirmed_at      TIMESTAMPTZ,
  metadata          JSONB       NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_image_captures_patient_recent ON public.image_captures(patient_id, captured_at DESC);

-- voice_observations ----------------------------------------------
CREATE TABLE IF NOT EXISTS public.voice_observations (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id        UUID        NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  recorded_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  duration_s        NUMERIC     CHECK (duration_s IS NULL OR duration_s >= 0),
  storage_url       TEXT,
  transcript        TEXT,
  distress_score    NUMERIC     CHECK (distress_score IS NULL OR (distress_score BETWEEN 0 AND 1)),
  breathlessness_cues JSONB     NOT NULL DEFAULT '[]',
  urgency_score     NUMERIC     CHECK (urgency_score IS NULL OR (urgency_score BETWEEN 0 AND 1)),
  audio_quality     TEXT        CHECK (audio_quality IS NULL OR audio_quality IN ('high','medium','low')),
  source            TEXT        NOT NULL CHECK (source IN ('mic','call','healthkit_audio','unknown')),
  metadata          JSONB       NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_voice_observations_patient_recent ON public.voice_observations(patient_id, recorded_at DESC);

-- RLS + policies ---------------------------------------------------
ALTER TABLE public.bp_readings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_values ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.symptom_diary_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rhythm_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lifestyle_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clinical_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.image_captures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_observations ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'bp_readings','lab_values','symptom_diary_entries','rhythm_events',
    'lifestyle_snapshots','clinical_documents','image_captures','voice_observations'
  ]
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid=('public.' || table_name)::regclass AND polname='backend_insert') THEN
      EXECUTE format('CREATE POLICY "backend_insert" ON public.%I FOR INSERT WITH CHECK (true)', table_name);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid=('public.' || table_name)::regclass AND polname='backend_select') THEN
      EXECUTE format('CREATE POLICY "backend_select" ON public.%I FOR SELECT USING (true)', table_name);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid=('public.' || table_name)::regclass AND polname='backend_update') THEN
      EXECUTE format('CREATE POLICY "backend_update" ON public.%I FOR UPDATE USING (true) WITH CHECK (true)', table_name);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid=('public.' || table_name)::regclass AND polname='backend_delete') THEN
      EXECUTE format('CREATE POLICY "backend_delete" ON public.%I FOR DELETE USING (true)', table_name);
    END IF;
  END LOOP;
END $$;
