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
