ALTER TABLE public.courses ADD COLUMN is_template boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.can_see_course(_user_id uuid, _course_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT public.course_scope(_user_id,_course_id) AND EXISTS(SELECT 1 FROM public.courses c WHERE c.id=_course_id AND (public.can_edit_course(_user_id) OR c.created_by=_user_id OR (c.status='published' AND NOT c.is_template AND (c.is_institutional OR public.is_assigned(_user_id,c.id))))) $$;

CREATE OR REPLACE FUNCTION public.clone_course(_source uuid, _as_template boolean, _campaign uuid)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$ DECLARE s record; nid uuid; m record; mid uuid; q record; qid uuid; BEGIN
 IF NOT public.can_edit_course(auth.uid()) OR NOT public.course_scope(auth.uid(),_source) THEN RAISE EXCEPTION 'No autorizado'; END IF;
 SELECT * INTO s FROM public.courses WHERE id=_source;
 IF _campaign IS NOT NULL AND (NOT public.can_access_campaign(auth.uid(),_campaign) OR NOT EXISTS(SELECT 1 FROM public.campaigns WHERE id=_campaign AND tenant_id=s.tenant_id)) THEN RAISE EXCEPTION 'Campaña no autorizada'; END IF;
 INSERT INTO public.courses(title,summary,tone,description,kind,status,campaign_id,is_institutional,pass_score,max_attempts,xp,created_by,certificate_template_id,certificate_hours,tenant_id,quiz_minutes,ai_context,is_template)
 VALUES(CASE WHEN _as_template THEN 'Plantilla · '||regexp_replace(s.title,'^Plantilla · ','') ELSE regexp_replace(s.title,'^Plantilla · ','') END,s.summary,s.tone,s.description,s.kind,'draft',CASE WHEN _as_template THEN NULL ELSE _campaign END,CASE WHEN _as_template THEN false ELSE _campaign IS NULL AND s.is_institutional END,s.pass_score,s.max_attempts,s.xp,auth.uid(),s.certificate_template_id,s.certificate_hours,s.tenant_id,s.quiz_minutes,s.ai_context,_as_template) RETURNING id INTO nid;
 FOR m IN SELECT * FROM public.course_modules WHERE course_id=_source ORDER BY position LOOP
  INSERT INTO public.course_modules(course_id,position,title) VALUES(nid,m.position,m.title) RETURNING id INTO mid;
  INSERT INTO public.lessons(module_id,position,title,content,document_id,video_url) SELECT mid,position,title,content,document_id,video_url FROM public.lessons WHERE module_id=m.id;
 END LOOP;
 FOR q IN SELECT qq.*,k.correct,k.explanation FROM public.quiz_questions qq LEFT JOIN public.quiz_answer_keys k ON k.question_id=qq.id WHERE qq.course_id=_source ORDER BY qq.position LOOP
  INSERT INTO public.quiz_questions(course_id,position,prompt,qtype,options) VALUES(nid,q.position,q.prompt,q.qtype,q.options) RETURNING id INTO qid;
  INSERT INTO public.quiz_answer_keys(question_id,correct,explanation) VALUES(qid,coalesce(q.correct,'{}'),coalesce(q.explanation,''));
 END LOOP;
 RETURN nid; END $$;

CREATE TABLE public.certificate_signatures(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 certificate_id uuid NOT NULL REFERENCES public.certificates(id) ON DELETE CASCADE,
 signer_id uuid NOT NULL,
 signer_name text NOT NULL DEFAULT '',
 signer_role text NOT NULL DEFAULT '',
 kind text NOT NULL CHECK (kind IN ('participante','responsable')),
 image text NOT NULL CHECK (length(image) < 400000 AND image LIKE 'data:image/png;base64,%'),
 signed_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(certificate_id, signer_id)
);
GRANT SELECT, INSERT, DELETE ON public.certificate_signatures TO authenticated;
GRANT ALL ON public.certificate_signatures TO service_role;
ALTER TABLE public.certificate_signatures ENABLE ROW LEVEL SECURITY;
CREATE POLICY "signatures read" ON public.certificate_signatures FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.certificates ce WHERE ce.id=certificate_id));
CREATE POLICY "signatures sign" ON public.certificate_signatures FOR INSERT TO authenticated WITH CHECK (signer_id=auth.uid() AND EXISTS(SELECT 1 FROM public.certificates ce WHERE ce.id=certificate_id AND ((kind='participante' AND ce.user_id=auth.uid()) OR (kind='responsable' AND ce.user_id<>auth.uid() AND public.has_permission(auth.uid(),'sign_certificates') AND public.can_view_user(auth.uid(),ce.user_id)))));
CREATE POLICY "signatures remove own" ON public.certificate_signatures FOR DELETE TO authenticated USING (signer_id=auth.uid());

CREATE OR REPLACE FUNCTION public.stamp_signature()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$ BEGIN
 SELECT full_name INTO NEW.signer_name FROM public.profiles WHERE id=NEW.signer_id;
 IF NEW.kind='participante' THEN NEW.signer_role:='Participante';
 ELSE SELECT r.label INTO NEW.signer_role FROM public.user_roles ur JOIN public.roles r ON r.key=ur.role::text WHERE ur.user_id=NEW.signer_id ORDER BY r.sort LIMIT 1; END IF;
 NEW.signer_role:=coalesce(NEW.signer_role,'Responsable'); NEW.signed_at:=now(); RETURN NEW; END $$;
CREATE TRIGGER signature_stamp BEFORE INSERT ON public.certificate_signatures FOR EACH ROW EXECUTE FUNCTION public.stamp_signature();

CREATE OR REPLACE FUNCTION public.verify_certificate(_code text)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
 SELECT jsonb_build_object('name',coalesce(ce.design_snapshot->>'name',p.full_name),'course',coalesce(ce.design_snapshot->>'course',c.title),'issued_at',ce.issued_at,'code',ce.code,'snapshot',ce.design_snapshot,
  'signatures',coalesce((SELECT jsonb_agg(jsonb_build_object('name',s.signer_name,'role',s.signer_role,'kind',s.kind,'image',s.image,'signed_at',s.signed_at) ORDER BY s.signed_at) FROM public.certificate_signatures s WHERE s.certificate_id=ce.id),'[]'::jsonb))
 FROM public.certificates ce JOIN public.profiles p ON p.id=ce.user_id JOIN public.courses c ON c.id=ce.course_id WHERE ce.code=upper(trim(_code))
$$;