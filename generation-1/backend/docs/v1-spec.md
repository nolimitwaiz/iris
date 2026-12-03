# Iris v1 Spec — Predict / Assess / Route

> *Iris watches longitudinal cardiovascular data, detects drift before
> obvious decompensation, forms a structured clinical suspicion,
> explains it clearly, and routes the patient into the right clinical
> action.*

This is the company sentence. v1 ships the narrowest workflow that
makes that sentence true.

## v1 workflow (exactly one loop)

```
Patient logs daily weight + symptoms (existing /api/checkin path)
        │
        ▼
Risk Engine V2 detects drift against personal baseline
(existing CUSUM / EWMA / Kalman / BOCPD / HMM regime)
        │
        ▼
Hawkes-trigger layer fires when drift × event-clustering crosses threshold
        │
        ▼
Backward-chain (gap detector) walks the Clinical Knowledge Graph:
for each active hypothesis, what evidence does the CKG say is required?
Compare to the patient's PSG. Surface gaps.
        │
        ▼
Generate structured suspicion:
  - top 3 contributing signals (from Risk Engine)
  - similar prior episode (longitudinal-similarity lane)
  - calibrated probability (conformal CI on Cox PH)
  - identified gap (from backward chain)
  - exact guideline citation (from RAG justification layer)
        │
        ▼
Route to provider packet (existing clinical_review_packets table,
extended schema for the gap-detector output)
```

## Explicitly OUT of scope for v1

These are real next-version features. Listing them so we don't drift:

- **Patient-directed alerts.** Provider-facing only in v1. FDA SaMD,
  state-level AI-medical-advice rules, and liability all argue for
  this. Patient sees soft check-ins; never an autonomous "you need
  to act now" alert from Iris.
- **Auto-scheduling.** Provider acts on the packet manually. Calendar
  integration is a v2 problem.
- **Forward chain reasoning** (new finding → walk CKG forward → which
  conditions does this raise?). Defer to v1.5 once backward chain is
  calibrated.
- **Action validation pass.** Same — defer.
- **Multi-agent decomposition as separate LLM calls.** Watchdog /
  Quant / Critic / Synthesizer are internal modules, not separate
  ReAct loops. No AutoGen, no LangGraph.
- **The full quant zoo.** No GARCH on HRV, no copulas, no RL
  treatment policy, no deep state-space models, no dynamic factor
  models, no causal inference with time-varying confounders. All
  interesting; all v2+.
- **"Patient Health Score" UI element.** Conceptually sound (Gemini
  was right) but defer until provider-facing v1 is shipping. No
  patient-facing scalar score in v1.
- **De novo diagnosis.** Iris isn't here to diagnose HF — that
  diagnosis already happened. v1 is trajectory + gap detection only.
  This is a scope discipline issue we explicitly committed to.

## Three v1 metrics (non-negotiable)

These are what a clinician + Hopkins co-PI + ARPA-H reviewer + a
*Circulation: Heart Failure* reviewer will all ask for. Build the
infrastructure for them on day one, not later.

1. **Brier score.** Every flag Iris emits logs `{predicted_probability,
   observed_outcome_at_horizon}`. Brier is computed weekly over the
   shadow-mode cohort.
2. **Reliability curve.** Plot predicted vs. observed in 10 bins.
   Public in the provider UI as "Iris was right on N of its last M
   high-risk flags." Without this, no clinician trusts it.
3. **False-positive burden.** Per patient per week. Dedup is already
   in `sentry/failure-dedup.ts`; extend to the gap detector.

## v1 success criteria

