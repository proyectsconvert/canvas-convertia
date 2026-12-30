-- 1) Cursos con actividad vuelven a ser editables (sin tocar lo ya respondido).
-- 2) Quiz por lección.  3) Varios archivos por lección.  4) Eliminar/archivar países y campañas.
-- Compatible con la versión anterior de la app: las claves nuevas del guardado son opcionales.

/* ---------- 1. Historial: proteger lo respondido, permitir ampliar ---------- */
CREATE OR REPLACE FUNCTION public.guard_learning_history()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE cid uuid; prior uuid; BEGIN
 IF TG_TABLE_NAME='courses' THEN
  IF TG_OP='DELETE' THEN
   IF public.course_has_activity(OLD.id) THEN RAISE EXCEPTION 'Este curso tiene actividad; conserva el historial y crea una copia para una nueva versión'; END IF;
   RETURN OLD;
  END IF;
  IF (NEW.pass_score,NEW.max_attempts,NEW.quiz_minutes,NEW.xp,NEW.kind,NEW.campaign_id,NEW.tenant_id) IS DISTINCT FROM (OLD.pass_score,OLD.max_attempts,OLD.quiz_minutes,OLD.xp,OLD.kind,OLD.campaign_id,OLD.tenant_id) AND public.course_has_activity(OLD.id) THEN RAISE EXCEPTION 'El curso tiene actividad; crea una copia para cambiar las reglas de evaluación o la campaña'; END IF;
  RETURN NEW;
 END IF;
 -- Agregar siempre es válido: no altera intentos, avances ni certificados (que guardan su propia copia).
 IF TG_OP='INSERT' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND to_jsonb(NEW)=to_jsonb(OLD) THEN RETURN NEW; END IF;

 IF TG_TABLE_NAME='course_modules' THEN
  IF TG_OP='UPDATE' AND NEW.course_id IS DISTINCT FROM OLD.course_id AND public.course_has_activity(OLD.course_id) THEN RAISE EXCEPTION 'No se puede mover un módulo con actividad a otro curso'; END IF;
 ELSIF TG_TABLE_NAME='lessons' THEN
  -- El borrado de lecciones con avance lo impide guard_course_structure.
  IF TG_OP='UPDATE' AND NEW.module_id IS DISTINCT FROM OLD.module_id THEN
   SELECT course_id INTO cid FROM public.course_modules WHERE id=NEW.module_id;
   SELECT course_id INTO prior FROM public.course_modules WHERE id=OLD.module_id;
   IF cid IS DISTINCT FROM prior AND public.course_has_activity(prior) THEN RAISE EXCEPTION 'No se puede mover una lección con actividad a otro curso'; END IF;
  END IF;
 ELSIF TG_TABLE_NAME='quiz_questions' THEN
  IF TG_OP='UPDATE' AND (NEW.course_id,NEW.qtype,NEW.options) IS DISTINCT FROM (OLD.course_id,OLD.qtype,OLD.options)
     AND EXISTS(SELECT 1 FROM public.quiz_attempts WHERE course_id=OLD.course_id) THEN
   RAISE EXCEPTION 'La pregunta % ya fue respondida; puedes corregir el enunciado o agregar preguntas nuevas, pero no cambiar sus opciones', OLD.position;
  END IF;
 ELSIF TG_TABLE_NAME='quiz_answer_keys' THEN
  IF TG_OP='DELETE' OR NEW.question_id IS DISTINCT FROM OLD.question_id OR NEW.correct IS DISTINCT FROM OLD.correct THEN
   IF EXISTS(SELECT 1 FROM public.quiz_attempts a JOIN public.quiz_questions q ON q.course_id=a.course_id WHERE q.id=OLD.question_id) THEN
    RAISE EXCEPTION 'No se puede cambiar la respuesta correcta de una pregunta que ya fue respondida; agrega una pregunta nueva';
   END IF;
  END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $function$;

/* ---------- 2. Quiz por lección ---------- */
ALTER TABLE public.lessons ADD COLUMN IF NOT EXISTS quiz_pass_score integer NOT NULL DEFAULT 70;
ALTER TABLE public.lessons ADD CONSTRAINT lessons_quiz_pass_score_check CHECK (quiz_pass_score BETWEEN 1 AND 100);

