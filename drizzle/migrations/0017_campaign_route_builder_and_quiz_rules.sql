-- Campaign route builder: per-campaign stages with explicit course links, versioned saves.
CREATE TABLE public.campaign_routes (
  campaign_id uuid PRIMARY KEY REFERENCES public.campaigns(id) ON DELETE CASCADE,
  tenant_id uuid REFERENCES public.tenants(id),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  version integer NOT NULL DEFAULT 0,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz
);
CREATE TABLE public.campaign_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  tenant_id uuid REFERENCES public.tenants(id),
  position integer NOT NULL DEFAULT 0,
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
  kind text NOT NULL DEFAULT 'course' CHECK (kind IN ('course','declaration')),
  required boolean NOT NULL DEFAULT true,
  archived boolean NOT NULL DEFAULT false,
  declaration_text text NOT NULL DEFAULT '' CHECK (length(declaration_text) <= 8000),
  declaration_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX campaign_stages_campaign_idx ON public.campaign_stages(campaign_id, position);
CREATE TABLE public.campaign_stage_courses (
  stage_id uuid NOT NULL REFERENCES public.campaign_stages(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  PRIMARY KEY (stage_id, course_id)
);
CREATE TABLE public.stage_acceptances (
  stage_id uuid NOT NULL REFERENCES public.campaign_stages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  version integer NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (stage_id, user_id, version)
);

GRANT SELECT ON public.campaign_routes, public.campaign_stages, public.campaign_stage_courses, public.stage_acceptances TO authenticated;
GRANT ALL ON public.campaign_routes, public.campaign_stages, public.campaign_stage_courses, public.stage_acceptances TO service_role;
ALTER TABLE public.campaign_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_stage_courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stage_acceptances ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.can_view_route(_user uuid, _campaign uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 SELECT public.can_access_campaign(_user,_campaign) AND (public.has_permission(_user,'configure_campaign') OR EXISTS(SELECT 1 FROM public.campaign_routes r WHERE r.campaign_id=_campaign AND r.status='published')) $$;

CREATE POLICY "route read" ON public.campaign_routes FOR SELECT TO authenticated USING (public.can_view_route(auth.uid(),campaign_id));
CREATE POLICY "stage read" ON public.campaign_stages FOR SELECT TO authenticated USING (public.can_view_route(auth.uid(),campaign_id) AND (NOT archived OR public.has_permission(auth.uid(),'configure_campaign')));
CREATE POLICY "stage course read" ON public.campaign_stage_courses FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.campaign_stages s WHERE s.id=stage_id AND public.can_view_route(auth.uid(),s.campaign_id)));
CREATE POLICY "acceptance read" ON public.stage_acceptances FOR SELECT TO authenticated USING (user_id=auth.uid() OR EXISTS(SELECT 1 FROM public.campaign_stages s WHERE s.id=stage_id AND public.can_access_campaign(auth.uid(),s.campaign_id) AND public.is_staff(auth.uid())));

INSERT INTO public.role_permissions(role,action,allowed)
SELECT r::public.app_role,'configure_campaign',true FROM unnest(ARRAY['super_admin','admin']) r
WHERE NOT EXISTS(SELECT 1 FROM public.role_permissions p WHERE p.role=r::public.app_role AND p.action='configure_campaign');
INSERT INTO public.role_permissions(role,action,allowed)
SELECT k.key::public.app_role,'configure_campaign',false FROM public.roles k
WHERE k.key NOT IN ('super_admin','admin') AND NOT EXISTS(SELECT 1 FROM public.role_permissions p WHERE p.role::text=k.key AND p.action='configure_campaign');

