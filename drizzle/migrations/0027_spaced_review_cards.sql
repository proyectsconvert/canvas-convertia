CREATE TABLE public.review_cards (
  user_id uuid NOT NULL,
  question_id uuid NOT NULL REFERENCES public.quiz_questions(id) ON DELETE CASCADE,
  due_at timestamptz NOT NULL DEFAULT now(),
  interval_days numeric NOT NULL DEFAULT 0,
  ease numeric NOT NULL DEFAULT 2.5,
  reps integer NOT NULL DEFAULT 0,
  lapses integer NOT NULL DEFAULT 0,
  last_grade text,
  last_reviewed_at timestamptz,
  PRIMARY KEY (user_id, question_id)
);
CREATE TABLE public.review_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  question_id uuid NOT NULL REFERENCES public.quiz_questions(id) ON DELETE CASCADE,
  grade text NOT NULL CHECK (grade IN ('again','hard','good','easy')),
  reviewed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX review_log_user_idx ON public.review_log(user_id, reviewed_at DESC);
GRANT SELECT ON public.review_cards, public.review_log TO authenticated;
GRANT ALL ON public.review_cards, public.review_log TO service_role;
ALTER TABLE public.review_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own cards read" ON public.review_cards FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE POLICY "own log read" ON public.review_log FOR SELECT TO authenticated USING (user_id = auth.uid());

