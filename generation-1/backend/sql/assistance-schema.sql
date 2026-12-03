-- Assistance Programs & Provider Schema Additions
-- Run this in Supabase SQL editor BEFORE running the seed script

CREATE TABLE IF NOT EXISTS assistance_programs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  description TEXT NOT NULL,
  eligibility TEXT NOT NULL,
  covers TEXT NOT NULL,
  how_to_apply TEXT NOT NULL,
  phone TEXT,
  website TEXT,
  location TEXT DEFAULT 'nationwide',
  is_active BOOLEAN DEFAULT TRUE,
  coverage_area TEXT DEFAULT 'national',
  income_limit_pct_fpl INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_assistance_programs_type ON assistance_programs(type);
CREATE INDEX IF NOT EXISTS idx_assistance_programs_location ON assistance_programs(location);
CREATE INDEX IF NOT EXISTS idx_assistance_programs_active ON assistance_programs(is_active) WHERE is_active = TRUE;

-- Add missing columns to providers table
ALTER TABLE providers ADD COLUMN IF NOT EXISTS type TEXT;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS accepts_uninsured BOOLEAN DEFAULT FALSE;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS sliding_scale BOOLEAN DEFAULT FALSE;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS accepts_medicaid BOOLEAN DEFAULT FALSE;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS accepts_medicare BOOLEAN DEFAULT FALSE;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS languages TEXT[];
ALTER TABLE providers ADD COLUMN IF NOT EXISTS hours TEXT;
ALTER TABLE providers ADD COLUMN IF NOT EXISTS notes TEXT;
