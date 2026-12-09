import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Layers, RotateCcw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { requirePerm } from "@/lib/guard";
import { meQuery } from "@/lib/campus";
import { PageHead } from "@/components/campus/AppShell";
import { ReminderSettings } from "@/components/campus/ReminderSettings";

export const Route = createFileRoute("/_authenticated/repaso")({
  beforeLoad: requirePerm("tab_aprendizaje"),
  head: () => ({
    meta: [
      { title: "Repaso con tarjetas · Campus Virtual" },
      { name: "description", content: "Repasa preguntas de tus cursos, califica su dificultad y programa el próximo repaso." },
      { property: "og:title", content: "Repaso con tarjetas · Campus Virtual" },
      { property: "og:description", content: "Repaso espaciado de tus cursos." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Review,
});

type Card = { question_id: string; course_title: string; prompt: string; qtype: string; options: string[]; correct: number[]; explanation: string; is_new: boolean; lapses: number };
type Summary = { total: number; pending: number; reviewed: number; reviewed_today: number; difficult: number; next_due: string | null };
const GRADES = [
  { key: "again", label: "No la sabía", hint: "en 10 min" },
  { key: "hard", label: "Difícil", hint: "pronto" },
  { key: "good", label: "Bien", hint: "en días" },
  { key: "easy", label: "Fácil", hint: "más adelante" },
] as const;

function Review() {
  const qc = useQueryClient();
  const reduce = useReducedMotion();
  const { data: me } = useQuery(meQuery);
  const uid = me?.id ?? "";
  const summary = useQuery({ queryKey: ["review-summary", uid], enabled: !!uid, queryFn: async () => { const r = await supabase.rpc("review_summary"); if (r.error) throw r.error; return r.data as unknown as Summary; } });
  const [status, setStatus] = useState("pending");
  const [course, setCourse] = useState("");
  const courses = useQuery({ queryKey: ["review-courses", uid], enabled: !!uid, queryFn: async () => { const r = await supabase.rpc("review_courses"); if (r.error) throw r.error; return r.data ?? []; } });
  const deck = useQuery({ queryKey: ["review-deck", uid, status, course], enabled: !!uid, staleTime: Infinity, queryFn: async () => { const r = await supabase.rpc("review_deck_filtered", course ? { _status: status, _course: course, _limit: 20 } : { _status: status, _limit: 20 }); if (r.error) throw r.error; return (r.data ?? []) as unknown as Card[]; } });
  const mistakes = useQuery({ queryKey: ["review-mistakes", uid], enabled: !!uid, queryFn: async () => { const r = await supabase.rpc("review_mistakes", { _limit: 30 }); if (r.error) throw r.error; return r.data ?? []; } });
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  const [shown, setShown] = useState(false);
  const busy = useRef(false);
  const [sending, setSending] = useState(false);

  const cards = deck.data ?? [];
  const card = cards[i];

  async function grade(g: string) {
    if (!card || busy.current) return;
    busy.current = true; setSending(true);
    try {
      const r = await supabase.rpc("review_card", { _question: card.question_id, _grade: g });
      if (r.error) { toast.error(r.error.message); return; }
      setI((n) => n + 1); setPicked([]); setShown(false);
      qc.invalidateQueries({ queryKey: ["review-summary", uid] });
      qc.invalidateQueries({ queryKey: ["review-mistakes", uid] });
      qc.invalidateQueries({ queryKey: ["review-courses", uid] });
    } catch { toast.error("No se guardó la calificación. Revisa tu conexión e inténtalo de nuevo."); }
    finally { busy.current = false; setSending(false); }
  }
  async function retake(q: string) {
    const r = await supabase.rpc("review_retake", { _question: q });
    if (r.error) { toast.error(r.error.message); return; }
    setI(0); setPicked([]); setShown(false);
    await qc.invalidateQueries({ queryKey: ["review-deck", uid] });
    qc.invalidateQueries({ queryKey: ["review-summary", uid] });
    toast.success("Pregunta añadida a tu sesión de repaso");
  }
  function restart() { setI(0); setPicked([]); setShown(false); qc.invalidateQueries({ queryKey: ["review-deck", uid] }); }

  const s = summary.data;
  const stat = (label: string, v: number | undefined, note: string) => (
    <div className="rounded-xl border border-border bg-card p-4"><small className="text-muted-foreground">{label}</small><strong className="mt-1 block text-2xl">{summary.isLoading ? "…" : summary.isError ? "—" : v ?? 0}</strong><small className="text-muted-foreground">{note}</small></div>
  );
  const correctPick = card && [...picked].sort().join() === [...card.correct].sort().join();

  return (
    <div>
      <PageHead eyebrow="Mi aprendizaje" title="Repaso con tarjetas" sub="Responde mentalmente o marca una opción, revela la respuesta y califica qué tan bien la sabías. El repaso no cuenta como intento ni afecta tus notas." />
      {summary.isError && <p role="alert" className="mb-4 text-sm text-destructive">No se pudo cargar tu resumen. <button className="underline" onClick={() => summary.refetch()}>Reintentar</button></p>}
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        {stat("Pendientes hoy", s?.pending, "nuevas o con repaso vencido")}
        {stat("Repasadas", s?.reviewed, `${s?.reviewed_today ?? 0} hoy`)}
        {stat("Difíciles", s?.difficult, "marcadas difícil o falladas 2+ veces")}
        {stat("Disponibles", s?.total, "de cursos con examen terminado")}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar tarjetas">
        {([["pending","Pendientes"],["difficult","Difíciles"],["reviewed","Repasadas"],["all","Todas"]] as const).map(([k,l]) => (
          <button key={k} aria-pressed={status===k} onClick={() => { setStatus(k); setI(0); setPicked([]); setShown(false); }} className={`rounded-full border px-4 py-1.5 text-xs font-semibold ${status===k ? "border-primary bg-primary text-primary-foreground" : "border-border text-primary"}`}>{l}</button>
        ))}
        <select value={course} onChange={(e) => { setCourse(e.target.value); setI(0); setPicked([]); setShown(false); }} aria-label="Curso" className="h-9 w-full min-w-0 max-w-full rounded-lg sm:ml-auto sm:w-auto border border-border bg-card px-3 text-sm">
          <option value="">Todos los cursos</option>
          {(courses.data ?? []).map((c) => <option key={c.course_id} value={c.course_id}>{c.title} ({c.pending} pendientes)</option>)}
        </select>
      </div>
      {status !== "pending" && <p className="mb-3 text-xs text-muted-foreground">Repasar tarjetas que aún no vencen adelanta su próximo repaso según tu calificación.</p>}
      <section className="mb-6 rounded-2xl border border-border bg-card p-6" aria-live="polite">
        {deck.isLoading ? <p className="text-sm text-muted-foreground">Cargando tarjetas…</p>
        : deck.isError ? <p role="alert" className="text-sm text-destructive">No se pudieron cargar las tarjetas. <button className="underline" onClick={() => deck.refetch()}>Reintentar</button></p>
        : !card ? (
          <div className="py-6 text-center">
            <Layers className="mx-auto mb-3 h-8 w-8 text-primary" />
            <p className="font-semibold">{cards.length ? "¡Sesión terminada!" : status === "pending" ? "No tienes tarjetas pendientes ahora." : "No hay tarjetas con este filtro."}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {s?.total ? (s.next_due ? `Tu próximo repaso es el ${new Date(s.next_due).toLocaleString("es")}.` : "Vuelve más tarde.") : "Las tarjetas aparecen al terminar el examen de un curso (aprobado o sin intentos), para no revelar respuestas de un examen en curso."}
            </p>
            <div className="mt-4 flex justify-center gap-2">
              {cards.length > 0 && <button onClick={restart} className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-xs font-semibold text-primary"><RotateCcw className="h-3.5 w-3.5" />Buscar más pendientes</button>}
              <Link to="/aprendizaje" className="rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground">Ir a Mi aprendizaje</Link>
            </div>
          </div>
        ) : (
          <AnimatePresence mode="wait">
            <motion.div key={card.question_id} initial={reduce ? false : { opacity: 0, rotateY: -8 }} animate={{ opacity: 1, rotateY: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>{card.course_title}{card.is_new ? " · nueva" : card.lapses ? ` · fallada ${card.lapses} ${card.lapses === 1 ? "vez" : "veces"}` : ""}</span>
                <span>Tarjeta {i + 1} de {cards.length}</span>
              </div>
              <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-muted"><i className="block h-full bg-leaf transition-all" style={{ width: `${(i / cards.length) * 100}%` }} /></div>
              <h2 className="text-lg font-semibold">{card.prompt}</h2>
              <div className="mt-3 space-y-2">
                {card.options.map((o, oi) => {
                  const isAns = card.correct.includes(oi); const sel = picked.includes(oi);
                  return (
                    <label key={oi} className={`flex items-center gap-3 rounded-lg border p-3 text-sm ${shown ? (isAns ? "border-primary bg-mint" : sel ? "border-destructive bg-destructive/10" : "border-border") : sel ? "border-primary bg-mint/50" : "border-border"}`}>
                      <input type={card.qtype === "multiple" ? "checkbox" : "radio"} name={card.question_id} className="accent-primary" disabled={shown} checked={sel}
                        onChange={() => setPicked(card.qtype === "multiple" ? (sel ? picked.filter((x) => x !== oi) : [...picked, oi]) : [oi])} />
                      {o}{shown && isAns && <span className="ml-auto text-xs font-semibold text-primary">Correcta</span>}
                    </label>
                  );
                })}
              </div>
              {!shown ? (
                <button onClick={() => setShown(true)} className="mt-4 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground">Revelar respuesta</button>
              ) : (
                <div className="mt-4">
                  {picked.length > 0 && <p className={`text-sm font-semibold ${correctPick ? "text-primary" : "text-destructive"}`}>{correctPick ? "Acertaste." : "Tu respuesta no era la correcta."}</p>}
                  {card.explanation && <p className="mt-1 rounded-lg bg-mint/50 p-3 text-sm"><b>Explicación:</b> {card.explanation}</p>}
                  <p className="mt-1 text-xs text-muted-foreground">Fuente: curso «{card.course_title}».</p>
                  <p className="mt-4 text-sm font-semibold">¿Qué tan bien la sabías?</p>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {GRADES.map((g) => (
                      <button key={g.key} disabled={sending} onClick={() => grade(g.key)} className="rounded-xl border border-border px-3 py-2 text-sm font-semibold hover:border-primary disabled:opacity-50">
                        {g.label}<small className="block font-normal text-muted-foreground">{g.hint}</small>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        )}
      </section>

      <section className="mb-6 rounded-2xl border border-border bg-card p-6">
        <h2 className="mb-3 text-lg font-semibold">Recordatorios de repaso</h2>
        {uid && <ReminderSettings uid={uid} />}
      </section>

      <section className="rounded-2xl border border-border bg-card p-6">
        <h2 className="mb-1 text-lg font-semibold">Preguntas que se te dificultan</h2>
        <p className="mb-3 text-sm text-muted-foreground">Preguntas que fallaste en exámenes y tarjetas que marcaste como "No la sabía" o "Difícil". Las respuestas de un examen solo se muestran cuando ya no te quedan intentos o lo aprobaste.</p>
        {mistakes.isLoading ? <p className="text-sm text-muted-foreground">Cargando…</p>
        : mistakes.isError ? <p role="alert" className="text-sm text-destructive">No se pudo cargar el historial. <button className="underline" onClick={() => mistakes.refetch()}>Reintentar</button></p>
        : !mistakes.data?.length ? <p className="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">Aún no tienes preguntas difíciles registradas.</p>
        : (
          <ul className="divide-y divide-border">
            {mistakes.data.map((m) => (
              <li key={m.question_id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                <span className="flex-1">{m.prompt}<small className="block text-muted-foreground">{m.course_title}{Number(m.exam_misses) > 0 ? ` · ${m.exam_misses} en examen` : ""}{Number(m.misses) > 0 ? ` · ${m.misses} en repaso` : ""} · última {new Date(m.last_miss).toLocaleDateString("es")}</small></span>
                {m.can_retake
                  ? <button onClick={() => retake(m.question_id)} className="rounded-full border border-primary px-3 py-1.5 text-xs font-semibold text-primary">Retomar ahora</button>
                  : <small className="max-w-[220px] text-xs text-muted-foreground">Disponible para repaso cuando termines el examen de este curso</small>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
