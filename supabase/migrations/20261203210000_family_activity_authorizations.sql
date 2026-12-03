-- D-041 / PLAN_ACCESO_FAMILIA F2: autorizaciones ejercicio ↔ cuentas familia.

create table if not exists public.family_activity_authorizations (
  id uuid primary key default gen_random_uuid(),
  school_id uuid not null references public.schools (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  activity_id text not null,
  grade_id text not null,
  assigned_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint family_activity_authorizations_grade_ck
    check (grade_id in ('grade-1', 'grade-2')),
  constraint family_activity_authorizations_activity_ck
    check (char_length(trim(activity_id)) between 1 and 120),
  constraint family_activity_authorizations_uniq
    unique (school_id, user_id, activity_id)
);

create index if not exists family_activity_authorizations_school_user_idx
  on public.family_activity_authorizations (school_id, user_id);

create index if not exists family_activity_authorizations_school_grade_idx
  on public.family_activity_authorizations (school_id, grade_id);

comment on table public.family_activity_authorizations is
  'Ejercicios de pizarra autorizados para cuentas family (D-041 F2).';

alter table public.family_activity_authorizations enable row level security;

-- Sin políticas: acceso solo vía RPCs security definer (staff / future family).
revoke all on table public.family_activity_authorizations from public;
revoke all on table public.family_activity_authorizations from anon, authenticated;

create or replace function public.staff_assign_family_activities(
  p_school_id uuid,
  p_user_ids uuid[],
  p_activity_ids text[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_user uuid;
  v_act text;
  v_grade text;
  v_inserted int := 0;
  v_skipped int := 0;
  v_invalid_users int := 0;
begin
  if v_uid is null or not public.is_school_staff(p_school_id) then
    raise exception 'not staff';
  end if;

  if p_user_ids is null or cardinality(p_user_ids) = 0 then
    return jsonb_build_object('ok', false, 'message', 'Selecciona al menos un email.');
  end if;

  if p_activity_ids is null or cardinality(p_activity_ids) = 0 then
    return jsonb_build_object('ok', false, 'message', 'Selecciona al menos un ejercicio.');
  end if;

  foreach v_user in array p_user_ids loop
    select m.grade_id into v_grade
    from public.school_memberships m
    where m.school_id = p_school_id
      and m.user_id = v_user
      and m.role = 'family'
      and coalesce(m.is_active, true) = true;

    if v_grade is null then
      v_invalid_users := v_invalid_users + 1;
      continue;
    end if;

    foreach v_act in array p_activity_ids loop
      v_act := trim(coalesce(v_act, ''));
      if v_act = '' or char_length(v_act) > 120 then
        continue;
      end if;

      insert into public.family_activity_authorizations (
        school_id, user_id, activity_id, grade_id, assigned_by
      ) values (
        p_school_id, v_user, v_act, v_grade, v_uid
      )
      on conflict (school_id, user_id, activity_id) do nothing;

      if found then
        v_inserted := v_inserted + 1;
      else
        v_skipped := v_skipped + 1;
      end if;
    end loop;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'inserted', v_inserted,
    'already', v_skipped,
    'invalid_users', v_invalid_users
  );
end;
$$;

revoke all on function public.staff_assign_family_activities(uuid, uuid[], text[]) from public;
grant execute on function public.staff_assign_family_activities(uuid, uuid[], text[]) to authenticated;

create or replace function public.staff_list_family_authorizations(p_school_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_rows jsonb;
begin
  if auth.uid() is null or not public.is_school_staff(p_school_id) then
    raise exception 'not staff';
  end if;

  select coalesce(jsonb_agg(row_to_json(x)::jsonb order by x.created_at desc), '[]'::jsonb)
    into v_rows
  from (
    select
      a.id as authorization_id,
      a.user_id,
      a.activity_id,
      a.grade_id,
      a.created_at,
      p.email
    from public.family_activity_authorizations a
    join public.profiles p on p.id = a.user_id
    where a.school_id = p_school_id
  ) x;

  return jsonb_build_object('ok', true, 'authorizations', v_rows);
end;
$$;

revoke all on function public.staff_list_family_authorizations(uuid) from public;
grant execute on function public.staff_list_family_authorizations(uuid) to authenticated;

create or replace function public.staff_revoke_family_activities(
  p_school_id uuid,
  p_user_ids uuid[],
  p_activity_ids text[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted int;
begin
  if auth.uid() is null or not public.is_school_staff(p_school_id) then
    raise exception 'not staff';
  end if;

  if p_user_ids is null or cardinality(p_user_ids) = 0
     or p_activity_ids is null or cardinality(p_activity_ids) = 0 then
    return jsonb_build_object('ok', false, 'message', 'Nada que revocar.');
  end if;

  delete from public.family_activity_authorizations a
  where a.school_id = p_school_id
    and a.user_id = any (p_user_ids)
    and a.activity_id = any (p_activity_ids);

  get diagnostics v_deleted = row_count;

  return jsonb_build_object('ok', true, 'deleted', v_deleted);
end;
$$;

revoke all on function public.staff_revoke_family_activities(uuid, uuid[], text[]) from public;
grant execute on function public.staff_revoke_family_activities(uuid, uuid[], text[]) to authenticated;

notify pgrst, 'reload schema';
