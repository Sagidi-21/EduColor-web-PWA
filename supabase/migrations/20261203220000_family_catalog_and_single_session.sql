-- D-041 / PLAN_ACCESO_FAMILIA F3: catálogo autorizado + sesión única family.

-- —— Mis autorizaciones (cuenta family) ——
create or replace function public.family_list_my_authorized_activities()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_school uuid;
  v_grade text;
  v_ids jsonb;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  select m.school_id, m.grade_id
    into v_school, v_grade
  from public.school_memberships m
  where m.user_id = v_uid
    and m.role = 'family'
    and coalesce(m.is_active, true) = true
  order by m.created_at asc
  limit 1;

  if v_school is null or v_grade is null then
    return jsonb_build_object('ok', false, 'message', 'No hay cuenta familia activa.', 'activity_ids', '[]'::jsonb, 'grade_id', null);
  end if;

  select coalesce(jsonb_agg(to_jsonb(a.activity_id) order by a.activity_id), '[]'::jsonb)
    into v_ids
  from public.family_activity_authorizations a
  where a.school_id = v_school
    and a.user_id = v_uid;

  return jsonb_build_object(
    'ok', true,
    'school_id', v_school,
    'grade_id', v_grade,
    'activity_ids', v_ids
  );
end;
$$;

revoke all on function public.family_list_my_authorized_activities() from public;
grant execute on function public.family_list_my_authorized_activities() to authenticated;

-- —— Sesión única family ——
create table if not exists public.family_active_sessions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  school_id uuid not null references public.schools (id) on delete cascade,
  session_fingerprint text not null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  constraint family_active_sessions_fp_ck
    check (char_length(trim(session_fingerprint)) between 8 and 128)
);

create index if not exists family_active_sessions_school_idx
  on public.family_active_sessions (school_id);

comment on table public.family_active_sessions is
  'Una sola sesión activa por cuenta family (D-041 F3).';

alter table public.family_active_sessions enable row level security;
revoke all on table public.family_active_sessions from public;
revoke all on table public.family_active_sessions from anon, authenticated;

create or replace function public.family_claim_session(
  p_fingerprint text,
  p_force boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_school uuid;
  v_fp text := trim(coalesce(p_fingerprint, ''));
  v_existing text;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if char_length(v_fp) < 8 or char_length(v_fp) > 128 then
    return jsonb_build_object('ok', false, 'message', 'Huella de sesión no válida.');
  end if;

  select m.school_id into v_school
  from public.school_memberships m
  where m.user_id = v_uid
    and m.role = 'family'
    and coalesce(m.is_active, true) = true
  order by m.created_at asc
  limit 1;

  if v_school is null then
    return jsonb_build_object('ok', false, 'message', 'Solo cuentas familia usan sesión única.');
  end if;

  select s.session_fingerprint into v_existing
  from public.family_active_sessions s
  where s.user_id = v_uid;

  if v_existing is not null and v_existing <> v_fp and not coalesce(p_force, false) then
    return jsonb_build_object(
      'ok', false,
      'conflict', true,
      'message', 'Ya hay una sesión activa en otro dispositivo.'
    );
  end if;

  insert into public.family_active_sessions (user_id, school_id, session_fingerprint, created_at, last_seen_at)
  values (v_uid, v_school, v_fp, now(), now())
  on conflict (user_id) do update
    set school_id = excluded.school_id,
        session_fingerprint = excluded.session_fingerprint,
        last_seen_at = now(),
        created_at = case
          when public.family_active_sessions.session_fingerprint = excluded.session_fingerprint
            then public.family_active_sessions.created_at
          else now()
        end;

  return jsonb_build_object(
    'ok', true,
    'superseded', coalesce(v_existing is not null and v_existing <> v_fp, false)
  );
end;
$$;

revoke all on function public.family_claim_session(text, boolean) from public;
grant execute on function public.family_claim_session(text, boolean) to authenticated;

create or replace function public.family_heartbeat_session(p_fingerprint text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_fp text := trim(coalesce(p_fingerprint, ''));
  v_current text;
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;

  select s.session_fingerprint into v_current
  from public.family_active_sessions s
  where s.user_id = v_uid;

  if v_current is null then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;
  if v_current <> v_fp then
    return jsonb_build_object('ok', false, 'reason', 'replaced');
  end if;

  update public.family_active_sessions
    set last_seen_at = now()
  where user_id = v_uid;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.family_heartbeat_session(text) from public;
grant execute on function public.family_heartbeat_session(text) to authenticated;

create or replace function public.family_release_session(p_fingerprint text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_fp text := trim(coalesce(p_fingerprint, ''));
begin
  if v_uid is null then
    return jsonb_build_object('ok', true);
  end if;

  delete from public.family_active_sessions
  where user_id = v_uid
    and session_fingerprint = v_fp;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.family_release_session(text) from public;
grant execute on function public.family_release_session(text) to authenticated;

notify pgrst, 'reload schema';
