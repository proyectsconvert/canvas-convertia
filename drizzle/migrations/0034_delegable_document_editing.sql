-- Documents: editing/deleting is delegable through role permissions ('edit' / 'delete_content'),
-- link replacements keep YouTube embeds, and title/topic can be edited without a new version.

-- 1) Manage (new version, restore, edit details): author, org admins, or roles granted 'edit'.
CREATE OR REPLACE FUNCTION public.can_manage_document(_user uuid, _doc uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.documents d WHERE d.id=_doc
    AND (d.created_by=_user OR public.is_org_admin(_user) OR public.has_permission(_user,'edit'))
    AND public.has_permission(_user,'upload')
    AND public.can_access_tenant(_user, d.tenant_id)
    AND (d.campaign_id IS NULL OR public.can_access_campaign(_user, d.campaign_id)))
$$;

-- 2) Delete: author, org admins, or roles granted 'delete_content', always inside the caller's tenant/campaigns.
CREATE OR REPLACE FUNCTION public.can_delete_document(_user uuid, _doc uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.documents d WHERE d.id=_doc
    AND (d.created_by=_user OR public.is_org_admin(_user) OR public.has_permission(_user,'delete_content'))
    AND public.can_access_tenant(_user, d.tenant_id)
    AND (d.campaign_id IS NULL OR public.can_access_campaign(_user, d.campaign_id)))
$$;
REVOKE ALL ON FUNCTION public.can_delete_document(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.can_delete_document(uuid, uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "docs delete" ON public.documents;
CREATE POLICY "docs delete" ON public.documents FOR DELETE TO authenticated
  USING (public.can_delete_document((select auth.uid()), id));

-- 3) Storage: whoever may delete a document may delete its current and older version files
--    (the client removes files before the row, while the link still exists).
DROP POLICY IF EXISTS "documents bucket delete" ON storage.objects;
CREATE POLICY "documents bucket delete" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'documents' AND (
  (owner = (select auth.uid()) AND NOT EXISTS (SELECT 1 FROM public.documents d WHERE d.file_path = objects.name AND d.created_by <> (select auth.uid())))
  OR EXISTS (SELECT 1 FROM public.documents d WHERE d.file_path = objects.name AND public.can_delete_document((select auth.uid()), d.id))
  OR EXISTS (SELECT 1 FROM public.document_versions v WHERE v.file_path = objects.name AND public.can_delete_document((select auth.uid()), v.document_id))));

-- 4) Replacing a link keeps the YouTube embed type instead of downgrading it to a plain page.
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
    IF m ~ '^(video|audio)/' THEN IF coalesce(_size,0) > 50*1024*1024 THEN RAISE EXCEPTION 'El archivo supera 50 MB'; END IF;
    ELSIF coalesce(_size,0) > 8*1024*1024 THEN RAISE EXCEPTION 'El archivo supera 8 MB'; END IF;
    IF m <> '' AND m !~ '^(image/|video/|audio/|text/plain|text/markdown|text/csv|application/pdf|application/msword|application/vnd\.openxmlformats-officedocument|application/vnd\.ms-)' THEN RAISE EXCEPTION 'Formato no permitido: %', _mime; END IF;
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

-- 5) Edit title/topic in place (no new file version needed).
CREATE OR REPLACE FUNCTION public.update_document_details(_doc uuid, _title text, _topic text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE t text := left(trim(coalesce(_title,'')),200); tp text := left(trim(coalesce(_topic,'')),80);
BEGIN
  IF NOT public.can_manage_document(auth.uid(), _doc) THEN RAISE EXCEPTION 'No puedes cambiar este documento'; END IF;
  IF length(t) < 2 THEN RAISE EXCEPTION 'El título necesita al menos 2 caracteres'; END IF;
  UPDATE public.documents SET title=t, topic=coalesce(nullif(tp,''),'General') WHERE id=_doc;
END $$;
REVOKE ALL ON FUNCTION public.update_document_details(uuid, text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.update_document_details(uuid, text, text) TO authenticated, service_role;
