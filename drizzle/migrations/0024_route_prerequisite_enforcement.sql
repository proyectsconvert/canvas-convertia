CREATE OR REPLACE FUNCTION public.stage_done(_user uuid, _st jsonb) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN _st->>'kind'='declaration'
    THEN EXISTS(SELECT 1 FROM public.stage_acceptances a WHERE a.stage_id=(_st->>'id')::uuid AND a.user_id=_user AND a.version=(_st->>'declaration_version')::int)
    ELSE jsonb_array_length(coalesce(_st->'courses','[]'::jsonb))>0 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(_st->'courses') c WHERE NOT public.course_complete(_user,c::uuid)) END
$$;

-- Política: un curso es libre si no figura en ninguna ruta publicada accesible para la persona.
-- Si figura, está abierto cuando en al menos una de esas rutas todas las etapas obligatorias anteriores están cumplidas.
-- Quien puede editar el curso o hacer seguimiento (staff) no queda bloqueado.
CREATE OR REPLACE FUNCTION public.course_route_open(_user uuid, _course uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; st jsonb; listed boolean:=false; ok boolean;
BEGIN
  IF _user IS NULL THEN RETURN false; END IF;
  IF public.is_staff(_user) OR public.can_modify_course(_user,_course) THEN RETURN true; END IF;
  FOR r IN SELECT cr.campaign_id, cr.published_snapshot FROM public.campaign_routes cr
           WHERE cr.status='published' AND cr.published_snapshot IS NOT NULL
             AND public.can_access_campaign(_user,cr.campaign_id)
             AND EXISTS(SELECT 1 FROM jsonb_array_elements(cr.published_snapshot) s, jsonb_array_elements_text(coalesce(s->'courses','[]'::jsonb)) c WHERE c=_course::text) LOOP
    listed:=true; ok:=true;
    FOR st IN SELECT value FROM jsonb_array_elements(r.published_snapshot) LOOP
      EXIT WHEN EXISTS(SELECT 1 FROM jsonb_array_elements_text(coalesce(st->'courses','[]'::jsonb)) c WHERE c=_course::text);
      IF coalesce((st->>'required')::boolean,true) AND NOT public.stage_done(_user,st) THEN ok:=false; EXIT; END IF;
    END LOOP;
    IF ok THEN RETURN true; END IF;
  END LOOP;
  RETURN NOT listed;
END $$;

CREATE OR REPLACE FUNCTION public.guard_route_sequence() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE cid uuid;
BEGIN
  IF TG_TABLE_NAME='lesson_progress' THEN
    SELECT m.course_id INTO cid FROM public.lessons l JOIN public.course_modules m ON m.id=l.module_id WHERE l.id=NEW.lesson_id;
  ELSE cid:=NEW.course_id; END IF;
  IF NOT public.course_route_open(NEW.user_id,cid) THEN
    RAISE EXCEPTION 'Este curso se habilita al completar las etapas obligatorias anteriores de la ruta' USING ERRCODE='42501';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS route_sequence_lp ON public.lesson_progress;
CREATE TRIGGER route_sequence_lp BEFORE INSERT ON public.lesson_progress FOR EACH ROW EXECUTE FUNCTION public.guard_route_sequence();
DROP TRIGGER IF EXISTS route_sequence_qs ON public.quiz_sessions;
CREATE TRIGGER route_sequence_qs BEFORE INSERT OR UPDATE ON public.quiz_sessions FOR EACH ROW EXECUTE FUNCTION public.guard_route_sequence();
DROP TRIGGER IF EXISTS route_sequence_qa ON public.quiz_attempts;
CREATE TRIGGER route_sequence_qa BEFORE INSERT ON public.quiz_attempts FOR EACH ROW EXECUTE FUNCTION public.guard_route_sequence();

-- Publicación: etapas obligatorias de cursos deben tener cursos publicados, de la misma campaña y con contenido.
CREATE OR REPLACE FUNCTION public.guard_route_publish() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE st jsonb; c text; n int:=0; co record;
BEGIN
  IF NEW.status<>'published' OR NEW.published_snapshot IS NULL OR NEW.published_snapshot IS NOT DISTINCT FROM OLD.published_snapshot AND OLD.status='published' THEN RETURN NEW; END IF;
  FOR st IN SELECT value FROM jsonb_array_elements(NEW.published_snapshot) LOOP
    n:=n+1;
    IF st->>'kind'='declaration' THEN
      IF length(trim(coalesce(st->>'declaration_text','')))=0 THEN RAISE EXCEPTION 'La etapa % no tiene texto de declaración',n; END IF;
      CONTINUE;
    END IF;
    IF coalesce((st->>'required')::boolean,true) AND jsonb_array_length(coalesce(st->'courses','[]'::jsonb))=0 THEN RAISE EXCEPTION 'La etapa obligatoria % no tiene cursos',n; END IF;
    FOR c IN SELECT jsonb_array_elements_text(coalesce(st->'courses','[]'::jsonb)) LOOP
      SELECT id,status,campaign_id INTO co FROM public.courses WHERE id=c::uuid;
      IF co IS NULL OR co.campaign_id IS DISTINCT FROM NEW.campaign_id THEN RAISE EXCEPTION 'La etapa % incluye un curso que no pertenece a esta campaña',n; END IF;
      IF coalesce((st->>'required')::boolean,true) THEN
        IF co.status<>'published' THEN RAISE EXCEPTION 'La etapa obligatoria % incluye un curso sin publicar',n; END IF;
        IF NOT EXISTS(SELECT 1 FROM public.lessons l JOIN public.course_modules m ON m.id=l.module_id WHERE m.course_id=co.id)
           AND NOT EXISTS(SELECT 1 FROM public.quiz_questions q WHERE q.course_id=co.id) THEN RAISE EXCEPTION 'La etapa obligatoria % incluye un curso sin contenido',n; END IF;
      END IF;
    END LOOP;
  END LOOP;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS zz_route_publish_guard ON public.campaign_routes;
CREATE TRIGGER zz_route_publish_guard BEFORE INSERT OR UPDATE ON public.campaign_routes FOR EACH ROW EXECUTE FUNCTION public.guard_route_publish();

REVOKE EXECUTE ON FUNCTION public.guard_route_sequence() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_route_publish() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.course_route_open(uuid,uuid) TO authenticated;