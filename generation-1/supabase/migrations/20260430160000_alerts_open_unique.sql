-- Keep alert persistence race-safe now that data ingestion can run the
-- evaluator from multiple paths. Application-level dedupe remains, but the
-- database is the final guard: one open alert per patient/type/condition.

WITH ranked AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY patient_id, alert_type, condition
      ORDER BY created_at DESC, id DESC
    ) AS rn
  FROM public.alerts
  WHERE status = 'open'
)
UPDATE public.alerts a
SET
  status = 'dismissed',
  dismissed_at = COALESCE(a.dismissed_at, NOW()),
  metadata = COALESCE(a.metadata, '{}'::jsonb)
    || jsonb_build_object(
      'auto_dismissed_duplicate_open_alert', true,
      'auto_dismissed_at', NOW()
    )
FROM ranked r
WHERE a.id = r.id
  AND r.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_alerts_one_open_per_patient_type_condition
  ON public.alerts(patient_id, alert_type, condition)
  WHERE status = 'open';
