-- Saved user signatures, custom signer name/role (never leaking 'Owner'),
-- bulk signing RPC, server-side pending pagination, and public signature images.

-- 1) Reusable saved signatures per user (drawn, typed or uploaded image).
CREATE TABLE IF NOT EXISTS public.user_signatures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  label text NOT NULL,
  signer_name text NOT NULL,
  signer_role text NOT NULL,
  image text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT user_signatures_image_chk CHECK (image LIKE 'data:image/png;base64,%' AND length(image) < 400000),
  CONSTRAINT user_signatures_label_chk CHECK (length(trim(label)) BETWEEN 1 AND 80),
  CONSTRAINT user_signatures_name_chk CHECK (length(trim(signer_name)) BETWEEN 2 AND 120),
  CONSTRAINT user_signatures_role_chk CHECK (length(trim(signer_role)) BETWEEN 2 AND 80)
);

CREATE INDEX IF NOT EXISTS user_signatures_user_idx ON public.user_signatures (user_id, is_default DESC, created_at DESC);

ALTER TABLE public.user_signatures ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_signatures own" ON public.user_signatures;
CREATE POLICY "user_signatures own" ON public.user_signatures
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

-- 2) Stamp signature trigger: honor explicit custom signer_name & signer_role for responsables,
--    and never leak technical roles ('owner', 'super_admin') as fallback.
CREATE OR REPLACE FUNCTION public.stamp_signature()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  prof_name text;
  fallback_role text;
BEGIN
  SELECT full_name INTO prof_name FROM public.profiles WHERE id = NEW.signer_id;
  IF NEW.kind = 'participante' THEN
    NEW.signer_name := coalesce(nullif(left(trim(coalesce(prof_name, '')), 120), ''), 'Participante');
    NEW.signer_role := 'Participante';
  ELSE
    NEW.signer_name := coalesce(
      nullif(left(trim(coalesce(NEW.signer_name, '')), 120), ''),
      nullif(left(trim(coalesce(prof_name, '')), 120), ''),
      'Responsable'
    );
    IF nullif(left(trim(coalesce(NEW.signer_role, '')), 80), '') IS NOT NULL THEN
      NEW.signer_role := left(trim(NEW.signer_role), 80);
    ELSE
      SELECT r.label INTO fallback_role
      FROM public.user_roles ur
      JOIN public.roles r ON r.key = ur.role::text
      WHERE ur.user_id = NEW.signer_id
        AND r.key NOT IN ('owner', 'super_admin')
      ORDER BY r.sort
      LIMIT 1;
      NEW.signer_role := coalesce(nullif(fallback_role, ''), 'Responsable de formación');
    END IF;
  END IF;
  NEW.signed_at := now();
  RETURN NEW;
END $$;

-- 3) Bulk sign RPC: sign multiple eligible certificates at once using a saved or custom signature.
CREATE OR REPLACE FUNCTION public.bulk_sign_certificates(
  _certificate_ids uuid[],
  _image text,
  _signer_name text DEFAULT NULL,
  _signer_role text DEFAULT NULL
)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  cid uuid;
  signed_count int := 0;
  ok boolean;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'No autenticado'; END IF;
  IF NOT public.has_permission(uid, 'sign_certificates') THEN
    RAISE EXCEPTION 'No tienes permiso para firmar certificados';
  END IF;
  IF _image IS NULL OR _image NOT LIKE 'data:image/png;base64,%' OR length(_image) >= 400000 THEN
    RAISE EXCEPTION 'Imagen de firma inválida';
  END IF;
  IF _certificate_ids IS NULL OR array_length(_certificate_ids, 1) IS NULL THEN
    RETURN 0;
  END IF;
  IF array_length(_certificate_ids, 1) > 200 THEN
    RAISE EXCEPTION 'Puedes firmar hasta 200 certificados por lote';
  END IF;

  FOREACH cid IN ARRAY _certificate_ids LOOP
    SELECT EXISTS (
      SELECT 1 FROM public.certificates ce
      WHERE ce.id = cid
        AND ce.status = 'vigente'
        AND ce.user_id <> uid
        AND public.can_view_user(uid, ce.user_id)
        AND public.course_scope(uid, ce.course_id)
    ) INTO ok;

    IF ok THEN
      INSERT INTO public.certificate_signatures (certificate_id, signer_id, signer_name, signer_role, kind, image)
      VALUES (cid, uid, coalesce(_signer_name, ''), coalesce(_signer_role, ''), 'responsable', _image)
      ON CONFLICT (certificate_id, signer_id) DO NOTHING;
      IF FOUND THEN signed_count := signed_count + 1; END IF;
    END IF;
  END LOOP;

  RETURN signed_count;
END $$;

