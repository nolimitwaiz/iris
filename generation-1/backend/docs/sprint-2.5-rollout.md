# Sprint 2.5 — backend rollout note

This is the operator/developer guide for the Sprint 2.5 hardening pass. It does
not redesign anything — the architecture is Sprint 2's. Sprint 2.5 closed
honest-1.0 gaps that Sprint 2 surfaced once gaps started flowing in production.

## What changed

- **Honest gap score semantics.** `gap_detections.predicted_probability` is now
  documented and surfaced as a *heuristic applicability score* (v1: strength ×
  patient-specific applicability), not a calibrated probability. Cox PH lands
  in Sprint 3 and replaces the value (the column name is preserved as a
  compatibility shim).
- **CKG citation fallback.** `getRecommendedClassesFor` and
  `getContraindicationsFor` now resolve a citation from the source guideline
  chunk when the edge has no `citation` and the indication node has none
  either. See `generation-1/backend/src/ckg/repo.ts`.
- **PSG contraindication reachability.** New patient flags
  (`severe_asthma`, `reactive_airway_disease`, `active_bleeding`,
  `pregnancy`, `av_block_second_degree`, `av_block_third_degree`) are
  promoted to PSG `condition` nodes so the gap detector's contraindication
  check can actually fire on them. Severe renal impairment is derived
  from `creatinine_mg_dl > 2.5`.
- **CKG drug-class hygiene.** Bootstrap rejects drug-class labels that are
  not in `SUPPORTED_DRUG_CLASSES` (allowlist in
  `generation-1/backend/src/ckg/canonicalize.ts`) and reports them as
  `unknownDrugClassesSkipped`. A cleanup migration removes pre-allowlist
  noise rows.
- **Bootstrap QA report.** `npm run seed:ckg:report` prints citation
  coverage, recommendations seen, unsupported labels skipped.
- **Live extractor regression harness.** Opt-in tests against real Gemini
  (`npm run test:ckg-live`).
- **Provider API contract honesty.** Gap responses include
  `scoreField`, `scoreDisplayName`, `scoreSemantics`, `calibrated: false`,
  and `scoreNote` so consumers cannot mis-read a heuristic as a
  calibrated probability.

## Files touched (backend only)

- `src/ckg/{canonicalize,repo,extractor,bootstrap,bootstrap-report}.ts`
- `src/psg/builder.ts`
- `src/gap-detector/{detect,types}.ts`
- `src/agent/clinical-review-packet.ts`
- `src/api/routes/provider.ts`
- `tests/ckg.{canonicalize,upsert,bootstrap,bootstrap-report,extractor.live}.test.ts`
- `tests/{gap-detector.detect,psg.builder}.test.ts`
- `scripts/validate-ckg.ts` (new)
- `scripts/validate-psg-contras.ts` (new)
- `scripts/migrations/preview-ckg-cleanup.sql` (new)
- `generation-1/supabase/migrations/20260427093000_patient_contraindication_flags.sql` (new)
- `generation-1/supabase/migrations/20260427101500_ckg_cleanup_unsupported_drug_classes.sql` (new)

## Commands you'll actually run

```sh
cd generation-1/backend

# Build
npx tsc --noEmit
npm run build

# Tests (offline; uses in-memory fakes)
npm test

# Live extractor regression (uses real Gemini; opt-in)
npm run test:ckg-live

# CKG bootstrap (re-extract from clinical_guidelines)
npm run seed:ckg

# CKG bootstrap with QA JSON report (good for Day-N rollout review)
npm run seed:ckg:report

# Live DB validation (read-only, safe in prod)
npm run validate:ckg          # supported vs unsupported drug_class summary + citation coverage
npm run validate:psg-contras  # how many patients have each contraindication flag set
```

## Migration rollout

Both new migrations are additive or noise-cleanup. Order is irrelevant
between them, but apply in timestamp order to keep the migration history
linear.

### `20260427093000_patient_contraindication_flags.sql`

- Adds 6 boolean columns to `public.patients`, all `DEFAULT FALSE`,
  all `IF NOT EXISTS`.
- Idempotent. Safe to apply at any time.
- No backfill needed — `bool((patients as any)[col])` in the PSG
  builder treats NULL as false.
- No FK or RLS changes.

### `20260427101500_ckg_cleanup_unsupported_drug_classes.sql`

- Deletes `ckg_nodes` rows where `kind = 'drug_class'` and `label`
  is not in the v1 allowlist.
- **FK behavior:** `ckg_edges.src_id` and `ckg_edges.dst_id` both
  cascade `ON DELETE`, so every edge that touches a deleted
  drug_class is automatically removed. No orphaned edges.
- Idempotent — re-running is a no-op once the unsupported rows are
  gone.
- **Preview before applying.** Run:

  ```sh
  psql "$SUPABASE_URL_DIRECT" -f backend/scripts/migrations/preview-ckg-cleanup.sql
  ```

  or paste the file into the Supabase SQL editor. It prints:
  1. supported / unsupported / total `drug_class` counts
  2. the actual labels that would be deleted (with chunk count and
     created_at)
  3. how many `ckg_edges` rows would cascade away, broken down by
     edge kind

  No rows are written.

- **Allowlist drift.** The migration's `IN (...)` list is a
  point-in-time snapshot of `SUPPORTED_DRUG_CLASSES` in
  `generation-1/backend/src/ckg/canonicalize.ts`. The validation script
  (`validate:ckg`) imports the TS allowlist directly so it cannot
  drift. If you add a class to the TS allowlist, write a follow-up
  migration — do not edit the historical one.

- **Rollback.** No automated rollback. The deleted rows are by
  definition extraction noise; if you need them back, re-run
  `npm run seed:ckg` (the bootstrap is idempotent).

### Suggested apply order

```sh
# 1. Preview
psql "$SUPABASE_URL_DIRECT" -f backend/scripts/migrations/preview-ckg-cleanup.sql
# 2. Confirm the printed labels are all junk
# 3. Apply both migrations via Supabase migration push or psql
# 4. Re-run the bootstrap so the allowlist guard kicks in
npm run seed:ckg
# 5. Sanity check
npm run validate:ckg
```

## Residual limitations until Sprint 3

- `predicted_probability` on gap rows is a heuristic, not a calibrated
  model. Per-class Brier on the reliability dashboard will look bad
  until Cox PH replaces this.
- Gap detector applies a flat
  `applicability * STRENGTH_PRIORITY[strength]` score — there is no
  patient-specific risk model; that lands in Sprint 3.
- Citation coverage on existing CKG edges depends on what the LLM
  extractor pulled from each chunk. The repo-level fallback to source
  chunk metadata closes most gaps; some edges will still surface
  without a citation if the source chunk itself lacked one.
- Contraindication suppression only fires when the patient's
  contraindication is recorded in `public.patients`. NULL ≠ true ≠
  false; we treat NULL as false, so unrecorded contraindications do
  not block gaps. Use `validate:psg-contras` to monitor data
  completeness.
- The cleanup migration's allowlist is a snapshot — if a future
  bootstrap admits a label that's not in the allowlist before someone
  adds it, the next cleanup run will delete it. The bootstrap allowlist
  guard is the long-term fix; cleanup is a one-shot.

## Where things will move next (Sprint 3)

- Cox PH model in `generation-1/backend/src/risk-service/` produces the calibrated
  per-class probability.
- `gap_detections.predicted_probability` continues to be the storage
  column; the value source flips from `applicability` to the model.
- `scoreSemantics` flips from `heuristic_applicability_v1` to the
  Cox PH model identifier; `calibrated` flips to `true`.
- Provider UI does not need to change — the API contract is forward
  compatible.
