-- Persistent Multi-Variant AI Study Decks & Cards (Duolingo-style interactive review)
-- Generated ONLY by trainers/editors (3–4 distinct variants per course), shared across all learners,
-- with per-user variant rotation so learners get fresh practice sets without exposing real exam questions.

CREATE TABLE IF NOT EXISTS public.course_study_decks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL UNIQUE REFERENCES public.courses(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  tagline text NOT NULL DEFAULT '',
  variants_count integer NOT NULL DEFAULT 3 CHECK (variants_count BETWEEN 1 AND 6),
  cards_count integer NOT NULL DEFAULT 0,
  enabled boolean NOT NULL DEFAULT true,
  generated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  generated_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.course_study_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deck_id uuid NOT NULL REFERENCES public.course_study_decks(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  variant_index integer NOT NULL DEFAULT 1 CHECK (variant_index BETWEEN 1 AND 6),
  variant_title text NOT NULL DEFAULT '',
  position integer NOT NULL,
  title text NOT NULL,
  summary text NOT NULL,
  key_points jsonb NOT NULL DEFAULT '[]'::jsonb,
  illustration jsonb NOT NULL DEFAULT '{}'::jsonb,
  question_prompt text NOT NULL,
  question_kind text NOT NULL DEFAULT 'single' CHECK (question_kind IN ('single', 'truefalse', 'scenario')),
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  correct_index integer NOT NULL DEFAULT 0,
  explanation text NOT NULL DEFAULT '',
  is_rephrased_concept boolean NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS course_study_cards_course_variant_idx
  ON public.course_study_cards (course_id, variant_index, position);
CREATE INDEX IF NOT EXISTS course_study_cards_deck_idx
  ON public.course_study_cards (deck_id, variant_index, position);

CREATE TABLE IF NOT EXISTS public.user_study_progress (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  card_id uuid NOT NULL REFERENCES public.course_study_cards(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  mastery integer NOT NULL DEFAULT 0 CHECK (mastery BETWEEN 0 AND 5),
  attempts integer NOT NULL DEFAULT 0,
  correct_attempts integer NOT NULL DEFAULT 0,
  last_correct boolean,
  next_review_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, card_id)
);

CREATE INDEX IF NOT EXISTS user_study_progress_user_course_idx
  ON public.user_study_progress (user_id, course_id);

-- Tracks which variants each learner has completed so returning learners rotate to a different variant.
CREATE TABLE IF NOT EXISTS public.user_study_variant_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  variant_index integer NOT NULL CHECK (variant_index BETWEEN 1 AND 6),
  accuracy integer NOT NULL DEFAULT 100 CHECK (accuracy BETWEEN 0 AND 100),
  xp_earned integer NOT NULL DEFAULT 0,
  completed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS user_study_variant_runs_user_course_idx
  ON public.user_study_variant_runs (user_id, course_id, completed_at DESC);

ALTER TABLE public.course_study_decks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_study_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_study_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_study_variant_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "study_decks read" ON public.course_study_decks;
CREATE POLICY "study_decks read" ON public.course_study_decks
  FOR SELECT TO authenticated
  USING (
    (enabled AND public.can_see_course((select auth.uid()), course_id))
    OR public.can_modify_course((select auth.uid()), course_id)
  );

DROP POLICY IF EXISTS "study_cards read" ON public.course_study_cards;
CREATE POLICY "study_cards read" ON public.course_study_cards
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.course_study_decks d
      WHERE d.id = deck_id
        AND (
          (d.enabled AND public.can_see_course((select auth.uid()), d.course_id))
          OR public.can_modify_course((select auth.uid()), d.course_id)
        )
    )
  );

DROP POLICY IF EXISTS "user_study_progress own" ON public.user_study_progress;
CREATE POLICY "user_study_progress own" ON public.user_study_progress
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

DROP POLICY IF EXISTS "user_study_variant_runs own" ON public.user_study_variant_runs;
CREATE POLICY "user_study_variant_runs own" ON public.user_study_variant_runs
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()))
  WITH CHECK (user_id = (select auth.uid()));

