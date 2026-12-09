-- Seeds permission actions referenced by RLS/UI (tab_certificaciones, tab_paises, sign_certificates)
-- that no earlier migration inserted; my_permissions() only returns actions present in role_permissions.
INSERT INTO public.role_permissions(role, action, allowed)
SELECT r::public.app_role, a, r = ANY(allowed_roles)
FROM (VALUES
  ('tab_certificaciones', ARRAY['super_admin','admin','gerente','formador','supervisor','analista','docente']),
  ('tab_paises',          ARRAY['super_admin','admin']),
  ('sign_certificates',   ARRAY['super_admin','admin','gerente','formador','docente'])
) AS v(a, allowed_roles)
CROSS JOIN unnest(enum_range(NULL::public.app_role)::text[]) AS r
ON CONFLICT (role, action) DO NOTHING;
