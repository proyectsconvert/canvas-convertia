import { requirePerm, warm } from "@/lib/guard";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Award, CheckCircle2, FileText, PlayCircle } from "lucide-react";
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

export const Route = createFileRoute("/_authenticated/aprendizaje/$courseId")({
  beforeLoad: requirePerm("tab_aprendizaje"),
  loader: warm((me) => [myLearningQuery(me.id)]),
  head: () => ({
    meta: [
      { title: "Curso · Campus Vivo" },
      { name: "description", content: "Lecciones y evaluación del curso." },
      { property: "og:title", content: "Curso · Campus Vivo" },
      { property: "og:description", content: "Descubre, practica y aplica." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Player,
});

type Result = { score: number; passed: boolean; certificate: string | null; lessons_pending?: number; revealed?: boolean; attempts_left: number; results: { question_id: string; correct: boolean; answer: number[]; explanation: string }[] };

function Player() {
  const { courseId } = Route.useParams();
  const { data: me } = useQuery(meQuery);
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["course", courseId],
    queryFn: async () => {
      const [c, mods, qs] = await Promise.all([
        supabase.from("courses").select("*").eq("id", courseId).maybeSingle(),
        supabase.from("course_modules").select("*, lessons(*, documents(title, file_path, mime, external_url, extracted_text))").eq("course_id", courseId).order("position"),
        supabase.from("quiz_questions").select("*").eq("course_id", courseId).order("position"),
      ]);
      for(const response of [c,mods,qs]) if(response.error) throw response.error;
      return { course: c.data, modules: mods.data ?? [], questions: qs.data ?? [] };
    },
  });
  const { data: mine } = useQuery({ ...myLearningQuery(me?.id ?? ""), enabled: !!me });
  // Server decides if a route locks this course (same rule enforced on progress and quiz writes).
  const { data: routeOpen } = useQuery({ queryKey: ["course-route-open", me?.id, courseId], enabled: !!me, queryFn: async () => { if (!me) return false; const r = await supabase.rpc("course_route_open", { _user: me.id, _course: courseId }); if (r.error) throw r.error; return r.data === true; } });
  const [started, setStarted] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [practiceMode, setPracticeMode] = useState(false);
  const {data: session} = useQuery({queryKey:["quiz-session",courseId],queryFn:async()=>{const r=await supabase.from("quiz_sessions").select("started_at").eq("course_id",courseId).maybeSingle();if(r.error)throw r.error;return r.data;}});
  useEffect(()=>{if(session?.started_at)setStarted(session.started_at);},[session]);
  useEffect(()=>{if(!started)return;const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[started]);
  async function startQuiz(){if (routeOpen !== true || sendingRef.current) return; sendingRef.current = true; setSending(true); try {const r=await supabase.rpc("start_quiz",{_course:courseId});if(r.error){toast.error(r.error.message);return;}setStarted(r.data);await qc.invalidateQueries({queryKey:["course",courseId]});} catch { toast.error("No se pudo iniciar la evaluación. Revisa tu conexión."); } finally { sendingRef.current = false; setSending(false); }}
  const [answers, setAnswers] = useState<Record<string, number[]>>({});
  const [result, setResult] = useState<Result | null>(null);
  const [sending, setSending] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [certificateOpen, setCertificateOpen] = useState(false);
  // Borrador local por persona, curso y sesión. `loadedKey` evita escribir antes de restaurar
  // (no se pisa un borrador con estado vacío ni con respuestas de otra sesión).
  const draftKey = me ? `quiz-draft:${me.id}:${courseId}:${practiceMode ? "practica" : started ?? "libre"}` : null;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  useEffect(() => {
    if (!draftKey) return;
    let restored: Record<string, number[]> = {};
    try { const raw = localStorage.getItem(draftKey); if (raw) restored = JSON.parse(raw); } catch { /* borrador ilegible: se ignora */ }
    setAnswers(restored); setLoadedKey(draftKey);
  }, [draftKey]);
  useEffect(() => { if (draftKey && loadedKey === draftKey) localStorage.setItem(draftKey, JSON.stringify(answers)); }, [draftKey, loadedKey, answers]);
  // Token idempotente compartido entre pestañas: reenviar (doble clic, recarga, otra ventana, red caída) devuelve el mismo intento.
  const tokenFor = (k: string) => { const tk = `${k}:token`; let t = localStorage.getItem(tk); if (!t) { t = crypto.randomUUID(); localStorage.setItem(tk, t); } return t; };
  // Reinicio completo al cambiar de curso.
  useEffect(() => { setResult(null); setStarted(null); setPracticeMode(false); setSendFailed(false); autoSent.current = null; sendingRef.current = false; }, [courseId]);
  // Al vencer el tiempo se envía automáticamente; si falla la red se permite reintentar y se reintenta al reconectar.
  const submitRef = useRef<() => void>(() => {});
  const autoSent = useRef<string | null>(null);
  const sendingRef = useRef(false);
  const minutes = data?.course?.quiz_minutes ?? 0;
  const expired = !!started && minutes > 0 && now >= new Date(started).getTime() + minutes * 60000;
  useEffect(() => { if (!practiceMode && expired && started && autoSent.current !== started && !sendingRef.current && loadedKey === draftKey) { autoSent.current = started; toast.info("Se acabó el tiempo: enviamos tus respuestas guardadas."); submitRef.current(); } }, [expired, started, loadedKey, draftKey, practiceMode]);
  useEffect(() => { if (!sendFailed) return; const on = () => submitRef.current(); window.addEventListener("online", on); return () => window.removeEventListener("online", on); }, [sendFailed]);

  if (!data || !me || !mine || routeOpen === undefined) return <div className="h-64 animate-pulse rounded-2xl bg-muted" />;
  if (!data.course) return <p className="py-20 text-center text-muted-foreground">Este curso no está disponible para ti.</p>;
  const course = data.course;
  const done = new Set(mine.progress.map((p) => p.lesson_id));
  const attempts = mine.attempts.filter((a) => a.course_id === courseId);
  const cert = mine.certificates.find((c) => c.course_id === courseId);
  const left = course.max_attempts - attempts.length;
  const passedBefore = attempts.some((a) => a.passed);
  const phase = assessmentState(routeOpen, passedBefore, left, practiceMode);
  const remaining = !practiceMode && started && course.quiz_minutes ? Math.max(0,Math.ceil((new Date(started).getTime()+course.quiz_minutes*60000-now)/1000)) : null;
  const quizVisible = !course.quiz_minutes || !!started || passedBefore || left <= 0;
  const best = attempts.length ? Math.max(...attempts.map((a) => a.score)) : null;

  async function complete(lessonId: string) {
    if (!me || !phase.allowed) return;
    const { error } = await supabase.from("lesson_progress").insert({ user_id: me.id, lesson_id: lessonId });
    if (error && error.code !== "23505") {
      toast.error(error.message);
      return;
    }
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
    let res: unknown = null; let error: { message: string } | null = null; let network = false;
    try {
      const r = await supabase.rpc("submit_quiz_once", { _course_id: courseId, _answers: answers, _token: tokenFor(key) });
      res = r.data; error = r.error;
      network = !!error && /fetch|network|timeout|conex/i.test(error.message);
    } catch { network = true; error = { message: "Sin conexión" }; }
    finally { sendingRef.current = false; setSending(false); }
    if (error) {
      setSendFailed(network);
      toast.error(network ? "No se pudo enviar por la conexión. Tus respuestas siguen guardadas; reintenta (se enviará una sola vez)." : error.message);
      if (!network) qc.invalidateQueries({ queryKey: ["my-learning"] });
      return;
    }
    setSendFailed(false);
    const r = res as Result & { replayed?: boolean };
    localStorage.removeItem(key); localStorage.removeItem(`${key}:token`);
    setAnswers({});
    setResult(r);
    setStarted(null);
    qc.invalidateQueries({queryKey:["quiz-session",courseId]});
    toast[r.passed ? "success" : "error"]((r.replayed ? "Este envío ya estaba registrado. " : "") + (r.passed ? `¡Aprobado con ${r.score}%! +${data.course.xp} XP${r.lessons_pending ? `. Tu certificado se emitirá al completar ${r.lessons_pending} lección(es) pendiente(s).` : ""}` : `Obtuviste ${r.score}%. Necesitas ${data.course.pass_score}%.${r.revealed ? "" : " Las respuestas correctas no se muestran mientras te queden intentos."}`));
    qc.invalidateQueries({ queryKey: ["my-learning"] });
    qc.invalidateQueries({ queryKey: ["events"] });
  }

  submitRef.current = () => { void submit(); };

  // Practice: graded on the server without storing attempts, XP or certificates.
  async function practice() {
    if (!data || !practiceMode || !phase.allowed || sendingRef.current) return;
    if (data.questions.some((q) => !answers[q.id]?.length)) { toast.error("Responde todas las preguntas antes de calificar la práctica"); return; }
    sendingRef.current = true; setSending(true);
    try {
      const { data: res, error } = await supabase.rpc("practice_quiz", { _course: courseId, _answers: answers });
      if (error) { toast.error(error.message); return; }
      const r = res as unknown as Result & { practice: true };
      setResult({ ...r, passed: false, certificate: null, attempts_left: 0 });
      setPracticeMode(true);
      toast.info(`Práctica: ${r.score}%. No cuenta como intento ni emite certificado.`);
    } catch { toast.error("No se pudo calificar la práctica. Revisa tu conexión."); }
    finally { sendingRef.current = false; setSending(false); }
  }

  function beginPractice() { setAnswers({}); setResult(null); setPracticeMode(true); }

  return (
    <div>
      <Link to="/aprendizaje" className="mb-5 inline-flex items-center gap-2 text-xs font-semibold text-primary"><ArrowLeft className="h-3.5 w-3.5" /> Mi aprendizaje</Link>
      <p className="eyebrow">{KIND_LABEL[course.kind]}</p>
      <h1 className="mt-2 text-3xl font-bold">{course.title}</h1>
      <p className="mt-1 max-w-2xl text-muted-foreground">{course.description}</p>
      {!routeOpen && <div role="alert" className="mt-4 rounded-xl border border-border bg-mint/50 p-4 text-sm"><strong>Curso bloqueado por la ruta de formación.</strong> Puedes leer la presentación, pero el avance y la evaluación se habilitan al completar las etapas obligatorias anteriores. Revisa la ruta en la página de tu campaña.</div>}

      {cert && (
        <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="mt-6 flex items-center gap-4 rounded-2xl border-4 border-double border-primary bg-card p-6">
          <Award className="h-10 w-10 text-gold" />
          <div>
            <div className="font-semibold">{cert.status === "revocado" ? "Certificado revocado" : "Certificado obtenido"}</div>
            <small className="text-muted-foreground">Código verificable: <b>{cert.code}</b> · </small>
            <Link to="/verificar/$code" params={{ code: cert.code }} className="text-xs font-semibold text-primary">Ver verificación ↗</Link>
            {cert.status === "revocado"
              ? <p className="mt-2 text-sm text-destructive">Este certificado fue revocado{cert.revoked_reason ? `: ${cert.revoked_reason}` : ""}. Ya no puede descargarse.</p>
              : <Button className="mt-3 block" variant="outline" onClick={() => setCertificateOpen(true)}>Ver certificado</Button>}
          </div>
        </motion.div>
      )}
      {cert && cert.status !== "revocado" && <Dialog open={certificateOpen} onOpenChange={setCertificateOpen}><DialogContent className="max-h-[90vh] w-[96vw] max-w-5xl overflow-auto"><DialogTitle>{course.title}</DialogTitle><CertificateDocument {...readDetails(cert.design_snapshot, { name: me.profile?.full_name || me.email, course: course.title, code: cert.code, issued_at: cert.issued_at })} certificateId={cert.id} signAs="participante" /></DialogContent></Dialog>}

      {phase.allowed && <div className="mt-6 space-y-5">
        {data.modules.map((m) => (
          <section key={m.id} className="rounded-2xl border border-border bg-card p-6">
            <h2 className="text-lg font-semibold">{m.title}</h2>
            {[...m.lessons].sort((a, b) => a.position - b.position).map((l) => (
              <div key={l.id} className="mt-4 border-t border-border pt-4">
                <div className="flex items-center gap-3">
                  <h3 className="font-semibold">{l.title}</h3>
                  {done.has(l.id) ? (
                    <span className="ml-auto flex items-center gap-1 text-xs font-semibold text-primary"><CheckCircle2 className="h-4 w-4" /> Completada</span>
                  ) : (
                    <Button variant="outline" size="sm" onClick={() => complete(l.id)} className="ml-auto rounded-full">Marcar como leída</Button>
                  )}
                </div>
                <p className="mt-2 whitespace-pre-line leading-relaxed text-muted-foreground">{l.content}</p>
                {l.video_url && youtubeId(l.video_url) && (
                  <div className="mt-3 aspect-video w-full max-w-3xl overflow-hidden rounded-xl bg-band">
                    <iframe className="h-full w-full" src={`https://www.youtube-nocookie.com/embed/${youtubeId(l.video_url)}?rel=0`} title={l.title} allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen loading="lazy" />
                  </div>
                )}
                <div className="mt-2 flex flex-wrap gap-3">
                  {l.video_url && <button onClick={() => openViewer({ title: l.title, url: l.video_url })} className="flex items-center gap-1 text-xs font-semibold text-primary"><PlayCircle className="h-4 w-4" /> {youtubeId(l.video_url) ? "Ver en grande" : "Ver video"}</button>}
                  {l.documents && <button onClick={() => { if (l.documents) openDocument(l.documents); }} className="flex items-center gap-1 text-xs font-semibold text-primary"><FileText className="h-4 w-4" /> {l.documents.title}</button>}
                </div>
              </div>
            ))}
          </section>
        ))}

        {data.questions.length > 0 && (
          <section className="rounded-2xl border border-border bg-card p-6">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-semibold">Evaluación</h2>
              <small className="ml-auto text-muted-foreground">Aprobación {course.pass_score}% · {Math.max(left, 0)} intentos restantes</small>
            </div>
            {course.quiz_minutes > 0 && !passedBefore && left > 0 && !result && !practiceMode && <div className="mt-4">{!started ? <Button disabled={sending} onClick={startQuiz}>Iniciar evaluación · {course.quiz_minutes} minutos</Button> : <p role="timer" className="font-semibold text-primary">{remaining === 0 ? "Tiempo agotado · cierra este intento" : `${Math.floor((remaining ?? 0)/60)}:${String((remaining ?? 0)%60).padStart(2,"0")} restantes`}</p>}</div>}
            {!result && phase.formalClosed && !practiceMode ? (
              <div className={`mt-5 rounded-xl p-5 ${passedBefore ? "bg-mint" : "bg-band"}`}>
                <div className="font-semibold">{passedBefore ? "Evaluación aprobada" : "Evaluación cerrada"}</div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {passedBefore
                    ? `Ya presentaste y aprobaste esta evaluación${best !== null ? ` con ${best}%` : ""}. No se puede presentar de nuevo.`
                    : `Usaste los ${course.max_attempts} intentos permitidos${best !== null ? ` (mejor resultado ${best}%)` : ""}. Si necesitas otra oportunidad, habla con tu formador.`}
                </p>
                {cert && <p className="mt-2 text-sm font-semibold text-primary">Certificado: {cert.code}</p>}
              </div>
            ) : (practiceMode || quizVisible || result) && data.questions.map((q, i) => {
              const r = result?.results.find((x) => x.question_id === q.id);
              const opts = (q.options as string[]) ?? [];
              const sel = answers[q.id] ?? [];
              return (
                <div key={q.id} className="mt-5">
                  <div className="font-semibold">{i + 1}. {q.prompt} {q.qtype === "multiple" && <small className="text-muted-foreground">(varias respuestas)</small>}</div>
                  {opts.map((o, oi) => {
                    const isAns = r?.answer?.includes(oi);
                    return (
                      <label key={oi} className={`mt-2 flex cursor-pointer items-center gap-3 rounded-lg border p-3 ${r ? (isAns ? "border-primary bg-mint" : sel.includes(oi) ? "border-destructive bg-destructive/10" : "border-border") : sel.includes(oi) ? "border-primary bg-mint/50" : "border-border"}`}>
                        <input
                          type={q.qtype === "multiple" ? "checkbox" : "radio"}
                          name={q.id}
                          className="accent-primary"
                          disabled={!!result || remaining === 0 || sending || !phase.canAnswer}
                          checked={sel.includes(oi)}
                          onChange={() => setAnswers({ ...answers, [q.id]: q.qtype === "multiple" ? (sel.includes(oi) ? sel.filter((x) => x !== oi) : [...sel, oi]) : [oi] })}
                        />
                        {o}
                      </label>
                    );
                  })}
                  <AnimatePresence>{r && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-2 text-sm text-muted-foreground">{r.correct ? "✓ " : "✗ "}{r.explanation ?? ""}</motion.p>}</AnimatePresence>
                </div>
              );
            })}
            <div className="mt-6 flex gap-3">
              {!result && !practiceMode && left > 0 && !passedBefore && quizVisible && <Button onClick={submit} disabled={sending}>{sending ? "Enviando…" : sendFailed ? "Reintentar envío" : remaining === 0 ? "Cerrar intento vencido" : "Enviar respuestas"}</Button>}
              {!result && phase.canStartPractice && data.questions.length > 0 && <Button variant="outline" onClick={beginPractice}>Iniciar práctica (no cuenta)</Button>}
              {!result && practiceMode && <Button onClick={practice} disabled={sending}>{sending ? "Calificando…" : "Calificar práctica (no cuenta)"}</Button>}
              {result && practiceMode && <Button variant="outline" onClick={() => { if (draftKey) localStorage.removeItem(draftKey); setResult(null); setAnswers({}); }}>Practicar de nuevo</Button>}
              {result && !practiceMode && result.attempts_left > 0 && !result.passed && <button onClick={() => { setResult(null); setAnswers({}); }} className="rounded-full border border-border px-6 py-3 font-semibold text-primary">Reintentar</button>}
            </div>
            {attempts.length > 0 && (
              <div className="mt-6 text-xs text-muted-foreground">
                Intentos: {attempts.map((a) => `${a.score}%${a.passed ? " ✓" : ""}`).join(" · ")}
              </div>
            )}
          </section>
        )}
      </div>}
    </div>
  );
}
