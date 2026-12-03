-- Milestone 4 — Track C: structured evidence on the Clinical Review Packet.
--
-- evidence_stack JSONB holds the structured pre-LLM signal bundle that
-- the differential prompt now ingests:
--   {
--     symptoms: [{label, severity, modifiers, onset, confidence}],
--     affect:   {valence, arousal, dominance, distress_index, source, confidence},
--     vital_deltas: {weight_kg_24h?, sbp_mmhg_24h?, ...},
--     gap_summary: {top_class?, total?},
--     risk_regime: 'stable'|'pre_crisis'|'crisis'|'recovery',
--     escalations_recent: number
--   }
--
-- distress_index + severe_symptom_count are denormalized scalars so the
-- diagnostic accuracy dashboard can range-query without unpacking JSONB.
--
-- All three columns are additive. Existing rows leave them NULL until
-- the new pipeline backfills.

ALTER TABLE public.clinical_review_packets
  ADD COLUMN IF NOT EXISTS evidence_stack       JSONB,
  ADD COLUMN IF NOT EXISTS distress_index       NUMERIC,
  ADD COLUMN IF NOT EXISTS severe_symptom_count INTEGER;

CREATE INDEX IF NOT EXISTS idx_crp_distress
  ON public.clinical_review_packets(created_at DESC, distress_index)
  WHERE distress_index IS NOT NULL;
