-- 1) Campaign & Country custom icons and logo URLs
ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS icon text;

ALTER TABLE public.countries
  ADD COLUMN IF NOT EXISTS logo_url text,
  ADD COLUMN IF NOT EXISTS icon text;

-- 2) Course assignment / visibility permissions per role
--    Owner and super_admin default to FALSE on course_receive_* so courses do not clutter
--    their personal learning inbox while they keep full authoring, management and analytics access.
DO $$
DECLARE
  r record;
  act text;
  is_exec boolean;
BEGIN
  FOR r IN SELECT key FROM public.roles LOOP
    is_exec := r.key IN ('owner', 'super_admin');
    FOREACH act IN ARRAY ARRAY['course_receive_assigned', 'course_receive_institutional', 'course_receive_catalog'] LOOP
      INSERT INTO public.role_permissions (role, action, allowed)
      VALUES (r.key::public.app_role, act, NOT is_exec)
      ON CONFLICT (role, action) DO NOTHING;
    END LOOP;
    INSERT INTO public.role_permissions (role, action, allowed)
    VALUES (
      r.key::public.app_role,
      'course_assign_roles',
      r.key IN ('owner', 'super_admin', 'admin', 'gerente', 'formador', 'supervisor')
    )
    ON CONFLICT (role, action) DO NOTHING;
  END LOOP;
END $$;

-- 3) Update has_permission so course_receive_* actions always evaluate the explicit matrix
--    (never auto-forced to true for super_admin / owner).
CREATE OR REPLACE FUNCTION public.has_permission(_user_id uuid, _action text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select case
    when _action like 'owner\_%' then public.is_owner(_user_id)
    when _action like 'course\_receive\_%' then exists (
      select 1 from public.user_roles ur
      left join public.role_permissions rp on rp.role = ur.role and rp.action = _action
      left join public.tenant_role_permissions tp on tp.role = ur.role and tp.action = _action and tp.tenant_id = public.user_tenant(_user_id)
      where ur.user_id = _user_id and coalesce(tp.allowed, rp.allowed, false)
    )
    else (
      public.has_role(_user_id, 'super_admin') or public.is_owner(_user_id) or exists (
        select 1 from public.user_roles ur
        left join public.role_permissions rp on rp.role = ur.role and rp.action = _action
        left join public.tenant_role_permissions tp on tp.role = ur.role and tp.action = _action and tp.tenant_id = public.user_tenant(_user_id)
        where ur.user_id = _user_id and coalesce(tp.allowed, rp.allowed, false)
      )
    )
  end
$$;

-- 4) Allow super_admin / owner to toggle course_receive_* even on super_admin / owner rows in role_permissions & tenant overrides.
DROP POLICY IF EXISTS "perm manage insert" ON public.role_permissions;
DROP POLICY IF EXISTS "perm manage update" ON public.role_permissions;

CREATE POLICY "perm manage insert" ON public.role_permissions FOR INSERT TO authenticated
  WITH CHECK (
    public.has_permission(auth.uid(), 'tab_permisos')
    AND (
      role::text NOT IN ('super_admin', 'owner')
      OR (action LIKE 'course\_receive\_%' AND (public.has_role(auth.uid(), 'super_admin') OR public.is_owner(auth.uid())))
    )
  );

CREATE POLICY "perm manage update" ON public.role_permissions FOR UPDATE TO authenticated
  USING (
    public.has_permission(auth.uid(), 'tab_permisos')
    AND (
      role::text NOT IN ('super_admin', 'owner')
      OR (action LIKE 'course\_receive\_%' AND (public.has_role(auth.uid(), 'super_admin') OR public.is_owner(auth.uid())))
    )
  )
  WITH CHECK (
    public.has_permission(auth.uid(), 'tab_permisos')
    AND (
      role::text NOT IN ('super_admin', 'owner')
      OR (action LIKE 'course\_receive\_%' AND (public.has_role(auth.uid(), 'super_admin') OR public.is_owner(auth.uid())))
    )
  );

