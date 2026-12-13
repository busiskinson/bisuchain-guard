-- ONE-TIME SETUP for a new, empty Supabase project. Generated from migrations/ and seed.sql.
-- The seed at the end is SAMPLE data for development.
begin;

-- ===== supabase/migrations/001_schema.sql =====
-- BISU Chain-Guard : 001 tables, types, indexes
-- Run first. All times are stored in UTC with millisecond precision so that the
-- value read back is exactly the value that was hashed.

create type public.app_role as enum ('security_guard', 'admin', 'verifier');
create type public.record_status as enum ('finalized', 'superseded');
create type public.registration_status as enum ('pending', 'submitted', 'confirmed', 'failed');
create type public.verification_result as enum
  ('VERIFIED', 'INTEGRITY_MISMATCH', 'NOT_REGISTERED', 'VERIFICATION_ERROR');

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete restrict,
  full_name   text not null,
  email       text not null unique,
  role        public.app_role not null default 'security_guard',
  -- New accounts can do nothing until an administrator activates them.
  is_active   boolean not null default false,
  created_at  timestamptz(3) not null default now()
);

create table public.students (
  id              uuid primary key default gen_random_uuid(),
  student_number  text not null unique check (student_number ~ '^[A-Za-z0-9-]{3,30}$'),
  full_name       text not null check (char_length(full_name) between 2 and 120),
  course          text check (char_length(course) <= 120),
  year_level      smallint check (year_level between 1 and 6),
  section         text check (char_length(section) <= 30),
  created_at      timestamptz(3) not null default now()
);
create index students_name_idx on public.students (lower(full_name));

create table public.item_categories (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique check (char_length(name) between 2 and 80),
  description  text,
  is_active    boolean not null default true,
  created_at   timestamptz(3) not null default now()
);

create table public.prohibited_items (
  id           uuid primary key default gen_random_uuid(),
  category_id  uuid not null references public.item_categories (id) on delete restrict,
  item_name    text not null check (char_length(item_name) between 2 and 120),
  description  text,
  created_at   timestamptz(3) not null default now()
);
create unique index prohibited_items_unique_idx
  on public.prohibited_items (category_id, lower(item_name));

create table public.confiscation_records (
  id                  uuid primary key default gen_random_uuid(),
  incident_reference  text not null unique check (incident_reference ~ '^BCG-[0-9]{4}-[0-9A-F]{12}$'),
  student_id          uuid not null references public.students (id) on delete restrict,
  item_id             uuid not null references public.prohibited_items (id) on delete restrict,
  -- Snapshots: what was true when the record was finalized. Later edits to the
  -- student or item tables must not change the hash of an old record.
  student_number_snapshot  text not null,
  student_name_snapshot    text not null,
  category_snapshot        text not null,
  item_name_snapshot       text not null,
  item_description    text not null check (char_length(item_description) between 3 and 2000),
  reason              text not null check (char_length(reason) between 3 and 2000),
  recorded_by         uuid not null references public.profiles (id) on delete restrict,
  incident_datetime   timestamptz(3) not null,
  created_at          timestamptz(3) not null default now(),
  status              public.record_status not null default 'finalized',
  photo_path          text,
  photo_sha256        text check (photo_sha256 ~ '^[0-9a-f]{64}$'),
  -- Private random value mixed into the hash so that nobody can guess a
  -- record's contents from the hash published on the blockchain.
  hash_salt           text not null check (hash_salt ~ '^[0-9a-f]{64}$'),
  -- A correction is a NEW record that points at the one it replaces.
  supersedes_id       uuid unique references public.confiscation_records (id) on delete restrict,
  correction_reason   text,
  check ((photo_path is null) = (photo_sha256 is null)),
  check ((supersedes_id is null) = (correction_reason is null))
);
create index records_student_idx  on public.confiscation_records (student_id);
create index records_item_idx     on public.confiscation_records (item_id);
create index records_guard_idx    on public.confiscation_records (recorded_by);
create index records_datetime_idx on public.confiscation_records (incident_datetime desc);
create index records_category_idx on public.confiscation_records (category_snapshot);

create table public.blockchain_records (
  id                   uuid primary key default gen_random_uuid(),
  incident_id          uuid not null unique references public.confiscation_records (id) on delete restrict,
  record_hash          text check (record_hash ~ '^[0-9a-f]{64}$'),
  transaction_hash     text unique check (transaction_hash ~ '^0x[0-9a-fA-F]{64}$'),
  block_number         bigint,
  network_name         text,
  chain_id             bigint,
  contract_address     text check (contract_address ~ '^0x[0-9a-fA-F]{40}$'),
  registration_status  public.registration_status not null default 'pending',
  error_message        text,
  registered_at        timestamptz(3),
  created_at           timestamptz(3) not null default now()
);
create index blockchain_status_idx on public.blockchain_records (registration_status);

