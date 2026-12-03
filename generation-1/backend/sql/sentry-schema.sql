-- Clinical reasoning log
CREATE TABLE IF NOT EXISTS clinical_reasoning_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES patients(id) NOT NULL,
  user_message TEXT NOT NULL,
  reasoning TEXT,
  response TEXT NOT NULL,
  tools_used TEXT[],
  sentry_evaluation JSONB,
  self_corrected BOOLEAN DEFAULT FALSE,
  original_response TEXT,
  correction_feedback TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reasoning_patient ON clinical_reasoning_log(patient_id, created_at DESC);

-- Sentry holds
CREATE TABLE IF NOT EXISTS sentry_holds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES patients(id) NOT NULL,
  user_message TEXT NOT NULL,
  original_response TEXT NOT NULL,
  corrected_response TEXT,
  clinical_reasoning TEXT,
  sentry_evaluation JSONB NOT NULL,
  sentry_re_evaluation JSONB,
  correction_attempted BOOLEAN DEFAULT FALSE,
  status TEXT DEFAULT 'pending_review',
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  modified_response TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sentry_holds_pending ON sentry_holds(status) WHERE status = 'pending_review';

-- Prompt evolution log
CREATE TABLE IF NOT EXISTS prompt_evolution_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evaluation_count INTEGER,
  override_count INTEGER,
  proposal JSONB NOT NULL,
  status TEXT DEFAULT 'proposed',
  test_results JSONB,
  adopted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Sentry audit log — comprehensive trail of ALL Sentry activities
CREATE TABLE IF NOT EXISTS sentry_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_id TEXT NOT NULL,
  type TEXT NOT NULL,
  patient_id UUID REFERENCES patients(id),
  input_data JSONB,
  output_data JSONB,
  latency_ms INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_type ON sentry_audit_log(type, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_patient ON sentry_audit_log(patient_id, created_at);
