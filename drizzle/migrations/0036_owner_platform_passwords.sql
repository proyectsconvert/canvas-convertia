-- Owner role (hidden, all powers), owner-only platform module, delegable password management,
-- forced password change, client error log and platform settings.

-- ---------- Owner identity ----------
CREATE OR REPLACE FUNCTION public.is_owner(_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select exists(select 1 from public.user_roles where user_id=_user and role='owner')
$$;
GRANT EXECUTE ON FUNCTION public.is_owner(uuid) TO authenticated, service_role;

-- Owner holds every super_admin power (all super_admin checks go through has_role).
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select exists (select 1 from public.user_roles where user_id=_user_id and (role=_role or (_role='super_admin' and role='owner')))
$$;

-- Actions prefixed owner_ belong only to the owner, whatever the permission tables say.
CREATE OR REPLACE FUNCTION public.has_permission(_user_id uuid, _action text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select case when _action like 'owner\_%' then public.is_owner(_user_id) else (
    public.has_role(_user_id,'super_admin') or exists (
      select 1 from public.user_roles ur
      left join public.role_permissions rp on rp.role=ur.role and rp.action=_action
      left join public.tenant_role_permissions tp on tp.role=ur.role and tp.action=_action and tp.tenant_id=public.user_tenant(_user_id)
      where ur.user_id=_user_id and coalesce(tp.allowed, rp.allowed, false))) end
$$;

-- Only the owner can grant/hold the owner role.
CREATE OR REPLACE FUNCTION public.role_within(_actor uuid, _role app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select case when _role='owner' then public.is_owner(_actor) else (
    public.has_role(_actor,'super_admin') or (_role <> 'super_admin' and not exists(
      select 1 from public.role_permissions rp
      left join public.tenant_role_permissions tp on tp.role=rp.role and tp.action=rp.action and tp.tenant_id=public.user_tenant(_actor)
      where rp.role=_role and coalesce(tp.allowed, rp.allowed) and not public.has_permission(_actor,rp.action)))) end
$$;

-- Nobody but the owner can see or act on the owner.
CREATE OR REPLACE FUNCTION public.can_view_user(_viewer uuid, _target uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (NOT public.is_owner(_target) OR public.is_owner(_viewer)) AND (
    _viewer=_target OR public.has_role(_viewer,'super_admin') OR (public.user_tenant(_viewer)=public.user_tenant(_target) AND (public.is_org_admin(_viewer) OR (public.is_staff(_viewer) AND EXISTS(SELECT 1 FROM public.campaign_members a JOIN public.campaign_members b ON a.campaign_id=b.campaign_id WHERE a.user_id=_viewer AND b.user_id=_target)))))
$$;

CREATE OR REPLACE FUNCTION public.set_user_access(_target uuid, _role app_role, _campaigns uuid[])
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ DECLARE tid uuid; BEGIN
 IF NOT public.is_org_admin(auth.uid()) THEN RAISE EXCEPTION 'No autorizado'; END IF;
 IF (_role='owner' OR public.is_owner(_target)) AND NOT public.is_owner(auth.uid()) THEN RAISE EXCEPTION 'No autorizado'; END IF;
 IF NOT public.can_view_user(auth.uid(),_target) THEN RAISE EXCEPTION 'Usuario de otra cuenta'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.roles WHERE key=_role::text) THEN RAISE EXCEPTION 'Rol no disponible'; END IF;
 IF NOT public.role_within(auth.uid(),_role) THEN RAISE EXCEPTION 'No puedes asignar un rol con permisos superiores a los tuyos'; END IF;
 IF NOT public.has_role(auth.uid(),'super_admin') AND EXISTS(SELECT 1 FROM public.user_roles ur WHERE ur.user_id=_target AND NOT public.role_within(auth.uid(),ur.role)) THEN RAISE EXCEPTION 'No puedes modificar el acceso de una persona con permisos superiores'; END IF;
 IF cardinality(_campaigns)>50 OR array_position(_campaigns,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Lista de campañas inválida'; END IF;
 IF (_role='super_admin' OR public.has_role(_target,'super_admin')) AND NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'No autorizado'; END IF;
 IF _role NOT IN ('super_admin','owner') AND public.has_role(_target,'super_admin') AND NOT EXISTS(SELECT 1 FROM public.user_roles WHERE role IN ('super_admin','owner') AND user_id<>_target) THEN RAISE EXCEPTION 'Es el último súper administrador; asigna primero un relevo'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(_campaigns) id WHERE NOT public.can_access_campaign(auth.uid(),id)) THEN RAISE EXCEPTION 'Campaña no autorizada'; END IF;
 IF (SELECT count(DISTINCT tenant_id) FROM public.campaigns WHERE id=ANY(_campaigns))>1 THEN RAISE EXCEPTION 'Una persona debe pertenecer a una sola cuenta'; END IF;
 SELECT tenant_id INTO tid FROM public.campaigns WHERE id=ANY(_campaigns) LIMIT 1;
 IF tid IS NOT NULL AND public.has_role(auth.uid(),'super_admin') THEN UPDATE public.profiles SET tenant_id=tid WHERE id=_target; END IF;
 DELETE FROM public.user_roles WHERE user_id=_target; INSERT INTO public.user_roles(user_id,role) VALUES(_target,_role);
 DELETE FROM public.campaign_members WHERE user_id=_target; INSERT INTO public.campaign_members(user_id,campaign_id) SELECT _target,unnest(_campaigns);
 END $function$;

CREATE OR REPLACE FUNCTION public.set_tenant_permission(_tenant uuid, _role app_role, _action text, _allowed boolean)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE me uuid := auth.uid(); sup boolean := public.has_role(auth.uid(),'super_admin');
BEGIN
  IF _role IN ('super_admin','owner') THEN RAISE EXCEPTION 'Ese rol no se configura por cuenta'; END IF;
  IF _action LIKE 'owner\_%' THEN RAISE EXCEPTION 'Permiso reservado de la plataforma'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.role_permissions WHERE action=_action) THEN RAISE EXCEPTION 'Acción desconocida'; END IF;
  IF NOT sup THEN
    IF NOT public.has_permission(me,'tab_permisos') OR public.user_tenant(me) IS DISTINCT FROM _tenant THEN RAISE EXCEPTION 'No puedes cambiar permisos de esta cuenta'; END IF;
    IF EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=me AND role=_role) THEN RAISE EXCEPTION 'No puedes cambiar los permisos de tu propio rol'; END IF;
    IF NOT public.role_within(me,_role) THEN RAISE EXCEPTION 'Ese rol tiene permisos superiores a los tuyos'; END IF;
    IF coalesce(_allowed,false) AND NOT public.has_permission(me,_action) THEN RAISE EXCEPTION 'No puedes conceder un permiso que no tienes'; END IF;
  END IF;
  IF _allowed IS NULL THEN
    DELETE FROM public.tenant_role_permissions WHERE tenant_id=_tenant AND role=_role AND action=_action;
  ELSE
    INSERT INTO public.tenant_role_permissions(tenant_id,role,action,allowed,updated_by) VALUES(_tenant,_role,_action,_allowed,me)
    ON CONFLICT (tenant_id,role,action) DO UPDATE SET allowed=EXCLUDED.allowed, updated_by=me, updated_at=now();
  END IF;
END $function$;

INSERT INTO public.roles(key,label,is_system,sort) VALUES ('owner','Owner',true,0) ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions(role, action, allowed)
SELECT r::public.app_role, a, r = ANY(allowed_roles)
FROM (VALUES
  ('owner_platform',   ARRAY['owner']),
  ('manage_passwords', ARRAY['owner','super_admin','admin','gerente'])
) AS v(a, allowed_roles)
CROSS JOIN unnest(enum_range(NULL::public.app_role)::text[]) AS r
ON CONFLICT (role, action) DO NOTHING;

-- ---------- Forced password change ----------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;

-- ---------- Platform settings (owner only; read by the app server with the service key) ----------
CREATE TABLE IF NOT EXISTS public.platform_settings (
  key text PRIMARY KEY CHECK (key ~ '^[a-z_]{2,40}$'),
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_settings FROM anon, authenticated;
GRANT ALL ON public.platform_settings TO service_role;
INSERT INTO public.platform_settings(key,value) VALUES
  ('passwords','{"temp_password":"12345678"}'::jsonb),
  ('email','{}'::jsonb)
ON CONFLICT (key) DO NOTHING;

-- ---------- Password reset requests ----------
CREATE TABLE IF NOT EXISTS public.password_reset_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  tenant_id uuid REFERENCES public.tenants(id),
  source text NOT NULL DEFAULT 'forgot' CHECK (source IN ('forgot','admin')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','resolved','dismissed')),
  email_status text NOT NULL DEFAULT 'pending' CHECK (email_status IN ('pending','sent','failed','skipped')),
  email_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid
);
CREATE INDEX IF NOT EXISTS password_reset_requests_status_idx ON public.password_reset_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS password_reset_requests_user_idx ON public.password_reset_requests(user_id, created_at DESC);
ALTER TABLE public.password_reset_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.password_reset_requests FROM anon, authenticated;
GRANT SELECT ON public.password_reset_requests TO authenticated;
GRANT ALL ON public.password_reset_requests TO service_role;
DROP POLICY IF EXISTS "password requests read" ON public.password_reset_requests;
CREATE POLICY "password requests read" ON public.password_reset_requests FOR SELECT TO authenticated
  USING (public.has_permission((select auth.uid()),'manage_passwords') AND public.can_view_user((select auth.uid()), user_id));

CREATE OR REPLACE FUNCTION public.resolve_password_requests(_ids uuid[], _status text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n integer;
BEGIN
  IF _status NOT IN ('resolved','dismissed') THEN RAISE EXCEPTION 'Estado inválido'; END IF;
  IF NOT public.has_permission(auth.uid(),'manage_passwords') THEN RAISE EXCEPTION 'No autorizado'; END IF;
  UPDATE public.password_reset_requests r SET status=_status, resolved_at=now(), resolved_by=auth.uid()
   WHERE r.id = ANY(_ids) AND r.status='pending' AND public.can_view_user(auth.uid(), r.user_id);
  GET DIAGNOSTICS n = ROW_COUNT; RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.resolve_password_requests(uuid[], text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.resolve_password_requests(uuid[], text) TO authenticated;

CREATE OR REPLACE FUNCTION public.default_temp_password()
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT public.has_permission(auth.uid(),'manage_passwords') THEN RAISE EXCEPTION 'No autorizado'; END IF;
  RETURN coalesce((SELECT value->>'temp_password' FROM public.platform_settings WHERE key='passwords'), '12345678');
END $$;
REVOKE ALL ON FUNCTION public.default_temp_password() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.default_temp_password() TO authenticated;

-- The person confirms they set their own password: clears the forced change and their pending requests.
CREATE OR REPLACE FUNCTION public.complete_password_change()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sesión requerida'; END IF;
  UPDATE public.profiles SET must_change_password=false WHERE id=auth.uid();
  UPDATE public.password_reset_requests SET status='resolved', resolved_at=now(), resolved_by=auth.uid() WHERE user_id=auth.uid() AND status='pending';
END $$;
REVOKE ALL ON FUNCTION public.complete_password_change() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.complete_password_change() TO authenticated;

-- ---------- Client error log ----------
CREATE TABLE IF NOT EXISTS public.app_errors (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid,
  tenant_id uuid,
  source text NOT NULL DEFAULT 'client',
  route text,
  message text NOT NULL,
  stack text,
  user_agent text,
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  resolved boolean NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS app_errors_created_idx ON public.app_errors(created_at DESC);
ALTER TABLE public.app_errors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_errors FROM anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON public.app_errors TO authenticated;
GRANT ALL ON public.app_errors TO service_role;
DROP POLICY IF EXISTS "errors owner" ON public.app_errors;
CREATE POLICY "errors owner" ON public.app_errors FOR ALL TO authenticated
  USING (public.is_owner((select auth.uid()))) WITH CHECK (public.is_owner((select auth.uid())));

CREATE OR REPLACE FUNCTION public.log_client_error(_message text, _stack text DEFAULT '', _route text DEFAULT '', _user_agent text DEFAULT '', _context jsonb DEFAULT '{}'::jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE m text := left(trim(coalesce(_message,'')), 1000);
BEGIN
  IF m = '' THEN RETURN; END IF;
  -- Throttle: same message from the same person once a minute, and a global cap.
  IF EXISTS (SELECT 1 FROM public.app_errors WHERE message=m AND user_id IS NOT DISTINCT FROM auth.uid() AND created_at > now() - interval '1 minute') THEN RETURN; END IF;
  IF (SELECT count(*) FROM public.app_errors WHERE created_at > now() - interval '1 minute') > 300 THEN RETURN; END IF;
  INSERT INTO public.app_errors(user_id, tenant_id, route, message, stack, user_agent, context)
  VALUES (auth.uid(), CASE WHEN auth.uid() IS NULL THEN NULL ELSE public.user_tenant(auth.uid()) END,
          left(coalesce(_route,''),300), m, left(coalesce(_stack,''),6000), left(coalesce(_user_agent,''),300),
          CASE WHEN jsonb_typeof(_context)='object' AND length(_context::text) < 4000 THEN _context ELSE '{}'::jsonb END);
END $$;
REVOKE ALL ON FUNCTION public.log_client_error(text,text,text,text,jsonb) FROM public;
GRANT EXECUTE ON FUNCTION public.log_client_error(text,text,text,text,jsonb) TO anon, authenticated;

-- ---------- Owner platform views ----------
CREATE OR REPLACE FUNCTION public.owner_auth_events(_limit integer DEFAULT 300, _search text DEFAULT '')
RETURNS TABLE(created_at timestamptz, action text, email text, ip text, log_type text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'auth' AS $$
BEGIN
  IF NOT public.is_owner(auth.uid()) THEN RAISE EXCEPTION 'No autorizado'; END IF;
  RETURN QUERY
    SELECT e.created_at, (e.payload->>'action')::text,
           coalesce(e.payload->>'actor_username', e.payload->'traits'->>'user_email', '')::text,
           coalesce(e.ip_address,'')::text, (e.payload->>'log_type')::text
    FROM auth.audit_log_entries e
    WHERE coalesce(_search,'') = '' OR e.payload::text ILIKE '%' || _search || '%'
    ORDER BY e.created_at DESC
    LIMIT least(greatest(coalesce(_limit,300),1),2000);
END $$;

CREATE OR REPLACE FUNCTION public.owner_users()
RETURNS TABLE(id uuid, email text, full_name text, roles text, tenant text, created_at timestamptz, last_sign_in_at timestamptz, banned_until timestamptz, must_change_password boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'auth' AS $$
BEGIN
  IF NOT public.is_owner(auth.uid()) THEN RAISE EXCEPTION 'No autorizado'; END IF;
  RETURN QUERY
    SELECT u.id, u.email::text, coalesce(p.full_name,'')::text,
           coalesce((SELECT string_agg(ur.role::text, ', ') FROM public.user_roles ur WHERE ur.user_id=u.id),'')::text,
           coalesce(t.name,'')::text, u.created_at, u.last_sign_in_at, u.banned_until, coalesce(p.must_change_password,false)
    FROM auth.users u LEFT JOIN public.profiles p ON p.id=u.id LEFT JOIN public.tenants t ON t.id=p.tenant_id
    ORDER BY u.last_sign_in_at DESC NULLS LAST;
END $$;

CREATE OR REPLACE FUNCTION public.owner_stats()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public', 'auth', 'storage' AS $$
BEGIN
  IF NOT public.is_owner(auth.uid()) THEN RAISE EXCEPTION 'No autorizado'; END IF;
  RETURN jsonb_build_object(
    'users', (SELECT count(*) FROM auth.users),
    'active_7d', (SELECT count(*) FROM auth.users WHERE last_sign_in_at > now() - interval '7 days'),
    'logins_24h', (SELECT count(*) FROM auth.audit_log_entries WHERE created_at > now() - interval '24 hours' AND payload->>'action' = 'login'),
    'tenants', (SELECT count(*) FROM public.tenants),
    'campaigns', (SELECT count(*) FROM public.campaigns),
    'courses', (SELECT count(*) FROM public.courses),
    'courses_published', (SELECT count(*) FROM public.courses WHERE status='published'),
    'documents', (SELECT count(*) FROM public.documents),
    'certificates', (SELECT count(*) FROM public.certificates),
    'attempts', (SELECT count(*) FROM public.quiz_attempts),
    'storage_files', (SELECT count(*) FROM storage.objects WHERE bucket_id='documents'),
    'storage_bytes', (SELECT coalesce(sum((metadata->>'size')::bigint),0) FROM storage.objects WHERE bucket_id='documents'),
    'errors_7d', (SELECT count(*) FROM public.app_errors WHERE created_at > now() - interval '7 days' AND NOT resolved),
    'password_pending', (SELECT count(*) FROM public.password_reset_requests WHERE status='pending'),
    'password_email_failed', (SELECT count(*) FROM public.password_reset_requests WHERE status='pending' AND email_status='failed')
  );
END $$;

CREATE OR REPLACE FUNCTION public.owner_get_settings()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE out jsonb;
BEGIN
  IF NOT public.is_owner(auth.uid()) THEN RAISE EXCEPTION 'No autorizado'; END IF;
  SELECT coalesce(jsonb_object_agg(key, CASE WHEN key='email' AND coalesce(value->>'pass','')<>'' THEN value - 'pass' || '{"pass_set":true}'::jsonb ELSE value END), '{}'::jsonb)
    INTO out FROM public.platform_settings;
  RETURN out;
END $$;

CREATE OR REPLACE FUNCTION public.owner_set_setting(_key text, _value jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v jsonb := coalesce(_value,'{}'::jsonb);
BEGIN
  IF NOT public.is_owner(auth.uid()) THEN RAISE EXCEPTION 'No autorizado'; END IF;
  IF _key NOT IN ('email','passwords','general') THEN RAISE EXCEPTION 'Configuración desconocida'; END IF;
  IF jsonb_typeof(v) <> 'object' THEN RAISE EXCEPTION 'Valor inválido'; END IF;
  IF _key='passwords' AND length(coalesce(v->>'temp_password','')) < 8 THEN RAISE EXCEPTION 'La contraseña temporal necesita al menos 8 caracteres'; END IF;
  -- An empty SMTP password keeps the stored one (it is never sent back to the browser).
  IF _key='email' AND coalesce(v->>'pass','')='' THEN
    v := (v - 'pass' - 'pass_set') || coalesce((SELECT jsonb_build_object('pass', value->'pass') FROM public.platform_settings WHERE key='email' AND value ? 'pass'), '{}'::jsonb);
  END IF;
  INSERT INTO public.platform_settings(key,value,updated_at,updated_by) VALUES (_key, v - 'pass_set', now(), auth.uid())
  ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now(), updated_by=auth.uid();
END $$;

DO $$ DECLARE f text; BEGIN
  FOREACH f IN ARRAY ARRAY['owner_auth_events(integer,text)','owner_users()','owner_stats()','owner_get_settings()','owner_set_setting(text,jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM public, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;

-- ---------- Hide the owner from everyone else ----------
DO $$ DECLARE t record; BEGIN
  FOR t IN
    SELECT c.relname AS tbl FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    JOIN pg_attribute a ON a.attrelid=c.oid AND a.attname='user_id' AND NOT a.attisdropped
    WHERE n.nspname='public' AND c.relkind='r' AND c.relrowsecurity
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "hide owner" ON public.%I', t.tbl);
    EXECUTE format('CREATE POLICY "hide owner" ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated USING (user_id IS NULL OR NOT public.is_owner(user_id) OR public.is_owner((select auth.uid())))', t.tbl);
  END LOOP;
END $$;
DROP POLICY IF EXISTS "hide owner" ON public.profiles;
CREATE POLICY "hide owner" ON public.profiles AS RESTRICTIVE FOR SELECT TO authenticated
  USING (NOT public.is_owner(id) OR public.is_owner((select auth.uid())));
DROP POLICY IF EXISTS "hide owner role" ON public.roles;
CREATE POLICY "hide owner role" ON public.roles AS RESTRICTIVE FOR SELECT TO authenticated
  USING (key <> 'owner' OR public.is_owner((select auth.uid())));
DROP POLICY IF EXISTS "hide owner role" ON public.role_permissions;
CREATE POLICY "hide owner role" ON public.role_permissions AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((role <> 'owner' AND action NOT LIKE 'owner\_%') OR public.is_owner((select auth.uid())));
DROP POLICY IF EXISTS "hide owner role" ON public.tenant_role_permissions;
CREATE POLICY "hide owner role" ON public.tenant_role_permissions AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((role <> 'owner' AND action NOT LIKE 'owner\_%') OR public.is_owner((select auth.uid())));

-- ---------- Assign the owner ----------
DO $$ DECLARE u uuid; BEGIN
  SELECT id INTO u FROM auth.users WHERE lower(email)='nuevpro2020@gmail.com';
  IF u IS NOT NULL THEN
    DELETE FROM public.user_roles WHERE user_id=u;
    INSERT INTO public.user_roles(user_id, role) VALUES (u, 'owner');
    DELETE FROM public.campaign_members WHERE user_id=u;
  END IF;
END $$;
