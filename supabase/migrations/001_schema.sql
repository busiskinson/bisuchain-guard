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