-- Tarjetas = preguntas de cursos visibles cuyo examen formal la persona ya terminó y cuya política permite ver claves.
-- Así el repaso nunca filtra respuestas de un examen formal en curso.
CREATE OR REPLACE FUNCTION public.review_deck(_limit int DEFAULT 20)
RETURNS TABLE(question_id uuid, course_id uuid, course_title text, prompt text, qtype text, options jsonb, correct int[], explanation text, due_at timestamptz, reps int, lapses int, last_grade text, is_new boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT q.id, c.id, c.title, q.prompt, q.qtype, q.options, k.correct, k.explanation,
         coalesce(rc.due_at, now()), coalesce(rc.reps,0), coalesce(rc.lapses,0), rc.last_grade, rc.user_id IS NULL
  FROM public.quiz_questions q
  JOIN public.courses c ON c.id=q.course_id AND c.status='published' AND c.reveal_policy<>'never'
  JOIN public.quiz_answer_keys k ON k.question_id=q.id
  LEFT JOIN public.review_cards rc ON rc.question_id=q.id AND rc.user_id=auth.uid()
  WHERE auth.uid() IS NOT NULL AND public.can_see_course(auth.uid(), c.id) AND public.formal_quiz_finished(auth.uid(), c.id)
    AND coalesce(rc.due_at, now()) <= now()
  ORDER BY (rc.user_id IS NULL), rc.lapses DESC NULLS LAST, rc.due_at NULLS LAST
  LIMIT least(greatest(_limit,1),50)
$$;

CREATE OR REPLACE FUNCTION public.review_summary()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH elig AS (
    SELECT q.id FROM public.quiz_questions q JOIN public.courses c ON c.id=q.course_id AND c.status='published' AND c.reveal_policy<>'never'
    WHERE auth.uid() IS NOT NULL AND public.can_see_course(auth.uid(), c.id) AND public.formal_quiz_finished(auth.uid(), c.id)
  )
  SELECT jsonb_build_object(
    'total', (SELECT count(*) FROM elig),
    'pending', (SELECT count(*) FROM elig e LEFT JOIN public.review_cards rc ON rc.question_id=e.id AND rc.user_id=auth.uid() WHERE rc.user_id IS NULL OR rc.due_at<=now()),
    'reviewed', (SELECT count(*) FROM public.review_cards WHERE user_id=auth.uid() AND reps+lapses>0),
    'reviewed_today', (SELECT count(*) FROM public.review_log WHERE user_id=auth.uid() AND reviewed_at>=date_trunc('day',now())),
    'difficult', (SELECT count(*) FROM public.review_cards WHERE user_id=auth.uid() AND (lapses>=2 OR last_grade IN ('again','hard'))),
    'next_due', (SELECT min(due_at) FROM public.review_cards rc JOIN elig e ON e.id=rc.question_id WHERE rc.user_id=auth.uid() AND rc.due_at>now())
  )
$$;

-- Programación tipo SM-2 simplificada.
CREATE OR REPLACE FUNCTION public.review_card(_question uuid, _grade text)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE cid uuid; rc record; iv numeric; ez numeric; nxt timestamptz;
BEGIN
  IF _grade NOT IN ('again','hard','good','easy') THEN RAISE EXCEPTION 'Calificación no válida'; END IF;
  SELECT course_id INTO cid FROM public.quiz_questions WHERE id=_question;
  IF cid IS NULL OR NOT public.can_see_course(auth.uid(),cid) OR NOT public.formal_quiz_finished(auth.uid(),cid)
     OR EXISTS(SELECT 1 FROM public.courses WHERE id=cid AND reveal_policy='never') THEN RAISE EXCEPTION 'Tarjeta no disponible'; END IF;
  SELECT * INTO rc FROM public.review_cards WHERE user_id=auth.uid() AND question_id=_question FOR UPDATE;
  ez := coalesce(rc.ease,2.5); iv := coalesce(rc.interval_days,0);
  IF _grade='again' THEN iv:=0; ez:=greatest(1.3,ez-0.2); nxt:=now()+interval '10 minutes';
  ELSIF _grade='hard' THEN iv:=greatest(1,iv*1.2); ez:=greatest(1.3,ez-0.15);
  ELSIF _grade='good' THEN iv:=CASE WHEN iv<1 THEN 1 WHEN iv<3 THEN 3 ELSE iv*ez END;
  ELSE iv:=CASE WHEN iv<1 THEN 4 ELSE iv*ez*1.3 END; ez:=ez+0.15; END IF;
  IF nxt IS NULL THEN nxt:=now()+make_interval(secs=>(iv*86400)::int); END IF;
  INSERT INTO public.review_cards(user_id,question_id,due_at,interval_days,ease,reps,lapses,last_grade,last_reviewed_at)
  VALUES(auth.uid(),_question,nxt,iv,ez,CASE WHEN _grade='again' THEN 0 ELSE 1 END,CASE WHEN _grade='again' THEN 1 ELSE 0 END,_grade,now())
  ON CONFLICT(user_id,question_id) DO UPDATE SET due_at=nxt, interval_days=iv, ease=ez,
    reps=CASE WHEN _grade='again' THEN public.review_cards.reps ELSE public.review_cards.reps+1 END,
    lapses=public.review_cards.lapses+CASE WHEN _grade='again' THEN 1 ELSE 0 END,
    last_grade=_grade, last_reviewed_at=now();
  INSERT INTO public.review_log(user_id,question_id,grade) VALUES(auth.uid(),_question,_grade);
  RETURN nxt;
END $$;

CREATE OR REPLACE FUNCTION public.review_mistakes(_limit int DEFAULT 30)
RETURNS TABLE(question_id uuid, course_title text, prompt text, misses bigint, last_miss timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT l.question_id, c.title, q.prompt, count(*), max(l.reviewed_at)
  FROM public.review_log l JOIN public.quiz_questions q ON q.id=l.question_id JOIN public.courses c ON c.id=q.course_id
  WHERE l.user_id=auth.uid() AND l.grade IN ('again','hard') AND public.can_see_course(auth.uid(), c.id)
  GROUP BY 1,2,3 ORDER BY max(l.reviewed_at) DESC LIMIT least(greatest(_limit,1),100)
$$;

CREATE OR REPLACE FUNCTION public.review_retake(_question uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  UPDATE public.review_cards SET due_at=now() WHERE user_id=auth.uid() AND question_id=_question
$$;

REVOKE EXECUTE ON FUNCTION public.review_deck(int), public.review_summary(), public.review_card(uuid,text), public.review_mistakes(int), public.review_retake(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_deck(int), public.review_summary(), public.review_card(uuid,text), public.review_mistakes(int), public.review_retake(uuid) TO authenticated;