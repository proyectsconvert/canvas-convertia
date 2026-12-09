ALTER TABLE public.campaign_routes ADD COLUMN IF NOT EXISTS published_snapshot jsonb;
ALTER TABLE public.campaign_routes ADD COLUMN IF NOT EXISTS has_draft boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.route_snapshot(_campaign uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.id,'title',s.title,'description',s.description,'kind',s.kind,'required',s.required,
    'declaration_text',s.declaration_text,'declaration_version',s.declaration_version,
    'courses',coalesce((SELECT jsonb_agg(c.course_id ORDER BY c.position) FROM public.campaign_stage_courses c WHERE c.stage_id=s.id),'[]'::jsonb)) ORDER BY s.position),'[]'::jsonb)
  FROM public.campaign_stages s WHERE s.campaign_id=_campaign AND NOT s.archived
$$;
REVOKE ALL ON FUNCTION public.route_snapshot(uuid) FROM public, anon, authenticated;

-- Backfill: existing published routes freeze their current stages as the published version.
UPDATE public.campaign_routes r SET published_snapshot=public.route_snapshot(r.campaign_id) WHERE r.status='published' AND r.published_snapshot IS NULL;

-- Snapshot is written on publish; plain draft saves only flag has_draft so participants keep seeing the published version.
CREATE OR REPLACE FUNCTION public.snapshot_route_on_save() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NEW.version IS DISTINCT FROM OLD.version THEN
    IF NEW.published_at IS DISTINCT FROM OLD.published_at AND NEW.status='published' THEN
      NEW.published_snapshot := public.route_snapshot(NEW.campaign_id); NEW.has_draft := false;
    ELSE
      NEW.has_draft := true;
    END IF;
  END IF;
  IF NEW.status<>'published' THEN NEW.published_snapshot := NULL; NEW.has_draft := false; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS snapshot_route_on_save ON public.campaign_routes;
CREATE TRIGGER snapshot_route_on_save BEFORE UPDATE ON public.campaign_routes FOR EACH ROW EXECUTE FUNCTION public.snapshot_route_on_save();

-- Course completion by the canonical rule: every lesson read and a passing attempt when the course has questions; empty courses never complete.
CREATE OR REPLACE FUNCTION public.course_complete(_user uuid, _course uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT (EXISTS(SELECT 1 FROM public.lessons l JOIN public.course_modules m ON m.id=l.module_id WHERE m.course_id=_course)
          OR EXISTS(SELECT 1 FROM public.quiz_questions q WHERE q.course_id=_course))
     AND public.lessons_left(_user,_course)=0
     AND (NOT EXISTS(SELECT 1 FROM public.quiz_questions q WHERE q.course_id=_course)
          OR EXISTS(SELECT 1 FROM public.quiz_attempts a WHERE a.user_id=_user AND a.course_id=_course AND a.passed))
$$;
REVOKE ALL ON FUNCTION public.course_complete(uuid,uuid) FROM public, anon;

-- Declarations are accepted against the published version and only after earlier required stages are complete.
CREATE OR REPLACE FUNCTION public.accept_stage(_stage uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; st jsonb; found jsonb; ok boolean;
BEGIN
  SELECT cr.* INTO r FROM public.campaign_routes cr JOIN public.campaign_stages s ON s.campaign_id=cr.campaign_id WHERE s.id=_stage;
  IF r IS NULL OR r.status<>'published' OR r.published_snapshot IS NULL OR NOT public.can_access_campaign(auth.uid(),r.campaign_id) THEN RAISE EXCEPTION 'Declaración no disponible'; END IF;
  FOR st IN SELECT value FROM jsonb_array_elements(r.published_snapshot) LOOP
    IF st->>'id'=_stage::text THEN found:=st; EXIT; END IF;
    IF (st->>'required')::boolean THEN
      IF st->>'kind'='declaration' THEN
        ok := EXISTS(SELECT 1 FROM public.stage_acceptances a WHERE a.stage_id=(st->>'id')::uuid AND a.user_id=auth.uid() AND a.version=(st->>'declaration_version')::int);
      ELSE
        ok := jsonb_array_length(st->'courses')>0 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(st->'courses') c WHERE NOT public.course_complete(auth.uid(),c::uuid));
      END IF;
      IF NOT ok THEN RAISE EXCEPTION 'Completa primero las etapas obligatorias anteriores'; END IF;
    END IF;
  END LOOP;
  IF found IS NULL OR found->>'kind'<>'declaration' THEN RAISE EXCEPTION 'Declaración no disponible'; END IF;
  INSERT INTO public.stage_acceptances(stage_id,user_id,version) VALUES(_stage,auth.uid(),(found->>'declaration_version')::int) ON CONFLICT DO NOTHING;
END $$;