REVOKE ALL ON FUNCTION public.bulk_sign_certificates(uuid[], text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bulk_sign_certificates(uuid[], text, text, text) TO authenticated;

-- 4) Restore signature images in public verify_certificate so /verificar/:code renders signed certificates accurately.
CREATE OR REPLACE FUNCTION public.verify_certificate(_code text)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
 SELECT jsonb_build_object(
   'name', coalesce(ce.design_snapshot->>'name', p.full_name),
   'course', coalesce(ce.design_snapshot->>'course', c.title),
   'issued_at', ce.issued_at,
   'code', ce.code,
   'snapshot', ce.design_snapshot,
   'status', CASE WHEN ce.status='revocado' THEN 'revocado' WHEN ce.expires_at IS NOT NULL AND ce.expires_at<now() THEN 'vencido' ELSE 'vigente' END,
   'revoked_at', ce.revoked_at,
   'expires_at', ce.expires_at,
   'signatures', coalesce((
     SELECT jsonb_agg(
       jsonb_build_object(
         'name', s.signer_name,
         'role', s.signer_role,
         'kind', s.kind,
         'image', s.image,
         'signed_at', s.signed_at
       ) ORDER BY s.signed_at
     ) FROM public.certificate_signatures s WHERE s.certificate_id = ce.id
   ), '[]'::jsonb),
   'participant_signed', EXISTS(SELECT 1 FROM public.certificate_signatures s WHERE s.certificate_id = ce.id AND s.kind = 'participante'),
   'responsible_signed', EXISTS(SELECT 1 FROM public.certificate_signatures s WHERE s.certificate_id = ce.id AND s.kind <> 'participante')
 )
 FROM public.certificates ce
 JOIN public.profiles p ON p.id = ce.user_id
 JOIN public.courses c ON c.id = ce.course_id
 WHERE ce.code = upper(trim(_code))
$function$;

-- 5) Seed 5 curated certificate templates for every existing tenant that does not have them yet.
DO $$
DECLARE
  t record;
BEGIN
  FOR t IN SELECT id, system_name, identity FROM public.tenants LOOP
    INSERT INTO public.certificate_templates (name, design, is_default, tenant_id)
    SELECT v.name, v.design, false, t.id
    FROM (VALUES
      ('Ejecutiva Clásica', jsonb_build_object(
        'layout', 'classic', 'palette', 'forest', 'font', 'serif', 'signatureSlots', 2, 'useIdentityColors', false,
        'heading', 'Certificado de aprobación',
        'body', 'Por haber completado y aprobado satisfactoriamente el programa de formación',
        'signer', 'Dirección de Formación', 'role', 'Gerente de operaciones',
        'institutionName', coalesce(t.system_name, 'Campus Vivo')
      )),
      ('Moderna Tecnológica', jsonb_build_object(
        'layout', 'modern', 'palette', 'teal', 'font', 'sans', 'signatureSlots', 2, 'useIdentityColors', false,
        'heading', 'CERTIFICACIÓN PROFESIONAL',
        'body', 'Acreditamos la finalización sobresaliente del programa especializado',
        'signer', 'Liderazgo Operativo', 'role', 'Supervisor de operaciones',
        'institutionName', coalesce(t.system_name, 'Campus Vivo')
      )),
      ('Excelencia Dorada', jsonb_build_object(
        'layout', 'elegant', 'palette', 'gold', 'font', 'serif', 'signatureSlots', 3, 'useIdentityColors', false,
        'heading', 'Diploma de Excelencia',
        'body', 'En reconocimiento a su destacado desempeño y dominio de competencias en',
        'signer', 'Comité de Certificación', 'role', 'Gerente de operaciones',
        'institutionName', coalesce(t.system_name, 'Campus Vivo')
      )),
      ('Geométrica Corporativa', jsonb_build_object(
        'layout', 'geometric', 'palette', 'coral', 'font', 'sans', 'signatureSlots', 2, 'useIdentityColors', false,
        'heading', 'Certificado de Competencias',
        'body', 'Certifica que ha cumplido con todos los estándares operativos de',
        'signer', 'Equipo de Entrenamiento', 'role', 'Formador',
        'institutionName', coalesce(t.system_name, 'Campus Vivo')
      )),
      ('Minimalista Premium', jsonb_build_object(
        'layout', 'minimal', 'palette', 'ink', 'font', 'sans', 'signatureSlots', 1, 'useIdentityColors', false,
        'heading', 'Constancia de Formación',
        'body', 'Se deja constancia de la aprobación integral del programa',
        'signer', 'Coordinación Académica', 'role', 'Coordinador de formación',
        'institutionName', coalesce(t.system_name, 'Campus Vivo')
      ))
    ) AS v(name, design)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.certificate_templates ct
      WHERE ct.tenant_id = t.id AND lower(ct.name) = lower(v.name)
    );
  END LOOP;
END $$;
