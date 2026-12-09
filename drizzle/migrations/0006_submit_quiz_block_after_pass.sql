CREATE OR REPLACE FUNCTION public.submit_quiz(_course_id uuid, _answers jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare
  c record; total int; good int := 0; q record; picked int[]; used int; sc int; ok boolean; res jsonb := '[]'::jsonb; cert text;
begin
  select * into c from public.courses where id = _course_id;
  if c is null or c.status <> 'published' or not public.can_see_course(auth.uid(), _course_id) then raise exception 'Curso no disponible'; end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text || _course_id::text));
  if exists (select 1 from public.quiz_attempts where user_id = auth.uid() and course_id = _course_id and passed) then
    raise exception 'Ya aprobaste esta evaluación; no se puede presentar de nuevo';
  end if;
  select count(*) into used from public.quiz_attempts where user_id = auth.uid() and course_id = _course_id;
  if used >= c.max_attempts then raise exception 'Ya usaste todos los intentos permitidos'; end if;
  select count(*) into total from public.quiz_questions where course_id = _course_id;
  if total = 0 then raise exception 'Este curso no tiene preguntas'; end if;
  for q in select qq.id, k.correct, k.explanation from public.quiz_questions qq left join public.quiz_answer_keys k on k.question_id = qq.id where qq.course_id = _course_id loop
    select coalesce(array_agg(x::int order by x::int), '{}') into picked from jsonb_array_elements_text(coalesce(_answers->(q.id::text), '[]'::jsonb)) x;
    ok := picked = (select coalesce(array_agg(y order by y), '{}') from unnest(coalesce(q.correct,'{}')) y);
    if ok then good := good + 1; end if;
    res := res || jsonb_build_object('question_id', q.id, 'correct', ok, 'answer', to_jsonb(q.correct), 'explanation', q.explanation);
  end loop;
  sc := round(good * 100.0 / total);
  insert into public.quiz_attempts(user_id, course_id, score, passed) values (auth.uid(), _course_id, sc, sc >= c.pass_score);
  if sc >= c.pass_score then
    insert into public.learning_events(user_id, activity_key, points) values (auth.uid(), 'course:' || _course_id, c.xp) on conflict do nothing;
    insert into public.certificates(user_id, course_id) values (auth.uid(), _course_id) on conflict (user_id, course_id) do nothing;
    select code into cert from public.certificates where user_id = auth.uid() and course_id = _course_id;
  end if;
  return jsonb_build_object('score', sc, 'passed', sc >= c.pass_score, 'results', res, 'certificate', cert, 'attempts_left', c.max_attempts - used - 1);
end $function$;