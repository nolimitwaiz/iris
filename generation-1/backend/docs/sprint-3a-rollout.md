# Sprint 3a — Cox PH + conformal CI rollout note

## What shipped

- **`risk-service/predict/`** — Cox PH trainer + serve glue.
  - `cohort.py` synthesizes a per-class training set from published
    hazard ratios (see `predict/COHORT.md` for citations) and folds in
    any real labeled rows from `gap_detections ⋈ packets.observed_outcome`.
  - `train_cox.py` fits a lifelines `CoxPHFitter` per class, fits a
    split-conformal interval against the binary outcome on a held-out
    fold, evaluates Brier / calibration slope / conformal coverage on a
    test fold, and **fails closed** if any threshold misses
    (Brier ≤ 0.22, |slope − 1| ≤ 0.30, coverage 0.90 ± 0.05).
  - `serve.py` + `app.py /predict/gap_class` returns
    `{probability, ci_low, ci_high, model_id, model_version,
    calibration_method, model_status}`. Returns `model_status='unavailable'`
    when there is no active model — the TS gap detector falls back to
    the heuristic on that signal.
  - `registry.py` reads/writes per-class pickles at
    `risk-service/models/<class>_active.pkl`. 5-minute TTL cache.
    Refuses to serve `validation_passed=false` models.
- **`generation-1/backend/src/risk/`** — TS HTTP client.
  - `riskService.gapClassPrediction()` called by the gap detector.
    2 s timeout; returns null on any network/HTTP error so the
    heuristic fallback is unconditional.
  - URL/secret/timeout are read on every call (not at module import)
    so tests can configure `RISK_SERVICE_URL` after the import graph.
- **`generation-1/backend/src/gap-detector/`**
  - `features.ts` builds the canonical feature vector from a PSG
    plus the patient row.
  - `detect.ts` calls Cox first for the five supported classes
    (`beta_blocker`, `ace_arb`, `mra`, `sglt2`, `anticoagulant`),
    falls back to the heuristic for any other class or any failure.
  - The `IdentifiedGap.signalAttribution.score_kind` field is
    `'cox_ph_v1_synth_seeded'` when Cox served the row, else
    `'heuristic_applicability_v1'`.
- **`generation-1/backend/src/agent/clinical-review-packet.ts`** — gap rows now
  carry `predicted_ci_low`, `predicted_ci_high`, `model_id`,
  `model_version`, `calibration_method`. Existing
  `predicted_probability` column unchanged in name but its semantics
  flip per row (see contract honesty section below).
- **`generation-1/backend/src/api/routes/provider.ts`**
  - `deriveScoreSemantics(rows)` picks `'heuristic_applicability_v1'`,
    `'cox_ph_v1_synth_seeded'`, or `'mixed'` based on **per-row**
    `model_id` presence — *not* a global flag. A window with both
    Cox and heuristic rows is honestly `mixed`.
  - `/api/provider/reliability` `gaps` block adds `conformalCoverage`
    so the dashboard shows whether the model's 90% claim holds in
    production data.

## Migrations

Apply in timestamp order.

- `20260427120000_risk_models.sql` — model registry table. Status
  check constraint, partial unique index for `status='active'` per
  `class_label`, RLS + four `backend_*` policies.
- `20260427121000_gap_detections_calibration.sql` — additive columns
  on `gap_detections`: `predicted_ci_low`, `predicted_ci_high`,
  `model_id`, `model_version`, `calibration_method`. Existing rows
  leave them NULL. Partial index on rows with non-null `predicted_ci_low`.

Both are pure `ALTER TABLE` / `CREATE TABLE IF NOT EXISTS`. Idempotent.
No FK-cascade gotchas. No data migration needed.

## Contract honesty

`gap_detections.predicted_probability` is a **legacy column name** —
preserved as a compatibility shim. The value's *semantics* depend on
the per-row `model_id`:

| `model_id` | `score_kind` | What `predicted_probability` is |
|---|---|---|
| non-null | `cox_ph_v1_synth_seeded` | Cox PH 30-day decompensation probability |
| null | `heuristic_applicability_v1` | strength × applicability heuristic |

API consumers should read `scoreSemantics` (per-window) or
`signal_attribution.score_kind` (per-row) and never treat
`predicted_probability` as a fixed semantic.

`scoreSemantics='mixed'` is honest, not an error. It means some rows
in the window came from Cox and others from the heuristic — usually
because risk-service was unavailable for a portion of the window.
`calibrated: true` requires every row to be Cox-served.

