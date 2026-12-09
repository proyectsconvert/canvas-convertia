ALTER TABLE public.quiz_attempts ADD COLUMN IF NOT EXISTS client_token uuid, ADD COLUMN IF NOT EXISTS result jsonb;
CREATE UNIQUE INDEX IF NOT EXISTS quiz_attempts_user_token ON public.quiz_attempts(user_id, client_token) WHERE client_token IS NOT NULL;

-- Cierre idempotente: el mismo token devuelve el resultado ya guardado en lugar de crear otro intento.
CREATE OR REPLACE FUNCTION public.submit_quiz_once(_course_id uuid, _answers jsonb, _token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE prev jsonb; res jsonb; aid uuid;
BEGIN
  IF auth.uid() IS NULL OR _token IS NULL THEN RAISE EXCEPTION 'Envío no válido'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext(auth.uid()::text||_course_id::text));
  SELECT result INTO prev FROM public.quiz_attempts WHERE user_id=auth.uid() AND client_token=_token AND course_id=_course_id;
  IF FOUND THEN RETURN coalesce(prev,'{}'::jsonb) || jsonb_build_object('replayed', true); END IF;
  res := public.submit_quiz(_course_id, _answers);
  SELECT id INTO aid FROM public.quiz_attempts WHERE user_id=auth.uid() AND course_id=_course_id ORDER BY created_at DESC LIMIT 1;
  UPDATE public.quiz_attempts SET client_token=_token, result=res WHERE id=aid;
  RETURN res;
END $$;
REVOKE ALL ON FUNCTION public.submit_quiz_once(uuid, jsonb, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.submit_quiz_once(uuid, jsonb, uuid) TO authenticated;

ALTER TABLE public.document_versions ADD COLUMN IF NOT EXISTS author_id uuid, ADD COLUMN IF NOT EXISTS note text NOT NULL DEFAULT '';
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS version_author uuid, ADD COLUMN IF NOT EXISTS version_note text NOT NULL DEFAULT '';

DROP FUNCTION IF EXISTS public.replace_document(uuid, text, text, integer, text, text, text);
CREATE FUNCTION public.replace_document(_doc uuid, _file_path text, _mime text, _size integer, _text text, _url text, _title text, _note text DEFAULT '')
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'storage' AS $function$
DECLARE d record; m text := lower(coalesce(_mime,''));
BEGIN
  IF NOT public.can_manage_document(auth.uid(), _doc) THEN RAISE EXCEPTION 'No puedes cambiar este documento'; END IF;
  SELECT * INTO d FROM public.documents WHERE id=_doc FOR UPDATE;
  IF _url IS NOT NULL THEN
    IF _url !~* '^https?://' THEN RAISE EXCEPTION 'El enlace debe empezar por http:// o https://'; END IF;
  ELSE
    IF coalesce(_file_path,'')='' THEN RAISE EXCEPTION 'Falta el archivo'; END IF;
    IF NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id='documents' AND o.name=_file_path AND o.owner=auth.uid()) THEN RAISE EXCEPTION 'El archivo no te pertenece'; END IF;
    IF EXISTS (SELECT 1 FROM public.documents x WHERE x.file_path=_file_path) OR EXISTS (SELECT 1 FROM public.document_versions v WHERE v.file_path=_file_path) THEN RAISE EXCEPTION 'Ese archivo ya está vinculado'; END IF;
    IF m ~ '^(video|audio)/' THEN IF coalesce(_size,0) > 50*1024*1024 THEN RAISE EXCEPTION 'El archivo supera 50 MB'; END IF;
    ELSIF coalesce(_size,0) > 8*1024*1024 THEN RAISE EXCEPTION 'El archivo supera 8 MB'; END IF;
    IF m <> '' AND m !~ '^(image/|video/|audio/|text/plain|text/markdown|text/csv|application/pdf|application/msword|application/vnd\.openxmlformats-officedocument|application/vnd\.ms-)' THEN RAISE EXCEPTION 'Formato no permitido: %', _mime; END IF;
  END IF;
  INSERT INTO public.document_versions(document_id, version, title, file_path, mime, size_bytes, extracted_text, external_url, saved_by, author_id, note)
    VALUES (d.id, d.version, d.title, d.file_path, d.mime, d.size_bytes, d.extracted_text, d.external_url, auth.uid(), coalesce(d.version_author, d.created_by), d.version_note);
  UPDATE public.documents SET version=d.version+1,
    title=coalesce(nullif(left(trim(_title),200),''), d.title),
    file_path=CASE WHEN _url IS NOT NULL THEN '' ELSE _file_path END,
    mime=CASE WHEN _url IS NOT NULL THEN 'text/html' ELSE _mime END,
    size_bytes=CASE WHEN _url IS NOT NULL THEN NULL ELSE _size END,
    extracted_text=coalesce(_text,''), external_url=_url,
    version_author=auth.uid(), version_note=left(trim(coalesce(_note,'')),500)
  WHERE id=d.id;
  RETURN d.version+1;
END $function$;
REVOKE ALL ON FUNCTION public.replace_document(uuid, text, text, integer, text, text, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.replace_document(uuid, text, text, integer, text, text, text, text) TO authenticated;

DROP FUNCTION IF EXISTS public.restore_document_version(uuid);
CREATE FUNCTION public.restore_document_version(_version uuid, _note text DEFAULT '')
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v record; d record;
BEGIN
  SELECT * INTO v FROM public.document_versions WHERE id=_version;
  IF v IS NULL OR NOT public.can_manage_document(auth.uid(), v.document_id) THEN RAISE EXCEPTION 'No puedes restaurar esta versión'; END IF;
  SELECT * INTO d FROM public.documents WHERE id=v.document_id FOR UPDATE;
  INSERT INTO public.document_versions(document_id, version, title, file_path, mime, size_bytes, extracted_text, external_url, saved_by, author_id, note)
    VALUES (d.id, d.version, d.title, d.file_path, d.mime, d.size_bytes, d.extracted_text, d.external_url, auth.uid(), coalesce(d.version_author, d.created_by), d.version_note);
  PERFORM set_config('app.doc_restore','1',true);
  UPDATE public.documents SET version=d.version+1, title=v.title, file_path=v.file_path, mime=v.mime, size_bytes=v.size_bytes,
    extracted_text=v.extracted_text, external_url=v.external_url, version_author=auth.uid(),
    version_note=coalesce(nullif(left(trim(coalesce(_note,'')),500),''), 'Restaurada desde la versión '||v.version) WHERE id=d.id;
  PERFORM set_config('app.doc_restore','',true);
  RETURN d.version+1;
END $function$;
REVOKE ALL ON FUNCTION public.restore_document_version(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.restore_document_version(uuid, text) TO authenticated;

ALTER TABLE public.review_reminder_prefs ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT '';
CREATE OR REPLACE FUNCTION public.check_reminder_tz() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.timezone <> '' THEN
    BEGIN PERFORM now() AT TIME ZONE NEW.timezone; EXCEPTION WHEN others THEN RAISE EXCEPTION 'Zona horaria no válida: %', NEW.timezone; END;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS reminder_tz_check ON public.review_reminder_prefs;
CREATE TRIGGER reminder_tz_check BEFORE INSERT OR UPDATE ON public.review_reminder_prefs FOR EACH ROW EXECUTE FUNCTION public.check_reminder_tz();