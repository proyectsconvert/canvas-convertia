import { requirePerm, warm } from "@/lib/guard";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileText,
  Layers,
  PlayCircle,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { KIND_LABEL, meQuery, myLearningQuery } from "@/lib/campus";
import { openDocument } from "./contenidos";
import { openViewer, youtubeId } from "@/components/campus/MediaViewer";
import { CertificateDocument } from "@/components/campus/CertificateCanvas";
import { readDetails } from "@/lib/certificates";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { assessmentState } from "@/lib/assessment-state";
import { LessonQuiz } from "@/components/campus/LessonQuiz";
import { EmptyState, PageSkeleton } from "@/components/campus/UiPrimitives";

export const Route = createFileRoute("/_authenticated/aprendizaje/$courseId")({
  beforeLoad: requirePerm("tab_aprendizaje"),
  loader: warm((me) => [myLearningQuery(me.id)]),
  head: () => ({
    meta: [
      { title: "Curso · Campus Vivo" },
      { name: "description", content: "Lecciones, recursos y evaluación del curso." },
      { property: "og:title", content: "Curso · Campus Vivo" },
      { property: "og:description", content: "Descubre, practica y aplica." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Player,
});

type Result = {
  score: number;
  passed: boolean;
  certificate: string | null;
  lessons_pending?: number;
  revealed?: boolean;
  attempts_left: number;
  results: { question_id: string; correct: boolean; answer: number[]; explanation: string }[];
};

function Player() {
  const { courseId } = Route.useParams();
  const { data: me } = useQuery(meQuery);
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["course", courseId],
    queryFn: async () => {
      const [c, mods, qs] = await Promise.all([
        supabase.from("courses").select("*").eq("id", courseId).maybeSingle(),
        supabase
          .from("course_modules")
          .select(
            "*, lessons(*, documents!lessons_document_id_fkey(title, file_path, mime, external_url, extracted_text), lesson_documents(position, documents(title, file_path, mime, external_url, extracted_text)), lesson_quiz_questions(*))",
          )
          .eq("course_id", courseId)
          .order("position"),
        supabase.from("quiz_questions").select("*").eq("course_id", courseId).order("position"),
      ]);
      for (const response of [c, mods, qs]) if (response.error) throw response.error;
      return { course: c.data, modules: mods.data ?? [], questions: qs.data ?? [] };
    },
  });
  const { data: mine } = useQuery({ ...myLearningQuery(me?.id ?? ""), enabled: !!me });
  const { data: routeOpen } = useQuery({
    queryKey: ["course-route-open", me?.id, courseId],
    enabled: !!me,
    queryFn: async () => {
      if (!me) return false;
      const r = await supabase.rpc("course_route_open", { _user: me.id, _course: courseId });
      if (r.error) throw r.error;
      return r.data === true;
    },
  });

  const [started, setStarted] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [practiceMode, setPracticeMode] = useState(false);
  const [activePane, setActivePane] = useState<string | "quiz">("quiz");

  const { data: session } = useQuery({
    queryKey: ["quiz-session", courseId],
    queryFn: async () => {
      const r = await supabase.from("quiz_sessions").select("started_at").eq("course_id", courseId).maybeSingle();
      if (r.error) throw r.error;
      return r.data;
    },
  });
  useEffect(() => {
    if (session?.started_at) setStarted(session.started_at);
  }, [session]);
  useEffect(() => {
    if (!started) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [started]);

  const flatLessons = useMemo(() => {
    if (!data) return [];
    return data.modules.flatMap((m) =>
      [...m.lessons]
        .sort((a, b) => a.position - b.position)
        .map((l) => ({
          ...l,
          moduleTitle: m.title,
          files: [
            l.documents,
            ...[...l.lesson_documents].sort((a, b) => a.position - b.position).map((d) => d.documents),
          ].filter((d) => d !== null),
          quiz: [...l.lesson_quiz_questions].sort((a, b) => a.position - b.position),
        })),
    );
  }, [data]);

  // Select the first incomplete lesson by default when course loads
  const initializedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!data || !mine || initializedRef.current === courseId) return;
    initializedRef.current = courseId;
    const doneSet = new Set(mine.progress.map((p) => p.lesson_id));
    const firstPending = flatLessons.find((l) => !doneSet.has(l.id)) ?? flatLessons[0];
    setActivePane(firstPending ? firstPending.id : "quiz");
  }, [data, mine, courseId, flatLessons]);

  const [answers, setAnswers] = useState<Record<string, number[]>>({});
  const [result, setResult] = useState<Result | null>(null);
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [certificateOpen, setCertificateOpen] = useState(false);

  const draftKey = me ? `quiz-draft:${me.id}:${courseId}:${practiceMode ? "practica" : (started ?? "libre")}` : null;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  useEffect(() => {
    if (!draftKey) return;
    let restored: Record<string, number[]> = {};
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) restored = JSON.parse(raw);
    } catch {
      /* ignore corrupt draft */
    }
    setAnswers(restored);
    setLoadedKey(draftKey);
  }, [draftKey]);
  useEffect(() => {
    if (draftKey && loadedKey === draftKey) localStorage.setItem(draftKey, JSON.stringify(answers));
  }, [draftKey, loadedKey, answers]);

  const tokenFor = (k: string) => {
    const tk = `${k}:token`;
    let t = localStorage.getItem(tk);
    if (!t) {
      t = crypto.randomUUID();
      localStorage.setItem(tk, t);
    }
    return t;
  };

  useEffect(() => {
    setResult(null);
    setStarted(null);
    setPracticeMode(false);
    setSendFailed(false);
    autoSent.current = null;
    sendingRef.current = false;
  }, [courseId]);

  const submitRef = useRef<() => void>(() => {});
  const autoSent = useRef<string | null>(null);
  const sendingRef = useRef(false);
  const minutes = data?.course?.quiz_minutes ?? 0;
  const expired = !!started && minutes > 0 && now >= new Date(started).getTime() + minutes * 60000;
  useEffect(() => {
    if (!practiceMode && expired && started && autoSent.current !== started && !sendingRef.current && loadedKey === draftKey) {
      autoSent.current = started;
      toast.info("Se acabó el tiempo: enviamos tus respuestas guardadas.");
      submitRef.current();
    }
  }, [expired, started, loadedKey, draftKey, practiceMode]);
  useEffect(() => {
    if (!sendFailed) return;
    const on = () => submitRef.current();
    window.addEventListener("online", on);
    return () => window.removeEventListener("online", on);
  }, [sendFailed]);

  async function startQuiz() {
    if (routeOpen !== true || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    try {
      const r = await supabase.rpc("start_quiz", { _course: courseId });
      if (r.error) {
        toast.error(r.error.message);
        return;
      }
      setStarted(r.data);
      await qc.invalidateQueries({ queryKey: ["course", courseId] });
    } catch {
      toast.error("No se pudo iniciar la evaluación. Revisa tu conexión.");
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  if (!data || !me || !mine || routeOpen === undefined) return <PageSkeleton cards={0} rows={6} />;
  if (!data.course) {
    return (
      <EmptyState
        icon={BookOpen}
        title="Este curso no está disponible para ti"
        action={
          <Link to="/aprendizaje" className="rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground">
            Volver a Mi aprendizaje
          </Link>
        }
      />
    );
  }

  const course = data.course;
  const done = new Set(mine.progress.map((p) => p.lesson_id));
  const attempts = mine.attempts.filter((a) => a.course_id === courseId);
  const cert = mine.certificates.find((c) => c.course_id === courseId);
  const left = course.max_attempts - attempts.length;
  const passedBefore = attempts.some((a) => a.passed);
  const phase = assessmentState(routeOpen, passedBefore, left, practiceMode);
  const remaining =
    !practiceMode && started && course.quiz_minutes
      ? Math.max(0, Math.ceil((new Date(started).getTime() + course.quiz_minutes * 60000 - now) / 1000))
      : null;
  const quizVisible = !course.quiz_minutes || !!started || passedBefore || left <= 0;
  const best = attempts.length ? Math.max(...attempts.map((a) => a.score)) : null;

  const doneCount = flatLessons.filter((l) => done.has(l.id)).length;
  const totalSteps = flatLessons.length + (data.questions.length > 0 ? 1 : 0);
  const completedSteps = doneCount + (passedBefore ? 1 : 0);
  const overallPct = totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;

  const currentLessonIdx = flatLessons.findIndex((l) => l.id === activePane);
  const currentLesson = currentLessonIdx >= 0 ? flatLessons[currentLessonIdx] : null;
  const answeredCount = data.questions.filter((q) => (answers[q.id]?.length ?? 0) > 0).length;

  async function complete(lessonId: string) {
    if (!me || !phase.allowed) return;
    const { error } = await supabase.from("lesson_progress").insert({ user_id: me.id, lesson_id: lessonId });
    if (error && error.code !== "23505") {
      toast.error(error.message);
      return;
    }
    toast.success("Lección marcada como completada");
    qc.invalidateQueries({ queryKey: ["my-learning"] });
  }

  async function submit() {
    if (!data || !data.course || !draftKey || sendingRef.current || !phase.allowed || practiceMode || phase.formalClosed) return;
    if (remaining !== 0 && data.questions.some((q) => !answers[q.id]?.length)) {
      toast.error("Responde todas las preguntas");
      return;
    }
    sendingRef.current = true;
    setSending(true);
    const key = draftKey;
    let res: unknown = null;
    let error: { message: string } | null = null;
    let network = false;
    try {
      const r = await supabase.rpc("submit_quiz_once", { _course_id: courseId, _answers: answers, _token: tokenFor(key) });
      res = r.data;
      error = r.error;
      network = !!error && /fetch|network|timeout|conex/i.test(error.message);
    } catch {
      network = true;
      error = { message: "Sin conexión" };
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
    if (error) {
      setSendFailed(network);
      toast.error(
        network
          ? "No se pudo enviar por la conexión. Tus respuestas siguen guardadas; reintenta (se enviará una sola vez)."
          : error.message,
      );
      if (!network) qc.invalidateQueries({ queryKey: ["my-learning"] });
      return;
    }
    setSendFailed(false);
    const r = res as Result & { replayed?: boolean };
    localStorage.removeItem(key);
    localStorage.removeItem(`${key}:token`);
    setAnswers({});
    setResult(r);
    setStarted(null);
    qc.invalidateQueries({ queryKey: ["quiz-session", courseId] });
    toast[r.passed ? "success" : "error"](
      (r.replayed ? "Este envío ya estaba registrado. " : "") +
        (r.passed
          ? `¡Aprobado con ${r.score}%! +${data.course.xp} XP${r.lessons_pending ? `. Tu certificado se emitirá al completar ${r.lessons_pending} lección(es) pendiente(s).` : ""}`
          : `Obtuviste ${r.score}%. Necesitas ${data.course.pass_score}%.${r.revealed ? "" : " Las respuestas correctas no se muestran mientras te queden intentos."}`),
    );
    qc.invalidateQueries({ queryKey: ["my-learning"] });
    qc.invalidateQueries({ queryKey: ["events"] });
  }

  submitRef.current = () => {
    void submit();
  };

  async function practice() {
    if (!data || !practiceMode || !phase.allowed || sendingRef.current) return;
    if (data.questions.some((q) => !answers[q.id]?.length)) {
      toast.error("Responde todas las preguntas antes de calificar la práctica");
      return;
    }
    sendingRef.current = true;
    setSending(true);
    try {
      const { data: res, error } = await supabase.rpc("practice_quiz", { _course: courseId, _answers: answers });
      if (error) {
        toast.error(error.message);
        return;
      }
      const r = res as unknown as Result & { practice: true };
      setResult({ ...r, passed: false, certificate: null, attempts_left: 0 });
      setPracticeMode(true);
      toast.info(`Práctica: ${r.score}%. No cuenta como intento ni emite certificado.`);
    } catch {
      toast.error("No se pudo calificar la práctica. Revisa tu conexión.");
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  function beginPractice() {
    setAnswers({});
    setResult(null);
    setPracticeMode(true);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/aprendizaje" className="inline-flex items-center gap-2 text-xs font-semibold text-primary hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" /> Mi aprendizaje
        </Link>
        <Link
          to="/repaso"
          className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-mint/70 px-3.5 py-1.5 text-xs font-semibold text-primary hover:bg-mint"
        >
          <Layers className="h-3.5 w-3.5" /> Repasar con tarjetas IA antes del quiz
        </Link>
      </div>

      {/* Course Header */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <p className="eyebrow text-primary">{KIND_LABEL[course.kind]}</p>
            <h1 className="mt-1 text-2xl font-bold sm:text-3xl">{course.title}</h1>
            {course.description && <p className="mt-1.5 max-w-3xl text-sm text-muted-foreground">{course.description}</p>}
          </div>
          <div className="w-full sm:w-52">
            <div className="flex justify-between text-xs font-semibold">
              <span className="text-muted-foreground">Avance total</span>
              <span className="text-primary">{overallPct}%</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${overallPct}%` }} />
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {doneCount}/{flatLessons.length} lecciones{data.questions.length > 0 ? ` · ${passedBefore ? "Evaluación aprobada" : "Evaluación pendiente"}` : ""}
            </p>
          </div>
        </div>
      </div>

      {!routeOpen && (
        <div role="alert" className="rounded-2xl border border-warning/35 bg-warning-soft p-4 text-sm text-warning-foreground">
          <strong>Curso bloqueado por la ruta de formación.</strong> Puedes leer la presentación, pero el avance y la evaluación se habilitan al completar las etapas obligatorias anteriores en tu campaña.
        </div>
      )}

      {cert && (
        <motion.div
          initial={{ scale: 0.98, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="flex flex-wrap items-center gap-4 rounded-2xl border-2 border-primary/30 bg-gradient-to-r from-mint/70 via-card to-sand/40 p-5 shadow-soft"
        >
          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-warning-soft text-warning-foreground">
            <Award className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-foreground">
              {cert.status === "revocado" ? "Certificado revocado" : "¡Certificado obtenido!"}
            </div>
            <small className="text-muted-foreground">
              Código verificable: <b className="font-mono-ui text-foreground">{cert.code}</b> ·{" "}
              <Link to="/verificar/$code" params={{ code: cert.code }} className="font-semibold text-primary hover:underline">
                Verificación pública ↗
              </Link>
            </small>
            {cert.status === "revocado" && (
              <p className="mt-1 text-xs text-destructive">
                Revocado{cert.revoked_reason ? `: ${cert.revoked_reason}` : ""}. Ya no puede descargarse.
              </p>
            )}
          </div>
          {cert.status !== "revocado" && (
            <Button onClick={() => setCertificateOpen(true)}>
              <Award className="h-4 w-4" /> Ver / Firmar certificado
            </Button>
          )}
        </motion.div>
      )}

      {cert && cert.status !== "revocado" && (
        <Dialog open={certificateOpen} onOpenChange={setCertificateOpen}>
          <DialogContent className="max-h-[92vh] w-[96vw] max-w-5xl overflow-auto">
            <DialogTitle>{course.title}</DialogTitle>
            <CertificateDocument
              {...readDetails(cert.design_snapshot, {
                name: me.profile?.full_name || me.email,
                course: course.title,
                code: cert.code,
                issued_at: cert.issued_at,
              })}
              certificateId={cert.id}
              signAs="participante"
            />
          </DialogContent>
        </Dialog>
      )}

      {/* 2-Pane Focused Course Player */}
      {phase.allowed && (
        <div className="grid items-start gap-6 lg:grid-cols-[290px_minmax(0,1fr)]">
          {/* Course Outline Sidebar */}
          <aside className="rounded-2xl border border-border bg-card p-3 shadow-soft lg:sticky lg:top-20">
            <p className="eyebrow px-2.5 pb-2 pt-1">Temario del curso</p>
            <div className="max-h-[65vh] space-y-3 overflow-auto pr-0.5">
              {data.modules.map((m, mi) => (
                <div key={m.id}>
                  <div className="px-2.5 pb-1 text-xs font-bold text-foreground">
                    {mi + 1}. {m.title}
                  </div>
                  <div className="space-y-1">
                    {[...m.lessons]
                      .sort((a, b) => a.position - b.position)
                      .map((l) => {
                        const isCurrent = activePane === l.id;
                        const isDone = done.has(l.id);
                        return (
                          <button
                            key={l.id}
                            type="button"
                            onClick={() => setActivePane(l.id)}
                            className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                              isCurrent
                                ? "bg-mint font-semibold text-primary"
                                : "text-muted-foreground hover:bg-band hover:text-foreground"
                            }`}
                          >
                            {isDone ? (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                            ) : (
                              <span
                                className={`h-4 w-4 shrink-0 rounded-full border ${
                                  isCurrent ? "border-primary bg-primary/20" : "border-border"
                                }`}
                              />
                            )}
                            <span className="min-w-0 flex-1 truncate">{l.title}</span>
                            {l.lesson_quiz_questions.length > 0 && (
                              <ClipboardCheck className="h-3.5 w-3.5 shrink-0" aria-label="Incluye quiz" />
                            )}
                          </button>
                        );
                      })}
                  </div>
                </div>
              ))}

              {data.questions.length > 0 && (
                <div className="border-t border-border pt-2">
                  <button
                    type="button"
                    onClick={() => setActivePane("quiz")}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                      activePane === "quiz"
                        ? "bg-primary text-primary-foreground"
                        : "bg-band/60 text-foreground hover:bg-mint hover:text-primary"
                    }`}
                  >
                    <ClipboardCheck className="h-4 w-4 shrink-0" />
                    <span className="flex-1">Evaluación final ({data.questions.length})</span>
                    {passedBefore && <CheckCircle2 className="h-4 w-4 shrink-0" />}
                  </button>
                </div>
              )}
            </div>
          </aside>

          {/* Main Focused Stage */}
          <div className="min-w-0">
            {currentLesson ? (
              <section className="rounded-2xl border border-border bg-card p-6 shadow-soft">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
                  <div>
                    <span className="eyebrow text-primary">{currentLesson.moduleTitle}</span>
                    <h2 className="mt-1 text-xl font-bold">{currentLesson.title}</h2>
                  </div>
                  {done.has(currentLesson.id) ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3.5 py-1.5 text-xs font-semibold text-success">
                      <CheckCircle2 className="h-4 w-4" /> Completada
                    </span>
                  ) : currentLesson.quiz.length > 0 ? (
                    <span className="rounded-full bg-warning-soft px-3.5 py-1.5 text-xs font-semibold text-warning-foreground">
                      Aprueba el quiz para completarla
                    </span>
                  ) : (
                    <Button size="sm" onClick={() => complete(currentLesson.id)}>
                      <CheckCircle2 className="h-4 w-4" /> Marcar como leída
                    </Button>
                  )}
                </div>

                {currentLesson.content && (
                  <div className="mt-5 whitespace-pre-line text-[15px] leading-relaxed text-foreground/90">
                    {currentLesson.content}
                  </div>
                )}

                {currentLesson.video_url && youtubeId(currentLesson.video_url) && (
                  <div className="mt-5 aspect-video w-full overflow-hidden rounded-2xl border border-border bg-band shadow-xs">
                    <iframe
                      className="h-full w-full"
                      src={`https://www.youtube-nocookie.com/embed/${youtubeId(currentLesson.video_url)}?rel=0`}
                      title={currentLesson.title}
                      allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                      loading="lazy"
                    />
                  </div>
                )}

                {(currentLesson.video_url || currentLesson.files.length > 0) && (
                  <div className="mt-5 flex flex-wrap gap-3">
                    {currentLesson.video_url && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openViewer({ title: currentLesson.title, url: currentLesson.video_url })}
                      >
                        <PlayCircle className="h-4 w-4 text-primary" />
                        {youtubeId(currentLesson.video_url) ? "Abrir video en pantalla grande" : "Ver video"}
                      </Button>
                    )}
                    {currentLesson.files.map((file, fi) => (
                      <button
                        key={fi}
                        type="button"
                        onClick={() => openDocument(file)}
                        className="flex items-center gap-3 rounded-xl border border-primary/25 bg-mint/60 px-4 py-3 text-left transition hover:bg-mint"
                      >
                        <FileText className="h-5 w-5 shrink-0 text-primary" />
                        <div>
                          <div className="text-xs font-semibold text-deep">{file.title}</div>
                          <small className="text-[11px] text-primary">Abrir material de apoyo en el visor →</small>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {currentLesson.quiz.length > 0 && (
                  <LessonQuiz
                    key={currentLesson.id}
                    lessonId={currentLesson.id}
                    passScore={currentLesson.quiz_pass_score}
                    questions={currentLesson.quiz}
                    completed={done.has(currentLesson.id)}
                  />
                )}

                {/* Lesson Prev/Next Footer */}
                <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={currentLessonIdx <= 0}
                    onClick={() => {
                      const prev = flatLessons[currentLessonIdx - 1];
                      if (prev) setActivePane(prev.id);
                    }}
                  >
                    <ArrowLeft className="h-4 w-4" /> Lección anterior
                  </Button>
                  {currentLessonIdx < flatLessons.length - 1 ? (
                    <Button
                      size="sm"
                      onClick={() => {
                        const next = flatLessons[currentLessonIdx + 1];
                        if (next) setActivePane(next.id);
                      }}
                    >
                      Siguiente lección <ArrowRight className="h-4 w-4" />
                    </Button>
                  ) : data.questions.length > 0 ? (
                    <Button size="sm" onClick={() => setActivePane("quiz")}>
                      Ir a la evaluación <ArrowRight className="h-4 w-4" />
                    </Button>
                  ) : null}
                </div>
              </section>
            ) : data.questions.length > 0 ? (
              <section className="space-y-4">
                {/* Sticky Exam Status & Timer Bar */}
                <div className="sticky top-[68px] z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card/95 px-5 py-3.5 shadow-soft backdrop-blur-md">
                  <div>
                    <h2 className="text-base font-bold">Evaluación del curso</h2>
                    <p className="text-xs text-muted-foreground">
                      Aprobación {course.pass_score}% · {Math.max(left, 0)} intento{Math.max(left, 0) === 1 ? "" : "s"} restante{Math.max(left, 0) === 1 ? "" : "s"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {(practiceMode || quizVisible) && !result && (
                      <span className="rounded-full bg-band px-3 py-1 font-mono-ui text-xs font-semibold text-foreground">
                        {answeredCount}/{data.questions.length} respondidas
                      </span>
                    )}
                    {remaining !== null && !result && !practiceMode && (
                      <span
                        role="timer"
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono-ui text-xs font-bold ${
                          remaining <= 60 ? "bg-destructive/15 text-destructive" : "bg-mint text-primary"
                        }`}
                      >
                        <Clock className="h-3.5 w-3.5" />
                        {remaining === 0
                          ? "Tiempo agotado"
                          : `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`}
                      </span>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
                  {course.quiz_minutes > 0 && !passedBefore && left > 0 && !result && !practiceMode && !started && (
                    <div className="rounded-2xl border border-primary/20 bg-mint/45 p-6 text-center">
                      <Clock className="mx-auto mb-2 h-8 w-8 text-primary" />
                      <h3 className="text-base font-semibold">Evaluación cronometrada ({course.quiz_minutes} minutos)</h3>
                      <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
                        Al iniciar comenzará la cuenta regresiva. Tus respuestas se guardan automáticamente mientras avanzas.
                      </p>
                      <Button className="mt-4" disabled={sending} onClick={startQuiz}>
                        Iniciar evaluación ahora
                      </Button>
                    </div>
                  )}

                  {!result && phase.formalClosed && !practiceMode ? (
                    <div className={`rounded-2xl p-6 ${passedBefore ? "bg-success-soft/70 border border-success/25" : "bg-band"}`}>
                      <div className="text-base font-semibold">
                        {passedBefore ? "Evaluación aprobada ✓" : "Evaluación cerrada"}
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {passedBefore
                          ? `Ya presentaste y aprobaste esta evaluación${best !== null ? ` con ${best}%` : ""}. No es necesario volver a presentarla.`
                          : `Usaste los ${course.max_attempts} intentos permitidos${best !== null ? ` (mejor resultado ${best}%)` : ""}.`}
                      </p>
                      {cert && <p className="mt-2 text-sm font-semibold text-primary">Certificado: {cert.code}</p>}
                    </div>
                  ) : (
                    (practiceMode || quizVisible || result) && (
                      <div className="space-y-6">
                        {data.questions.map((q, i) => {
                          const r = result?.results.find((x) => x.question_id === q.id);
                          const opts = (q.options as string[]) ?? [];
                          const sel = answers[q.id] ?? [];
                          return (
                            <div key={q.id} className="rounded-2xl border border-border bg-band/35 p-4">
                              <div className="font-semibold text-foreground">
                                <span className="mr-1.5 text-primary">{i + 1}.</span>
                                {q.prompt}
                                {q.qtype === "multiple" && (
                                  <small className="ml-2 font-normal text-muted-foreground">(varias respuestas)</small>
                                )}
                              </div>
                              <div className="mt-3 space-y-2">
                                {opts.map((o, oi) => {
                                  const isAns = r?.answer?.includes(oi);
                                  return (
                                    <label
                                      key={oi}
                                      className={`flex cursor-pointer items-center gap-3 rounded-xl border bg-card p-3 text-sm transition-colors ${
                                        r
                                          ? isAns
                                            ? "border-success bg-success-soft"
                                            : sel.includes(oi)
                                              ? "border-destructive bg-destructive/10"
                                              : "border-border"
                                          : sel.includes(oi)
                                            ? "border-primary bg-mint/60"
                                            : "border-border hover:border-primary/40"
                                      }`}
                                    >
                                      <input
                                        type={q.qtype === "multiple" ? "checkbox" : "radio"}
                                        name={q.id}
                                        className="accent-primary"
                                        disabled={!!result || remaining === 0 || sending || !phase.canAnswer}
                                        checked={sel.includes(oi)}
                                        onChange={() =>
                                          setAnswers({
                                            ...answers,
                                            [q.id]:
                                              q.qtype === "multiple"
                                                ? sel.includes(oi)
                                                  ? sel.filter((x) => x !== oi)
                                                  : [...sel, oi]
                                                : [oi],
                                          })
                                        }
                                      />
                                      <span>{o}</span>
                                    </label>
                                  );
                                })}
                              </div>
                              <AnimatePresence>
                                {r && (
                                  <motion.p
                                    initial={{ opacity: 0 }}
                                    animate={{ opacity: 1 }}
                                    className={`mt-2.5 text-xs font-medium ${r.correct ? "text-success" : "text-destructive"}`}
                                  >
                                    {r.correct ? "✓ Correcta. " : "✗ Incorrecta. "}
                                    {r.explanation ?? ""}
                                  </motion.p>
                                )}
                              </AnimatePresence>
                            </div>
                          );
                        })}
                      </div>
                    )
                  )}

                  <div className="mt-6 flex flex-wrap gap-3">
                    {!result && !practiceMode && left > 0 && !passedBefore && quizVisible && (
                      <Button onClick={submit} disabled={sending}>
                        {sending
                          ? "Enviando…"
                          : sendFailed
                            ? "Reintentar envío"
                            : remaining === 0
                              ? "Cerrar intento vencido"
                              : "Enviar respuestas"}
                      </Button>
                    )}
                    {!result && phase.canStartPractice && data.questions.length > 0 && (
                      <Button variant="outline" onClick={beginPractice}>
                        Iniciar práctica (no cuenta)
                      </Button>
                    )}
                    {!result && practiceMode && (
                      <Button onClick={practice} disabled={sending}>
                        {sending ? "Calificando…" : "Calificar práctica (no cuenta)"}
                      </Button>
                    )}
                    {result && practiceMode && (
                      <Button
                        variant="outline"
                        onClick={() => {
                          if (draftKey) localStorage.removeItem(draftKey);
                          setResult(null);
                          setAnswers({});
                        }}
                      >
                        Practicar de nuevo
                      </Button>
                    )}
                    {result && !practiceMode && result.attempts_left > 0 && !result.passed && (
                      <Button
                        variant="outline"
                        onClick={() => {
                          setResult(null);
                          setAnswers({});
                        }}
                      >
                        Reintentar evaluación
                      </Button>
                    )}
                  </div>

                  {attempts.length > 0 && (
                    <div className="mt-5 border-t border-border pt-3 text-xs text-muted-foreground">
                      Historial de intentos:{" "}
                      {attempts.map((a) => `${a.score}%${a.passed ? " ✓" : ""}`).join(" · ")}
                    </div>
                  )}
                </div>
              </section>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
