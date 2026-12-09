ALTER TABLE public.courses ADD COLUMN IF NOT EXISTS reveal_policy text NOT NULL DEFAULT 'pass_or_exhaust';
ALTER TABLE public.courses ADD CONSTRAINT courses_reveal_policy_check CHECK (reveal_policy IN ('never','pass','pass_or_exhaust'));
COMMENT ON COLUMN public.courses.reveal_policy IS 'Cuándo el examen formal muestra respuestas correctas: never, pass, pass_or_exhaust. Nunca tras un intento fallido con intentos restantes.';

CREATE OR REPLACE FUNCTION public.submit_quiz(_course_id uuid, _answers jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ DECLARE c record;total int;good int:=0;q record;picked int[];used int;sc int;ok boolean;res jsonb:='[]'::jsonb;cert text;started timestamptz;expired boolean:=false;reveal boolean;pending int;BEGIN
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
reveal:=CASE c.reveal_policy WHEN 'never' THEN false WHEN 'pass' THEN ok ELSE ok OR used+1>=c.max_attempts END;
IF NOT reveal THEN res:=(SELECT coalesce(jsonb_agg(e-'answer'-'explanation'),'[]'::jsonb) FROM jsonb_array_elements(res) e);END IF;
RETURN jsonb_build_object('score',sc,'passed',ok,'results',res,'certificate',cert,'lessons_pending',pending,'revealed',reveal,'attempts_left',c.max_attempts-used-1,'expired',expired);END $function$;

-- Práctica: no registra intentos, no da XP ni certificados. Para no filtrar las claves del examen formal,
-- solo está disponible cuando la persona ya terminó el examen formal (aprobado o sin intentos).
CREATE OR REPLACE FUNCTION public.practice_quiz(_course uuid, _answers jsonb)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ DECLARE c record; used int; q record; picked int[]; ok boolean; good int:=0; total int:=0; res jsonb:='[]'::jsonb; show boolean;
BEGIN
 SELECT * INTO c FROM public.courses WHERE id=_course;
 IF c IS NULL OR c.status<>'published' OR NOT public.can_see_course(auth.uid(),_course) THEN RAISE EXCEPTION 'Curso no disponible'; END IF;
 SELECT count(*) INTO used FROM public.quiz_attempts WHERE user_id=auth.uid() AND course_id=_course;
 IF NOT EXISTS(SELECT 1 FROM public.quiz_attempts WHERE user_id=auth.uid() AND course_id=_course AND passed) AND used<c.max_attempts THEN
   RAISE EXCEPTION 'La práctica se habilita al terminar el examen formal (aprobado o sin intentos)';
 END IF;
 show := c.reveal_policy<>'never';
 FOR q IN SELECT qq.id,k.correct,k.explanation FROM public.quiz_questions qq JOIN public.quiz_answer_keys k ON k.question_id=qq.id WHERE qq.course_id=_course LOOP
   total:=total+1;
   SELECT coalesce(array_agg(x::int ORDER BY x::int),'{}') INTO picked FROM jsonb_array_elements_text(coalesce(_answers->(q.id::text),'[]'::jsonb)) x;
   ok:=picked=(SELECT coalesce(array_agg(y ORDER BY y),'{}') FROM unnest(q.correct) y); IF ok THEN good:=good+1; END IF;
   res:=res||CASE WHEN show THEN jsonb_build_object('question_id',q.id,'correct',ok,'answer',to_jsonb(q.correct),'explanation',q.explanation) ELSE jsonb_build_object('question_id',q.id,'correct',ok) END;
 END LOOP;
 RETURN jsonb_build_object('score',CASE WHEN total>0 THEN round(good*100.0/total) ELSE 0 END,'results',res,'revealed',show,'practice',true);
END $$;
REVOKE EXECUTE ON FUNCTION public.practice_quiz(uuid,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.practice_quiz(uuid,jsonb) TO authenticated;