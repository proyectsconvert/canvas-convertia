CREATE POLICY "tenant resources fence" ON public.resources AS RESTRICTIVE FOR ALL TO authenticated USING (public.can_access_campaign(auth.uid(), campaign_id)) WITH CHECK (public.can_access_campaign(auth.uid(), campaign_id));
CREATE POLICY "tenant resource assignments fence" ON public.resource_assignments AS RESTRICTIVE FOR ALL TO authenticated USING (public.can_view_user(auth.uid(), user_id) AND EXISTS (SELECT 1 FROM public.resources r WHERE r.id = resource_id AND public.can_access_campaign(auth.uid(), r.campaign_id))) WITH CHECK (public.can_view_user(auth.uid(), user_id) AND EXISTS (SELECT 1 FROM public.resources r WHERE r.id = resource_id AND public.can_access_campaign(auth.uid(), r.campaign_id)));
DROP POLICY IF EXISTS "documents bucket delete" ON storage.objects;
CREATE POLICY "documents bucket delete" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'documents' AND (
  (owner = auth.uid() AND NOT EXISTS (SELECT 1 FROM public.documents d WHERE d.file_path = objects.name AND d.created_by <> auth.uid()))
  OR (public.is_org_admin(auth.uid()) AND EXISTS (SELECT 1 FROM public.documents d WHERE d.file_path = objects.name AND public.can_access_tenant(auth.uid(), d.tenant_id) AND (d.campaign_id IS NULL OR public.can_access_campaign(auth.uid(), d.campaign_id))))));
CREATE OR REPLACE FUNCTION public.guard_document_file() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, storage AS $$ BEGIN
 IF NEW.file_path IS NOT NULL AND NEW.file_path <> '' AND NEW.external_url IS NULL AND auth.uid() IS NOT NULL THEN
  IF NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='documents' AND o.name=NEW.file_path AND o.owner=auth.uid()) THEN RAISE EXCEPTION 'El archivo no te pertenece'; END IF;
  IF EXISTS (SELECT 1 FROM public.documents d WHERE d.file_path=NEW.file_path AND d.id<>NEW.id) THEN RAISE EXCEPTION 'Ese archivo ya está vinculado a otro documento'; END IF;
 END IF; RETURN NEW; END $$;
