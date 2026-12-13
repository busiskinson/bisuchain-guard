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
