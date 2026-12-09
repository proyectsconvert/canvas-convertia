CREATE TABLE public.document_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  version integer NOT NULL,
  title text NOT NULL,
  file_path text NOT NULL,
  mime text,
  size_bytes integer,
  extracted_text text NOT NULL DEFAULT '',
  external_url text,
  saved_by uuid,
  saved_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, version)
);
ALTER TABLE public.documents ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1;
GRANT SELECT ON public.document_versions TO authenticated;
GRANT ALL ON public.document_versions TO service_role;
ALTER TABLE public.document_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "versions read with document" ON public.document_versions FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.documents d WHERE d.id = document_id));

CREATE OR REPLACE FUNCTION public.can_manage_document(_user uuid, _doc uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT EXISTS (SELECT 1 FROM public.documents d WHERE d.id=_doc
    AND (d.created_by=_user OR public.is_org_admin(_user))
    AND public.has_permission(_user,'upload')
    AND public.can_access_tenant(_user, d.tenant_id)
    AND (d.campaign_id IS NULL OR public.can_access_campaign(_user, d.campaign_id)))
$$;

-- Nueva versión: guarda la actual en el historial y aplica el archivo o enlace nuevo
CREATE OR REPLACE FUNCTION public.replace_document(_doc uuid, _file_path text, _mime text, _size integer, _text text, _url text, _title text)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','storage'
AS $$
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
  INSERT INTO public.document_versions(document_id, version, title, file_path, mime, size_bytes, extracted_text, external_url, saved_by)
    VALUES (d.id, d.version, d.title, d.file_path, d.mime, d.size_bytes, d.extracted_text, d.external_url, auth.uid());
  UPDATE public.documents SET version=d.version+1,
    title=coalesce(nullif(left(trim(_title),200),''), d.title),
    file_path=CASE WHEN _url IS NOT NULL THEN '' ELSE _file_path END,
    mime=CASE WHEN _url IS NOT NULL THEN 'text/html' ELSE _mime END,
    size_bytes=CASE WHEN _url IS NOT NULL THEN NULL ELSE _size END,
    extracted_text=coalesce(_text,''), external_url=_url
  WHERE id=d.id;
  RETURN d.version+1;
END $$;

-- Restaurar: la versión actual también queda en el historial; nada se borra
CREATE OR REPLACE FUNCTION public.restore_document_version(_version uuid)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE v record; d record;
BEGIN
  SELECT * INTO v FROM public.document_versions WHERE id=_version;
  IF v IS NULL OR NOT public.can_manage_document(auth.uid(), v.document_id) THEN RAISE EXCEPTION 'No puedes restaurar esta versión'; END IF;
  SELECT * INTO d FROM public.documents WHERE id=v.document_id FOR UPDATE;
  INSERT INTO public.document_versions(document_id, version, title, file_path, mime, size_bytes, extracted_text, external_url, saved_by)
    VALUES (d.id, d.version, d.title, d.file_path, d.mime, d.size_bytes, d.extracted_text, d.external_url, auth.uid());
  UPDATE public.documents SET version=d.version+1, title=v.title, file_path=v.file_path, mime=v.mime, size_bytes=v.size_bytes,
    extracted_text=v.extracted_text, external_url=v.external_url WHERE id=d.id;
  RETURN d.version+1;
END $$;
GRANT EXECUTE ON FUNCTION public.replace_document(uuid,text,text,integer,text,text,text), public.restore_document_version(uuid) TO authenticated;

-- Preferencias de recordatorio de repaso
CREATE TABLE public.review_reminder_prefs (
  user_id uuid PRIMARY KEY,
  frequency text NOT NULL DEFAULT 'daily' CHECK (frequency IN ('daily','weekdays','weekly','off')),
  hour integer NOT NULL DEFAULT 8 CHECK (hour BETWEEN 0 AND 23),
  weekday integer NOT NULL DEFAULT 1 CHECK (weekday BETWEEN 0 AND 6),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.review_reminder_prefs TO authenticated;
GRANT ALL ON public.review_reminder_prefs TO service_role;
ALTER TABLE public.review_reminder_prefs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own prefs read" ON public.review_reminder_prefs FOR SELECT TO authenticated USING (user_id=auth.uid());
CREATE POLICY "own prefs insert" ON public.review_reminder_prefs FOR INSERT TO authenticated WITH CHECK (user_id=auth.uid());
CREATE POLICY "own prefs update" ON public.review_reminder_prefs FOR UPDATE TO authenticated USING (user_id=auth.uid()) WITH CHECK (user_id=auth.uid());