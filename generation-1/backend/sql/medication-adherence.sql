-- Medication adherence tracking
CREATE TABLE IF NOT EXISTS medication_adherence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES patients(id) NOT NULL,
  medication_name TEXT NOT NULL,
  taken BOOLEAN NOT NULL,
  taken_at TIMESTAMPTZ,
  date DATE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(patient_id, medication_name, date)
);

CREATE INDEX IF NOT EXISTS idx_med_adherence_patient_date
  ON medication_adherence(patient_id, date);

-- Add resolution columns to escalations if missing
ALTER TABLE escalations ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ;
ALTER TABLE escalations ADD COLUMN IF NOT EXISTS resolved_by TEXT;
ALTER TABLE escalations ADD COLUMN IF NOT EXISTS resolution_notes TEXT;
