-- D-041 / PLAN_ACCESO_FAMILIA F4: activar / desactivar / eliminar cuenta family.

create or replace function public.staff_get_family_manage_target(p_membership_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid;
  v_role public.school_role;
  v_user uuid;
  v_active boolean;
begin
  select m.school_id, m.role, m.user_id, coalesce(m.is_active, true)
    into v_school, v_role, v_user, v_active
  from public.school_memberships m
  where m.id = p_membership_id;

  if v_school is null then
    return jsonb_build_object('ok', false, 'message', 'Cuenta no encontrada.');
  end if;
  if not public.is_school_staff(v_school) then
    return jsonb_build_object('ok', false, 'message', 'Solo el profesorado puede gestionar cuentas casa.');
  end if;
  if v_role <> 'family' then
    return jsonb_build_object('ok', false, 'message', 'Solo se pueden gestionar cuentas familia.');
  end if;

  return jsonb_build_object(
    'ok', true,
    'user_id', v_user,
    'school_id', v_school,
    'active', v_active
  );
end;
$$;

revoke all on function public.staff_get_family_manage_target(uuid) from public;
grant execute on function public.staff_get_family_manage_target(uuid) to authenticated;

create or replace function public.staff_set_family_active(
  p_membership_id uuid,
  p_active boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid;
  v_role public.school_role;
  v_user uuid;
begin
  select m.school_id, m.role, m.user_id
    into v_school, v_role, v_user
  from public.school_memberships m
  where m.id = p_membership_id;

  if v_school is null then
    return jsonb_build_object('ok', false, 'message', 'Cuenta no encontrada.');
  end if;
  if not public.is_school_staff(v_school) then
    return jsonb_build_object('ok', false, 'message', 'Solo el profesorado puede gestionar cuentas casa.');
  end if;
  if v_role <> 'family' then
    return jsonb_build_object('ok', false, 'message', 'Solo se pueden gestionar cuentas familia.');
  end if;

  update public.school_memberships
    set is_active = p_active
  where id = p_membership_id;

  if not p_active then
    delete from public.family_active_sessions where user_id = v_user;
  end if;

  return jsonb_build_object(
    'ok', true,
    'user_id', v_user,
    'school_id', v_school,
    'active', p_active
  );
end;
$$;

revoke all on function public.staff_set_family_active(uuid, boolean) from public;
grant execute on function public.staff_set_family_active(uuid, boolean) to authenticated;

create or replace function public.staff_remove_family_member(p_membership_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_school uuid;
  v_role public.school_role;
  v_user uuid;
begin
  select m.school_id, m.role, m.user_id
    into v_school, v_role, v_user
  from public.school_memberships m
  where m.id = p_membership_id;

  if v_school is null then
    return jsonb_build_object('ok', false, 'message', 'Cuenta no encontrada.');
  end if;
  if not public.is_school_staff(v_school) then
    return jsonb_build_object('ok', false, 'message', 'Solo el profesorado puede gestionar cuentas casa.');
  end if;
  if v_role <> 'family' then
    return jsonb_build_object('ok', false, 'message', 'Solo se pueden gestionar cuentas familia.');
  end if;

  delete from public.family_activity_authorizations
  where school_id = v_school and user_id = v_user;

  delete from public.family_active_sessions where user_id = v_user;

  delete from public.school_memberships where id = p_membership_id;

  return jsonb_build_object(
    'ok', true,
    'user_id', v_user,
    'school_id', v_school
  );
end;
$$;

revoke all on function public.staff_remove_family_member(uuid) from public;
grant execute on function public.staff_remove_family_member(uuid) to authenticated;

notify pgrst, 'reload schema';