CREATE TRIGGER document_file_guard BEFORE INSERT ON public.documents FOR EACH ROW EXECUTE FUNCTION public.guard_document_file();
DROP POLICY IF EXISTS "perm manage insert" ON public.role_permissions;
DROP POLICY IF EXISTS "perm manage update" ON public.role_permissions;
CREATE POLICY "perm global super insert" ON public.role_permissions FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(),'super_admin') AND role <> 'super_admin');
CREATE POLICY "perm global super update" ON public.role_permissions FOR UPDATE TO authenticated USING (public.has_role(auth.uid(),'super_admin') AND role <> 'super_admin') WITH CHECK (public.has_role(auth.uid(),'super_admin') AND role <> 'super_admin');
CREATE OR REPLACE FUNCTION public.create_role(_label text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
declare _key text; begin
  if not public.has_role(auth.uid(),'super_admin') then raise exception 'Solo el súper administrador crea roles globales'; end if;
  if length(trim(_label)) < 2 or length(_label) > 60 then raise exception 'Nombre de rol inválido'; end if;
  _key := trim(both '_' from regexp_replace(lower(translate(trim(_label),'áéíóúñü','aeiounu')),'[^a-z0-9]+','_','g'));
  if _key = '' then raise exception 'Nombre de rol inválido'; end if;
  if exists (select 1 from public.roles where key = _key) then raise exception 'Ese rol ya existe'; end if;
  execute format('alter type public.app_role add value if not exists %L', _key);
  insert into public.roles(key,label,is_system,sort) values (_key, trim(_label), false, 100);
  return _key; end $f$;
CREATE OR REPLACE FUNCTION public.delete_role(_key text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$ begin
  if not public.has_role(auth.uid(),'super_admin') then raise exception 'No autorizado'; end if;
  if exists (select 1 from public.roles where key=_key and is_system) then raise exception 'Los roles del sistema no se pueden eliminar'; end if;
  if exists (select 1 from public.user_roles where role::text = _key) then raise exception 'Hay personas con este rol; cámbialas antes de eliminarlo'; end if;
  delete from public.role_permissions where role::text = _key; delete from public.roles where key = _key; end $f$;
INSERT INTO public.role_permissions(role,action,allowed) SELECT role,'delete_content',true FROM public.role_permissions WHERE action='edit' AND allowed ON CONFLICT (role,action) DO NOTHING;
CREATE OR REPLACE FUNCTION public.can_edit_course(_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ select public.has_permission(_user_id,'edit') $f$;
CREATE OR REPLACE FUNCTION public.can_modify_course(_user uuid, _course uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ select public.course_scope(_user,_course) and (public.has_permission(_user,'edit') or (public.has_permission(_user,'create') and exists(select 1 from public.courses c where c.id=_course and c.created_by=_user))) $f$;
DROP POLICY "courses update" ON public.courses; CREATE POLICY "courses update" ON public.courses FOR UPDATE TO authenticated USING (public.has_permission(auth.uid(),'edit') OR (created_by=auth.uid() AND public.has_permission(auth.uid(),'create')));
DROP POLICY "courses delete" ON public.courses; CREATE POLICY "courses delete" ON public.courses FOR DELETE TO authenticated USING (public.has_permission(auth.uid(),'delete_content') OR (created_by=auth.uid() AND status='draft' AND public.has_permission(auth.uid(),'create')));
DROP POLICY "cm write" ON public.course_modules; CREATE POLICY "cm write" ON public.course_modules FOR ALL TO authenticated USING (public.can_modify_course(auth.uid(),course_id)) WITH CHECK (public.can_modify_course(auth.uid(),course_id));
DROP POLICY "qq write" ON public.quiz_questions; CREATE POLICY "qq write" ON public.quiz_questions FOR ALL TO authenticated USING (public.can_modify_course(auth.uid(),course_id)) WITH CHECK (public.can_modify_course(auth.uid(),course_id));
DROP POLICY "ls write" ON public.lessons; CREATE POLICY "ls write" ON public.lessons FOR ALL TO authenticated USING (EXISTS(SELECT 1 FROM public.course_modules m WHERE m.id=module_id AND public.can_modify_course(auth.uid(),m.course_id))) WITH CHECK (EXISTS(SELECT 1 FROM public.course_modules m WHERE m.id=module_id AND public.can_modify_course(auth.uid(),m.course_id)));
DROP POLICY "qk editors" ON public.quiz_answer_keys; CREATE POLICY "qk editors" ON public.quiz_answer_keys FOR ALL TO authenticated USING (EXISTS(SELECT 1 FROM public.quiz_questions q WHERE q.id=question_id AND public.can_modify_course(auth.uid(),q.course_id))) WITH CHECK (EXISTS(SELECT 1 FROM public.quiz_questions q WHERE q.id=question_id AND public.can_modify_course(auth.uid(),q.course_id)));
CREATE OR REPLACE FUNCTION public.role_within(_actor uuid, _role app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$ select public.has_role(_actor,'super_admin') or (_role <> 'super_admin' and not exists(select 1 from public.role_permissions rp where rp.role=_role and rp.allowed and not public.has_permission(_actor,rp.action))) $f$;
CREATE OR REPLACE FUNCTION public.guard_course_structure() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$ BEGIN
 IF TG_TABLE_NAME='lessons' AND EXISTS(SELECT 1 FROM public.lesson_progress WHERE lesson_id=OLD.id) THEN RAISE EXCEPTION 'Esta lección tiene avance de participantes; no se puede eliminar'; END IF;
 IF TG_TABLE_NAME='quiz_questions' AND EXISTS(SELECT 1 FROM public.quiz_attempts WHERE course_id=OLD.course_id) THEN RAISE EXCEPTION 'La evaluación ya tiene intentos; no se pueden eliminar preguntas'; END IF;
 RETURN OLD; END $f$;
CREATE TRIGGER lesson_activity_guard BEFORE DELETE ON public.lessons FOR EACH ROW EXECUTE FUNCTION public.guard_course_structure();
CREATE TRIGGER question_activity_guard BEFORE DELETE ON public.quiz_questions FOR EACH ROW EXECUTE FUNCTION public.guard_course_structure();
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM anon, authenticated;