CREATE OR REPLACE FUNCTION public.role_within(_actor uuid, _role app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select public.has_role(_actor,'super_admin') or (_role <> 'super_admin' and not exists(
    select 1 from public.role_permissions rp
    left join public.tenant_role_permissions tp on tp.role=rp.role and tp.action=rp.action and tp.tenant_id=public.user_tenant(_actor)
    where rp.role=_role and coalesce(tp.allowed, rp.allowed) and not public.has_permission(_actor,rp.action)))
$$;