CREATE TABLE public.lesson_quiz_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id uuid NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  prompt text NOT NULL,
  qtype text NOT NULL DEFAULT 'single' CHECK (qtype IN ('single','multiple','truefalse')),
  options jsonb NOT NULL DEFAULT '[]'::jsonb
);
CREATE INDEX lesson_quiz_questions_lesson_idx ON public.lesson_quiz_questions(lesson_id, position);
-- Respuestas en tabla aparte: solo las leen los editores.
CREATE TABLE public.lesson_quiz_keys (
  question_id uuid PRIMARY KEY REFERENCES public.lesson_quiz_questions(id) ON DELETE CASCADE,
  correct integer[] NOT NULL DEFAULT '{}',
  explanation text NOT NULL DEFAULT ''
);
CREATE TABLE public.lesson_quiz_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  lesson_id uuid NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  score integer NOT NULL,
  passed boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lesson_quiz_attempts_user_idx ON public.lesson_quiz_attempts(user_id, lesson_id);

/* ---------- 3. Archivos adicionales por lección ---------- */
-- lessons.document_id sigue siendo el primer archivo; aquí van los demás.
-- id propio (no PK compuesta) para que PostgREST no vea una segunda relación lessons<->documents.
CREATE TABLE public.lesson_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id uuid NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  position integer NOT NULL DEFAULT 0,
  UNIQUE (lesson_id, document_id)
);
CREATE INDEX lesson_documents_document_idx ON public.lesson_documents(document_id);

-- Solo lectura para clientes: las escrituras pasan por save_course_structure / submit_lesson_quiz.
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['lesson_quiz_questions','lesson_quiz_keys','lesson_quiz_attempts','lesson_documents'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', t);
  EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
  EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
 END LOOP;
END $$;
-- La subconsulta a lessons aplica las reglas de visibilidad (cuenta, campaña, asignación).
CREATE POLICY "lqq read" ON public.lesson_quiz_questions FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.lessons l WHERE l.id=lesson_id));
CREATE POLICY "ld read" ON public.lesson_documents FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.lessons l WHERE l.id=lesson_id));
CREATE POLICY "lqk editors" ON public.lesson_quiz_keys FOR SELECT TO authenticated USING (EXISTS(
  SELECT 1 FROM public.lesson_quiz_questions q JOIN public.lessons l ON l.id=q.lesson_id JOIN public.course_modules m ON m.id=l.module_id
  WHERE q.id=question_id AND public.can_modify_course(auth.uid(), m.course_id)));
CREATE POLICY "lqa read" ON public.lesson_quiz_attempts FOR SELECT TO authenticated USING (
  user_id=auth.uid() OR (public.can_view_user(auth.uid(), user_id) AND EXISTS(SELECT 1 FROM public.lessons l WHERE l.id=lesson_id)));

