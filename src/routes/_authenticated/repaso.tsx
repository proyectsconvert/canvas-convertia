import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Compass,
  Flame,
  GitBranch,
  GraduationCap,
  Heart,
  Keyboard,
  Layers,
  Lightbulb,
  NotebookPen,
  Play,
  RotateCcw,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Target,
  Trophy,
  Wand2,
  X,
  XCircle,
  Zap,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { requirePerm, warm } from "@/lib/guard";
import { canReceiveCourses, coursesQuery, KIND_LABEL, meQuery } from "@/lib/campus";
import { useActiveCampaign, matchesCampaign } from "@/lib/active-campaign";
import { useInstitution } from "@/lib/institution";
import type { StudyCardDraft } from "@/lib/ai.schemas";
import { pickNextVariantForUser } from "@/lib/study-rotation";
import { PageHead } from "@/components/campus/AppShell";
import { StudyIllustration } from "@/components/campus/StudyIllustration";
import {
  AudioOverviewBar,
  ConceptMindMap,
  Flashcard3DDeck,
  type StudioCard,
} from "@/components/campus/StudyStudioWidgets";
import { ReminderSettings } from "@/components/campus/ReminderSettings";
import { EmptyState, PageSkeleton, StatCard } from "@/components/campus/UiPrimitives";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/repaso")({
  beforeLoad: requirePerm("tab_aprendizaje"),
  loader: warm(() => [coursesQuery]),
  head: () => ({
    meta: [
      { title: "Repaso interactivo · Campus Vivo" },
      {
        name: "description",
        content:
          "Estudio interactivo estilo NotebookLM + Duolingo con tarjetas visuales 3D, mapa mental, pistas progresivas y rutas rotativas.",
      },
      { property: "og:title", content: "Repaso interactivo · Campus Vivo" },
      { property: "og:description", content: "Tarjetas ilustradas 3D, mapa mental y práctica interactiva." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: InteractiveReview,
});

type StoredCard = StudioCard;
type StoredDeck = {
  id: string;
  course_id: string;
  tagline: string;
  variants_count: number;
  cards_count: number;
  enabled: boolean;
  generated_at: string;
  cards: StoredCard[];
};

type StudioMode = "guided" | "flashcards" | "mindmap";

const RUN_HISTORY_PREFIX = "campus-vivo-variant-runs:v1:";
const STUDY_NOTES_PREFIX = "campus-vivo-study-notes:v1:";

function readLocalRuns(uid: string, courseId: string): number[] {
  try {
    const raw = localStorage.getItem(`${RUN_HISTORY_PREFIX}${uid}:${courseId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "number") : [];
  } catch {
    return [];
  }
}

function recordLocalRun(uid: string, courseId: string, variantIndex: number) {
  try {
    const prev = readLocalRuns(uid, courseId);
    const next = [variantIndex, ...prev].slice(0, 30);
    localStorage.setItem(`${RUN_HISTORY_PREFIX}${uid}:${courseId}`, JSON.stringify(next));
  } catch {
    // ignore storage quota
  }
}

function readLocalNote(uid: string, courseId: string): string {
  try {
    return localStorage.getItem(`${STUDY_NOTES_PREFIX}${uid}:${courseId}`) ?? "";
  } catch {
    return "";
  }
}

function saveLocalNote(uid: string, courseId: string, value: string) {
  try {
    localStorage.setItem(`${STUDY_NOTES_PREFIX}${uid}:${courseId}`, value.slice(0, 2000));
  } catch {
    // ignore storage quota
  }
}

const PRAISE = [
  "¡Excelente dominio!",
  "¡Respuesta impecable!",
  "¡Vas con gran impulso!",
  "¡Concepto asimilado!",
  "¡Exacto! Sigue así.",
];

function InteractiveReview() {
  const qc = useQueryClient();
  const reduce = useReducedMotion();
  const { data: me } = useQuery(meQuery);
  const { data: allCourses = [], isLoading: loadingCourses } = useQuery(coursesQuery);
  const active = useActiveCampaign();
  const { tenantId } = useInstitution();

  const uid = me?.id ?? "";
  const canAuthor =
    !!me?.permissions.has("tab_creador") && (!!me?.permissions.has("edit") || !!me?.permissions.has("create"));
  const receiveCatalog = canReceiveCourses(me, "catalog");

  const courses = useMemo(
    () =>
      receiveCatalog
        ? allCourses.filter(
            (c) =>
              c.status === "published" &&
              matchesCampaign(active, c.campaign_id) &&
              (!tenantId || c.tenant_id === tenantId),
          )
        : [],
    [allCourses, active, tenantId, receiveCatalog],
  );

  const decksQuery = useQuery({
    queryKey: ["study-decks", uid, courses.map((c) => c.id).join(",")],
    enabled: courses.length > 0,
    queryFn: async () => {
      const sb = supabase as any;
      const ids = courses.map((c) => c.id);
      const [dRes, cRes, pRes, rRes] = await Promise.all([
        sb.from("course_study_decks").select("*").in("course_id", ids),
        sb.from("course_study_cards").select("*").in("course_id", ids).order("position"),
        uid ? sb.from("user_study_progress").select("*").eq("user_id", uid).in("course_id", ids) : { data: [], error: null },
        uid
          ? sb
              .from("user_study_variant_runs")
              .select("course_id, variant_index, completed_at")
              .eq("user_id", uid)
              .in("course_id", ids)
              .order("completed_at", { ascending: false })
          : { data: [], error: null },
      ]);

      const deckMap = new Map<string, StoredDeck>();
      if (!dRes.error && Array.isArray(dRes.data)) {
        const cardsByDeck = new Map<string, StoredCard[]>();
        for (const row of (cRes.data ?? []) as any[]) {
          const rawColVar = Number(row.variant_index);
          const rawMetaVar = Number(row.illustration?._v);
          const variantIndex =
            rawColVar > 1 ? rawColVar : rawMetaVar >= 1 ? rawMetaVar : rawColVar >= 1 ? rawColVar : 1;
          const variantTitle = String(
            (row.variant_title && String(row.variant_title).trim()) || row.illustration?._vt || `Ruta ${variantIndex}`,
          );
          const arr = cardsByDeck.get(row.deck_id) ?? [];
          arr.push({
            id: row.id,
            position: row.position,
            variant_index: variantIndex,
            variant_title: variantTitle,
            title: row.title,
            summary: row.summary,
            key_points: Array.isArray(row.key_points) ? row.key_points : [],
            illustration: row.illustration,
            question_prompt: row.question_prompt,
            question_kind: row.question_kind,
            options: Array.isArray(row.options) ? row.options : [],
            correct_index: Number(row.correct_index) || 0,
            explanation: row.explanation ?? "",
            is_rephrased_concept: !!row.is_rephrased_concept,
          });
          cardsByDeck.set(row.deck_id, arr);
        }
        for (const d of dRes.data as any[]) {
          if (d.enabled === false) continue;
          const cards = (cardsByDeck.get(d.id) ?? []).sort(
            (a, b) => a.variant_index - b.variant_index || a.position - b.position,
          );
          if (!cards.length) continue;
          const variantsPresent = new Set(cards.map((c) => c.variant_index)).size;
          deckMap.set(d.course_id, {
            id: d.id,
            course_id: d.course_id,
            tagline: d.tagline ?? "",
            variants_count: Math.max(variantsPresent, Number(d.variants_count) || 1),
            cards_count: cards.length,
            enabled: d.enabled !== false,
            generated_at: d.generated_at,
            cards,
          });
        }
      }

      const masteryByCourse = new Map<string, { mastered: number; attempted: number }>();
      if (!pRes.error && Array.isArray(pRes.data)) {
        for (const p of pRes.data as any[]) {
          const cur = masteryByCourse.get(p.course_id) ?? { mastered: 0, attempted: 0 };
          cur.attempted += 1;
          if ((p.mastery ?? 0) >= 1) cur.mastered += 1;
          masteryByCourse.set(p.course_id, cur);
        }
      }

      const runsByCourse = new Map<string, number[]>();
      if (!rRes.error && Array.isArray(rRes.data)) {
        for (const run of rRes.data as any[]) {
          const list = runsByCourse.get(run.course_id) ?? [];
          list.push(Number(run.variant_index) || 1);
          runsByCourse.set(run.course_id, list);
        }
      }
      if (uid) {
        for (const id of ids) {
          const dbRuns = runsByCourse.get(id) ?? [];
          if (!dbRuns.length) {
            const loc = readLocalRuns(uid, id);
            if (loc.length) runsByCourse.set(id, loc);
          }
        }
      }

      return { deckMap, masteryByCourse, runsByCourse };
    },
  });

  // Active Interactive Studio State
  const [activeCourseId, setActiveCourseId] = useState<string | null>(null);
  const [activeVariant, setActiveVariant] = useState<number>(1);
  const [activeVariantTitle, setActiveVariantTitle] = useState<string>("");
  const [studioMode, setStudioMode] = useState<StudioMode>("guided");
  const [routeCards, setRouteCards] = useState<StoredCard[]>([]);
  const [queue, setQueue] = useState<StoredCard[]>([]);
  const [masteredSessionIds, setMasteredSessionIds] = useState<Set<string>>(new Set());
  const [retryIds, setRetryIds] = useState<Set<string>>(new Set());
  const [checkedKeyPoints, setCheckedKeyPoints] = useState<Set<number>>(new Set());
  const [completedCount, setCompletedCount] = useState(0);
  const [totalInitial, setTotalInitial] = useState(0);
  const [phase, setPhase] = useState<"learn" | "quiz" | "done">("learn");
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [checked, setChecked] = useState<null | { correct: boolean; message: string }>(null);
  const [hintStep, setHintStep] = useState<0 | 1 | 2>(0);
  const [eliminatedOption, setEliminatedOption] = useState<number | null>(null);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [sessionXp, setSessionXp] = useState(0);
  const [firstTryCorrect, setFirstTryCorrect] = useState(0);
  const [seenIds, setSeenIds] = useState<Set<string>>(new Set());
  const [studyNote, setStudyNote] = useState("");

  const currentCourse = courses.find((c) => c.id === activeCourseId);
  const currentCard = queue[0];

  function loadVariantSession(courseId: string, deck: StoredDeck, variantNum: number) {
    const variantCards = deck.cards.filter((c) => c.variant_index === variantNum);
    const playable = variantCards.length ? variantCards : deck.cards;

    setActiveCourseId(courseId);
    setActiveVariant(variantNum);
    setActiveVariantTitle(playable[0]?.variant_title || `Ruta ${variantNum}`);
    setStudioMode("guided");
    setRouteCards([...playable]);
    setQueue([...playable]);
    setMasteredSessionIds(new Set());
    setRetryIds(new Set());
    setCheckedKeyPoints(new Set());
    setTotalInitial(playable.length);
    setCompletedCount(0);
    setPhase("learn");
    setSelectedOption(null);
    setChecked(null);
    setHintStep(0);
    setEliminatedOption(null);
    setStreak(0);
    setBestStreak(0);
    setSessionXp(0);
    setFirstTryCorrect(0);
    setSeenIds(new Set());
    setStudyNote(uid ? readLocalNote(uid, courseId) : "");
  }

  function startRotatedSession(courseId: string, deck: StoredDeck, excludeVariant?: number) {
    const availableVariants = [...new Set(deck.cards.map((c) => c.variant_index))].sort((a, b) => a - b);
    const prevRuns = decksQuery.data?.runsByCourse.get(courseId) ?? (uid ? readLocalRuns(uid, courseId) : []);
    const history = excludeVariant !== undefined ? [excludeVariant, ...prevRuns] : prevRuns;
    const chosenVariant = pickNextVariantForUser(uid || "anon", courseId, availableVariants, history);
    loadVariantSession(courseId, deck, chosenVariant);
  }

  function jumpToCardInGuided(target: StoredCard, targetPhase: "learn" | "quiz" = "learn") {
    setStudioMode("guided");
    setQueue((prev) => {
      const without = prev.filter((x) => x.id !== target.id);
      return [target, ...without];
    });
    setPhase(targetPhase);
    setSelectedOption(null);
    setChecked(null);
    setHintStep(0);
    setEliminatedOption(null);
    setCheckedKeyPoints(new Set());
  }

  function revealNextHint() {
    if (!currentCard || phase !== "quiz" || checked) return;
    if (hintStep === 0) {
      setHintStep(1);
    } else if (hintStep === 1 && currentCard.options.length >= 3) {
      const wrongIndices = currentCard.options
        .map((_, i) => i)
        .filter((i) => i !== currentCard.correct_index);
      const elim = wrongIndices[0] ?? null;
      setEliminatedOption(elim);
      if (selectedOption === elim) setSelectedOption(null);
      setHintStep(2);
    }
  }

  async function persistCardAttempt(card: StoredCard, correct: boolean) {
    if (!uid || !activeCourseId || !/^[0-9a-f-]{36}$/i.test(card.id)) return;
    const sb = supabase as any;
    await sb.from("user_study_progress").upsert(
      {
        user_id: uid,
        card_id: card.id,
        course_id: activeCourseId,
        mastery: correct ? 2 : 0,
        attempts: 1,
        correct_attempts: correct ? 1 : 0,
        last_correct: correct,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,card_id" },
    );
  }

  async function persistVariantCompletion(courseId: string, variantIndex: number, accuracy: number, xp: number) {
    if (!uid) return;
    recordLocalRun(uid, courseId, variantIndex);
    const sb = supabase as any;
    await sb.from("user_study_variant_runs").insert({
      user_id: uid,
      course_id: courseId,
      variant_index: variantIndex,
      accuracy,
      xp_earned: xp,
    });
    qc.invalidateQueries({ queryKey: ["study-decks"] });
  }

  function handleCheck() {
    if (!currentCard || selectedOption === null || checked) return;
    const isCorrect = selectedOption === currentCard.correct_index;
    const isFirstTry = !seenIds.has(currentCard.id);

    setSeenIds((prev) => new Set(prev).add(currentCard.id));
    if (isCorrect) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      setBestStreak((b) => Math.max(b, nextStreak));
      setSessionXp((x) => x + 15 + (nextStreak >= 3 ? 5 : 0));
      if (isFirstTry) setFirstTryCorrect((n) => n + 1);
      setMasteredSessionIds((prev) => new Set(prev).add(currentCard.id));
      setRetryIds((prev) => {
        const next = new Set(prev);
        next.delete(currentCard.id);
        return next;
      });
      setChecked({
        correct: true,
        message: PRAISE[Math.floor(Math.random() * PRAISE.length)] ?? "¡Excelente!",
      });
    } else {
      setStreak(0);
      setRetryIds((prev) => new Set(prev).add(currentCard.id));
      setChecked({
        correct: false,
        message: "Casi… revisa la explicación y volveremos a practicar esta tarjeta al final.",
      });
    }
    void persistCardAttempt(currentCard, isCorrect);
  }

  function handleContinue() {
    if (!currentCard || !checked || !activeCourseId) return;
    const rest = queue.slice(1);
    if (checked.correct) {
      const nextDone = completedCount + 1;
      setCompletedCount(nextDone);
      if (rest.length === 0) {
        const finalAcc = totalInitial > 0 ? Math.round((firstTryCorrect / totalInitial) * 100) : 100;
        setQueue([]);
        setPhase("done");
        void persistVariantCompletion(activeCourseId, activeVariant, finalAcc, sessionXp);
      } else {
        setQueue(rest);
        setPhase("learn");
      }
    } else {
      setQueue([...rest, currentCard]);
      setPhase("learn");
    }
    setSelectedOption(null);
    setChecked(null);
    setHintStep(0);
    setEliminatedOption(null);
    setCheckedKeyPoints(new Set());
  }

  useEffect(() => {
    if (!activeCourseId || phase === "done" || studioMode !== "guided") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      if (phase === "learn" && (e.key === "Enter" || e.code === "Space")) {
        e.preventDefault();
        setPhase("quiz");
        setHintStep(0);
        setEliminatedOption(null);
        return;
      }
      if (phase === "quiz" && currentCard) {
        if (!checked && e.key.toLowerCase() === "p") {
          e.preventDefault();
          revealNextHint();
          return;
        }
        if (!checked && ["1", "2", "3", "4"].includes(e.key)) {
          const idx = Number(e.key) - 1;
          if (idx < currentCard.options.length && idx !== eliminatedOption) setSelectedOption(idx);
        } else if (e.key === "Enter") {
          e.preventDefault();
          if (!checked && selectedOption !== null) handleCheck();
          else if (checked) handleContinue();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /* ==================== ACTIVE NOTEBOOKLM + DUOLINGO INTERACTIVE STUDIO ==================== */
  if (activeCourseId && currentCourse) {
    const activeDeck = decksQuery.data?.deckMap.get(activeCourseId);
    const availableVariants = activeDeck
      ? [...new Set(activeDeck.cards.map((c) => c.variant_index))].sort((a, b) => a - b)
      : [activeVariant];
    const totalVariants = Math.max(availableVariants.length, activeDeck?.variants_count ?? 1);
    const accuracy = totalInitial > 0 ? Math.round((firstTryCorrect / totalInitial) * 100) : 100;
    const spotlightCard = currentCard ?? routeCards[0];

    return (
      <div className="w-full space-y-5 pb-12">
        {/* Top Studio Command Bar (Full Width) */}
        <div className="rounded-3xl border border-border bg-card p-4 shadow-soft">
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => setActiveCourseId(null)}
              aria-label="Salir del estudio interactivo"
              title="Volver al catálogo de repaso"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-border bg-band text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-bold text-foreground">{currentCourse.title}</span>
                <span className="inline-flex items-center gap-1 rounded-full bg-info-soft px-2.5 py-0.5 font-mono-ui text-[11px] font-bold text-info">
                  <Shuffle className="h-3 w-3" /> Ruta {activeVariant}/{totalVariants}
                </span>
                <span className="hidden text-xs text-muted-foreground md:inline">· {activeVariantTitle}</span>
              </div>

              {/* Segmented Live Progress Bar */}
              <div className="mt-2 flex items-center gap-1.5">
                {routeCards.map((rc) => {
                  const isMastered = masteredSessionIds.has(rc.id);
                  const isCurrent = studioMode === "guided" && phase !== "done" && currentCard?.id === rc.id;
                  const isRetry = retryIds.has(rc.id);
                  return (
                    <div
                      key={rc.id}
                      className={`h-2 flex-1 rounded-full transition-all duration-300 ${
                        isMastered
                          ? "bg-success"
                          : isCurrent
                            ? "bg-primary shadow-[0_0_10px_var(--primary)]"
                            : isRetry
                              ? "bg-warning"
                              : "bg-muted"
                      }`}
                    />
                  );
                })}
                <span className="ml-1.5 shrink-0 font-mono-ui text-[11px] font-bold text-primary">
                  {masteredSessionIds.size}/{routeCards.length}
                </span>
              </div>
            </div>

            {/* Live Gamified Telemetry */}
            <div className="flex shrink-0 items-center gap-2 text-xs font-bold">
              <span
                title="Racha de aciertos"
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 ${
                  streak >= 2 ? "bg-warning-soft text-warning-foreground" : "bg-band text-muted-foreground"
                }`}
              >
                <Flame className="h-3.5 w-3.5" /> {streak}
              </span>
              <span
                title="Experiencia de sesión"
                className="inline-flex items-center gap-1 rounded-full bg-mint px-2.5 py-1 text-primary"
              >
                <Zap className="h-3.5 w-3.5" /> +{sessionXp} XP
              </span>
              <span
                title="Precisión al primer intento"
                className="hidden items-center gap-1 rounded-full bg-band px-2.5 py-1 text-muted-foreground sm:inline-flex"
              >
                <Target className="h-3.5 w-3.5 text-primary" /> {accuracy}%
              </span>
            </div>
          </div>

          {/* Studio Mode Tabs + Quick Route Switcher */}
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-border/80 pt-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "guided", label: "Estudio + Reto", icon: Sparkles },
                  { id: "flashcards", label: "Tarjetas 3D", icon: Layers },
                  { id: "mindmap", label: "Mapa mental", icon: GitBranch },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setStudioMode(m.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                    studioMode === m.id
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "border border-border bg-band/60 text-muted-foreground hover:border-primary/40 hover:text-foreground"
                  }`}
                >
                  <m.icon className="h-3.5 w-3.5" /> {m.label}
                </button>
              ))}
            </div>

            {activeDeck && availableVariants.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-medium text-muted-foreground">Cambiar ruta:</span>
                {availableVariants.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => loadVariantSession(activeCourseId, activeDeck, v)}
                    className={`rounded-full px-2.5 py-1 font-mono-ui font-bold transition ${
                      v === activeVariant
                        ? "bg-info text-info-foreground shadow-xs"
                        : "border border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
                    }`}
                  >
                    R{v}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 3-Column Full-Width NotebookLM Study Studio */}
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_310px] xl:grid-cols-[264px_minmax(0,1fr)_320px]">
          {/* ==================== LEFT RAIL: ROUTE ROADMAP & AUDIO OVERVIEW ==================== */}
          <aside className="hidden space-y-4 xl:sticky xl:top-20 xl:block">
            {spotlightCard && <AudioOverviewBar card={spotlightCard} />}

            <div className="rounded-2xl border border-border bg-card p-4 shadow-soft">
              <div className="flex items-center justify-between gap-2">
                <span className="eyebrow">Mapa de la ruta</span>
                <span className="font-mono-ui text-[10px] font-bold text-primary">
                  {masteredSessionIds.size}/{routeCards.length}
                </span>
              </div>
              {activeDeck?.tagline && (
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">{activeDeck.tagline}</p>
              )}

              <div className="mt-3 space-y-1.5">
                {routeCards.map((rc, idx) => {
                  const isDone = masteredSessionIds.has(rc.id);
                  const isCurrent = studioMode === "guided" && phase !== "done" && currentCard?.id === rc.id;
                  const isRetry = retryIds.has(rc.id);
                  return (
                    <button
                      key={rc.id}
                      type="button"
                      onClick={() => jumpToCardInGuided(rc, "learn")}
                      className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left text-xs transition ${
                        isCurrent
                          ? "border-primary bg-mint/70 font-bold text-foreground"
                          : isDone
                            ? "border-success/25 bg-success-soft/45 text-foreground"
                            : "border-transparent bg-band/50 text-muted-foreground hover:border-border hover:text-foreground"
                      }`}
                    >
                      <span
                        className={`grid h-6 w-6 shrink-0 place-items-center rounded-lg font-mono-ui text-[10px] font-bold ${
                          isDone
                            ? "bg-success text-success-foreground"
                            : isCurrent
                              ? "bg-primary text-primary-foreground"
                              : isRetry
                                ? "bg-warning text-warning-foreground"
                                : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {isDone ? <CheckCircle2 className="h-3.5 w-3.5" /> : idx + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{rc.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-2xl border border-border bg-card/80 p-3.5 text-[11px] text-muted-foreground">
              <div className="mb-2 flex items-center gap-1.5 font-semibold text-foreground">
                <Keyboard className="h-3.5 w-3.5 text-primary" /> Atajos rápidos
              </div>
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span>Probar / Voltear</span>
                  <kbd className="rounded border border-border bg-band px-1.5 font-mono-ui text-[10px]">Espacio</kbd>
                </div>
                <div className="flex justify-between">
                  <span>Elegir opción</span>
                  <kbd className="rounded border border-border bg-band px-1.5 font-mono-ui text-[10px]">1 - 4</kbd>
                </div>
                <div className="flex justify-between">
                  <span>Pedir pista IA</span>
                  <kbd className="rounded border border-border bg-band px-1.5 font-mono-ui text-[10px]">P</kbd>
                </div>
                <div className="flex justify-between">
                  <span>Comprobar / Seguir</span>
                  <kbd className="rounded border border-border bg-band px-1.5 font-mono-ui text-[10px]">Enter</kbd>
                </div>
              </div>
            </div>
          </aside>

          {/* ==================== CENTER STAGE: MAIN INTERACTIVE WORKSPACE ==================== */}
          <div className="min-w-0">
            {studioMode === "flashcards" ? (
              <Flashcard3DDeck
                cards={routeCards}
                variantTitle={activeVariantTitle}
                masteredIds={masteredSessionIds}
                onMarkMastered={(card, ok) => {
                  if (ok) {
                    setMasteredSessionIds((prev) => new Set(prev).add(card.id));
                    setSessionXp((x) => x + 10);
                  } else {
                    setRetryIds((prev) => new Set(prev).add(card.id));
                  }
                  void persistCardAttempt(card, ok);
                }}
                onPracticeCard={(card) => jumpToCardInGuided(card, "quiz")}
              />
            ) : studioMode === "mindmap" ? (
              <ConceptMindMap
                courseTitle={currentCourse.title}
                variantTitle={activeVariantTitle}
                cards={routeCards}
                masteredIds={masteredSessionIds}
                onJumpToCard={(card) => jumpToCardInGuided(card, "learn")}
              />
            ) : phase === "done" ? (
              <motion.div
                initial={reduce ? false : { opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                className="rounded-3xl border border-primary/25 bg-card p-8 text-center shadow-soft sm:p-10"
              >
                <div className="mx-auto grid h-20 w-20 place-items-center rounded-3xl bg-gradient-to-br from-primary to-leaf text-primary-foreground shadow-soft">
                  <Trophy className="h-10 w-10" />
                </div>
                <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-mint px-3 py-1 text-xs font-semibold text-primary">
                  <Sparkles className="h-3.5 w-3.5" /> {activeVariantTitle} completada
                </span>
                <h2 className="mt-3 text-2xl font-bold sm:text-3xl">¡Sesión de repaso completada!</h2>
                <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                  Dominaste las tarjetas visuales de esta ruta en <b>{currentCourse.title}</b>.
                  {totalVariants > 1
                    ? " Al volver a entrar recibirás automáticamente otra variante para seguir reforzando con escenarios distintos."
                    : ""}
                </p>

                <div className="mx-auto mt-6 grid max-w-md grid-cols-3 gap-3">
                  <div className="rounded-2xl border border-border bg-band/70 p-3.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Precisión</div>
                    <div className="mt-1 font-mono-ui text-2xl font-bold text-primary">{accuracy}%</div>
                  </div>
                  <div className="rounded-2xl border border-border bg-band/70 p-3.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Mejor racha</div>
                    <div className="mt-1 font-mono-ui text-2xl font-bold text-warning-foreground">{bestStreak}</div>
                  </div>
                  <div className="rounded-2xl border border-border bg-band/70 p-3.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">XP ganados</div>
                    <div className="mt-1 font-mono-ui text-2xl font-bold text-success">+{sessionXp}</div>
                  </div>
                </div>

                <div className="mt-7 flex flex-wrap justify-center gap-3">
                  {activeDeck && totalVariants > 1 && (
                    <Button onClick={() => startRotatedSession(activeCourseId, activeDeck, activeVariant)}>
                      <Shuffle className="h-4 w-4" /> Practicar otra variante
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => setStudioMode("mindmap")}>
                    <GitBranch className="h-4 w-4" /> Ver mapa mental
                  </Button>
                  <Button variant="outline" onClick={() => setActiveCourseId(null)}>
                    Volver a mis cursos
                  </Button>
                  <Link
                    to="/aprendizaje/$courseId"
                    params={{ courseId: activeCourseId }}
                    className="inline-flex items-center gap-2 rounded-xl border border-primary/30 bg-mint px-4 py-2 text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground"
                  >
                    Ir al curso / evaluación →
                  </Link>
                </div>
              </motion.div>
            ) : currentCard ? (
              <AnimatePresence mode="wait">
                {phase === "learn" ? (
                  <motion.div
                    key={`learn-${currentCard.id}-${queue.length}`}
                    initial={reduce ? false : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-5"
                  >
                    <StudyIllustration spec={currentCard.illustration} />

                    <div className="rounded-3xl border border-border bg-card p-6 shadow-soft sm:p-7">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-mint px-3 py-0.5 text-[11px] font-bold text-primary">
                          Tarjeta conceptual · {activeVariantTitle}
                        </span>
                        {currentCard.is_rephrased_concept && (
                          <span className="rounded-full bg-info-soft px-3 py-0.5 text-[11px] font-semibold text-info">
                            Clave para tu evaluación
                          </span>
                        )}
                      </div>
                      <h2 className="text-xl font-bold text-foreground sm:text-2xl">{currentCard.title}</h2>
                      <p className="mt-2 text-[15px] leading-relaxed text-foreground/90">{currentCard.summary}</p>

                      {currentCard.key_points.length > 0 && (
                        <div className="mt-5 space-y-2.5 rounded-2xl border border-border bg-band/60 p-4">
                          <div className="flex items-center justify-between gap-2">
                            <span className="eyebrow text-primary">Checklist interactivo · Toca para marcar</span>
                            <span className="font-mono-ui text-[10px] text-muted-foreground">
                              {checkedKeyPoints.size}/{currentCard.key_points.length}
                            </span>
                          </div>
                          <ul className="space-y-2">
                            {currentCard.key_points.map((pt, idx) => {
                              const ticked = checkedKeyPoints.has(idx);
                              return (
                                <li key={idx}>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setCheckedKeyPoints((prev) => {
                                        const next = new Set(prev);
                                        if (next.has(idx)) next.delete(idx);
                                        else next.add(idx);
                                        return next;
                                      })
                                    }
                                    className={`flex w-full items-start gap-2.5 rounded-xl border px-3 py-2 text-left text-sm transition ${
                                      ticked
                                        ? "border-success/40 bg-success-soft/60 text-foreground"
                                        : "border-transparent bg-card/70 text-foreground hover:border-primary/30"
                                    }`}
                                  >
                                    <CheckCircle2
                                      className={`mt-0.5 h-4 w-4 shrink-0 transition ${
                                        ticked ? "text-success" : "text-primary/60"
                                      }`}
                                    />
                                    <span>{pt}</span>
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}

                      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setStudioMode("flashcards")}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-primary"
                        >
                          <Layers className="h-3.5 w-3.5" /> Prefiero modo Tarjetas 3D
                        </button>
                        <button
                          onClick={() => {
                            setPhase("quiz");
                            setHintStep(0);
                            setEliminatedOption(null);
                          }}
                          className="duo-cta inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-primary px-6 py-3.5 text-sm font-bold text-primary-foreground sm:w-auto"
                        >
                          ¡Entendido, ponme a prueba! <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key={`quiz-${currentCard.id}-${queue.length}`}
                    initial={reduce ? false : { opacity: 0, x: 16 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={reduce ? { opacity: 0 } : { opacity: 0, x: -16 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-5"
                  >
                    <StudyIllustration spec={currentCard.illustration} compact />

                    <div className="rounded-3xl border border-border bg-card p-6 shadow-soft sm:p-7">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-peach px-3 py-1 font-semibold text-warning-foreground">
                          <Sparkles className="h-3.5 w-3.5" />
                          {currentCard.question_kind === "scenario"
                            ? "Caso práctico"
                            : currentCard.question_kind === "truefalse"
                              ? "Verdadero o falso"
                              : "Reto rápido"}
                        </span>
                        <div className="flex items-center gap-3">
                          {!checked && hintStep < 2 && (
                            <button
                              type="button"
                              onClick={revealNextHint}
                              className="inline-flex items-center gap-1 font-semibold text-warning-foreground hover:underline lg:hidden"
                            >
                              <Lightbulb className="h-3.5 w-3.5" /> Pista
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => !checked && setPhase("learn")}
                            disabled={!!checked}
                            className="font-semibold text-primary hover:underline disabled:opacity-40"
                          >
                            Volver a ver tarjeta
                          </button>
                        </div>
                      </div>

                      <h2 className="text-lg font-bold leading-snug text-foreground sm:text-xl">
                        {currentCard.question_prompt}
                      </h2>

                      <div className="mt-5 space-y-3">
                        {currentCard.options.map((opt, idx) => {
                          const isPicked = selectedOption === idx;
                          const isCorrectOpt = idx === currentCard.correct_index;
                          const isEliminated = !checked && eliminatedOption === idx;
                          let stateStyle = "border-border bg-card hover:border-primary/50 hover:bg-mint/30";
                          if (isEliminated) {
                            stateStyle = "border-border/50 bg-band/40 opacity-40 line-through cursor-not-allowed";
                          } else if (!checked && isPicked) {
                            stateStyle = "border-primary bg-mint/70 ring-2 ring-primary/30";
                          } else if (checked) {
                            if (isCorrectOpt) {
                              stateStyle = "border-success bg-success-soft text-foreground";
                            } else if (isPicked && !isCorrectOpt) {
                              stateStyle = "border-destructive bg-destructive/10 text-foreground";
                            } else {
                              stateStyle = "border-border bg-band/40 opacity-65";
                            }
                          }

                          return (
                            <button
                              key={idx}
                              type="button"
                              disabled={!!checked || isEliminated}
                              onClick={() => setSelectedOption(idx)}
                              className={`duo-option flex w-full items-center gap-3.5 rounded-2xl border-2 px-4 py-3.5 text-left text-sm font-medium ${stateStyle}`}
                            >
                              <span
                                className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg border font-mono-ui text-xs font-bold ${
                                  checked && isCorrectOpt
                                    ? "border-success bg-success text-success-foreground"
                                    : checked && isPicked && !isCorrectOpt
                                      ? "border-destructive bg-destructive text-destructive-foreground"
                                      : isPicked
                                        ? "border-primary bg-primary text-primary-foreground"
                                        : "border-border bg-band text-muted-foreground"
                                }`}
                              >
                                {idx + 1}
                              </span>
                              <span className="flex-1">{opt}</span>
                              {checked && isCorrectOpt && <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />}
                              {checked && isPicked && !isCorrectOpt && (
                                <XCircle className="h-5 w-5 shrink-0 text-destructive" />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {!checked ? (
                        <div className="mt-6 flex items-center justify-between gap-3">
                          <span className="hidden text-xs text-muted-foreground sm:inline">
                            Usa las teclas <kbd className="rounded border border-border bg-band px-1.5 font-mono-ui">1–{currentCard.options.length}</kbd> o <kbd className="rounded border border-border bg-band px-1.5 font-mono-ui">P</kbd> para pista
                          </span>
                          <button
                            type="button"
                            disabled={selectedOption === null}
                            onClick={handleCheck}
                            className="duo-cta ml-auto inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-primary px-7 py-3.5 text-sm font-bold text-primary-foreground disabled:opacity-40 sm:w-auto"
                          >
                            Comprobar respuesta
                          </button>
                        </div>
                      ) : (
                        <motion.div
                          initial={reduce ? false : { opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          className={`mt-6 rounded-2xl border-2 p-4 ${
                            checked.correct
                              ? "border-success/40 bg-success-soft"
                              : "border-destructive/35 bg-destructive/10"
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="min-w-0 flex-1">
                              <div
                                className={`flex items-center gap-2 text-sm font-bold ${
                                  checked.correct ? "text-success" : "text-destructive"
                                }`}
                              >
                                {checked.correct ? (
                                  <CheckCircle2 className="h-5 w-5" />
                                ) : (
                                  <Heart className="h-5 w-5" />
                                )}
                                {checked.message}
                              </div>
                              <p className="mt-1.5 text-xs leading-relaxed text-foreground/90">
                                {currentCard.explanation}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={handleContinue}
                              className={`duo-cta shrink-0 rounded-2xl px-6 py-3 text-sm font-bold ${
                                checked.correct
                                  ? "bg-success text-success-foreground"
                                  : "bg-destructive text-destructive-foreground"
                              }`}
                            >
                              Continuar →
                            </button>
                          </div>
                        </motion.div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            ) : null}
          </div>

          {/* ==================== RIGHT RAIL: SMART HINTS, INSIGHTS & STUDY NOTES ==================== */}
          <aside className="space-y-4 lg:sticky lg:top-20">
            {/* Smart Hints / Operational Compass Panel */}
            <div className="rounded-2xl border border-primary/20 bg-card p-4 shadow-soft">
              <div className="flex items-center gap-2">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-warning-soft text-warning-foreground">
                  <Lightbulb className="h-4 w-4" />
                </span>
                <div className="leading-tight">
                  <div className="text-xs font-bold text-foreground">
                    {studioMode === "guided" && phase === "quiz" ? "Pistas inteligentes IA" : "Guía de estudio IA"}
                  </div>
                  <div className="text-[10px] text-muted-foreground">
                    {studioMode === "guided" && phase === "quiz"
                      ? "Ayuda progresiva sin revelar el examen"
                      : "Cómo aplicar este concepto hoy"}
                  </div>
                </div>
              </div>

              {studioMode === "guided" && phase === "quiz" && currentCard ? (
                <div className="mt-3.5 space-y-2.5">
                  {hintStep === 0 && !checked && (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      ¿Dudas en este reto? Activa una pista conceptual basada en la ilustración o descarta una opción incorrecta.
                    </p>
                  )}

                  {hintStep >= 1 && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="rounded-xl border border-warning/35 bg-warning-soft/70 p-3 text-xs text-foreground"
                    >
                      <div className="text-[10px] font-bold uppercase tracking-wider text-warning-foreground">
                        Pista 1 · Enfoque conceptual
                      </div>
                      <p className="mt-1 leading-relaxed">
                        Recuerda el principio de <b>{currentCard.illustration?.headline || currentCard.title}</b>:
                        {currentCard.illustration?.nodes?.[0]
                          ? ` enfócate en «${currentCard.illustration.nodes[0].label}» (${currentCard.illustration.nodes[0].detail}).`
                          : ` ${currentCard.summary}`}
                      </p>
                    </motion.div>
                  )}

                  {hintStep >= 2 && eliminatedOption !== null && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="rounded-xl border border-info/35 bg-info-soft/70 p-3 text-xs text-foreground"
                    >
                      <div className="text-[10px] font-bold uppercase tracking-wider text-info">
                        Pista 2 · Descarte activo
                      </div>
                      <p className="mt-1">
                        Descartamos la <b>opción {eliminatedOption + 1}</b> para ayudarte a enfocarte en las mejores alternativas.
                      </p>
                    </motion.div>
                  )}

                  {!checked && (
                    <div className="flex flex-col gap-2 pt-1">
                      {hintStep === 0 && (
                        <button
                          type="button"
                          onClick={revealNextHint}
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-warning/40 bg-warning-soft px-3 py-2 text-xs font-semibold text-warning-foreground transition hover:opacity-90"
                        >
                          <Lightbulb className="h-3.5 w-3.5" /> Revelar pista conceptual (P)
                        </button>
                      )}
                      {hintStep === 1 && currentCard.options.length >= 3 && (
                        <button
                          type="button"
                          onClick={revealNextHint}
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-info/40 bg-info-soft px-3 py-2 text-xs font-semibold text-info transition hover:opacity-90"
                        >
                          <Wand2 className="h-3.5 w-3.5" /> Descartar 1 opción incorrecta
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : spotlightCard ? (
                <div className="mt-3.5 space-y-2.5 text-xs">
                  <div className="rounded-xl border border-border bg-band/60 p-3">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-primary">
                      <Compass className="h-3 w-3" /> Enfoque de esta tarjeta
                    </div>
                    <p className="mt-1 leading-relaxed text-foreground/90">
                      {spotlightCard.illustration?.headline || spotlightCard.title}
                    </p>
                  </div>
                  {Array.isArray(spotlightCard.illustration?.nodes) && spotlightCard.illustration.nodes.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        3 pilares clave
                      </div>
                      {spotlightCard.illustration.nodes.slice(0, 3).map((n, i) => (
                        <div key={i} className="rounded-xl border border-border/70 bg-band/40 px-2.5 py-2">
                          <div className="font-semibold text-foreground">{n.label}</div>
                          <div className="text-[11px] text-muted-foreground">{n.detail}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </div>

            {/* Session Mastered Concepts */}
            <div className="rounded-2xl border border-border bg-card p-4 shadow-soft">
              <div className="flex items-center justify-between gap-2">
                <span className="eyebrow">Dominados hoy</span>
                <span className="rounded-full bg-success-soft px-2 py-0.5 font-mono-ui text-[10px] font-bold text-success">
                  {masteredSessionIds.size}
                </span>
              </div>
              {masteredSessionIds.size === 0 ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  Completa tu primer reto para empezar a iluminar tu mapa de dominio.
                </p>
              ) : (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {routeCards
                    .filter((c) => masteredSessionIds.has(c.id))
                    .map((c) => (
                      <span
                        key={c.id}
                        className="inline-flex items-center gap-1 rounded-full border border-success/30 bg-success-soft px-2.5 py-1 text-[11px] font-semibold text-success"
                      >
                        <CheckCircle2 className="h-3 w-3" /> {c.title}
                      </span>
                    ))}
                </div>
              )}
            </div>

            {/* Personal NotebookLM Quick Notes */}
            <div className="rounded-2xl border border-border bg-card p-4 shadow-soft">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="study-quick-note" className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                  <NotebookPen className="h-3.5 w-3.5 text-primary" /> Mis notas de estudio
                </label>
                <span className="text-[10px] text-muted-foreground">Auto-guardado</span>
              </div>
              <textarea
                id="study-quick-note"
                value={studyNote}
                onChange={(e) => {
                  setStudyNote(e.target.value);
                  if (uid && activeCourseId) saveLocalNote(uid, activeCourseId, e.target.value);
                }}
                rows={4}
                placeholder="Anota frases clave, pasos del protocolo o recordatorios propios de este curso…"
                className="mt-2.5 w-full resize-none rounded-xl border border-border bg-background p-2.5 text-xs leading-relaxed text-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>

            {/* Audio Guide visible on tablet/mobile where left rail is hidden */}
            {spotlightCard && (
              <div className="xl:hidden">
                <AudioOverviewBar card={spotlightCard} />
              </div>
            )}
          </aside>
        </div>
      </div>
    );
  }

  /* ==================== COURSE DECKS CATALOG VIEW (LEARNER) ==================== */
  const deckMap = decksQuery.data?.deckMap ?? new Map<string, StoredDeck>();
  const masteryMap = decksQuery.data?.masteryByCourse ?? new Map<string, { mastered: number; attempted: number }>();
  const runsMap = decksQuery.data?.runsByCourse ?? new Map<string, number[]>();

  const readyCourses = courses.filter((c) => deckMap.has(c.id));
  const coursesWithoutDeck = courses.filter((c) => !deckMap.has(c.id));
  const totalVariantsReady = [...deckMap.values()].reduce((s, d) => s + d.variants_count, 0);
  const totalCardsReady = [...deckMap.values()].reduce((s, d) => s + d.cards.length, 0);
  const totalMastered = [...masteryMap.values()].reduce((s, m) => s + m.mastered, 0);

  if (me && !receiveCatalog) {
    return (
      <div className="space-y-6">
        <PageHead
          eyebrow="Práctica inteligente"
          title="Repaso con tarjetas"
          sub="Practica con tarjetas visuales interactivas preparadas por tu equipo de formación."
        />
        <div className="rounded-3xl border border-primary/20 bg-gradient-to-br from-mint/60 via-card to-card p-8 shadow-soft">
          <div className="flex flex-wrap items-start gap-5">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <span className="inline-flex rounded-full bg-mint px-3 py-0.5 text-[11px] font-semibold text-primary">
                Modo gestión activo
              </span>
              <h2 className="text-xl font-bold text-deep">Tu rol no recibe cursos de repaso personal</h2>
              <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
                Desde <b>Cursos y quizzes</b> puedes activar y regenerar las 4 variantes de repaso interactivo para todos
                los participantes. Si deseas practicar con tarjetas en este rol, actívalo en <b>Permisos por rol → Asignación de cursos</b>.
              </p>
              <div className="flex flex-wrap gap-2.5 pt-3">
                {canAuthor && (
                  <Link
                    to="/creador"
                    className="rounded-full bg-primary px-5 py-2.5 text-xs font-semibold text-primary-foreground shadow-xs transition hover:opacity-95"
                  >
                    Configurar mazos en Cursos y quizzes →
                  </Link>
                )}
                {me.permissions.has("tab_permisos") && (
                  <Link
                    to="/permisos"
                    className="rounded-full border border-border bg-card px-4 py-2.5 text-xs font-semibold text-primary hover:bg-mint/40"
                  >
                    Permisos por rol
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Studio Banner Header */}
      <section className="relative overflow-hidden rounded-3xl border border-primary/20 bg-deep p-6 text-white shadow-soft sm:p-8">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            backgroundImage:
              "radial-gradient(circle at 86% 18%, var(--leaf), transparent 45%), linear-gradient(rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.05) 1px, transparent 1px)",
            backgroundSize: "100% 100%, 28px 28px, 28px 28px",
          }}
        />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-6">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-semibold text-leaf">
              <Sparkles className="h-3.5 w-3.5" /> Estudio interactivo IA · Tarjetas 3D + Mapa mental + Audio
            </span>
            <h1 className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">Repaso con tarjetas interactivas</h1>
            <p className="mt-1.5 text-sm leading-relaxed text-white/75">
              Aprende con ilustraciones interactivas, tarjetas 3D volteables, pistas inteligentes, mapa mental y
              audio-resumen. Cada curso incluye hasta <b>4 rutas distintas</b> que rotan automáticamente sin revelar preguntas reales del examen.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 backdrop-blur-xs">
              <Layers className="h-3.5 w-3.5 text-leaf" /> Tarjetas 3D
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 backdrop-blur-xs">
              <GitBranch className="h-3.5 w-3.5 text-leaf" /> Mapa mental
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 backdrop-blur-xs">
              <Lightbulb className="h-3.5 w-3.5 text-leaf" /> Pistas IA
            </span>
          </div>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Cursos con repaso"
          value={readyCourses.length}
          hint="Activados por tu formador"
          icon={GraduationCap}
          tone="primary"
        />
        <StatCard
          label="Variantes disponibles"
          value={totalVariantsReady}
          hint="Rutas distintas que rotan al repasar"
          icon={Shuffle}
          tone="info"
        />
        <StatCard label="Tarjetas visuales" value={totalCardsReady} hint="Ilustraciones educativas + retos" icon={Layers} />
        <StatCard label="Tarjetas dominadas" value={totalMastered} hint="Tu progreso personal de práctica" icon={Trophy} tone="success" />
      </div>

      {loadingCourses || decksQuery.isLoading ? (
        <PageSkeleton cards={0} rows={4} />
      ) : readyCourses.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="Aún no hay cursos con repaso interactivo activado"
          description={
            canAuthor
              ? "Como formador, activa el check de «Contenido interactivo de repaso» desde Cursos y quizzes para generar 4 variantes para todo tu equipo."
              : "Tu equipo de formación aún no ha activado sesiones de repaso interactivo para tus cursos actuales. Revisa tus cursos en Mi aprendizaje."
          }
          action={
            canAuthor ? (
              <Link
                to="/creador"
                className="rounded-full bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground"
              >
                Activar repaso en Cursos y quizzes →
              </Link>
            ) : (
              <Link
                to="/aprendizaje"
                className="rounded-full bg-primary px-5 py-2 text-xs font-semibold text-primary-foreground"
              >
                Ir a Mi aprendizaje
              </Link>
            )
          }
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {readyCourses.map((c) => {
            const deck = deckMap.get(c.id)!;
            const prog = masteryMap.get(c.id);
            const runs = runsMap.get(c.id) ?? [];
            const distinctDone = new Set(runs).size;
            const availableVariants = [...new Set(deck.cards.map((x) => x.variant_index))].sort((a, b) => a - b);
            const nextVariant = pickNextVariantForUser(uid || "anon", c.id, availableVariants, runs);
            const previewCard = deck.cards.find((x) => x.variant_index === nextVariant) ?? deck.cards[0];
            const totalCards = deck.cards.length;
            const mastered = prog?.mastered ?? 0;
            const pct = totalCards > 0 ? Math.min(100, Math.round((mastered / totalCards) * 100)) : 0;

            return (
              <article
                key={c.id}
                className="flex flex-col justify-between overflow-hidden rounded-2xl border border-border bg-card shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/40"
              >
                <div className="p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-mint px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                      {KIND_LABEL[c.kind] ?? c.kind}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-info-soft px-2.5 py-0.5 text-[11px] font-semibold text-info">
                      <Shuffle className="h-3 w-3" /> {deck.variants_count} ruta{deck.variants_count === 1 ? "" : "s"}
                    </span>
                  </div>

                  <h3 className="mt-3 text-base font-bold leading-snug text-foreground">{c.title}</h3>
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                    {deck.tagline || c.summary || c.description || "Repasa los conceptos clave con ilustraciones y retos prácticos."}
                  </p>

                  {previewCard?.illustration && (
                    <div className="mt-4">
                      <StudyIllustration spec={previewCard.illustration} compact />
                    </div>
                  )}

                  <div className="mt-4 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>
                        Rutas completadas: <b className="text-foreground">{distinctDone}/{deck.variants_count}</b>
                      </span>
                      <span className="font-mono-ui font-semibold text-primary">{pct}% dominio</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 border-t border-border bg-band/35 px-5 py-3.5">
                  <Button className="flex-1" onClick={() => startRotatedSession(c.id, deck)}>
                    <Play className="h-4 w-4" />
                    {distinctDone > 0
                      ? `Siguiente ruta (Ruta ${nextVariant})`
                      : `Abrir estudio (Ruta ${nextVariant})`}
                  </Button>
                  <button
                    type="button"
                    title="Abrir directamente en Mapa mental"
                    onClick={() => {
                      startRotatedSession(c.id, deck);
                      setStudioMode("mindmap");
                    }}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-border bg-card text-muted-foreground transition hover:border-primary/40 hover:text-primary"
                  >
                    <GitBranch className="h-4 w-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {canAuthor && coursesWithoutDeck.length > 0 && readyCourses.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-band/60 px-5 py-4 text-xs">
          <span className="text-muted-foreground">
            <b className="text-foreground">Nota para formadores:</b> Hay {coursesWithoutDeck.length} curso
            {coursesWithoutDeck.length === 1 ? "" : "s"} publicado{coursesWithoutDeck.length === 1 ? "" : "s"} sin repaso interactivo activado.
          </span>
          <Link to="/creador" className="font-semibold text-primary hover:underline">
            Activar desde Cursos y quizzes →
          </Link>
        </div>
      )}

      <section className="rounded-2xl border border-border bg-card p-6 shadow-soft">
        <h2 className="mb-1 text-base font-semibold">Recordatorios de repaso</h2>
        <p className="mb-4 text-xs text-muted-foreground">
          Programa avisos para mantener tu hábito de práctica constante antes de tus evaluaciones.
        </p>
        {uid && <ReminderSettings uid={uid} />}
      </section>
    </div>
  );
}
