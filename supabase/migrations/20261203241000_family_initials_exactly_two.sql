-- Iniciales chip familia: exactamente 2 letras.

create or replace function public.staff_register_family_member(
  p_school_id uuid,
  p_user_id uuid,
  p_grade_id text,
  p_initials text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_grade text := lower(trim(coalesce(p_grade_id, '')));
  v_initials text := upper(trim(coalesce(p_initials, '')));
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

  if v_initials !~ '^[A-Z]{2}$' then
    raise exception 'invalid initials';
  end if;

  if exists (select 1 from public.school_memberships m where m.user_id = p_user_id) then
    raise exception 'email unavailable';
  end if;

  insert into public.school_memberships (
    school_id, user_id, role, is_active, grade_id, first_name
  ) values (
    p_school_id, p_user_id, 'family', true, v_grade, v_initials
  )
  returning id into v_id;

  return jsonb_build_object(
    'ok', true,
    'membership_id', v_id,
    'user_id', p_user_id,
    'grade_id', v_grade,
    'initials', v_initials
  );
end;
$$;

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
      case
        when m.first_name ~ '^[A-Za-z]{2}$' then upper(m.first_name)
        else null
      end as initials,
      p.email
    from public.school_memberships m
    join public.profiles p on p.id = m.user_id
    where m.school_id = p_school_id
      and m.role = 'family'
  ) x;

  return jsonb_build_object('ok', true, 'accounts', v_rows);
end;
$$;

notify pgrst, 'reload schema';
