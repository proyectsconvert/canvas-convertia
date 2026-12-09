REVOKE EXECUTE ON FUNCTION public.create_role(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_role(text) TO authenticated;
CREATE OR REPLACE FUNCTION public.create_role(_label text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare _key text; begin
  if auth.uid() is null or not public.has_role(auth.uid(),'super_admin') then raise exception 'Solo el súper administrador crea roles globales'; end if;
  if length(trim(_label)) < 2 or length(_label) > 60 then raise exception 'Nombre de rol inválido'; end if;
  _key := trim(both '_' from regexp_replace(lower(translate(trim(_label),'áéíóúñü','aeiounu')),'[^a-z0-9]+','_','g'));
  if _key = '' or _key !~ '^[a-z0-9_]{1,60}$' then raise exception 'Nombre de rol inválido'; end if;
  if exists (select 1 from public.roles where key = _key) then raise exception 'Ese rol ya existe'; end if;
  execute format('alter type public.app_role add value if not exists %L', _key);
  insert into public.roles(key,label,is_system,sort) values (_key, trim(_label), false, 100);
  return _key; end $function$;

DROP POLICY IF EXISTS "perm read" ON public.role_permissions;
CREATE POLICY "perm read" ON public.role_permissions FOR SELECT TO authenticated
USING ((select public.has_permission((select auth.uid()),'tab_permisos')) OR (select public.is_org_admin((select auth.uid()))) OR role IN (SELECT ur.role FROM public.user_roles ur WHERE ur.user_id=(select auth.uid())));

DROP POLICY IF EXISTS "roles read" ON public.roles;
CREATE POLICY "roles read" ON public.roles FOR SELECT TO authenticated
USING ((select public.has_permission((select auth.uid()),'tab_permisos')) OR (select public.is_staff((select auth.uid()))) OR key IN (SELECT ur.role::text FROM public.user_roles ur WHERE ur.user_id=(select auth.uid())));

DROP POLICY IF EXISTS "Read certificate templates" ON public.certificate_templates;
CREATE POLICY "Read certificate templates" ON public.certificate_templates FOR SELECT TO authenticated
USING ((select public.has_permission((select auth.uid()),'tab_certificaciones')) OR (select public.has_permission((select auth.uid()),'create')) OR (select public.has_permission((select auth.uid()),'edit')));

CREATE OR REPLACE FUNCTION public.can_read_document_object(_name text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
 SELECT auth.uid() IS NOT NULL AND (
  EXISTS(SELECT 1 FROM public.documents d WHERE d.file_path=_name AND public.can_access_tenant(auth.uid(),d.tenant_id) AND (d.campaign_id IS NULL OR public.can_access_campaign(auth.uid(),d.campaign_id)))
  OR EXISTS(SELECT 1 FROM public.document_versions v JOIN public.documents d ON d.id=v.document_id WHERE v.file_path=_name AND public.can_access_tenant(auth.uid(),d.tenant_id) AND (d.campaign_id IS NULL OR public.can_access_campaign(auth.uid(),d.campaign_id))))
$function$;
REVOKE EXECUTE ON FUNCTION public.can_read_document_object(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_document_object(text) TO authenticated, service_role;

DROP POLICY IF EXISTS "documents bucket read" ON storage.objects;
DROP POLICY IF EXISTS "documents bucket read versions" ON storage.objects;
CREATE POLICY "documents bucket read" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id='documents' AND (owner=(select auth.uid()) OR public.can_read_document_object(name)));