-- Transactional save: ONLY course authors/editors can create or update the shared multi-variant study deck.
CREATE OR REPLACE FUNCTION public.save_course_study_deck(
  _course uuid,
  _tagline text,
  _cards jsonb,
  _variants_count integer DEFAULT 3,
  _enabled boolean DEFAULT true
)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  uid uuid := auth.uid();
  c record;
  existing_id uuid;
  new_deck_id uuid;
  card jsonb;
  idx int := 0;
  v_count int := greatest(1, least(6, coalesce(_variants_count, 3)));
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'No autenticado'; END IF;
  SELECT id, tenant_id INTO c FROM public.courses WHERE id = _course;
  IF c IS NULL THEN RAISE EXCEPTION 'Curso no encontrado'; END IF;

  IF NOT public.can_modify_course(uid, _course) THEN
    RAISE EXCEPTION 'Solo el formador o editor puede generar contenido interactivo de repaso para este curso';
  END IF;

  IF _cards IS NULL OR jsonb_typeof(_cards) <> 'array' OR jsonb_array_length(_cards) = 0 THEN
    RAISE EXCEPTION 'El mazo debe contener al menos una tarjeta';
  END IF;

  SELECT id INTO existing_id FROM public.course_study_decks WHERE course_id = _course;

  IF existing_id IS NOT NULL THEN
    UPDATE public.course_study_decks
    SET tagline = left(trim(coalesce(_tagline, '')), 240),
        variants_count = v_count,
        cards_count = jsonb_array_length(_cards),
        enabled = coalesce(_enabled, true),
        generated_by = uid,
        updated_at = now()
    WHERE id = existing_id
    RETURNING id INTO new_deck_id;
    DELETE FROM public.course_study_cards WHERE deck_id = new_deck_id;
  ELSE
    INSERT INTO public.course_study_decks (course_id, tenant_id, tagline, variants_count, cards_count, enabled, generated_by)
    VALUES (_course, c.tenant_id, left(trim(coalesce(_tagline, '')), 240), v_count, jsonb_array_length(_cards), coalesce(_enabled, true), uid)
    RETURNING id INTO new_deck_id;
  END IF;

  FOR card IN SELECT * FROM jsonb_array_elements(_cards) LOOP
    INSERT INTO public.course_study_cards (
      deck_id, course_id, variant_index, variant_title, position, title, summary, key_points, illustration,
      question_prompt, question_kind, options, correct_index, explanation, is_rephrased_concept
    ) VALUES (
      new_deck_id,
      _course,
      greatest(1, least(6, coalesce((card->>'variant_index')::int, 1))),
      left(trim(coalesce(card->>'variant_title', '')), 120),
      idx,
      left(trim(coalesce(card->>'title', 'Concepto clave')), 180),
      left(trim(coalesce(card->>'summary', '')), 600),
      coalesce(card->'key_points', '[]'::jsonb),
      coalesce(card->'illustration', '{}'::jsonb),
      left(trim(coalesce(card->>'question_prompt', '')), 500),
      CASE WHEN card->>'question_kind' IN ('single', 'truefalse', 'scenario') THEN card->>'question_kind' ELSE 'single' END,
      coalesce(card->'options', '[]'::jsonb),
      greatest(0, coalesce((card->>'correct_index')::int, 0)),
      left(trim(coalesce(card->>'explanation', '')), 600),
      coalesce((card->>'is_rephrased_concept')::boolean, false)
    );
    idx := idx + 1;
  END LOOP;

  RETURN new_deck_id;
END $$;

REVOKE ALL ON FUNCTION public.save_course_study_deck(uuid, text, jsonb, integer, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.save_course_study_deck(uuid, text, jsonb, integer, boolean) TO authenticated;

-- Toggle enabled/disabled without regenerating
CREATE OR REPLACE FUNCTION public.set_course_study_deck_enabled(_course uuid, _enabled boolean)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_modify_course(auth.uid(), _course) THEN
    RAISE EXCEPTION 'No tienes permiso para cambiar el repaso interactivo de este curso';
  END IF;
  UPDATE public.course_study_decks SET enabled = _enabled, updated_at = now() WHERE course_id = _course;
END $$;

REVOKE ALL ON FUNCTION public.set_course_study_deck_enabled(uuid, boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_course_study_deck_enabled(uuid, boolean) TO authenticated;
