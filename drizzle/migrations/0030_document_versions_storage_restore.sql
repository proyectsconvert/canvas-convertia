CREATE POLICY "documents bucket read versions" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'documents' AND EXISTS (SELECT 1 FROM public.document_versions v WHERE v.file_path = objects.name));

CREATE OR REPLACE FUNCTION public.guard_document_file()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','storage'
AS $function$
DECLARE attaching boolean; BEGIN
IF auth.uid() IS NULL THEN RETURN NEW; END IF;
IF TG_OP='UPDATE' AND current_setting('app.doc_restore', true)='1'
   AND EXISTS (SELECT 1 FROM public.document_versions v WHERE v.document_id=NEW.id AND v.file_path=NEW.file_path) THEN RETURN NEW; END IF;
IF TG_OP='INSERT' THEN attaching:=true; ELSE attaching:= NEW.file_path IS DISTINCT FROM OLD.file_path OR NEW.external_url IS DISTINCT FROM OLD.external_url; END IF;
IF attaching AND coalesce(NEW.file_path,'')<>'' AND NEW.external_url IS NULL THEN
 IF NOT public.has_permission(auth.uid(),'upload') THEN RAISE EXCEPTION 'No tienes permiso para adjuntar archivos'; END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='documents' AND o.name=NEW.file_path AND o.owner=auth.uid()) THEN RAISE EXCEPTION 'El archivo no te pertenece'; END IF;
 IF EXISTS(SELECT 1 FROM public.documents d WHERE d.file_path=NEW.file_path AND d.id<>NEW.id) THEN RAISE EXCEPTION 'Ese archivo ya está vinculado a otro documento'; END IF;
END IF;
RETURN NEW; END $function$;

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
  PERFORM set_config('app.doc_restore','1',true);
  UPDATE public.documents SET version=d.version+1, title=v.title, file_path=v.file_path, mime=v.mime, size_bytes=v.size_bytes,
    extracted_text=v.extracted_text, external_url=v.external_url WHERE id=d.id;
  PERFORM set_config('app.doc_restore','',true);
  RETURN d.version+1;
END $$;