-- Transactional save with optimistic concurrency. Missing stages are archived, never deleted.
CREATE OR REPLACE FUNCTION public.save_campaign_route(_campaign uuid, _expected_version integer, _stages jsonb, _publish boolean)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE tid uuid; cur int; s jsonb; sid uuid; pos int:=0; keep uuid[]:='{}'; cid uuid; cpos int; old_text text; nv int;
BEGIN
 IF NOT public.has_permission(auth.uid(),'configure_campaign') OR NOT public.can_access_campaign(auth.uid(),_campaign) THEN RAISE EXCEPTION 'No tienes permiso para configurar esta campaña'; END IF;
 SELECT tenant_id INTO tid FROM public.campaigns WHERE id=_campaign;
 INSERT INTO public.campaign_routes(campaign_id,tenant_id) VALUES(_campaign,tid) ON CONFLICT DO NOTHING;
 SELECT version INTO cur FROM public.campaign_routes WHERE campaign_id=_campaign FOR UPDATE;
 IF cur<>_expected_version THEN RAISE EXCEPTION 'Otra persona guardó cambios en esta ruta; recarga para ver la versión actual'; END IF;
 IF jsonb_typeof(_stages)<>'array' OR jsonb_array_length(_stages)>40 THEN RAISE EXCEPTION 'Lista de etapas inválida'; END IF;
 FOR s IN SELECT value FROM jsonb_array_elements(_stages) LOOP
  pos:=pos+1; sid:=nullif(s->>'id','')::uuid;
  IF length(trim(coalesce(s->>'title','')))=0 THEN RAISE EXCEPTION 'La etapa % no tiene título',pos; END IF;
  IF coalesce(s->>'kind','course') NOT IN ('course','declaration') THEN RAISE EXCEPTION 'Tipo de etapa no disponible'; END IF;
  IF sid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.campaign_stages WHERE id=sid AND campaign_id=_campaign) THEN RAISE EXCEPTION 'Etapa de otra campaña'; END IF;
  IF sid IS NULL THEN
   INSERT INTO public.campaign_stages(campaign_id,tenant_id,position,title,description,kind,required,declaration_text)
   VALUES(_campaign,tid,pos,trim(s->>'title'),coalesce(s->>'description',''),coalesce(s->>'kind','course'),coalesce((s->>'required')::boolean,true),coalesce(s->>'declaration_text','')) RETURNING id INTO sid;
  ELSE
   SELECT declaration_text,declaration_version INTO old_text,nv FROM public.campaign_stages WHERE id=sid;
   UPDATE public.campaign_stages SET position=pos,title=trim(s->>'title'),description=coalesce(s->>'description',''),kind=coalesce(s->>'kind','course'),required=coalesce((s->>'required')::boolean,true),archived=coalesce((s->>'archived')::boolean,false),declaration_text=coalesce(s->>'declaration_text',''),
    declaration_version=CASE WHEN old_text IS DISTINCT FROM coalesce(s->>'declaration_text','') THEN nv+1 ELSE nv END WHERE id=sid;
  END IF;
  keep:=array_append(keep,sid);
  DELETE FROM public.campaign_stage_courses WHERE stage_id=sid;
  cpos:=0;
  FOR cid IN SELECT (value#>>'{}')::uuid FROM jsonb_array_elements(coalesce(s->'courses','[]'::jsonb)) LOOP
   cpos:=cpos+1;
   IF NOT EXISTS(SELECT 1 FROM public.courses c WHERE c.id=cid AND c.campaign_id=_campaign AND c.tenant_id IS NOT DISTINCT FROM tid AND NOT c.is_template) THEN RAISE EXCEPTION 'Un curso vinculado no pertenece a esta campaña'; END IF;
   INSERT INTO public.campaign_stage_courses(stage_id,course_id,position) VALUES(sid,cid,cpos) ON CONFLICT DO NOTHING;
  END LOOP;
  IF _publish AND NOT coalesce((s->>'archived')::boolean,false) THEN
   IF coalesce(s->>'kind','course')='course' AND cpos=0 THEN RAISE EXCEPTION 'La etapa "%" no tiene cursos vinculados',s->>'title'; END IF;
   IF s->>'kind'='declaration' AND length(trim(coalesce(s->>'declaration_text','')))<10 THEN RAISE EXCEPTION 'La declaración "%" no tiene texto',s->>'title'; END IF;
  END IF;
 END LOOP;
 UPDATE public.campaign_stages SET archived=true WHERE campaign_id=_campaign AND NOT (id=ANY(keep));
 IF _publish AND NOT EXISTS(SELECT 1 FROM public.campaign_stages WHERE campaign_id=_campaign AND NOT archived) THEN RAISE EXCEPTION 'No se puede publicar una ruta sin etapas'; END IF;
 UPDATE public.campaign_routes SET version=version+1,updated_by=auth.uid(),updated_at=now(),status=CASE WHEN _publish THEN 'published' ELSE status END,published_at=CASE WHEN _publish THEN now() ELSE published_at END WHERE campaign_id=_campaign;
 RETURN cur+1;
END $$;

CREATE OR REPLACE FUNCTION public.unpublish_campaign_route(_campaign uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN IF NOT public.has_permission(auth.uid(),'configure_campaign') OR NOT public.can_access_campaign(auth.uid(),_campaign) THEN RAISE EXCEPTION 'No autorizado'; END IF;
UPDATE public.campaign_routes SET status='draft',version=version+1,updated_by=auth.uid(),updated_at=now() WHERE campaign_id=_campaign; END $$;

CREATE OR REPLACE FUNCTION public.accept_stage(_stage uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE st record; BEGIN SELECT * INTO st FROM public.campaign_stages WHERE id=_stage AND kind='declaration' AND NOT archived;
IF st IS NULL OR NOT EXISTS(SELECT 1 FROM public.campaign_routes r WHERE r.campaign_id=st.campaign_id AND r.status='published') OR NOT public.can_access_campaign(auth.uid(),st.campaign_id) THEN RAISE EXCEPTION 'Declaración no disponible'; END IF;
INSERT INTO public.stage_acceptances(stage_id,user_id,version) VALUES(_stage,auth.uid(),st.declaration_version) ON CONFLICT DO NOTHING; END $$;

-- General campaign settings: name by configurators; country only super_admin. Account moves stay blocked.
CREATE OR REPLACE FUNCTION public.update_campaign_general(_campaign uuid, _name text, _country text, _active boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c record; BEGIN SELECT * INTO c FROM public.campaigns WHERE id=_campaign;
IF c IS NULL OR NOT public.has_permission(auth.uid(),'configure_campaign') OR NOT public.can_access_campaign(auth.uid(),_campaign) THEN RAISE EXCEPTION 'No autorizado'; END IF;
IF length(trim(_name)) NOT BETWEEN 2 AND 80 THEN RAISE EXCEPTION 'Nombre inválido'; END IF;
IF (_country IS DISTINCT FROM c.country_code OR _active IS DISTINCT FROM c.active) AND NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'Solo el súper administrador cambia el país o el estado de una campaña'; END IF;
IF NOT EXISTS(SELECT 1 FROM public.countries WHERE code=_country) THEN RAISE EXCEPTION 'País no válido'; END IF;
UPDATE public.campaigns SET name=trim(_name),country_code=_country,active=_active WHERE id=_campaign; END $$;

REVOKE ALL ON FUNCTION public.save_campaign_route(uuid,integer,jsonb,boolean), public.unpublish_campaign_route(uuid), public.accept_stage(uuid), public.update_campaign_general(uuid,text,text,boolean) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.save_campaign_route(uuid,integer,jsonb,boolean), public.unpublish_campaign_route(uuid), public.accept_stage(uuid), public.update_campaign_general(uuid,text,text,boolean), public.can_view_route(uuid,uuid) TO authenticated;

-- F21/F22: certificates require all lessons; answer keys only revealed after passing or exhausting attempts.
CREATE OR REPLACE FUNCTION public.lessons_left(_user uuid, _course uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
 SELECT count(*)::int FROM public.lessons l JOIN public.course_modules m ON m.id=l.module_id WHERE m.course_id=_course AND NOT EXISTS(SELECT 1 FROM public.lesson_progress p WHERE p.lesson_id=l.id AND p.user_id=_user) $$;

CREATE OR REPLACE FUNCTION public.submit_quiz(_course_id uuid, _answers jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$ DECLARE c record;total int;good int:=0;q record;picked int[];used int;sc int;ok boolean;res jsonb:='[]'::jsonb;cert text;started timestamptz;expired boolean:=false;reveal boolean;pending int;BEGIN
SELECT * INTO c FROM public.courses WHERE id=_course_id;IF c IS NULL OR c.status<>'published' OR NOT public.can_see_course(auth.uid(),_course_id) THEN RAISE EXCEPTION 'Curso no disponible';END IF;PERFORM pg_advisory_xact_lock(hashtext(auth.uid()::text||_course_id::text));
IF EXISTS(SELECT 1 FROM public.quiz_attempts WHERE user_id=auth.uid() AND course_id=_course_id AND passed) THEN RAISE EXCEPTION 'Ya aprobaste esta evaluación; no se puede presentar de nuevo';END IF;SELECT count(*) INTO used FROM public.quiz_attempts WHERE user_id=auth.uid() AND course_id=_course_id;IF used>=c.max_attempts THEN RAISE EXCEPTION 'Ya usaste todos los intentos permitidos';END IF;
IF c.quiz_minutes>0 THEN SELECT started_at INTO started FROM public.quiz_sessions WHERE user_id=auth.uid() AND course_id=_course_id;IF started IS NULL THEN RAISE EXCEPTION 'Inicia la evaluación primero';END IF;expired:=now()>started+make_interval(mins=>c.quiz_minutes);END IF;
SELECT count(*) INTO total FROM public.quiz_questions WHERE course_id=_course_id;IF total=0 THEN RAISE EXCEPTION 'Este curso no tiene preguntas';END IF;
FOR q IN SELECT qq.id,k.correct,k.explanation FROM public.quiz_questions qq LEFT JOIN public.quiz_answer_keys k ON k.question_id=qq.id WHERE qq.course_id=_course_id LOOP
 IF q.correct IS NULL OR cardinality(q.correct)=0 THEN RAISE EXCEPTION 'La evaluación tiene preguntas sin respuesta configurada; avisa al formador';END IF;
 SELECT coalesce(array_agg(x::int ORDER BY x::int),'{}') INTO picked FROM jsonb_array_elements_text(coalesce(_answers->(q.id::text),'[]'::jsonb)) x;ok:=NOT expired AND picked=(SELECT coalesce(array_agg(y ORDER BY y),'{}') FROM unnest(q.correct) y);IF ok THEN good:=good+1;END IF;res:=res||jsonb_build_object('question_id',q.id,'correct',ok,'answer',to_jsonb(q.correct),'explanation',q.explanation);END LOOP;
sc:=round(good*100.0/total);ok:=NOT expired AND sc>=c.pass_score;INSERT INTO public.quiz_attempts(user_id,course_id,score,passed) VALUES(auth.uid(),_course_id,sc,ok);
pending:=public.lessons_left(auth.uid(),_course_id);
IF ok THEN INSERT INTO public.learning_events(user_id,activity_key,points) VALUES(auth.uid(),'course:'||_course_id,c.xp) ON CONFLICT DO NOTHING;
 IF pending=0 THEN INSERT INTO public.certificates(user_id,course_id) VALUES(auth.uid(),_course_id) ON CONFLICT(user_id,course_id) DO NOTHING;SELECT code INTO cert FROM public.certificates WHERE user_id=auth.uid() AND course_id=_course_id;END IF;END IF;
reveal:=ok OR used+1>=c.max_attempts;
IF NOT reveal THEN res:=(SELECT coalesce(jsonb_agg(e-'answer'-'explanation'),'[]'::jsonb) FROM jsonb_array_elements(res) e);END IF;
RETURN jsonb_build_object('score',sc,'passed',ok,'results',res,'certificate',cert,'lessons_pending',pending,'revealed',reveal,'attempts_left',c.max_attempts-used-1,'expired',expired);END $function$;

-- Issue a pending certificate once the last lesson is read after passing.
CREATE OR REPLACE FUNCTION public.issue_after_lessons() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE cid uuid; BEGIN SELECT m.course_id INTO cid FROM public.lessons l JOIN public.course_modules m ON m.id=l.module_id WHERE l.id=NEW.lesson_id;
IF cid IS NOT NULL AND EXISTS(SELECT 1 FROM public.quiz_attempts WHERE user_id=NEW.user_id AND course_id=cid AND passed) AND public.lessons_left(NEW.user_id,cid)=0 THEN
 INSERT INTO public.certificates(user_id,course_id) VALUES(NEW.user_id,cid) ON CONFLICT(user_id,course_id) DO NOTHING; END IF; RETURN NEW; END $$;
DROP TRIGGER IF EXISTS lesson_issue_certificate ON public.lesson_progress;
CREATE TRIGGER lesson_issue_certificate AFTER INSERT ON public.lesson_progress FOR EACH ROW EXECUTE FUNCTION public.issue_after_lessons();

-- F46: public verification no longer exposes signature images.
CREATE OR REPLACE FUNCTION public.verify_certificate(_code text)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT jsonb_build_object('name',coalesce(ce.design_snapshot->>'name',p.full_name),'course',coalesce(ce.design_snapshot->>'course',c.title),'issued_at',ce.issued_at,'code',ce.code,'snapshot',ce.design_snapshot,
  'signatures',coalesce((SELECT jsonb_agg(jsonb_build_object('name',s.signer_name,'role',s.signer_role,'kind',s.kind,'signed_at',s.signed_at) ORDER BY s.signed_at) FROM public.certificate_signatures s WHERE s.certificate_id=ce.id),'[]'::jsonb),
  'participant_signed',EXISTS(SELECT 1 FROM public.certificate_signatures s WHERE s.certificate_id=ce.id AND s.kind='participante'))
 FROM public.certificates ce JOIN public.profiles p ON p.id=ce.user_id JOIN public.courses c ON c.id=ce.course_id WHERE ce.code=upper(trim(_code))
$function$;