-- Exclude course_receive_* (learning inbox preferences) from privilege-escalation check in role_within
CREATE OR REPLACE FUNCTION public.role_within(_actor uuid, _role app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select case when _role='owner' then public.is_owner(_actor) else (
    public.has_role(_actor,'super_admin') or (_role <> 'super_admin' and not exists(
      select 1 from public.role_permissions rp
      left join public.tenant_role_permissions tp on tp.role=rp.role and tp.action=rp.action and tp.tenant_id=public.user_tenant(_actor)
      where rp.role=_role
        and rp.action NOT LIKE 'course\_receive\_%'
        and coalesce(tp.allowed, rp.allowed)
        and not public.has_permission(_actor,rp.action)))) end
$$;

-- Allow configuring course_receive_* on any role (including super_admin/owner for super_admin/owner actors)
-- and let tenant admins toggle course_receive_* for subordinate roles even if they themselves opt out of receiving courses.
CREATE OR REPLACE FUNCTION public.set_tenant_permission(_tenant uuid, _role app_role, _action text, _allowed boolean)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE me uuid := auth.uid(); sup boolean := public.has_role(auth.uid(),'super_admin');
BEGIN
  IF _role IN ('super_admin','owner') AND NOT (_action LIKE 'course\_receive\_%' AND sup) THEN
    RAISE EXCEPTION 'Ese rol no se configura por cuenta';
  END IF;
  IF _action LIKE 'owner\_%' THEN RAISE EXCEPTION 'Permiso reservado de la plataforma'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.role_permissions WHERE action=_action) THEN RAISE EXCEPTION 'Acción desconocida'; END IF;
  IF NOT sup THEN
    IF NOT public.has_permission(me,'tab_permisos') OR public.user_tenant(me) IS DISTINCT FROM _tenant THEN RAISE EXCEPTION 'No puedes cambiar permisos de esta cuenta'; END IF;
    IF EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=me AND role=_role) THEN RAISE EXCEPTION 'No puedes cambiar los permisos de tu propio rol'; END IF;
    IF NOT public.role_within(me,_role) THEN RAISE EXCEPTION 'Ese rol tiene permisos superiores a los tuyos'; END IF;
    IF coalesce(_allowed,false) AND NOT (_action LIKE 'course\_receive\_%') AND NOT public.has_permission(me,_action) THEN
      RAISE EXCEPTION 'No puedes conceder un permiso que no tienes';
    END IF;
  END IF;
  IF _allowed IS NULL THEN
    DELETE FROM public.tenant_role_permissions WHERE tenant_id=_tenant AND role=_role AND action=_action;
  ELSE
    INSERT INTO public.tenant_role_permissions(tenant_id,role,action,allowed,updated_by) VALUES(_tenant,_role,_action,_allowed,me)
    ON CONFLICT (tenant_id,role,action) DO UPDATE SET allowed=EXCLUDED.allowed, updated_by=me, updated_at=now();
  END IF;
END $function$;

-- 5) Ensure new dynamically created roles receive course_receive_* enabled by default
CREATE OR REPLACE FUNCTION public.create_role(_label text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  _key text;
BEGIN
  IF NOT public.has_permission(auth.uid(), 'tab_permisos') THEN RAISE EXCEPTION 'No autorizado'; END IF;
  _key := regexp_replace(lower(trim(coalesce(_label, ''))), '[^a-z0-9]+', '_', 'g');
  _key := trim(both '_' from _key);
  IF length(_key) < 2 THEN RAISE EXCEPTION 'El nombre del rol necesita al menos 2 letras'; END IF;
  IF EXISTS (SELECT 1 FROM public.roles WHERE key = _key) THEN RAISE EXCEPTION 'Ya existe un rol con ese nombre'; END IF;
  EXECUTE format('ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS %L', _key);
  INSERT INTO public.roles(key, label, is_system, sort)
  VALUES (_key, left(trim(_label), 60), false, (SELECT coalesce(max(sort), 10) + 1 FROM public.roles));
  INSERT INTO public.role_permissions(role, action, allowed)
  VALUES
    (_key::public.app_role, 'course_receive_assigned', true),
    (_key::public.app_role, 'course_receive_institutional', true),
    (_key::public.app_role, 'course_receive_catalog', true),
    (_key::public.app_role, 'course_assign_roles', false)
  ON CONFLICT (role, action) DO NOTHING;
  RETURN _key;
END $$;
