-- Universal document & media formats: allow presentations (PPT/PPTX), spreadsheets (XLS/XLSX),
-- rich text/markdown/csv, images, videos and audios with higher practical size caps.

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
    IF coalesce(NEW.size_bytes,0) > 100*1024*1024 THEN RAISE EXCEPTION 'El archivo supera 100 MB'; END IF;
  ELSIF coalesce(NEW.size_bytes,0) > 25*1024*1024 THEN RAISE EXCEPTION 'El archivo supera 25 MB';
  END IF;
  IF m <> '' AND m !~ '^(image/|video/|audio/|text/plain|text/markdown|text/csv|text/tab-separated-values|text/rtf|application/pdf|application/rtf|application/json|application/msword|application/vnd\.openxmlformats-officedocument|application/vnd\.ms-|application/vnd\.oasis\.opendocument|application/octet-stream)' THEN
    RAISE EXCEPTION 'Formato no permitido: %', NEW.mime;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.replace_document(_doc uuid, _file_path text, _mime text, _size integer, _text text, _url text, _title text, _note text DEFAULT ''::text)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'storage'
AS $function$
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
    IF m ~ '^(video|audio)/' THEN IF coalesce(_size,0) > 100*1024*1024 THEN RAISE EXCEPTION 'El archivo supera 100 MB'; END IF;
    ELSIF coalesce(_size,0) > 25*1024*1024 THEN RAISE EXCEPTION 'El archivo supera 25 MB'; END IF;
    IF m <> '' AND m !~ '^(image/|video/|audio/|text/plain|text/markdown|text/csv|text/tab-separated-values|text/rtf|application/pdf|application/rtf|application/json|application/msword|application/vnd\.openxmlformats-officedocument|application/vnd\.ms-|application/vnd\.oasis\.opendocument|application/octet-stream)' THEN RAISE EXCEPTION 'Formato no permitido: %', _mime; END IF;
  END IF;
  INSERT INTO public.document_versions(document_id, version, title, file_path, mime, size_bytes, extracted_text, external_url, saved_by, author_id, note)
    VALUES (d.id, d.version, d.title, d.file_path, d.mime, d.size_bytes, d.extracted_text, d.external_url, auth.uid(), coalesce(d.version_author, d.created_by), d.version_note);
  UPDATE public.documents SET version=d.version+1,
    title=coalesce(nullif(left(trim(_title),200),''), d.title),
    file_path=CASE WHEN _url IS NOT NULL THEN '' ELSE _file_path END,
    mime=CASE WHEN _url IS NOT NULL THEN (CASE WHEN _url ~* '^https?://([a-z0-9-]+\.)?(youtube\.com|youtu\.be)/' THEN 'video/youtube' ELSE 'text/html' END) ELSE _mime END,
    size_bytes=CASE WHEN _url IS NOT NULL THEN NULL ELSE _size END,
    extracted_text=coalesce(_text,''), external_url=_url,
    version_author=auth.uid(), version_note=left(trim(coalesce(_note,'')),500)
  WHERE id=d.id;
  RETURN d.version+1;
END $function$;
