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
