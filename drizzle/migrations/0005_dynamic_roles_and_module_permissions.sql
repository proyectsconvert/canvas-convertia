ALTER TABLE public.role_permissions DROP CONSTRAINT role_permissions_action_check;
ALTER TABLE public.role_permissions ADD CONSTRAINT role_permissions_action_check CHECK (action ~ '^[a-z_]{2,40}$');

CREATE TABLE public.roles (
  key text PRIMARY KEY,
  label text NOT NULL,
  is_system boolean NOT NULL DEFAULT false,
  sort integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.roles TO authenticated;
GRANT ALL ON public.roles TO service_role;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "roles read" ON public.roles FOR SELECT TO authenticated USING (true);

INSERT INTO public.roles(key,label,is_system,sort) VALUES
('super_admin','Súper administrador',true,1),('admin','Administrador',true,2),('gerente','Gerente',true,3),
('formador','Formador',true,4),('supervisor','Supervisor',true,5),('analista','Analista',true,6),
('docente','Docente',true,7),('bo','BO',true,8),('asesor','Asesor',true,9);

INSERT INTO public.role_permissions(role, action, allowed)
SELECT r.role, a.action,
  CASE
    WHEN a.action IN ('tab_campanas','tab_recursos','tab_aprendizaje') THEN true
    WHEN a.action IN ('tab_reportes','tab_dashboard','tab_estudio','tab_contenidos','tab_creador') THEN r.role NOT IN ('bo','asesor')
    WHEN a.action IN ('tab_usuarios','manage_users') THEN r.role IN ('admin','gerente')
    ELSE false
  END
FROM (SELECT unnest(enum_range(NULL::public.app_role)) AS role) r
CROSS JOIN (SELECT unnest(array['tab_campanas','tab_reportes','tab_usuarios','tab_recursos','tab_estudio','tab_permisos','tab_contenidos','tab_creador','tab_aprendizaje','tab_dashboard','manage_users','delete_users']) AS action) a
WHERE r.role <> 'super_admin'
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.is_org_admin(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select public.has_permission(_user_id, 'manage_users')
$$;

CREATE OR REPLACE FUNCTION public.is_staff(_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select public.has_permission(_user_id, 'tab_reportes') or public.has_permission(_user_id, 'tab_dashboard') or public.has_permission(_user_id, 'manage_users')
$$;

CREATE OR REPLACE FUNCTION public.my_permissions()
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select coalesce(array_agg(distinct rp.action), '{}') from public.role_permissions rp
  where public.has_permission(auth.uid(), rp.action)
$$;

DROP POLICY IF EXISTS "perm super insert" ON public.role_permissions;
DROP POLICY IF EXISTS "perm super write" ON public.role_permissions;
CREATE POLICY "perm manage insert" ON public.role_permissions FOR INSERT TO authenticated
  WITH CHECK (public.has_permission(auth.uid(),'tab_permisos') AND role <> 'super_admin');
CREATE POLICY "perm manage update" ON public.role_permissions FOR UPDATE TO authenticated
  USING (public.has_permission(auth.uid(),'tab_permisos') AND role <> 'super_admin')
  WITH CHECK (public.has_permission(auth.uid(),'tab_permisos') AND role <> 'super_admin');

CREATE OR REPLACE FUNCTION public.create_role(_label text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
declare _key text;
begin
  if not public.has_permission(auth.uid(),'tab_permisos') then raise exception 'No autorizado'; end if;
  if length(trim(_label)) < 2 or length(_label) > 60 then raise exception 'Nombre de rol inválido'; end if;
  _key := trim(both '_' from regexp_replace(lower(translate(trim(_label),'áéíóúñü','aeiounu')),'[^a-z0-9]+','_','g'));
  if _key = '' then raise exception 'Nombre de rol inválido'; end if;
  if exists (select 1 from public.roles where key = _key) then raise exception 'Ese rol ya existe'; end if;
  execute format('alter type public.app_role add value if not exists %L', _key);
  insert into public.roles(key,label,is_system,sort) values (_key, trim(_label), false, 100);
  return _key;
end $$;

CREATE OR REPLACE FUNCTION public.delete_role(_key text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
begin
  if not public.has_permission(auth.uid(),'tab_permisos') then raise exception 'No autorizado'; end if;
  if exists (select 1 from public.roles where key=_key and is_system) then raise exception 'Los roles del sistema no se pueden eliminar'; end if;
  if exists (select 1 from public.user_roles where role::text = _key) then raise exception 'Hay personas con este rol; cámbialas antes de eliminarlo'; end if;
  delete from public.role_permissions where role::text = _key;
  delete from public.roles where key = _key;
end $$;

CREATE OR REPLACE FUNCTION public.set_user_access(_target uuid, _role app_role, _campaigns uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
begin
  if not public.is_org_admin(auth.uid()) then raise exception 'No autorizado'; end if;
  if not exists (select 1 from public.roles where key = _role::text) then raise exception 'Rol no disponible'; end if;
  if _role = 'super_admin' and not public.has_role(auth.uid(),'super_admin') then raise exception 'Solo el súper administrador asigna ese rol'; end if;
  if public.has_role(_target,'super_admin') and not public.has_role(auth.uid(),'super_admin') then raise exception 'No autorizado'; end if;
  delete from public.user_roles where user_id = _target;
  insert into public.user_roles(user_id, role) values (_target, _role);
  delete from public.campaign_members where user_id = _target;
  insert into public.campaign_members(user_id, campaign_id) select _target, unnest(_campaigns);
end $$;

GRANT EXECUTE ON FUNCTION public.create_role(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_role(text) TO authenticated;