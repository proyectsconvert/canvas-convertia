-- Reconciles security fixes applied live after 0014 (idempotent).
CREATE OR REPLACE FUNCTION public.can_delete_document_object(_name text, _owner uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public', 'storage'
AS $function$
 SELECT auth.uid() IS NOT NULL AND
 NOT EXISTS(SELECT 1 FROM public.documents d WHERE d.file_path=_name AND (NOT coalesce(public.can_access_tenant(auth.uid(),d.tenant_id),false) OR (d.campaign_id IS NOT NULL AND NOT public.can_access_campaign(auth.uid(),d.campaign_id))))
 AND ((_owner=auth.uid()) OR (public.is_org_admin(auth.uid()) AND EXISTS(SELECT 1 FROM public.documents d WHERE d.file_path=_name AND public.can_access_tenant(auth.uid(),d.tenant_id) AND (d.campaign_id IS NULL OR public.can_access_campaign(auth.uid(),d.campaign_id)))))
$function$;

CREATE OR REPLACE FUNCTION public.can_modify_course(_user uuid, _course uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$ SELECT public.course_scope(_user,_course) AND (public.has_permission(_user,'edit') OR (public.has_permission(_user,'create') AND EXISTS(SELECT 1 FROM public.courses c WHERE c.id=_course AND c.created_by=_user AND c.status='draft'))) $function$;

CREATE OR REPLACE FUNCTION public.can_see_course(_user_id uuid, _course_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$ SELECT public.course_scope(_user_id,_course_id) AND EXISTS(SELECT 1 FROM public.courses c WHERE c.id=_course_id AND ((c.is_template AND public.has_permission(_user_id,'create')) OR public.can_edit_course(_user_id) OR c.created_by=_user_id OR (c.status='published' AND NOT c.is_template AND (c.is_institutional OR public.is_assigned(_user_id,c.id))))) $function$;

CREATE OR REPLACE FUNCTION public.clone_course(_source uuid, _as_template boolean, _campaign uuid)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ DECLARE s record; nid uuid; m record; mid uuid; q record; qid uuid; BEGIN
 IF NOT public.has_permission(auth.uid(),'create') OR NOT public.course_scope(auth.uid(),_source) OR NOT public.can_see_course(auth.uid(),_source) THEN RAISE EXCEPTION 'No autorizado'; END IF;
 SELECT * INTO s FROM public.courses WHERE id=_source;
 IF _campaign IS NOT NULL AND (NOT public.can_access_campaign(auth.uid(),_campaign) OR NOT EXISTS(SELECT 1 FROM public.campaigns WHERE id=_campaign AND tenant_id=s.tenant_id)) THEN RAISE EXCEPTION 'Campaña no autorizada'; END IF;
 INSERT INTO public.courses(title,summary,tone,description,kind,status,campaign_id,is_institutional,pass_score,max_attempts,xp,created_by,certificate_template_id,certificate_hours,tenant_id,quiz_minutes,ai_context,is_template)
 VALUES(CASE WHEN _as_template THEN 'Plantilla · '||regexp_replace(s.title,'^Plantilla · ','') ELSE regexp_replace(s.title,'^Plantilla · ','') END,s.summary,s.tone,s.description,s.kind,'draft',CASE WHEN _as_template THEN NULL ELSE _campaign END,CASE WHEN _as_template THEN false ELSE _campaign IS NULL AND s.is_institutional END,s.pass_score,s.max_attempts,s.xp,auth.uid(),s.certificate_template_id,s.certificate_hours,s.tenant_id,s.quiz_minutes,s.ai_context,_as_template) RETURNING id INTO nid;
 FOR m IN SELECT * FROM public.course_modules WHERE course_id=_source ORDER BY position LOOP
  INSERT INTO public.course_modules(course_id,position,title) VALUES(nid,m.position,m.title) RETURNING id INTO mid;
  -- F37: only keep attachments valid for the destination campaign/account.
  INSERT INTO public.lessons(module_id,position,title,content,document_id,video_url)
  SELECT mid,l.position,l.title,l.content,
   CASE WHEN EXISTS(SELECT 1 FROM public.documents d WHERE d.id=l.document_id AND d.tenant_id=s.tenant_id AND (d.campaign_id IS NULL OR d.campaign_id=_campaign)) THEN l.document_id ELSE NULL END,
   l.video_url FROM public.lessons l WHERE l.module_id=m.id;
 END LOOP;
 FOR q IN SELECT qq.*,k.correct,k.explanation FROM public.quiz_questions qq LEFT JOIN public.quiz_answer_keys k ON k.question_id=qq.id WHERE qq.course_id=_source ORDER BY qq.position LOOP
  INSERT INTO public.quiz_questions(course_id,position,prompt,qtype,options) VALUES(nid,q.position,q.prompt,q.qtype,q.options) RETURNING id INTO qid;
  INSERT INTO public.quiz_answer_keys(question_id,correct,explanation) VALUES(qid,coalesce(q.correct,'{}'),coalesce(q.explanation,''));
 END LOOP;
 RETURN nid; END $function$;

CREATE OR REPLACE FUNCTION public.course_has_activity(_course uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
 SELECT EXISTS(SELECT 1 FROM public.quiz_attempts WHERE course_id=_course)
 OR EXISTS(SELECT 1 FROM public.certificates WHERE course_id=_course)
 OR EXISTS(SELECT 1 FROM public.lesson_progress lp JOIN public.lessons l ON l.id=lp.lesson_id JOIN public.course_modules m ON m.id=l.module_id WHERE m.course_id=_course)
$function$;

CREATE OR REPLACE FUNCTION public.guard_course_structure()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
 IF TG_TABLE_NAME='lessons' THEN
  IF EXISTS(SELECT 1 FROM public.lesson_progress WHERE lesson_id=OLD.id) THEN RAISE EXCEPTION 'Esta lección tiene avance de participantes; no se puede eliminar'; END IF;
 ELSIF TG_TABLE_NAME='quiz_questions' THEN
  IF EXISTS(SELECT 1 FROM public.quiz_attempts WHERE course_id=OLD.course_id) THEN RAISE EXCEPTION 'La evaluación ya tiene intentos; no se pueden eliminar preguntas'; END IF;
 END IF;
 RETURN OLD; END $function$;

CREATE OR REPLACE FUNCTION public.guard_document_file()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'storage'
AS $function$
DECLARE attaching boolean; BEGIN
IF auth.uid() IS NULL THEN RETURN NEW; END IF;
IF TG_OP='INSERT' THEN attaching:=true; ELSE attaching:= NEW.file_path IS DISTINCT FROM OLD.file_path OR NEW.external_url IS DISTINCT FROM OLD.external_url; END IF;
IF attaching AND coalesce(NEW.file_path,'')<>'' AND NEW.external_url IS NULL THEN
 IF NOT public.has_permission(auth.uid(),'upload') THEN RAISE EXCEPTION 'No tienes permiso para adjuntar archivos'; END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='documents' AND o.name=NEW.file_path AND o.owner=auth.uid()) THEN RAISE EXCEPTION 'El archivo no te pertenece'; END IF;
 IF EXISTS(SELECT 1 FROM public.documents d WHERE d.file_path=NEW.file_path AND d.id<>NEW.id) THEN RAISE EXCEPTION 'Ese archivo ya está vinculado a otro documento'; END IF;
END IF;
RETURN NEW; END $function$;

CREATE OR REPLACE FUNCTION public.guard_learning_history()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE cid uuid; prior uuid; BEGIN
 IF TG_TABLE_NAME='courses' THEN
  IF TG_OP='DELETE' THEN
   IF public.course_has_activity(OLD.id) THEN RAISE EXCEPTION 'Este curso tiene actividad; conserva el historial y crea una copia para una nueva versión'; END IF;
   RETURN OLD;
  END IF;
  IF (NEW.pass_score,NEW.max_attempts,NEW.quiz_minutes,NEW.xp,NEW.kind,NEW.campaign_id,NEW.tenant_id) IS DISTINCT FROM (OLD.pass_score,OLD.max_attempts,OLD.quiz_minutes,OLD.xp,OLD.kind,OLD.campaign_id,OLD.tenant_id) AND public.course_has_activity(OLD.id) THEN RAISE EXCEPTION 'El curso tiene actividad; crea una copia para cambiar evaluación o alcance'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='UPDATE' AND to_jsonb(NEW)=to_jsonb(OLD) THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME IN ('course_modules','quiz_questions') THEN
  IF TG_OP<>'DELETE' THEN cid:=NEW.course_id; END IF;
  IF TG_OP<>'INSERT' THEN prior:=OLD.course_id; END IF;
 ELSIF TG_TABLE_NAME='lessons' THEN
  IF TG_OP<>'DELETE' THEN SELECT course_id INTO cid FROM public.course_modules WHERE id=NEW.module_id; END IF;
  IF TG_OP<>'INSERT' THEN SELECT course_id INTO prior FROM public.course_modules WHERE id=OLD.module_id; END IF;
 ELSIF TG_TABLE_NAME='quiz_answer_keys' THEN
  IF TG_OP<>'DELETE' THEN SELECT course_id INTO cid FROM public.quiz_questions WHERE id=NEW.question_id; END IF;
  IF TG_OP<>'INSERT' THEN SELECT course_id INTO prior FROM public.quiz_questions WHERE id=OLD.question_id; END IF;
 END IF;
 IF public.course_has_activity(cid) OR public.course_has_activity(prior) THEN RAISE EXCEPTION 'El curso tiene actividad; crea una copia para modificar su estructura o respuestas'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.guard_tenant_scope()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE tid uuid; BEGIN
 IF TG_TABLE_NAME='profiles' THEN
  IF TG_OP='UPDATE' AND NEW.tenant_id IS DISTINCT FROM OLD.tenant_id AND auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'Cuenta protegida'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.campaign_id IS NOT NULL THEN SELECT tenant_id INTO tid FROM public.campaigns WHERE id=NEW.campaign_id; NEW.tenant_id:=tid; END IF;
 IF TG_TABLE_NAME='courses' THEN
  IF NEW.certificate_template_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.certificate_templates WHERE id=NEW.certificate_template_id AND tenant_id=NEW.tenant_id) THEN RAISE EXCEPTION 'El certificado pertenece a otra cuenta'; END IF;
 END IF;
 RETURN NEW; END $function$;

CREATE OR REPLACE FUNCTION public.resource_scope(_user uuid, _resource uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$ SELECT EXISTS(SELECT 1 FROM public.resources r WHERE r.id=_resource AND public.can_access_campaign(_user,r.campaign_id)) $function$;

CREATE OR REPLACE FUNCTION public.set_user_access(_target uuid, _role app_role, _campaigns uuid[])
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ DECLARE tid uuid; BEGIN
 IF NOT public.is_org_admin(auth.uid()) THEN RAISE EXCEPTION 'No autorizado'; END IF;
 IF NOT public.can_view_user(auth.uid(),_target) THEN RAISE EXCEPTION 'Usuario de otra cuenta'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.roles WHERE key=_role::text) THEN RAISE EXCEPTION 'Rol no disponible'; END IF;
 IF NOT public.role_within(auth.uid(),_role) THEN RAISE EXCEPTION 'No puedes asignar un rol con permisos superiores a los tuyos'; END IF;
 IF NOT public.has_role(auth.uid(),'super_admin') AND EXISTS(SELECT 1 FROM public.user_roles ur WHERE ur.user_id=_target AND NOT public.role_within(auth.uid(),ur.role)) THEN RAISE EXCEPTION 'No puedes modificar el acceso de una persona con permisos superiores'; END IF;
 IF cardinality(_campaigns)>50 OR array_position(_campaigns,NULL) IS NOT NULL THEN RAISE EXCEPTION 'Lista de campañas inválida'; END IF;
 IF (_role='super_admin' OR public.has_role(_target,'super_admin')) AND NOT public.has_role(auth.uid(),'super_admin') THEN RAISE EXCEPTION 'No autorizado'; END IF;
 -- F05: never remove the last super administrator.
 IF _role<>'super_admin' AND public.has_role(_target,'super_admin') AND NOT EXISTS(SELECT 1 FROM public.user_roles WHERE role='super_admin' AND user_id<>_target) THEN RAISE EXCEPTION 'Es el último súper administrador; asigna primero un relevo'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(_campaigns) id WHERE NOT public.can_access_campaign(auth.uid(),id)) THEN RAISE EXCEPTION 'Campaña no autorizada'; END IF;
 IF (SELECT count(DISTINCT tenant_id) FROM public.campaigns WHERE id=ANY(_campaigns))>1 THEN RAISE EXCEPTION 'Una persona debe pertenecer a una sola cuenta'; END IF;
 SELECT tenant_id INTO tid FROM public.campaigns WHERE id=ANY(_campaigns) LIMIT 1;
 IF tid IS NOT NULL AND public.has_role(auth.uid(),'super_admin') THEN UPDATE public.profiles SET tenant_id=tid WHERE id=_target; END IF;
 DELETE FROM public.user_roles WHERE user_id=_target; INSERT INTO public.user_roles(user_id,role) VALUES(_target,_role);
 DELETE FROM public.campaign_members WHERE user_id=_target; INSERT INTO public.campaign_members(user_id,campaign_id) SELECT _target,unnest(_campaigns);
 END $function$;

DROP TRIGGER IF EXISTS course_history_guard ON public.courses;
CREATE TRIGGER course_history_guard BEFORE DELETE OR UPDATE ON public.courses FOR EACH ROW EXECUTE FUNCTION guard_learning_history();
DROP TRIGGER IF EXISTS document_file_guard ON public.documents;
CREATE TRIGGER document_file_guard BEFORE INSERT OR UPDATE ON public.documents FOR EACH ROW EXECUTE FUNCTION guard_document_file();
DROP TRIGGER IF EXISTS document_tenant_guard ON public.documents;
CREATE TRIGGER document_tenant_guard BEFORE INSERT OR UPDATE ON public.documents FOR EACH ROW EXECUTE FUNCTION guard_tenant_scope();
DROP TRIGGER IF EXISTS key_history_guard ON public.quiz_answer_keys;
CREATE TRIGGER key_history_guard BEFORE INSERT OR DELETE OR UPDATE ON public.quiz_answer_keys FOR EACH ROW EXECUTE FUNCTION guard_learning_history();
DROP TRIGGER IF EXISTS lesson_activity_guard ON public.lessons;
CREATE TRIGGER lesson_activity_guard BEFORE DELETE ON public.lessons FOR EACH ROW EXECUTE FUNCTION guard_course_structure();
DROP TRIGGER IF EXISTS lesson_history_guard ON public.lessons;
CREATE TRIGGER lesson_history_guard BEFORE INSERT OR DELETE OR UPDATE ON public.lessons FOR EACH ROW EXECUTE FUNCTION guard_learning_history();
DROP TRIGGER IF EXISTS module_history_guard ON public.course_modules;
CREATE TRIGGER module_history_guard BEFORE INSERT OR DELETE OR UPDATE ON public.course_modules FOR EACH ROW EXECUTE FUNCTION guard_learning_history();
DROP TRIGGER IF EXISTS question_activity_guard ON public.quiz_questions;
CREATE TRIGGER question_activity_guard BEFORE DELETE ON public.quiz_questions FOR EACH ROW EXECUTE FUNCTION guard_course_structure();
DROP TRIGGER IF EXISTS quiz_history_guard ON public.quiz_questions;
CREATE TRIGGER quiz_history_guard BEFORE INSERT OR DELETE OR UPDATE ON public.quiz_questions FOR EACH ROW EXECUTE FUNCTION guard_learning_history();

-- F07: XP only via server functions; clients can no longer insert learning_events.
REVOKE INSERT ON public.learning_events FROM authenticated, anon;

-- F06: suspended accounts/campaigns lose operational access (super_admin keeps oversight).
CREATE OR REPLACE FUNCTION public.can_access_tenant(_user uuid, _tenant uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$ SELECT public.has_role(_user,'super_admin') OR (_tenant=public.user_tenant(_user) AND coalesce((SELECT active FROM public.tenants WHERE id=_tenant),true)) $function$;

CREATE OR REPLACE FUNCTION public.can_access_campaign(_user_id uuid, _campaign_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$ SELECT EXISTS(SELECT 1 FROM public.campaigns c WHERE c.id=_campaign_id AND public.can_access_tenant(_user_id,c.tenant_id) AND (public.has_role(_user_id,'super_admin') OR (c.active AND EXISTS(SELECT 1 FROM public.campaign_members m WHERE m.user_id=_user_id AND m.campaign_id=c.id)))) $function$;