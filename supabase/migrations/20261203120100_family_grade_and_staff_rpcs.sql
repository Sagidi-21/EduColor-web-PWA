-- D-041 / PLAN_ACCESO_FAMILIA F1 (2/2): curso en membresía + helpers staff.

alter table public.school_memberships
  add column if not exists grade_id text;

alter table public.school_memberships
  drop constraint if exists school_memberships_grade_id_check;

alter table public.school_memberships
  add constraint school_memberships_grade_id_check
  check (grade_id is null or grade_id in ('grade-1', 'grade-2'));

alter table public.school_memberships
  drop constraint if exists school_memberships_family_grade_ck;

alter table public.school_memberships
  add constraint school_memberships_family_grade_ck
  check (
    (role = 'family' and grade_id is not null)
    or (role <> 'family' and grade_id is null)
  );

comment on column public.school_memberships.grade_id is
  'Curso de la cuenta family (grade-1 | grade-2). Null para owner/teacher.';

create or replace function public.is_school_staff(p_school_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  -- Owner (y platform admin vía is_school_owner) o teacher activo.
  select public.is_school_owner(p_school_id)
    or exists (
      select 1
      from public.school_memberships m
      where m.school_id = p_school_id
        and m.user_id = auth.uid()
        and m.role = 'teacher'
        and coalesce(m.is_active, true) = true
    );
$$;

revoke all on function public.is_school_staff(uuid) from public;
grant execute on function public.is_school_staff(uuid) to authenticated;

create or replace function public.staff_register_family_member(
  p_school_id uuid,
  p_user_id uuid,
  p_grade_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_grade text := lower(trim(coalesce(p_grade_id, '')));
  v_id uuid;
begin
  if auth.uid() is null or not public.is_school_staff(p_school_id) then
    raise exception 'not staff';
  end if;

  if p_user_id is null then
    raise exception 'invalid user';
  end if;

  if v_grade not in ('grade-1', 'grade-2') then
    raise exception 'invalid grade';
  end if;

  if exists (select 1 from public.school_memberships m where m.user_id = p_user_id) then
    raise exception 'email unavailable';
  end if;

  insert into public.school_memberships (
    school_id, user_id, role, is_active, grade_id
  ) values (
    p_school_id, p_user_id, 'family', true, v_grade
  )
  returning id into v_id;

  return jsonb_build_object(
    'ok', true,
    'membership_id', v_id,
    'user_id', p_user_id,
    'grade_id', v_grade
  );
end;
$$;

revoke all on function public.staff_register_family_member(uuid, uuid, text) from public;
grant execute on function public.staff_register_family_member(uuid, uuid, text) to authenticated;

create or replace function public.staff_list_family_accounts(p_school_id uuid)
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
      m.id as membership_id,
      m.user_id,
      m.grade_id,
      m.is_active,
      m.created_at,
      p.email
    from public.school_memberships m
    join public.profiles p on p.id = m.user_id
    where m.school_id = p_school_id
      and m.role = 'family'
  ) x;

  return jsonb_build_object('ok', true, 'accounts', v_rows);
end;
$$;

revoke all on function public.staff_list_family_accounts(uuid) from public;
grant execute on function public.staff_list_family_accounts(uuid) to authenticated;

notify pgrst, 'reload schema';
