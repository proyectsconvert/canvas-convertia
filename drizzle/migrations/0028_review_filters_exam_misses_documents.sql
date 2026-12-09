CREATE TABLE public.exam_misses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  question_id uuid NOT NULL REFERENCES public.quiz_questions(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  missed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX exam_misses_user_idx ON public.exam_misses(user_id, question_id);
GRANT SELECT ON public.exam_misses TO authenticated;
GRANT ALL ON public.exam_misses TO service_role;
ALTER TABLE public.exam_misses ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own exam misses" ON public.exam_misses FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.submit_quiz(_course_id uuid, _answers jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ DECLARE c record;total int;good int:=0;q record;picked int[];used int;sc int;ok boolean;res jsonb:='[]'::jsonb;cert text;started timestamptz;expired boolean:=false;reveal boolean;pending int;BEGIN
SELECT * INTO c FROM public.courses WHERE id=_course_id;IF c IS NULL OR c.status<>'published' OR NOT public.can_see_course(auth.uid(),_course_id) THEN RAISE EXCEPTION 'Curso no disponible';END IF;PERFORM pg_advisory_xact_lock(hashtext(auth.uid()::text||_course_id::text));
IF EXISTS(SELECT 1 FROM public.quiz_attempts WHERE user_id=auth.uid() AND course_id=_course_id AND passed) THEN RAISE EXCEPTION 'Ya aprobaste esta evaluación; no se puede presentar de nuevo';END IF;SELECT count(*) INTO used FROM public.quiz_attempts WHERE user_id=auth.uid() AND course_id=_course_id;IF used>=c.max_attempts THEN RAISE EXCEPTION 'Ya usaste todos los intentos permitidos';END IF;
IF c.quiz_minutes>0 THEN SELECT started_at INTO started FROM public.quiz_sessions WHERE user_id=auth.uid() AND course_id=_course_id;IF started IS NULL THEN RAISE EXCEPTION 'Inicia la evaluación primero';END IF;expired:=now()>started+make_interval(mins=>c.quiz_minutes);END IF;
SELECT count(*) INTO total FROM public.quiz_questions WHERE course_id=_course_id;IF total=0 THEN RAISE EXCEPTION 'Este curso no tiene preguntas';END IF;
FOR q IN SELECT qq.id,k.correct,k.explanation FROM public.quiz_questions qq LEFT JOIN public.quiz_answer_keys k ON k.question_id=qq.id WHERE qq.course_id=_course_id LOOP
 IF q.correct IS NULL OR cardinality(q.correct)=0 THEN RAISE EXCEPTION 'La evaluación tiene preguntas sin respuesta configurada; avisa al formador';END IF;
 SELECT coalesce(array_agg(x::int ORDER BY x::int),'{}') INTO picked FROM jsonb_array_elements_text(coalesce(_answers->(q.id::text),'[]'::jsonb)) x;ok:=NOT expired AND picked=(SELECT coalesce(array_agg(y ORDER BY y),'{}') FROM unnest(q.correct) y);IF ok THEN good:=good+1;ELSE INSERT INTO public.exam_misses(user_id,question_id,course_id) VALUES(auth.uid(),q.id,_course_id);END IF;res:=res||jsonb_build_object('question_id',q.id,'correct',ok,'answer',to_jsonb(q.correct),'explanation',q.explanation);END LOOP;
sc:=round(good*100.0/total);ok:=NOT expired AND sc>=c.pass_score;INSERT INTO public.quiz_attempts(user_id,course_id,score,passed) VALUES(auth.uid(),_course_id,sc,ok);
pending:=public.lessons_left(auth.uid(),_course_id);
IF ok THEN INSERT INTO public.learning_events(user_id,activity_key,points) VALUES(auth.uid(),'course:'||_course_id,c.xp) ON CONFLICT DO NOTHING;
 IF pending=0 THEN INSERT INTO public.certificates(user_id,course_id) VALUES(auth.uid(),_course_id) ON CONFLICT(user_id,course_id) DO NOTHING;SELECT code INTO cert FROM public.certificates WHERE user_id=auth.uid() AND course_id=_course_id;END IF;END IF;
reveal:=CASE c.reveal_policy WHEN 'never' THEN false WHEN 'pass' THEN ok ELSE ok OR used+1>=c.max_attempts END;
IF NOT reveal THEN res:=(SELECT coalesce(jsonb_agg(e-'answer'-'explanation'),'[]'::jsonb) FROM jsonb_array_elements(res) e);END IF;
RETURN jsonb_build_object('score',sc,'passed',ok,'results',res,'certificate',cert,'lessons_pending',pending,'revealed',reveal,'attempts_left',c.max_attempts-used-1,'expired',expired);END $function$;

-- Historial: errores del repaso y del examen. Retomar solo cuando el examen formal terminó.
DROP FUNCTION IF EXISTS public.review_mistakes(integer);
CREATE FUNCTION public.review_mistakes(_limit integer DEFAULT 30)
 RETURNS TABLE(question_id uuid, course_id uuid, course_title text, prompt text, misses bigint, exam_misses bigint, last_miss timestamptz, can_retake boolean)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  WITH ev AS (
    SELECT question_id, 1 AS r, 0 AS e, reviewed_at AS at FROM public.review_log WHERE user_id=auth.uid() AND grade IN ('again','hard')
    UNION ALL SELECT question_id, 0, 1, missed_at FROM public.exam_misses WHERE user_id=auth.uid()
  )
  SELECT ev.question_id, c.id, c.title, q.prompt, sum(ev.r)::bigint, sum(ev.e)::bigint, max(ev.at),
         (c.reveal_policy<>'never' AND public.formal_quiz_finished(auth.uid(), c.id))
  FROM ev JOIN public.quiz_questions q ON q.id=ev.question_id JOIN public.courses c ON c.id=q.course_id
  WHERE auth.uid() IS NOT NULL AND public.can_see_course(auth.uid(), c.id)
  GROUP BY 1,2,3,4,c.reveal_policy ORDER BY max(ev.at) DESC LIMIT least(greatest(_limit,1),100)
$$;
GRANT EXECUTE ON FUNCTION public.review_mistakes(integer) TO authenticated;

-- Mazo filtrable por estado y curso
CREATE OR REPLACE FUNCTION public.review_deck_filtered(_status text DEFAULT 'pending', _course uuid DEFAULT NULL, _limit integer DEFAULT 20)
 RETURNS TABLE(question_id uuid, course_id uuid, course_title text, prompt text, qtype text, options jsonb, correct integer[], explanation text, due_at timestamptz, reps integer, lapses integer, last_grade text, is_new boolean)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT q.id, c.id, c.title, q.prompt, q.qtype, q.options, k.correct, k.explanation,
         coalesce(rc.due_at, now()), coalesce(rc.reps,0), coalesce(rc.lapses,0), rc.last_grade, rc.user_id IS NULL
  FROM public.quiz_questions q
  JOIN public.courses c ON c.id=q.course_id AND c.status='published' AND c.reveal_policy<>'never'
  JOIN public.quiz_answer_keys k ON k.question_id=q.id
  LEFT JOIN public.review_cards rc ON rc.question_id=q.id AND rc.user_id=auth.uid()
  WHERE auth.uid() IS NOT NULL AND public.can_see_course(auth.uid(), c.id) AND public.formal_quiz_finished(auth.uid(), c.id)
    AND (_course IS NULL OR c.id=_course)
    AND CASE _status
      WHEN 'difficult' THEN rc.user_id IS NOT NULL AND (rc.lapses>=2 OR rc.last_grade IN ('again','hard'))
      WHEN 'reviewed' THEN rc.user_id IS NOT NULL AND rc.reps+rc.lapses>0
      WHEN 'all' THEN true
      ELSE coalesce(rc.due_at, now()) <= now() END
  ORDER BY (rc.user_id IS NULL), rc.lapses DESC NULLS LAST, rc.due_at NULLS LAST
  LIMIT least(greatest(_limit,1),50)
$$;
GRANT EXECUTE ON FUNCTION public.review_deck_filtered(text, uuid, integer) TO authenticated;

-- Cursos con tarjetas disponibles (para el filtro)
CREATE OR REPLACE FUNCTION public.review_courses()
 RETURNS TABLE(course_id uuid, title text, pending bigint)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT c.id, c.title, count(*) FILTER (WHERE rc.user_id IS NULL OR rc.due_at<=now())
  FROM public.quiz_questions q JOIN public.courses c ON c.id=q.course_id AND c.status='published' AND c.reveal_policy<>'never'
  LEFT JOIN public.review_cards rc ON rc.question_id=q.id AND rc.user_id=auth.uid()
  WHERE auth.uid() IS NOT NULL AND public.can_see_course(auth.uid(), c.id) AND public.formal_quiz_finished(auth.uid(), c.id)
  GROUP BY c.id, c.title ORDER BY c.title
$$;
GRANT EXECUTE ON FUNCTION public.review_courses() TO authenticated;

-- Documentos: validar en servidor y proteger los que usan los cursos
CREATE OR REPLACE FUNCTION public.guard_document_rules()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE n int; m text := lower(coalesce(NEW.mime,''));
BEGIN
  IF TG_OP='DELETE' THEN
    SELECT count(*) INTO n FROM public.lessons WHERE document_id=OLD.id;
    IF n>0 THEN RAISE EXCEPTION 'Este documento se usa en % lección(es) de cursos; quítalo de esas lecciones antes de eliminarlo', n; END IF;
    RETURN OLD;
  END IF;
  IF length(coalesce(NEW.title,''))=0 THEN RAISE EXCEPTION 'El documento necesita un título'; END IF;
  IF NEW.external_url IS NOT NULL THEN
    IF NEW.external_url !~* '^https?://' THEN RAISE EXCEPTION 'El enlace debe empezar por http:// o https://'; END IF;
    RETURN NEW;
  END IF;
  IF m ~ '^(video|audio)/' THEN
    IF coalesce(NEW.size_bytes,0) > 50*1024*1024 THEN RAISE EXCEPTION 'El archivo supera 50 MB'; END IF;
  ELSIF coalesce(NEW.size_bytes,0) > 8*1024*1024 THEN RAISE EXCEPTION 'El archivo supera 8 MB';
  END IF;
  IF m <> '' AND m !~ '^(image/|video/|audio/|text/plain|text/markdown|text/csv|application/pdf|application/msword|application/vnd\.openxmlformats-officedocument|application/vnd\.ms-)' THEN
    RAISE EXCEPTION 'Formato no permitido: %', NEW.mime;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER documents_rules BEFORE INSERT OR DELETE ON public.documents FOR EACH ROW EXECUTE FUNCTION public.guard_document_rules();