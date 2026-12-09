create or replace function public.guard_course_publish()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status and auth.uid() is not null and not public.has_permission(auth.uid(),'publish') then
    raise exception 'No tienes permiso para publicar o retirar';
  end if;
  new.updated_at = now();
  return new;
end $$;