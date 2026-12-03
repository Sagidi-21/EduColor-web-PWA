-- Alinea is_school_staff con is_school_owner (incluye platform admin en modo OW).

create or replace function public.is_school_staff(p_school_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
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
