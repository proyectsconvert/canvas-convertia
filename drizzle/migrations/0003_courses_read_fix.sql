drop policy if exists "courses read" on public.courses;
create policy "courses read" on public.courses for select to authenticated using (
  created_by = auth.uid() or public.can_edit_course(auth.uid())
  or (status = 'published' and (is_institutional or public.is_assigned(auth.uid(), id))));