CREATE FUNCTION public.submit_lesson_quiz(_lesson uuid, _answers jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE cid uuid; pass int; st text; q record; picked int[]; ok boolean; total int:=0; good int:=0; sc int; res jsonb:='[]'::jsonb;
BEGIN
 SELECT m.course_id,l.quiz_pass_score,c.status INTO cid,pass,st FROM public.lessons l JOIN public.course_modules m ON m.id=l.module_id JOIN public.courses c ON c.id=m.course_id WHERE l.id=_lesson;
 IF cid IS NULL OR st<>'published' OR auth.uid() IS NULL OR NOT public.can_see_course(auth.uid(),cid) THEN RAISE EXCEPTION 'Lección no disponible'; END IF;
 IF NOT public.course_route_open(auth.uid(),cid) THEN RAISE EXCEPTION 'Completa primero las etapas anteriores de tu ruta'; END IF;
 FOR q IN SELECT qq.id,k.correct,k.explanation FROM public.lesson_quiz_questions qq LEFT JOIN public.lesson_quiz_keys k ON k.question_id=qq.id WHERE qq.lesson_id=_lesson ORDER BY qq.position LOOP
  total:=total+1;
  SELECT coalesce(array_agg(DISTINCT x::int ORDER BY x::int),'{}') INTO picked FROM jsonb_array_elements_text(coalesce(_answers->(q.id::text),'[]'::jsonb)) x;
  ok:=cardinality(coalesce(q.correct,'{}'))>0 AND picked=(SELECT array_agg(y ORDER BY y) FROM unnest(q.correct) y);
  IF ok THEN good:=good+1; END IF;
  res:=res||jsonb_build_object('question_id',q.id,'correct',ok,'answer',to_jsonb(q.correct),'explanation',q.explanation);
 END LOOP;
 IF total=0 THEN RAISE EXCEPTION 'Esta lección no tiene quiz'; END IF;
 sc:=round(good*100.0/total); ok:=sc>=pass;
 INSERT INTO public.lesson_quiz_attempts(user_id,lesson_id,score,passed) VALUES(auth.uid(),_lesson,sc,ok);
 IF ok THEN
  INSERT INTO public.lesson_progress(user_id,lesson_id) VALUES(auth.uid(),_lesson) ON CONFLICT DO NOTHING;
 ELSE
  -- Intentos ilimitados: las respuestas solo se muestran al aprobar.
  res:=(SELECT jsonb_agg(e-'answer'-'explanation') FROM jsonb_array_elements(res) e);
 END IF;
 RETURN jsonb_build_object('score',sc,'passed',ok,'pass_score',pass,'results',res);
END $$;
REVOKE ALL ON FUNCTION public.submit_lesson_quiz(uuid,jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.submit_lesson_quiz(uuid,jsonb) TO authenticated;

-- Una lección con quiz se completa solo al aprobarlo (también si se llama a la API directamente).
CREATE FUNCTION public.guard_lesson_quiz() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.lesson_quiz_questions WHERE lesson_id=NEW.lesson_id)
    AND NOT EXISTS(SELECT 1 FROM public.lesson_quiz_attempts WHERE lesson_id=NEW.lesson_id AND user_id=NEW.user_id AND passed) THEN
  RAISE EXCEPTION 'Aprueba el quiz de esta lección para completarla';
 END IF;
 RETURN NEW; END $$;
REVOKE EXECUTE ON FUNCTION public.guard_lesson_quiz() FROM public, anon, authenticated;
CREATE TRIGGER lesson_quiz_required BEFORE INSERT ON public.lesson_progress FOR EACH ROW EXECUTE FUNCTION public.guard_lesson_quiz();

/* ---------- Guardado del curso con quiz y archivos por lección ---------- */
CREATE OR REPLACE FUNCTION public.save_course_structure(_course uuid,_modules jsonb,_questions jsonb)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE m jsonb;l jsonb;q jsonb;mid uuid;lid uuid;qid uuid;mi int:=0;li int;qi int:=0;mids uuid[]:='{}';lids uuid[]:='{}';qids uuid[]:='{}';lqids uuid[];keys int[];n int;
BEGIN
IF NOT public.can_edit_course(auth.uid()) OR NOT public.course_scope(auth.uid(),_course) THEN RAISE EXCEPTION 'No autorizado'; END IF;
PERFORM 1 FROM public.courses WHERE id=_course FOR UPDATE;
FOR m IN SELECT value FROM jsonb_array_elements(_modules) LOOP
 mi:=mi+1; mid:=nullif(m->>'id','')::uuid;
 IF mid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.course_modules WHERE id=mid AND course_id=_course) THEN RAISE EXCEPTION 'Módulo inválido'; END IF;
 IF mid IS NULL THEN INSERT INTO public.course_modules(course_id,position,title) VALUES(_course,mi,m->>'title') RETURNING id INTO mid;
 ELSE UPDATE public.course_modules SET position=mi,title=m->>'title' WHERE id=mid; END IF;
 mids:=array_append(mids,mid);li:=0;
 FOR l IN SELECT value FROM jsonb_array_elements(m->'lessons') LOOP
  li:=li+1;lid:=nullif(l->>'id','')::uuid;
  IF EXISTS(SELECT 1 FROM (SELECT nullif(l->>'document_id','') AS did UNION SELECT jsonb_array_elements_text(coalesce(nullif(l->'extra_document_ids','null'::jsonb),'[]'::jsonb))) x
    WHERE did IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.documents d JOIN public.courses c ON c.id=_course WHERE d.id=did::uuid AND d.tenant_id=c.tenant_id AND (d.campaign_id IS NULL OR d.campaign_id=c.campaign_id)))
  THEN RAISE EXCEPTION 'La lección «%» tiene un archivo de otra campaña o que ya no existe; quítalo y vuelve a guardar', coalesce(l->>'title',''); END IF;
  IF lid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.lessons WHERE id=lid AND module_id=mid) THEN RAISE EXCEPTION 'Lección inválida'; END IF;
  IF lid IS NULL THEN INSERT INTO public.lessons(module_id,position,title,content,document_id,video_url) VALUES(mid,li,l->>'title',coalesce(l->>'content',''),nullif(l->>'document_id','')::uuid,nullif(l->>'video_url','')) RETURNING id INTO lid;
  ELSE UPDATE public.lessons SET position=li,title=l->>'title',content=coalesce(l->>'content',''),document_id=nullif(l->>'document_id','')::uuid,video_url=nullif(l->>'video_url','') WHERE id=lid; END IF;
  lids:=array_append(lids,lid);

  IF jsonb_typeof(l->'extra_document_ids')='array' THEN
   DELETE FROM public.lesson_documents WHERE lesson_id=lid;
   INSERT INTO public.lesson_documents(lesson_id,document_id,position)
   SELECT lid,x.v::uuid,min(x.o)::int FROM jsonb_array_elements_text(l->'extra_document_ids') WITH ORDINALITY x(v,o)
   WHERE x.v IS DISTINCT FROM nullif(l->>'document_id','') GROUP BY x.v;
  END IF;

  IF jsonb_typeof(l->'quiz')='array' THEN
   n:=coalesce(nullif(l->>'quiz_pass_score','')::int,70);
   IF n NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'El puntaje del quiz de «%» debe estar entre 1 y 100', l->>'title'; END IF;
   UPDATE public.lessons SET quiz_pass_score=n WHERE id=lid AND quiz_pass_score<>n;
   lqids:='{}';n:=0;
   FOR q IN SELECT value FROM jsonb_array_elements(l->'quiz') LOOP
    n:=n+1;qid:=nullif(q->>'id','')::uuid;
    keys:=ARRAY(SELECT DISTINCT value::int FROM jsonb_array_elements_text(q->'correct'));
    IF length(trim(coalesce(q->>'prompt','')))=0 OR jsonb_typeof(q->'options') IS DISTINCT FROM 'array' OR jsonb_array_length(q->'options')<2 OR cardinality(keys)=0
       OR EXISTS(SELECT 1 FROM unnest(keys) k WHERE k<0 OR k>=jsonb_array_length(q->'options')) OR (q->>'qtype'<>'multiple' AND cardinality(keys)<>1)
    THEN RAISE EXCEPTION 'La pregunta % del quiz de «%» necesita enunciado, opciones y respuesta correcta', n, l->>'title'; END IF;
    IF qid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.lesson_quiz_questions WHERE id=qid AND lesson_id=lid) THEN RAISE EXCEPTION 'Pregunta de lección inválida'; END IF;
    IF qid IS NULL THEN INSERT INTO public.lesson_quiz_questions(lesson_id,position,prompt,qtype,options) VALUES(lid,n,q->>'prompt',q->>'qtype',q->'options') RETURNING id INTO qid;
    ELSE UPDATE public.lesson_quiz_questions SET position=n,prompt=q->>'prompt',qtype=q->>'qtype',options=q->'options' WHERE id=qid; END IF;
    INSERT INTO public.lesson_quiz_keys(question_id,correct,explanation) VALUES(qid,keys,coalesce(q->>'explanation','')) ON CONFLICT(question_id) DO UPDATE SET correct=excluded.correct,explanation=excluded.explanation;
    lqids:=array_append(lqids,qid);
   END LOOP;
   DELETE FROM public.lesson_quiz_questions WHERE lesson_id=lid AND NOT(id=ANY(lqids));
  END IF;
 END LOOP;
