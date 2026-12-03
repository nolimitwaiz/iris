-- Agentic runtime substrate.
--
-- agent_runs / agent_run_events make the backend observable as a staged
-- agent instead of a black-box chat response. agent_tasks is the durable
-- work ledger used by offline mode, follow-ups, and the future agentic UI.

CREATE TABLE IF NOT EXISTS public.agent_runs (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id      UUID        REFERENCES public.patients(id) ON DELETE CASCADE,
  role            TEXT        NOT NULL CHECK (role IN ('patient','provider')),
  route           TEXT        NOT NULL,
  status          TEXT        NOT NULL CHECK (status IN ('running','completed','failed','held')),
  started_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at    TIMESTAMPTZ,
  input_preview   TEXT,
  output_preview  TEXT,
  summary         JSONB       NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_agent_runs_patient_recent
  ON public.agent_runs(patient_id, started_at DESC);

CREATE TABLE IF NOT EXISTS public.agent_run_events (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id      UUID        NOT NULL REFERENCES public.agent_runs(id) ON DELETE CASCADE,
  seq         INTEGER     NOT NULL,
  event_type  TEXT        NOT NULL,
  payload     JSONB       NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (run_id, seq)
);

CREATE INDEX IF NOT EXISTS idx_agent_run_events_run_seq
  ON public.agent_run_events(run_id, seq);

CREATE TABLE IF NOT EXISTS public.agent_tasks (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id      UUID        NOT NULL REFERENCES public.patients(id) ON DELETE CASCADE,
  source_run_id   UUID        REFERENCES public.agent_runs(id) ON DELETE SET NULL,
  task_type       TEXT        NOT NULL,
  title           TEXT        NOT NULL,
  description     TEXT        NOT NULL,
  status          TEXT        NOT NULL DEFAULT 'open'
                  CHECK (status IN ('open','in_progress','completed','cancelled')),
  priority        TEXT        NOT NULL DEFAULT 'normal'
                  CHECK (priority IN ('low','normal','high','urgent')),
  due_at          TIMESTAMPTZ,
  completed_at    TIMESTAMPTZ,
  metadata        JSONB       NOT NULL DEFAULT '{}',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agent_tasks_patient_status_due
  ON public.agent_tasks(patient_id, status, due_at ASC NULLS LAST, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_agent_tasks_source_run
  ON public.agent_tasks(source_run_id);

ALTER TABLE public.agent_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_run_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_tasks ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  table_name TEXT;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['agent_runs', 'agent_run_events', 'agent_tasks']
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid=('public.' || table_name)::regclass AND polname='backend_insert') THEN
      EXECUTE format('CREATE POLICY "backend_insert" ON public.%I FOR INSERT WITH CHECK (true)', table_name);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid=('public.' || table_name)::regclass AND polname='backend_select') THEN
      EXECUTE format('CREATE POLICY "backend_select" ON public.%I FOR SELECT USING (true)', table_name);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid=('public.' || table_name)::regclass AND polname='backend_update') THEN
      EXECUTE format('CREATE POLICY "backend_update" ON public.%I FOR UPDATE USING (true) WITH CHECK (true)', table_name);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid=('public.' || table_name)::regclass AND polname='backend_delete') THEN
      EXECUTE format('CREATE POLICY "backend_delete" ON public.%I FOR DELETE USING (true)', table_name);
    END IF;
  END LOOP;
END $$;
