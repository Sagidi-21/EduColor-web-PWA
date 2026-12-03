-- D-041 F4+: iniciales de chip en alta familia (guardadas en school_memberships.first_name).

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

  -- Solo letras A–Z, exactamente 2 caracteres (chip / referencia interna).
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

revoke all on function public.staff_register_family_member(uuid, uuid, text) from public;
revoke all on function public.staff_register_family_member(uuid, uuid, text, text) from public;
grant execute on function public.staff_register_family_member(uuid, uuid, text, text) to authenticated;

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

revoke all on function public.staff_list_family_accounts(uuid) from public;
grant execute on function public.staff_list_family_accounts(uuid) to authenticated;

-- Cuenta de prueba sginestar → chip SG
update public.school_memberships m
set first_name = 'SG'
from public.profiles p
where p.id = m.user_id
  and m.role = 'family'
  and lower(coalesce(p.email, '')) like '%sginestar%'
  and (m.first_name is null or trim(m.first_name) = '');

notify pgrst, 'reload schema';
