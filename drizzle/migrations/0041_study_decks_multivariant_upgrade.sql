-- Upgrade migration for environments that applied the earlier v1 of 0039_study_decks_and_cards.sql
ALTER TABLE public.course_study_decks
  ADD COLUMN IF NOT EXISTS variants_count integer NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS enabled boolean NOT NULL DEFAULT true;

ALTER TABLE public.course_study_cards
  ADD COLUMN IF NOT EXISTS variant_index integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS variant_title text NOT NULL DEFAULT '';

-- Backfill variant metadata from illustration JSON for cards created before this upgrade
UPDATE public.course_study_cards
SET
  variant_index = GREATEST(1, COALESCE((illustration->>'_v')::integer, variant_index, 1)),
  variant_title = CASE
    WHEN coalesce(variant_title, '') = '' THEN COALESCE(illustration->>'_vt', '')
    ELSE variant_title
  END
WHERE illustration ? '_v';

UPDATE public.course_study_decks d
SET variants_count = GREATEST(
  1,
  COALESCE((SELECT count(DISTINCT c.variant_index) FROM public.course_study_cards c WHERE c.deck_id = d.id), 1)
);

CREATE INDEX IF NOT EXISTS idx_course_study_cards_course_variant
  ON public.course_study_cards (course_id, variant_index, position);

CREATE TABLE IF NOT EXISTS public.user_study_variant_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  variant_index integer NOT NULL DEFAULT 1,
  accuracy integer NOT NULL DEFAULT 0,
  xp_earned integer NOT NULL DEFAULT 0,
  completed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_study_variant_runs_user_course
  ON public.user_study_variant_runs (user_id, course_id, completed_at DESC);

ALTER TABLE public.user_study_variant_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "study_variant_runs_own" ON public.user_study_variant_runs;
CREATE POLICY "study_variant_runs_own"
  ON public.user_study_variant_runs
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE OR REPLACE FUNCTION public.save_course_study_deck(
  _course uuid,
  _tagline text,
  _cards jsonb,
  _variants_count integer DEFAULT 3,
  _enabled boolean DEFAULT true
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_tenant uuid;
  v_deck_id uuid;
  v_item jsonb;
  v_pos integer := 0;
BEGIN
  IF NOT (public.can_modify_course(auth.uid(), _course) AND public.has_permission(auth.uid(), 'generate')) THEN
    RAISE EXCEPTION 'Solo el formador o editor puede generar el contenido interactivo de repaso';
  END IF;

  SELECT tenant_id INTO v_tenant FROM public.courses WHERE id = _course;
  IF v_tenant IS NULL THEN
    RAISE EXCEPTION 'Curso sin cuenta institucional';
  END IF;

  INSERT INTO public.course_study_decks (
    course_id, tenant_id, tagline, variants_count, cards_count, enabled, generated_by, generated_at, updated_at
  )
  VALUES (
    _course,
    v_tenant,
    coalesce(_tagline, ''),
    greatest(1, coalesce(_variants_count, 3)),
    jsonb_array_length(coalesce(_cards, '[]'::jsonb)),
    coalesce(_enabled, true),
    auth.uid(),
    now(),
    now()
  )
  ON CONFLICT (course_id) DO UPDATE SET
    tagline = EXCLUDED.tagline,
    variants_count = EXCLUDED.variants_count,
    cards_count = EXCLUDED.cards_count,
    enabled = EXCLUDED.enabled,
    generated_by = auth.uid(),
    generated_at = now(),
    updated_at = now()
  RETURNING id INTO v_deck_id;

  DELETE FROM public.course_study_cards WHERE deck_id = v_deck_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(_cards, '[]'::jsonb))
  LOOP
    INSERT INTO public.course_study_cards (
      deck_id, course_id, position, variant_index, variant_title,
      title, summary, key_points, illustration,
      question_prompt, question_kind, options, correct_index, explanation, is_rephrased_concept
    ) VALUES (
      v_deck_id,
      _course,
      v_pos,
      greatest(1, coalesce((v_item->>'variant_index')::integer, 1)),
      coalesce(v_item->>'variant_title', ''),
      coalesce(v_item->>'title', 'Concepto clave'),
      coalesce(v_item->>'summary', ''),
      coalesce(v_item->'key_points', '[]'::jsonb),
      coalesce(v_item->'illustration', '{}'::jsonb),
      coalesce(v_item->>'question_prompt', ''),
      coalesce(v_item->>'question_kind', 'scenario'),
      coalesce(v_item->'options', '[]'::jsonb),
      coalesce((v_item->>'correct_index')::integer, 0),
      coalesce(v_item->>'explanation', ''),
      coalesce((v_item->>'is_rephrased_concept')::boolean, false)
    );
    v_pos := v_pos + 1;
  END LOOP;

  RETURN v_deck_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_course_study_deck(uuid, text, jsonb, integer, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_course_study_deck_enabled(_course uuid, _enabled boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.can_modify_course(auth.uid(), _course) THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;
  UPDATE public.course_study_decks
     SET enabled = coalesce(_enabled, true), updated_at = now()
   WHERE course_id = _course;
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_course_study_deck_enabled(uuid, boolean) TO authenticated;
