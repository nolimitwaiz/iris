-- Medication schedules for smart reminders
CREATE TABLE IF NOT EXISTS medication_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES patients(id) NOT NULL,
  medication_name TEXT NOT NULL,
  dosage TEXT,
  frequency TEXT NOT NULL,
  times_of_day TEXT[] NOT NULL,
  take_with_food BOOLEAN DEFAULT FALSE,
  special_instructions TEXT,
  refill_day_supply INTEGER DEFAULT 30,
  last_refill_date DATE,
  active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_med_schedules_patient ON medication_schedules(patient_id, active) WHERE active = TRUE;

-- Notification log
CREATE TABLE IF NOT EXISTS notification_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES patients(id) NOT NULL,
  notification_type TEXT NOT NULL,
  message TEXT NOT NULL,
  channel TEXT DEFAULT 'in_app',
  status TEXT DEFAULT 'pending',
  scheduled_for TIMESTAMPTZ NOT NULL,
  delivered_at TIMESTAMPTZ,
  seen_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_pending ON notification_log(patient_id, status, scheduled_for) WHERE status = 'pending';

-- Memory support mode columns
ALTER TABLE patients ADD COLUMN IF NOT EXISTS memory_support_mode BOOLEAN DEFAULT FALSE;
ALTER TABLE patients ADD COLUMN IF NOT EXISTS memory_support_settings JSONB DEFAULT '{"prompt_frequency": "every_2_hours", "language_level": "very_simple", "dedup_window_hours": 4, "auto_daily_summary": true}';