END LOOP;
DELETE FROM public.lessons WHERE module_id IN(SELECT id FROM public.course_modules WHERE course_id=_course) AND NOT(id=ANY(lids));
DELETE FROM public.course_modules WHERE course_id=_course AND NOT(id=ANY(mids));
FOR q IN SELECT value FROM jsonb_array_elements(_questions) LOOP qi:=qi+1;qid:=nullif(q->>'id','')::uuid;
 IF qid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.quiz_questions WHERE id=qid AND course_id=_course) THEN RAISE EXCEPTION 'Pregunta inválida'; END IF;
 IF qid IS NULL THEN INSERT INTO public.quiz_questions(course_id,position,prompt,qtype,options) VALUES(_course,qi,q->>'prompt',q->>'qtype',q->'options') RETURNING id INTO qid;
 ELSE UPDATE public.quiz_questions SET position=qi,prompt=q->>'prompt',qtype=q->>'qtype',options=q->'options' WHERE id=qid; END IF;
 INSERT INTO public.quiz_answer_keys(question_id,correct,explanation) VALUES(qid,ARRAY(SELECT value::int FROM jsonb_array_elements_text(q->'correct')),coalesce(q->>'explanation','')) ON CONFLICT(question_id) DO UPDATE SET correct=excluded.correct,explanation=excluded.explanation;
 qids:=array_append(qids,qid);
