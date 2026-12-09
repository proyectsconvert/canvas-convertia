CREATE OR REPLACE FUNCTION public.save_course_full(_course uuid, _expected timestamptz, _meta jsonb, _modules jsonb, _questions jsonb)
RETURNS timestamptz LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE cur timestamptz; stamp timestamptz := clock_timestamp();
BEGIN
  SELECT updated_at INTO cur FROM public.courses WHERE id = _course FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Curso no encontrado o sin acceso'; END IF;
  IF _expected IS NOT NULL AND date_trunc('milliseconds', cur) <> date_trunc('milliseconds', _expected) THEN
    RAISE EXCEPTION 'Otra persona guardó este curso mientras lo editabas. Recarga para ver la última versión.' USING ERRCODE = '40001';
  END IF;
  IF length(trim(coalesce(_meta->>'title',''))) = 0 THEN RAISE EXCEPTION 'El curso necesita un título'; END IF;
  IF coalesce((_meta->>'pass_score')::int, 0) NOT BETWEEN 0 AND 100 THEN RAISE EXCEPTION 'El puntaje de aprobación debe estar entre 0 y 100'; END IF;
  IF coalesce((_meta->>'max_attempts')::int, 0) < 0 THEN RAISE EXCEPTION 'Los intentos no pueden ser negativos'; END IF;
  UPDATE public.courses SET
    title = left(trim(_meta->>'title'), 200),
    description = coalesce(_meta->>'description',''),
    summary = left(coalesce(_meta->>'description',''), 140),
    kind = _meta->>'kind',
    campaign_id = nullif(_meta->>'campaign_id','')::uuid,
    is_institutional = coalesce((_meta->>'is_institutional')::boolean, false),
    pass_score = (_meta->>'pass_score')::int,
    max_attempts = (_meta->>'max_attempts')::int,
    xp = coalesce((_meta->>'xp')::int, 0),
    certificate_template_id = nullif(_meta->>'certificate_template_id','')::uuid,
    certificate_hours = coalesce(nullif(_meta->>'certificate_hours','')::numeric, 0),
    quiz_minutes = coalesce(nullif(_meta->>'quiz_minutes','')::int, 0),
    updated_at = stamp
  WHERE id = _course;
  IF NOT FOUND THEN RAISE EXCEPTION 'No tienes permiso para editar este curso'; END IF;
  PERFORM public.save_course_structure(_course, _modules, _questions);
  RETURN stamp;
END $$;
REVOKE EXECUTE ON FUNCTION public.save_course_full(uuid, timestamptz, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_course_full(uuid, timestamptz, jsonb, jsonb, jsonb) TO authenticated;