create table public.verification_logs (
  id                  bigint generated always as identity primary key,
  incident_id         uuid references public.confiscation_records (id) on delete restrict,
  incident_reference  text not null,
  result              public.verification_result not null,
  computed_hash       text,
  chain_hash          text,
  performed_by        uuid not null references public.profiles (id) on delete restrict,
  created_at          timestamptz(3) not null default now()
);
create index verification_incident_idx on public.verification_logs (incident_id);
create index verification_created_idx  on public.verification_logs (created_at desc);

create table public.audit_logs (
  id           bigint generated always as identity primary key,
  user_id      uuid references public.profiles (id) on delete restrict,
  action       text not null,
  incident_id  uuid references public.confiscation_records (id) on delete restrict,
  details      jsonb not null default '{}'::jsonb,
  created_at   timestamptz(3) not null default now()
);
create index audit_created_idx  on public.audit_logs (created_at desc);
create index audit_user_idx     on public.audit_logs (user_id);
create index audit_incident_idx on public.audit_logs (incident_id);

-- School policy that may differ; change in the Settings page, not in code.
create table public.app_settings (
  key    text primary key,
  value  jsonb not null
);
insert into public.app_settings (key, value) values
  ('school_name',         '"Bohol Island State University"'),
  ('timezone',            '"Asia/Manila"'),
  ('guards_can_view_all', 'false'),
  ('photos_enabled',      'true');

-- ===== supabase/migrations/002_functions_triggers.sql =====
-- BISU Chain-Guard : 002 helper functions, incident creation, immutability rules

-- Role of the signed-in user, or NULL if the account is missing or inactive.
create function public.current_app_role()
returns public.app_role
language sql stable security definer set search_path = ''
as $$
  select role from public.profiles where id = auth.uid() and is_active;
$$;

create function public.guards_can_view_all()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select value = 'true'::jsonb from public.app_settings where key = 'guards_can_view_all'),
    false);
$$;

-- Every new auth user gets an INACTIVE profile. Role and activation are set
-- only by the backend (secret key) or by you in the SQL editor.
create function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'full_name', new.email));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Creates an incident (or a correction of one) in a single transaction.
-- Called only by the backend, which has already authenticated the user.
create function public.create_incident(
  p_actor             uuid,
  p_student_number    text,
  p_student_name      text,
  p_category_id       uuid,
  p_item_name         text,
  p_item_description  text,
  p_reason            text,
  p_incident_datetime timestamptz default null,
  p_photo_path        text default null,
  p_photo_sha256      text default null,
  p_supersedes_id     uuid default null,
  p_correction_reason text default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_role     public.app_role;
  v_student  public.students%rowtype;
  v_category text;
  v_item     public.prohibited_items%rowtype;
  v_when     timestamptz(3) := coalesce(p_incident_datetime, now());
  v_id       uuid;
  v_ref      text;
begin
  select role into v_role from public.profiles where id = p_actor and is_active;
  if v_role is null or v_role = 'verifier' then
    raise exception 'NOT_ALLOWED';
  end if;

  if v_when > now() + interval '5 minutes' then
    raise exception 'INCIDENT_DATE_IN_FUTURE';
  end if;

  if p_supersedes_id is not null then
    if v_role <> 'admin' then
      raise exception 'NOT_ALLOWED';
    end if;
    if coalesce(btrim(p_correction_reason), '') = '' then
      raise exception 'CORRECTION_REASON_REQUIRED';
    end if;
    update public.confiscation_records set status = 'superseded'
     where id = p_supersedes_id and status = 'finalized';
    if not found then
      raise exception 'ORIGINAL_NOT_CORRECTABLE';
    end if;
  end if;

  select name into v_category from public.item_categories
   where id = p_category_id and is_active;
  if v_category is null then
    raise exception 'UNKNOWN_CATEGORY';
  end if;

  -- Guards may register a student who is not on file yet, but can never
  -- change an existing student record.
  insert into public.students (student_number, full_name)
  values (btrim(p_student_number), btrim(p_student_name))
  on conflict (student_number) do nothing;
  select * into v_student from public.students
   where student_number = btrim(p_student_number);
  if lower(v_student.full_name) <> lower(btrim(p_student_name)) then
    raise exception 'STUDENT_NAME_MISMATCH';
  end if;

  insert into public.prohibited_items (category_id, item_name)
  values (p_category_id, btrim(p_item_name))
  on conflict (category_id, lower(item_name)) do nothing;
  select * into v_item from public.prohibited_items
   where category_id = p_category_id and lower(item_name) = lower(btrim(p_item_name));

  v_ref := 'BCG-' || to_char(now() at time zone 'Asia/Manila', 'YYYY') || '-'
           || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));

  insert into public.confiscation_records (
    incident_reference, student_id, item_id,
    student_number_snapshot, student_name_snapshot, category_snapshot, item_name_snapshot,
    item_description, reason, recorded_by, incident_datetime,
    photo_path, photo_sha256, hash_salt, supersedes_id, correction_reason)
  values (
    v_ref, v_student.id, v_item.id,
    v_student.student_number, v_student.full_name, v_category, v_item.item_name,
    btrim(p_item_description), btrim(p_reason), p_actor, v_when,
    p_photo_path, p_photo_sha256,
    replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
    p_supersedes_id,
    case when p_supersedes_id is null then null else btrim(p_correction_reason) end)
  returning id into v_id;

  insert into public.blockchain_records (incident_id) values (v_id);

  insert into public.audit_logs (user_id, action, incident_id, details)
  values (
    p_actor,
    case when p_supersedes_id is null then 'INCIDENT_CREATED' else 'INCIDENT_CORRECTED' end,
    v_id,
    case when p_supersedes_id is null
         then jsonb_build_object('incident_reference', v_ref)
         else jsonb_build_object('incident_reference', v_ref,
                                 'supersedes_id', p_supersedes_id,
                                 'correction_reason', btrim(p_correction_reason))
    end);

  return v_id;