When Iris runs cleanly for **50 patients × 3 months in shadow mode**
with documented Brier + reliability curve + false-positive burden,
we have the asset. Specifically:
- Brier < 0.20 on the gap-detector output
- Reliability curve calibration slope ∈ [0.85, 1.15]
- False-positive burden < 1.0 flag/patient/week
- Zero confirmed clinical-safety incidents (i.e., a flag that should
  have fired and didn't, AND was clinician-confirmed)

That asset is what we use for:
- ARPA-H Phase 1A milestone
- *Circulation: Heart Failure* paper draft
- Hopkins HF clinic pilot expansion
- FDA pre-submission meeting

## Calibration infrastructure (build this BEFORE the gap detector)

This is the keystone. Without it, every other piece is unverifiable.

```
clinical_review_packets
  + predicted_probability NUMERIC      (calibrated CI from Cox PH)
  + horizon_days INTEGER               (the prediction horizon)
  + signal_attribution JSONB           (top 3 contributing signals)
  + gap_identified TEXT                (output from backward chain)
  + observed_outcome TEXT              (filled in at horizon end)
  + observed_at TIMESTAMPTZ            (when outcome was confirmed)
  + clinician_action TEXT              (already exists)
  + clinician_decision_at TIMESTAMPTZ  (already exists, reviewed_at)
```

A scheduled job (Railway cron, daily) walks packets where
`horizon_days` has elapsed and `observed_outcome` is null, queries
the patient's actual outcome from `escalations` / hospital-event
data, and fills it in. That's the raw material for Brier +
reliability.

## What gets built first (and what doesn't)

### Build week 1
- Calibration schema migration (clinical_review_packets columns above)
- Outcome-fill cron job
- Provider-facing reliability curve panel in the dashboard

### Build weeks 2-3
- CKG schema (typed nodes, typed edges) bootstrap from existing
  guidelines RAG corpus + LLM extraction
- PSG schema as the structured form of `PatientState`
- Backward-chain algorithm: for each active hypothesis in the
  patient's current state, walk CKG outgoing-required edges,
  diff against PSG, surface gaps

### Build weeks 4-6
- Hawkes intensity layer (Python `risk-service`, builds on existing
  Cox PH groundwork)
- Trigger logic: Hawkes intensity × Risk Engine regime × salience
- Wire trigger → backward chain → packet

### Defer to v1.5+
- Forward chain
- Action validation
- All v2 quant primitives
- Patient-Health-Score UI

## Files this spec implies (for the next planning turn)

**New:**
- `generation-1/supabase/migrations/<ts>_calibration_columns.sql` — extends
  `clinical_review_packets` with the calibration columns above
- `generation-1/supabase/migrations/<ts>_clinical_knowledge_graph.sql` — CKG nodes
  + typed edges schema
- `generation-1/supabase/migrations/<ts>_patient_state_graph.sql` — PSG schema
- `risk-service/predict/hawkes.py` — Hawkes intensity layer
- `generation-1/backend/src/agent/reasoning/backward-chain.ts` — gap detector
- `generation-1/backend/src/agent/reasoning/ckg-bootstrap.ts` — extract CKG from
  existing guidelines RAG corpus
- `backend/scripts/outcome-fill.ts` — cron job for outcome
  attribution
- Provider dashboard reliability curve component (frontend)

**Modified:**
- `generation-1/backend/src/agent/clinical-review-packet.ts` — emit calibrated
  probability + signal attribution + gap
- `generation-1/backend/src/risk-engine/runner.ts` — emit signal attribution

**NOT modified in v1:**
- Patient-facing chat UX (already shipped)
- iOS app
- Marketing site

## Residual decisions for the next planning turn

1. **CKG node/edge schema in detail.** Typed nodes (Condition, Drug,
   Decision, Workup, Symptom, Lab) and typed edges (`requires`,
   `contraindicates`, `suggests`, `causes`, `treats`). Concrete
   shape: Postgres tables vs. JSONB blob vs. dedicated graph DB.
   Recommendation: Postgres tables, queryable via SQL, no new infra.
2. **CKG bootstrap workflow.** LLM extraction over the existing
   guidelines corpus, then manual clinician validation pass. ~500
   nodes for HF v1.
3. **Hawkes parameter estimation.** Maximum likelihood via `tick`
   library on MIMIC-IV HF events. Pre-registered analysis plan.
4. **Clinical co-PI outreach.** Identify 2 candidates (Saria's group
   first), draft a 1-pager describing the v1 spec for them to react
   to. Without a clinical co-PI defining what counts as "drift" and
   "gap" in CKG terms, we're guessing.

## What a successful v1 looks like in one sentence

> A Hopkins HF cardiologist reviewing Iris's provider packet says:
> "I would have caught this in clinic next week — Iris caught it
> two weeks earlier and told me exactly which guideline edge fired
> and what evidence was missing." 50 packets like that. Three
> months. Calibrated. Documented.

That's v1.
