-- Clinical Knowledge Graph — typed nodes + typed edges.
--
-- Authoritative encoding of guideline propositions (e.g. "HFrEF is a Class I
-- indication for a beta-blocker"). Bootstrapped via Gemini structured
-- extraction over the existing clinical_guidelines RAG corpus; nodes/edges
-- carry source_chunk_ids[] for provenance back to the chunk that produced
-- them, plus a human-readable citation string.
--
-- Idempotent upserts: UNIQUE(kind,label) on nodes; UNIQUE(src,dst,kind) on
-- edges. Re-running the bootstrap appends source_chunk_ids without dup.

CREATE TABLE IF NOT EXISTS public.ckg_nodes (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  kind          TEXT        NOT NULL CHECK (kind IN
                  ('indication','drug_class','drug','contraindication',
                   'lab_threshold','monitoring_requirement')),
  label         TEXT        NOT NULL,
  attrs         JSONB       NOT NULL DEFAULT '{}',
  source_chunk_ids UUID[]   NOT NULL DEFAULT '{}',
  citation      TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (kind, label)
);

CREATE INDEX IF NOT EXISTS idx_ckg_nodes_kind ON public.ckg_nodes(kind);

CREATE TABLE IF NOT EXISTS public.ckg_edges (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  src_id        UUID        NOT NULL REFERENCES public.ckg_nodes(id) ON DELETE CASCADE,
  dst_id        UUID        NOT NULL REFERENCES public.ckg_nodes(id) ON DELETE CASCADE,
  kind          TEXT        NOT NULL CHECK (kind IN
                  ('recommends_class','includes_drug','contraindicated_by',
                   'requires_monitoring','dose_threshold')),
  attrs         JSONB       NOT NULL DEFAULT '{}',
  source_chunk_ids UUID[]   NOT NULL DEFAULT '{}',
  citation      TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (src_id, dst_id, kind)
);

CREATE INDEX IF NOT EXISTS idx_ckg_edges_src_kind ON public.ckg_edges(src_id, kind);
CREATE INDEX IF NOT EXISTS idx_ckg_edges_dst_kind ON public.ckg_edges(dst_id, kind);

ALTER TABLE public.ckg_nodes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ckg_edges ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE t TEXT;
BEGIN
  FOR t IN SELECT unnest(ARRAY['ckg_nodes','ckg_edges']) LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = ('public.'||t)::regclass AND polname = 'backend_insert') THEN
      EXECUTE format('CREATE POLICY "backend_insert" ON public.%I FOR INSERT WITH CHECK (true)', t);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = ('public.'||t)::regclass AND polname = 'backend_select') THEN
      EXECUTE format('CREATE POLICY "backend_select" ON public.%I FOR SELECT USING (true)', t);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = ('public.'||t)::regclass AND polname = 'backend_update') THEN
      EXECUTE format('CREATE POLICY "backend_update" ON public.%I FOR UPDATE USING (true) WITH CHECK (true)', t);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = ('public.'||t)::regclass AND polname = 'backend_delete') THEN
      EXECUTE format('CREATE POLICY "backend_delete" ON public.%I FOR DELETE USING (true)', t);
    END IF;
  END LOOP;
END $$;