end;
$$;

-- Finalized records: no deletes, and only finalized -> superseded may change.
create function public.protect_confiscation_record()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and old.status = 'finalized' and new.status = 'superseded'
     and (to_jsonb(new) - 'status') = (to_jsonb(old) - 'status') then
    return new;
  end if;
  raise exception 'FINALIZED_RECORD_IS_IMMUTABLE';
end;
$$;

create trigger protect_record
  before update or delete on public.confiscation_records
  for each row execute function public.protect_confiscation_record();

-- Blockchain rows: never deleted, hash never replaced, frozen once confirmed.
create function public.protect_blockchain_record()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE'
     or old.registration_status = 'confirmed'
     or new.incident_id <> old.incident_id
     or (old.record_hash is not null and new.record_hash is distinct from old.record_hash) then
    raise exception 'BLOCKCHAIN_RECORD_IS_PROTECTED';
  end if;
  return new;
end;
$$;

create trigger protect_chain_record
  before update or delete on public.blockchain_records
  for each row execute function public.protect_blockchain_record();

create function public.forbid_change()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception 'APPEND_ONLY_TABLE';
end;
$$;

create trigger audit_append_only
  before update or delete on public.audit_logs
  for each row execute function public.forbid_change();
create trigger verification_append_only
  before update or delete on public.verification_logs
  for each row execute function public.forbid_change();

create trigger no_truncate before truncate on public.audit_logs
  for each statement execute function public.forbid_change();
create trigger no_truncate before truncate on public.verification_logs
  for each statement execute function public.forbid_change();
create trigger no_truncate before truncate on public.confiscation_records
  for each statement execute function public.forbid_change();
create trigger no_truncate before truncate on public.blockchain_records
  for each statement execute function public.forbid_change();

-- ===== supabase/migrations/003_security_storage.sql =====
-- BISU Chain-Guard : 003 grants, Row Level Security, photo storage
--
-- Model: signed-in users may only READ, and only what their role allows.
-- Every write goes through the backend, which uses the secret key.

alter table public.profiles             enable row level security;
alter table public.students             enable row level security;
alter table public.item_categories      enable row level security;
alter table public.prohibited_items     enable row level security;
alter table public.confiscation_records enable row level security;
alter table public.blockchain_records   enable row level security;
alter table public.verification_logs    enable row level security;
alter table public.audit_logs           enable row level security;
alter table public.app_settings         enable row level security;

revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

grant select on
  public.profiles, public.students, public.item_categories, public.prohibited_items,
  public.blockchain_records, public.verification_logs, public.audit_logs, public.app_settings
  to authenticated;

-- hash_salt is deliberately left out: only the backend can read it.
grant select (
  id, incident_reference, student_id, item_id,
  student_number_snapshot, student_name_snapshot, category_snapshot, item_name_snapshot,
  item_description, reason, recorded_by, incident_datetime, created_at, status,
  photo_path, photo_sha256, supersedes_id, correction_reason
) on public.confiscation_records to authenticated;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.current_app_role()    to authenticated, service_role;
grant execute on function public.guards_can_view_all() to authenticated, service_role;
grant execute on function public.create_incident(
  uuid, text, text, uuid, text, text, text, timestamptz, text, text, uuid, text) to service_role;

