-- Unified health metrics table — all vitals from all sources
CREATE TABLE IF NOT EXISTS health_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES patients(id) NOT NULL,
  metric_type TEXT NOT NULL,
  value DECIMAL NOT NULL,
  unit TEXT NOT NULL,
  source TEXT NOT NULL,
  source_device TEXT,
  source_reading_id TEXT,
  measured_at TIMESTAMPTZ NOT NULL,
  received_at TIMESTAMPTZ DEFAULT NOW(),
  metadata JSONB,
  processed BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_metrics_patient_type ON health_metrics(patient_id, metric_type, measured_at DESC);
CREATE INDEX IF NOT EXISTS idx_metrics_unprocessed ON health_metrics(processed, created_at) WHERE processed = FALSE;
CREATE UNIQUE INDEX IF NOT EXISTS idx_metrics_dedup ON health_metrics(patient_id, metric_type, source, source_reading_id)
  WHERE source_reading_id IS NOT NULL;

-- Device connections for wearable integrations
CREATE TABLE IF NOT EXISTS device_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES patients(id) NOT NULL,
  provider TEXT NOT NULL,
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  external_user_id TEXT,
  devices JSONB,
  active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_device_connections ON device_connections(patient_id, provider);
