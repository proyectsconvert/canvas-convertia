CREATE OR REPLACE FUNCTION public.guard_course_assignment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c record;
BEGIN
  SELECT campaign_id, tenant_id INTO c FROM public.courses WHERE id = NEW.course_id;
  IF NEW.campaign_id IS NULL AND NEW.role IS NULL AND NEW.user_id IS NULL THEN
    RAISE EXCEPTION 'La asignación necesita campaña, rol o persona';
  END IF;
  IF c.campaign_id IS NOT NULL AND NEW.campaign_id IS NOT NULL AND NEW.campaign_id <> c.campaign_id THEN
    RAISE EXCEPTION 'La campaña no corresponde al curso';
  END IF;
  IF NEW.campaign_id IS NOT NULL AND c.tenant_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.campaigns WHERE id = NEW.campaign_id AND tenant_id IS NOT NULL AND tenant_id <> c.tenant_id) THEN
    RAISE EXCEPTION 'La campaña pertenece a otra cuenta';
  END IF;
  IF NEW.user_id IS NOT NULL THEN
    IF c.tenant_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = NEW.user_id AND tenant_id = c.tenant_id) THEN
      RAISE EXCEPTION 'La persona pertenece a otra cuenta';
    END IF;
    IF c.campaign_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.campaign_members WHERE user_id = NEW.user_id AND campaign_id = c.campaign_id) THEN
      RAISE EXCEPTION 'La persona no tiene acceso a la campaña del curso';
    END IF;
  END IF;
  IF EXISTS (SELECT 1 FROM public.course_assignments a WHERE a.course_id = NEW.course_id AND a.id <> NEW.id
      AND a.campaign_id IS NOT DISTINCT FROM NEW.campaign_id AND a.role IS NOT DISTINCT FROM NEW.role AND a.user_id IS NOT DISTINCT FROM NEW.user_id) THEN
    RAISE EXCEPTION 'Esa asignación ya existe';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.guard_course_assignment() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_course_assignment ON public.course_assignments;
CREATE TRIGGER guard_course_assignment BEFORE INSERT OR UPDATE ON public.course_assignments
FOR EACH ROW EXECUTE FUNCTION public.guard_course_assignment();