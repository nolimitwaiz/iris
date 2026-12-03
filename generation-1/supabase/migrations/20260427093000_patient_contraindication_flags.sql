-- Additive patient-state flags needed so PSG can express common
-- contraindications already encoded in the CKG.

ALTER TABLE public.patients
  ADD COLUMN IF NOT EXISTS severe_asthma           BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS reactive_airway_disease BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS active_bleeding         BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS pregnancy               BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS av_block_second_degree  BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS av_block_third_degree   BOOLEAN DEFAULT FALSE;