create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.current_app_role() = 'admin');

create policy students_read on public.students for select to authenticated
  using (public.current_app_role() in ('admin', 'security_guard'));

create policy categories_read on public.item_categories for select to authenticated
  using (public.current_app_role() is not null);
create policy items_read on public.prohibited_items for select to authenticated
  using (public.current_app_role() is not null);
create policy settings_read on public.app_settings for select to authenticated
  using (public.current_app_role() is not null);

-- Verifiers get no direct access: the API returns them a limited view.
create policy records_read on public.confiscation_records for select to authenticated
  using (
    public.current_app_role() = 'admin'
    or (public.current_app_role() = 'security_guard'
        and (recorded_by = auth.uid() or public.guards_can_view_all()))
  );

create policy chain_read on public.blockchain_records for select to authenticated
  using (
    public.current_app_role() in ('admin', 'verifier')
    or exists (select 1 from public.confiscation_records r where r.id = incident_id)
  );

create policy verification_read on public.verification_logs for select to authenticated
  using (
    public.current_app_role() = 'admin'
    or (public.current_app_role() is not null and performed_by = auth.uid())
  );

create policy audit_read on public.audit_logs for select to authenticated
  using (public.current_app_role() = 'admin');

-- Private bucket. No storage policies are created, so only the backend can read
-- or write photos; users receive short-lived signed links from the API.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('incident-photos', 'incident-photos', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- ===== supabase/migrations/004_api_role.sql =====
-- BISU Chain-Guard : 004 database login for the API, and two read helpers
-- Run after 001-003.

-- The API signs in as this role and, per request, switches to "authenticated"
-- (reads, under Row Level Security) or "service_role" (writes). It does not own
-- the tables, so it cannot disable triggers or change the schema.
--
-- After running this file, give it a password YOU choose (do not save it here):
--   alter role chain_guard_api with login password '...';
create role chain_guard_api nologin noinherit;
grant authenticated, service_role to chain_guard_api;

-- Staff names shown on records, without exposing other people's profiles.
create function public.staff_name(p_id uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select full_name from public.profiles
   where id = p_id and public.current_app_role() is not null;
$$;

-- Who recorded the first version of a (possibly corrected) incident.
create function public.original_recorder(p_id uuid)
returns uuid
language sql stable security definer set search_path = ''
as $$
  with recursive chain as (
    select recorded_by, supersedes_id from public.confiscation_records where id = p_id
    union all
    select r.recorded_by, r.supersedes_id
      from public.confiscation_records r join chain c on r.id = c.supersedes_id
  )
  select recorded_by from chain where supersedes_id is null;
$$;

revoke execute on function public.staff_name(uuid), public.original_recorder(uuid)
  from public, anon;
grant execute on function public.staff_name(uuid), public.original_recorder(uuid)
  to authenticated, service_role;

-- A guard must also see the corrected version of an incident they recorded.
drop policy records_read on public.confiscation_records;
create policy records_read on public.confiscation_records for select to authenticated
  using (
    public.current_app_role() = 'admin'
    or (public.current_app_role() = 'security_guard'
        and (recorded_by = auth.uid()
             or public.guards_can_view_all()
             or (supersedes_id is not null and public.original_recorder(id) = auth.uid())))
  );

-- ===== supabase/seed.sql =====
-- SAMPLE DATA FOR DEVELOPMENT ONLY. These are NOT real BISU records or policy.
-- Do not run the students section on a production database.

insert into public.item_categories (name, description) values
  ('Bladed or Pointed Objects', 'SAMPLE category - replace with school policy'),
  ('Tobacco and Vaping Products', 'SAMPLE category - replace with school policy'),
  ('Alcoholic Beverages', 'SAMPLE category - replace with school policy'),
  ('Gambling Materials', 'SAMPLE category - replace with school policy'),
  ('Other', 'SAMPLE category - replace with school policy')
on conflict (name) do nothing;

insert into public.students (student_number, full_name, course, year_level, section) values
  ('SAMPLE-0001', 'Sample Student One', 'BS Computer Science (sample)', 1, 'A'),
  ('SAMPLE-0002', 'Sample Student Two', 'BS Education (sample)', 2, 'B'),
  ('SAMPLE-0003', 'Sample Student Three', 'BS Hospitality Management (sample)', 3, 'C')
on conflict (student_number) do nothing;
commit;