END LOOP;
DELETE FROM public.quiz_questions WHERE course_id=_course AND NOT(id=ANY(qids));
END $function$;

CREATE OR REPLACE FUNCTION public.clone_course(_source uuid, _as_template boolean, _campaign uuid)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ DECLARE s record; nid uuid; m record; mid uuid; l record; lid uuid; q record; qid uuid; BEGIN
 IF NOT public.has_permission(auth.uid(),'create') OR NOT public.course_scope(auth.uid(),_source) OR NOT public.can_see_course(auth.uid(),_source) THEN RAISE EXCEPTION 'No autorizado'; END IF;
 SELECT * INTO s FROM public.courses WHERE id=_source;
 IF _campaign IS NOT NULL AND (NOT public.can_access_campaign(auth.uid(),_campaign) OR NOT EXISTS(SELECT 1 FROM public.campaigns WHERE id=_campaign AND tenant_id=s.tenant_id)) THEN RAISE EXCEPTION 'Campaña no autorizada'; END IF;
 INSERT INTO public.courses(title,summary,tone,description,kind,status,campaign_id,is_institutional,pass_score,max_attempts,xp,created_by,certificate_template_id,certificate_hours,tenant_id,quiz_minutes,ai_context,is_template)
 VALUES(CASE WHEN _as_template THEN 'Plantilla · '||regexp_replace(s.title,'^Plantilla · ','') ELSE regexp_replace(s.title,'^Plantilla · ','') END,s.summary,s.tone,s.description,s.kind,'draft',CASE WHEN _as_template THEN NULL ELSE _campaign END,CASE WHEN _as_template THEN false ELSE _campaign IS NULL AND s.is_institutional END,s.pass_score,s.max_attempts,s.xp,auth.uid(),s.certificate_template_id,s.certificate_hours,s.tenant_id,s.quiz_minutes,s.ai_context,_as_template) RETURNING id INTO nid;
 FOR m IN SELECT * FROM public.course_modules WHERE course_id=_source ORDER BY position LOOP
  INSERT INTO public.course_modules(course_id,position,title) VALUES(nid,m.position,m.title) RETURNING id INTO mid;
  FOR l IN SELECT * FROM public.lessons WHERE module_id=m.id ORDER BY position LOOP
   -- F37: only keep attachments valid for the destination campaign/account.
   INSERT INTO public.lessons(module_id,position,title,content,document_id,video_url,quiz_pass_score)
   VALUES(mid,l.position,l.title,l.content,(SELECT d.id FROM public.documents d WHERE d.id=l.document_id AND d.tenant_id=s.tenant_id AND (d.campaign_id IS NULL OR d.campaign_id=_campaign)),l.video_url,l.quiz_pass_score) RETURNING id INTO lid;
   INSERT INTO public.lesson_documents(lesson_id,document_id,position)
   SELECT lid,x.document_id,x.position FROM public.lesson_documents x JOIN public.documents d ON d.id=x.document_id WHERE x.lesson_id=l.id AND d.tenant_id=s.tenant_id AND (d.campaign_id IS NULL OR d.campaign_id=_campaign);
   FOR q IN SELECT qq.*,k.correct,k.explanation FROM public.lesson_quiz_questions qq LEFT JOIN public.lesson_quiz_keys k ON k.question_id=qq.id WHERE qq.lesson_id=l.id ORDER BY qq.position LOOP
    INSERT INTO public.lesson_quiz_questions(lesson_id,position,prompt,qtype,options) VALUES(lid,q.position,q.prompt,q.qtype,q.options) RETURNING id INTO qid;
    INSERT INTO public.lesson_quiz_keys(question_id,correct,explanation) VALUES(qid,coalesce(q.correct,'{}'),coalesce(q.explanation,''));
   END LOOP;
  END LOOP;
 END LOOP;
 FOR q IN SELECT qq.*,k.correct,k.explanation FROM public.quiz_questions qq LEFT JOIN public.quiz_answer_keys k ON k.question_id=qq.id WHERE qq.course_id=_source ORDER BY qq.position LOOP
  INSERT INTO public.quiz_questions(course_id,position,prompt,qtype,options) VALUES(nid,q.position,q.prompt,q.qtype,q.options) RETURNING id INTO qid;
  INSERT INTO public.quiz_answer_keys(question_id,correct,explanation) VALUES(qid,coalesce(q.correct,'{}'),coalesce(q.explanation,''));
 END LOOP;
 RETURN nid; END $function$;

