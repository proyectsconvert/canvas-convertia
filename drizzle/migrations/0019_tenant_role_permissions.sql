CREATE TABLE IF NOT EXISTS public.tenant_role_permissions (
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  role app_role NOT NULL,
  action text NOT NULL,
  allowed boolean NOT NULL,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, role, action),
  CHECK (role <> 'super_admin')
);
GRANT SELECT ON public.tenant_role_permissions TO authenticated;
GRANT ALL ON public.tenant_role_permissions TO service_role;
ALTER TABLE public.tenant_role_permissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tenant perms read" ON public.tenant_role_permissions FOR SELECT TO authenticated USING (public.can_access_tenant(auth.uid(), tenant_id));

-- Effective permission: the account's own override wins over the global template.
CREATE OR REPLACE FUNCTION public.has_permission(_user_id uuid, _action text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select public.has_role(_user_id,'super_admin') or exists (
    select 1 from public.user_roles ur
    left join public.role_permissions rp on rp.role=ur.role and rp.action=_action
    left join public.tenant_role_permissions tp on tp.role=ur.role and tp.action=_action and tp.tenant_id=public.user_tenant(_user_id)
    where ur.user_id=_user_id and coalesce(tp.allowed, rp.allowed, false))
$$;

-- Account-scoped change. Nobody grants an action they lack, edits a role above their own, or edits their own role.
CREATE OR REPLACE FUNCTION public.set_tenant_permission(_tenant uuid, _role app_role, _action text, _allowed boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE me uuid := auth.uid(); sup boolean := public.has_role(auth.uid(),'super_admin');
BEGIN
  IF _role='super_admin' THEN RAISE EXCEPTION 'El súper administrador no se configura por cuenta'; END IF;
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
END $$;
REVOKE ALL ON FUNCTION public.set_tenant_permission(uuid,app_role,text,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_tenant_permission(uuid,app_role,text,boolean) TO authenticated;