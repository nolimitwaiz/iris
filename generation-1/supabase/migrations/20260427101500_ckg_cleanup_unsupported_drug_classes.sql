-- Remove unsupported drug_class rows that were admitted before the
-- bootstrap allowlist guard existed. The supported set is the v1 CKG
-- pharmacotherapy vocabulary; everything else is extraction noise
-- (lifestyle phrases, NYHA labels, weight-gain thresholds, etc.).
--
-- ─── Operator notes ────────────────────────────────────────────────────
-- 1. Preview before applying:
--      psql -f backend/scripts/migrations/preview-ckg-cleanup.sql
--    or run `npm --prefix backend run validate:ckg` to print a summary
--    of what is currently considered supported vs. unsupported.
--
-- 2. FK cascade — `ckg_edges.src_id` and `ckg_edges.dst_id` both
--    REFERENCE `ckg_nodes(id) ON DELETE CASCADE`, so deleting an
--    unsupported `drug_class` node automatically drops every edge it
--    participates in (recommends_class, includes_drug,
--    contraindicated_by, requires_monitoring). That is intentional —
--    a stale drug_class label has no valid edges to preserve.
--
-- 3. Idempotent — running this migration a second time is a no-op
--    once the unsupported rows are gone.
--
-- 4. Allowlist drift — this set must stay in sync with
--    `SUPPORTED_DRUG_CLASSES` in backend/src/ckg/canonicalize.ts.
--    The validation scripts in backend/scripts/ import the TS
--    allowlist directly so they cannot drift; this migration is a
--    point-in-time snapshot. If you add a class to the TS allowlist,
--    write a follow-up migration rather than editing this file.
--
-- 5. Rollback — there is no automated rollback. The deleted rows are
--    by definition extraction noise; if you need them back, re-run
--    `npm --prefix backend run seed:ckg` (the bootstrap is idempotent).

DELETE FROM public.ckg_nodes
WHERE kind = 'drug_class'
  AND label NOT IN (
    'beta_blocker',
    'ace_arb',
    'arni',
    'mra',
    'sglt2',
    'loop_diuretic',
    'statin',
    'anticoagulant',
    'antiplatelet'
  );
