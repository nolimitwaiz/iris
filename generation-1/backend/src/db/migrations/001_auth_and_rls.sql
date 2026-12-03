-- Auth identity + Row-Level Security
--
-- Run this in the Supabase SQL editor. It is written to be re-runnable.
--
-- Why this exists: until now "a patient sees only their own record" was something each API
-- route promised, and one route reading a client header meant the promise was never kept.
-- After this, the rule is enforced by Postgres, so a bug in a route cannot leak another
-- patient's data.
--
-- ORDER MATTERS. Read the WARNING before step 4.

-- ── 1. Clinicians need to be a thing ────────────────────────────────────────────────────
-- There is no providers table today; provider ids are free-floating strings held in
-- localStorage. Auth forces the question of what a clinician account actually is.

create table if not exists providers (
  id            uuid primary key default gen_random_uuid(),
  auth_user_id  uuid unique references auth.users(id) on delete cascade,
  name          text,
  email         text unique,
  created_at    timestamptz not null default now()
);

-- Which patients a given clinician is responsible for. Today every clinician can see all
-- 174 rows; this is what makes "my panel" mean something.
create table if not exists provider_patients (
  provider_id  uuid not null references providers(id) on delete cascade,
  patient_id   uuid not null references patients(id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (provider_id, patient_id)
);

-- ── 2. Tie patients to auth accounts ────────────────────────────────────────────────────
alter table patients add column if not exists auth_user_id uuid unique references auth.users(id) on delete set null;

-- Marks eval/smoke-test rows so they can be excluded from clinical surfaces and skipped
-- during backfill. Currently they are indistinguishable from real patients everywhere.
alter table patients add column if not exists is_synthetic boolean not null default false;

update patients
   set is_synthetic = true
 where is_synthetic = false
   and (name ilike 'eval %' or name ilike 'smoketest%' or name ilike 'stream test%' or name is null);

create index if not exists patients_auth_user_id_idx on patients (auth_user_id);
create index if not exists provider_patients_patient_idx on provider_patients (patient_id);

-- ── 3. Helper: is the caller a clinician? ───────────────────────────────────────────────
-- security definer so the policy can read `providers` without recursing through its own
-- RLS. Locked to an empty search_path so it cannot be tricked into resolving a different
-- table.
create or replace function public.is_provider()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from providers p where p.auth_user_id = auth.uid());
$$;

-- ── 4. Policies ─────────────────────────────────────────────────────────────────────────
--
--   ⚠ WARNING — do not run step 4 until every real patient row has auth_user_id set.
--     Enabling RLS makes rows with a null auth_user_id invisible to their owner. Backfill
--     first (step 2 leaves the column empty on purpose), confirm with the query at the
--     bottom, then enable.
--
--   The backend uses the anon key. Once RLS is on, that key alone grants nothing — which
--   is also the precondition for exposing it to the browser for Google/email sign-in.
--   Publishing the anon key before this step would let anyone read every table directly.

alter table patients            enable row level security;
alter table providers           enable row level security;
alter table provider_patients   enable row level security;

drop policy if exists patients_self_read on patients;
create policy patients_self_read on patients
  for select using (auth_user_id = auth.uid());

drop policy if exists patients_self_write on patients;
create policy patients_self_write on patients
  for update using (auth_user_id = auth.uid());

-- A clinician reads only patients assigned to them. This is the line that stops "provider"
-- from meaning "everyone".
drop policy if exists patients_provider_read on patients;
create policy patients_provider_read on patients
  for select using (
    public.is_provider()
    and exists (
      select 1
        from provider_patients pp
        join providers pr on pr.id = pp.provider_id
       where pp.patient_id = patients.id
         and pr.auth_user_id = auth.uid()
    )
  );

drop policy if exists providers_self on providers;
create policy providers_self on providers
  for select using (auth_user_id = auth.uid());

drop policy if exists provider_patients_own on provider_patients;
create policy provider_patients_own on provider_patients
  for select using (
    exists (select 1 from providers pr
             where pr.id = provider_patients.provider_id
               and pr.auth_user_id = auth.uid())
  );

-- ── Check before enabling step 4 ────────────────────────────────────────────────────────
-- Real patients still missing an auth account. Must be 0, or those people lose their data.
--
--   select count(*) from patients where auth_user_id is null and is_synthetic = false;
