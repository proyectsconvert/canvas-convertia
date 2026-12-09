CREATE TABLE public.campaign_stage_texts(
 campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
 position integer NOT NULL,
 title text NOT NULL CHECK (length(title) BETWEEN 2 AND 120),
 description text NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (campaign_id, position)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.campaign_stage_texts TO authenticated;
GRANT ALL ON public.campaign_stage_texts TO service_role;
ALTER TABLE public.campaign_stage_texts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "stage texts read" ON public.campaign_stage_texts FOR SELECT TO authenticated USING (public.can_access_campaign(auth.uid(), campaign_id));
CREATE POLICY "stage texts write" ON public.campaign_stage_texts FOR ALL TO authenticated USING (public.can_access_campaign(auth.uid(), campaign_id) AND public.can_edit_course(auth.uid())) WITH CHECK (public.can_access_campaign(auth.uid(), campaign_id) AND public.can_edit_course(auth.uid()));