-- Un documento adjunto como archivo adicional tampoco se puede eliminar.
CREATE FUNCTION public.guard_extra_document_use() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n int; BEGIN
 SELECT count(*) INTO n FROM public.lesson_documents WHERE document_id=OLD.id;
 IF n>0 THEN RAISE EXCEPTION 'Este documento se usa en % lección(es) de cursos; quítalo de esas lecciones antes de eliminarlo', n; END IF;
 RETURN OLD; END $$;
REVOKE EXECUTE ON FUNCTION public.guard_extra_document_use() FROM public, anon, authenticated;
CREATE TRIGGER extra_document_use_guard BEFORE DELETE ON public.documents FOR EACH ROW EXECUTE FUNCTION public.guard_extra_document_use();

/* ---------- 4. Eliminar o archivar campañas y países ---------- */
ALTER TABLE public.countries ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;

-- Vacía: se elimina. Con contenido: se archiva (nadie pierde cursos, certificados ni historial).
CREATE FUNCTION public.remove_campaign(_campaign uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'Solo el súper administrador puede eliminar campañas'; END IF;
 PERFORM 1 FROM public.campaigns WHERE id=_campaign FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'La campaña no existe'; END IF;
 IF EXISTS(SELECT 1 FROM public.courses WHERE campaign_id=_campaign) OR EXISTS(SELECT 1 FROM public.documents WHERE campaign_id=_campaign)
    OR EXISTS(SELECT 1 FROM public.resources WHERE campaign_id=_campaign) OR EXISTS(SELECT 1 FROM public.course_assignments WHERE campaign_id=_campaign)
    OR EXISTS(SELECT 1 FROM public.campaign_routes WHERE campaign_id=_campaign) OR EXISTS(SELECT 1 FROM public.campaign_stages WHERE campaign_id=_campaign) THEN
  UPDATE public.campaigns SET active=false WHERE id=_campaign; RETURN 'archived';
 END IF;
 DELETE FROM public.campaigns WHERE id=_campaign; RETURN 'deleted';
END $$;

CREATE FUNCTION public.remove_country(_code text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c uuid; del int:=0; arc int:=0;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'Solo el súper administrador puede eliminar países'; END IF;
 PERFORM 1 FROM public.countries WHERE code=_code FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'El país no existe'; END IF;
 FOR c IN SELECT id FROM public.campaigns WHERE country_code=_code LOOP
  IF public.remove_campaign(c)='deleted' THEN del:=del+1; ELSE arc:=arc+1; END IF;
 END LOOP;
 IF arc>0 THEN UPDATE public.countries SET active=false WHERE code=_code; ELSE DELETE FROM public.countries WHERE code=_code; END IF;
 RETURN jsonb_build_object('result',CASE WHEN arc>0 THEN 'archived' ELSE 'deleted' END,'campaigns_deleted',del,'campaigns_archived',arc);
END $$;

CREATE FUNCTION public.restore_campaign(_campaign uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'Solo el súper administrador puede restaurar campañas'; END IF;
 UPDATE public.campaigns SET active=true WHERE id=_campaign;
 UPDATE public.countries SET active=true WHERE code=(SELECT country_code FROM public.campaigns WHERE id=_campaign);
END $$;
REVOKE ALL ON FUNCTION public.remove_campaign(uuid), public.remove_country(text), public.restore_campaign(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.remove_campaign(uuid), public.remove_country(text), public.restore_campaign(uuid) TO authenticated;
