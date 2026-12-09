CREATE TABLE public.certificate_templates (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120), design jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(design) = 'object'), is_default boolean NOT NULL DEFAULT false, created_by uuid, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.certificate_templates TO authenticated;
GRANT ALL ON public.certificate_templates TO service_role;
ALTER TABLE public.certificate_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read certificate templates" ON public.certificate_templates FOR SELECT TO authenticated USING (true);
CREATE POLICY "Create certificate templates" ON public.certificate_templates FOR INSERT TO authenticated WITH CHECK (public.has_permission(auth.uid(), 'tab_certificaciones') AND public.has_permission(auth.uid(), 'create') AND created_by = auth.uid());
CREATE POLICY "Edit certificate templates" ON public.certificate_templates FOR UPDATE TO authenticated USING (public.has_permission(auth.uid(), 'tab_certificaciones') AND public.has_permission(auth.uid(), 'edit')) WITH CHECK (public.has_permission(auth.uid(), 'tab_certificaciones') AND public.has_permission(auth.uid(), 'edit'));
CREATE POLICY "Delete certificate templates" ON public.certificate_templates FOR DELETE TO authenticated USING (public.has_permission(auth.uid(), 'tab_certificaciones') AND public.has_permission(auth.uid(), 'edit') AND NOT is_default);
ALTER TABLE public.courses ADD COLUMN certificate_template_id uuid REFERENCES public.certificate_templates(id) ON DELETE RESTRICT;
ALTER TABLE public.courses ADD COLUMN certificate_hours numeric NOT NULL DEFAULT 0 CHECK (certificate_hours >= 0 AND certificate_hours <= 10000);
ALTER TABLE public.certificates ADD COLUMN design_snapshot jsonb;
CREATE OR REPLACE FUNCTION public.snapshot_certificate_design() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c record; config jsonb; recipient text; grade integer;
BEGIN
 SELECT co.*, ca.name AS campaign_name INTO c FROM public.courses co LEFT JOIN public.campaigns ca ON ca.id=co.campaign_id WHERE co.id=NEW.course_id;
 SELECT full_name INTO recipient FROM public.profiles WHERE id=NEW.user_id;
 SELECT max(score) INTO grade FROM public.quiz_attempts WHERE user_id=NEW.user_id AND course_id=NEW.course_id AND passed;
 SELECT design INTO config FROM public.certificate_templates WHERE id=c.certificate_template_id;
 IF config IS NULL THEN SELECT design INTO config FROM public.certificate_templates ORDER BY is_default DESC, created_at, id LIMIT 1; END IF;
 NEW.design_snapshot := jsonb_build_object('design', coalesce(config, '{}'::jsonb), 'name',recipient,'course',c.title,'description',c.description,'campaign',coalesce(c.campaign_name,'Institucional'),'hours',c.certificate_hours,'score',grade);
 RETURN NEW;
END $$;
CREATE TRIGGER certificate_design_at_issue BEFORE INSERT ON public.certificates FOR EACH ROW EXECUTE FUNCTION public.snapshot_certificate_design();
UPDATE public.certificates ce SET design_snapshot=jsonb_build_object('design','{}'::jsonb,'name',p.full_name,'course',c.title,'description',c.description,'campaign',coalesce(ca.name,'Institucional'),'hours',c.certificate_hours,'score',(select max(score) from public.quiz_attempts a where a.user_id=ce.user_id and a.course_id=ce.course_id and a.passed)) FROM public.profiles p, public.courses c LEFT JOIN public.campaigns ca ON ca.id=c.campaign_id WHERE p.id=ce.user_id AND c.id=ce.course_id AND ce.design_snapshot IS NULL;
CREATE OR REPLACE FUNCTION public.verify_certificate(_code text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT jsonb_build_object('name',coalesce(ce.design_snapshot->>'name',p.full_name),'course',coalesce(ce.design_snapshot->>'course',c.title),'issued_at',ce.issued_at,'code',ce.code,'snapshot',ce.design_snapshot) FROM public.certificates ce JOIN public.profiles p ON p.id=ce.user_id JOIN public.courses c ON c.id=ce.course_id WHERE ce.code=upper(trim(_code))
$$;