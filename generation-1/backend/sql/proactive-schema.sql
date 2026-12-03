-- Proactive Engine Schema
-- Run this in Supabase SQL editor

-- Proactive events queue
CREATE TABLE IF NOT EXISTS proactive_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES patients(id) NOT NULL,
  event_type TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal',
  message_for_patient TEXT,
  message_for_provider TEXT,
  message_for_caregiver TEXT,
  trigger_reason TEXT NOT NULL,
  trigger_data JSONB,
  status TEXT NOT NULL DEFAULT 'pending',
  delivered_at TIMESTAMPTZ,
  acknowledged_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_proactive_pending
  ON proactive_events(patient_id, status)
  WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_proactive_type
  ON proactive_events(event_type, created_at);
CREATE INDEX IF NOT EXISTS idx_proactive_patient_status
  ON proactive_events(patient_id, status, created_at);

-- Clinical insights from weekly pattern detection
CREATE TABLE IF NOT EXISTS clinical_insights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES patients(id) NOT NULL,
  insight_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  supporting_data JSONB NOT NULL,
  severity TEXT NOT NULL DEFAULT 'informational',
  acknowledged_by_provider BOOLEAN DEFAULT FALSE,
  acknowledged_at TIMESTAMPTZ,
  valid_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_insights_patient
  ON clinical_insights(patient_id, created_at DESC);

-- Caregiver contacts
CREATE TABLE IF NOT EXISTS caregiver_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES patients(id) NOT NULL,
  name TEXT NOT NULL,
  relationship TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  notification_preferences JSONB DEFAULT '{"escalations": true, "daily_digest": false, "weekly_summary": true}',
  active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Appointments
CREATE TABLE IF NOT EXISTS appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES patients(id) NOT NULL,
  provider_name TEXT,
  appointment_type TEXT,
  scheduled_at TIMESTAMPTZ NOT NULL,
  location TEXT,
  notes TEXT,
  pre_visit_summary_sent BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_appointments_upcoming
  ON appointments(scheduled_at, pre_visit_summary_sent)
  WHERE pre_visit_summary_sent = FALSE;

-- Add notification preferences to patients
ALTER TABLE patients ADD COLUMN IF NOT EXISTS
  notification_preferences JSONB DEFAULT '{
    "check_in_time": "08:00",
    "timezone": "America/New_York",
    "check_in_channel": "in_app",
    "reminder_if_missed_hours": 4,
    "weekly_summary_day": "sunday"
  }';

ALTER TABLE patients ADD COLUMN IF NOT EXISTS active BOOLEAN DEFAULT TRUE;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS last_weight NUMERIC;

-- Add source to escalations for proactive engine tracking
ALTER TABLE escalations ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'agent';

-- Seed a test appointment for John
INSERT INTO appointments (patient_id, provider_name, appointment_type, scheduled_at, location)
SELECT 'aa80e19c-d474-45f7-9e2f-5b510285df84', 'Dr. Chen', 'cardiology',
  (CURRENT_DATE + INTERVAL '2 days')::timestamptz + TIME '10:00', 'Johns Hopkins Heart Center'
WHERE NOT EXISTS (
  SELECT 1 FROM appointments WHERE patient_id = 'aa80e19c-d474-45f7-9e2f-5b510285df84'
);