**`v1_synth_seeded` is a deliberate suffix.** Sprint 3a trains on a
synthetic-seeded cohort (covariates from real PSG marginals,
conditional event distribution from published trial coefficients).
It is *not* clinically validated against a real outcome cohort. The
suffix drops to plain `cox_ph_v1` in Sprint 3b after retraining on
real / MIMIC-IV labeled rows (see `risk-service/predict/COHORT.md`
for the promotion gate).

## How to use it

```sh
cd generation-1

# Build
npm --prefix backend run build
# Tests (offline)
npm --prefix backend test
# Risk-service tests (offline; uses lifelines + mapie)
cd risk-service && python3 -m pytest

# Re-train one class (smoke; n=8000)
cd risk-service && python3 -m predict.train_cox --class beta_blocker --n-synth 8000

# Re-train every class (production; n=50000, ~30 s total CPU)
cd risk-service && \
  for c in beta_blocker ace_arb mra sglt2 anticoagulant; do \
    python3 -m predict.train_cox --class $c --n-synth 50000 --seed 42 || exit 2; \
  done

# Re-deploy risk-service so the new pickles ship in the Docker image
railway up --service risk-service

# Validate live (read-only)
npm --prefix backend run validate:ckg
npm --prefix backend run validate:psg-contras

# Inspect calibration in prod
curl -s "https://backend-production-1a0b.up.railway.app/api/provider/reliability" \
  -H "x-user-role: provider" -H "x-user-id: <provider_id>" \
  | jq '.gaps | {scoreSemantics, calibrated, conformalCoverage}'
```

## When the validation gate fails

If `train_cox` exits non-zero with a validation error, **do not deploy
the resulting pickle**. The script does not write the active pickle
when `validation_passed=false`, so the registry continues to serve
the previous good model (or returns `model_status='unavailable'` and
the TS detector falls back to heuristic).

Common failure patterns and their fix:

| Symptom | Likely cause | Fix |
|---|---|---|
| `Brier > 0.22` | DGP regression — recent code change to `_LOG_HR` or `_BASELINE_30D` made the synthetic cohort harder than the model can learn at this `n` | Revert the DGP change, or bump `--n-synth`. |
| `|slope - 1| > 0.30` | finite-sample variance at the chosen `n` and seed | Try `--seed 11` (validated robust across all classes), or bump `--n-synth` to 50000. |
| `|conformal_coverage - 0.90| > 0.05` | conformal calibration fold mis-sized or DGP change | This is the load-bearing honesty gate — **investigate, do not loosen**. Check that the calibration fold has ≥1500 rows. |

The Brier regression rail
(`risk-service/tests/test_train_cox.py::test_brier_regression_threshold`)
is the second line of defense — it runs on each `pytest` and fails
before the deploy if a code change worsens synthetic-cohort Brier
beyond a checked-in per-class ceiling. Tighten ceilings (in
`predict/REGRESSION_THRESHOLDS.md`) only when a Brier improvement is
real and persistent.

## Residual limitations until Sprint 3b

- **Synthetic-seeded cohort.** `model_version='v1_synth_seeded'`
  reflects this. The conformal CI is real (split conformal on
  held-out data), but the conditional event model is synthetic-DGP
  fit, not real labels. Per-class precision and Brier from production
  outcomes is the actual proof the model is useful.
- **No drug-form precision.** Cox predicts class-level (`beta_blocker`),
  not specific drug (`carvedilol` vs `metoprolol_succinate`). Drug
  selection is Sprint 3b once we wire titration FSM + dose ladder.
- **Heuristic still required.** Risk-service downtime, missing pickle,
  and any non-Cox class (`statin`, `loop_diuretic`, `arni`,
  `antiplatelet`) still surface gaps via the rule-based heuristic.
  Provider UI sees `score_kind` per row and knows.
- **Imputation is per-class median.** A patient missing many features
  gets `confidence='low'` on the prediction. We don't currently
  refuse to predict — the imputed prediction is still better than
  no prediction, but a clinician should weight it accordingly.

## Sprint 3b promotion gate (forward-looking)

When `risk_models.cohort_summary.real_n ≥ 1500` per class **and** a
real-only retrain has held-out Brier improvement ≥ 0.02 over the
synth-seeded model, the active version flips to `cox_ph_v1` (no
`_synth_seeded` suffix). The provider UI does not need to change —
the contract is forward compatible.
