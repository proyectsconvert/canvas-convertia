import { warm } from "@/lib/guard";
import { courseProgress } from "@/lib/progress";
import { useInstitution } from "@/lib/institution";
import { useActiveCampaign, matchesCampaign } from "@/lib/active-campaign";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { motion, type Variants } from "framer-motion";
import { ArrowRight, ArrowUpRight, CheckCircle2, FileText, Grid3x3, Sparkles, Sun } from "lucide-react";
import { BookArt } from "@/components/campus/BookArt";
import { campaignsQuery, coursesQuery, eventsQuery, isAssignedTo, meQuery, myLearningQuery } from "@/lib/campus";

export const Route = createFileRoute("/_authenticated/inicio")({
  loader: warm((me) => [coursesQuery, eventsQuery, myLearningQuery(me.id)]),
  head: () => ({
    meta: [
      { title: "Página principal · Campus Vivo" },
      { name: "description", content: "Tu ruta de aprendizaje, progreso y retos en Campus Vivo." },
      { property: "og:title", content: "Página principal · Campus Vivo" },
      { property: "og:description", content: "Aprende algo. Cambia algo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Home,
});

const container: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.08 } } };
const item: Variants = { hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0, transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] } } };
const TONES: Record<string, string> = { mint: "bg-sage text-primary", sky: "bg-sky text-primary", sand: "bg-peach text-gold" };
const SHAPES = ["▱", "◈", "◎"];
const DAYS = ["D", "L", "M", "M", "J", "V", "S"];

function Home() {
  const { data: me } = useQuery(meQuery);
  const { data: unfilteredCourses = [] } = useQuery(coursesQuery);
  const active = useActiveCampaign();
  const {tenantId} = useInstitution();
  const allCourses = unfilteredCourses.filter(c=>matchesCampaign(active,c.campaign_id) && (!active || c.tenant_id===tenantId));
  const { data: allEvents = [] } = useQuery(eventsQuery);
  const { data: camp } = useQuery(campaignsQuery);
  const { data: mine } = useQuery({ ...myLearningQuery(me?.id ?? ""), enabled: !!me });
  const navigate = useNavigate();
  const paused = true; // Interfaz estática: sin animaciones en bucle.

  const events = allEvents.filter(e=>e.user_id===me?.id).filter(e=>!active || (e.activity_key.startsWith("course:") && allCourses.some(c=>c.id===e.activity_key.slice(7))));
  const published = allCourses.filter((c) => c.status === "published");
  const courses = published.filter((c) => c.is_institutional && c.kind === "course");
  const lab = published.find((c) => c.is_institutional && c.kind !== "course");
  const campaignIds = camp?.campaigns.map((c) => c.id) ?? [];
  const assignedCount = me && mine ? published.filter((c) => mine.assignments.some((a) => a.course_id === c.id && isAssignedTo(a, me.id, me.roles, campaignIds))).length : 0;
  const passed = new Set((mine?.attempts ?? []).filter((a) => a.passed).map((a) => a.course_id));
  const doneLessons = new Set((mine?.progress ?? []).map((p) => p.lesson_id));
  const pct = (c: (typeof courses)[number]) => courseProgress(c, doneLessons, passed).pct;
  const open = (id?: string) => id && navigate({ to: "/aprendizaje/$courseId", params: { courseId: id } });
  const xp = events.reduce((s, e) => s + e.points, 0);
  const coursesDone = courses.filter((c) => passed.has(c.id)).length;
  const practiceDays = new Set(events.map((e) => new Date(e.created_at).toDateString()));
  const weekDays = DAYS.map((_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - d.getDay() + i);
    return { active: practiceDays.has(d.toDateString()), today: i === new Date().getDay() };
  });
  const firstName = (me?.profile?.full_name || "").split(" ")[0];
  const nextCourse = courses.find((c) => !passed.has(c.id)) ?? courses[0];

  return (
    <motion.div variants={container} initial="hidden" animate="show">
      <motion.div variants={item} className="flex flex-wrap items-center gap-3 rounded-xl border border-mint bg-mint/50 px-5 py-4 text-[13px]">
        <FileText className="h-4 w-4 text-primary" />
        <b>{assignedCount} cursos asignados</b>
        <span className="text-muted-foreground">· Guías, repasos y cuestionarios preparados por tu equipo.</span>
        <Link to="/aprendizaje" className="ml-auto rounded-full border border-border bg-card px-5 py-2.5 text-xs font-semibold text-primary transition hover:shadow-soft">Ver mi aprendizaje →</Link>
      </motion.div>

      <motion.div variants={item} className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Un pequeño paso, una nueva habilidad</p>
          <h1 className="mt-2 text-3xl font-bold">Qué bueno verte{firstName ? `, ${firstName}` : ""}.</h1>
          <p className="mt-1 text-muted-foreground">Hoy es un buen día para aprender algo nuevo.</p>
        </div>
      </motion.div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_280px]">
        <div className="space-y-5">
          <motion.section variants={item} className="relative grid overflow-hidden rounded-2xl border border-sage bg-sage md:grid-cols-[1.1fr_1fr]">
            <div className="p-8 md:p-9">
              <p className="eyebrow">Tu siguiente gran idea empieza aquí</p>
              <h2 className="mt-5 text-5xl font-bold leading-[1.02] text-deep">
                Aprende algo.
                <br />
                <span className="font-display text-[3.4rem] text-primary/80">Cambia algo.</span>
              </h2>
              <p className="mt-5 max-w-xs leading-relaxed text-muted-foreground">Descubre, practica y lleva lo que aprendes a tus conversaciones de cada día.</p>
              <motion.button
                whileHover={{ y: -2, boxShadow: "var(--shadow-soft)" }}
                whileTap={{ scale: 0.97 }}
                onClick={() => open(nextCourse?.id)}
                className="mt-6 inline-flex items-center gap-3 rounded-full bg-deep px-6 py-3 font-semibold text-primary-foreground"
              >
                Comenzar mi ruta <ArrowRight className="h-4 w-4" />
              </motion.button>
              <p className="mt-3 text-[11px] text-muted-foreground">Una lección breve. Una habilidad que se queda.</p>
            </div>
            <div className="relative hidden p-6 md:block">
              <motion.div className="absolute right-4 top-4 z-10 flex rotate-6 items-center gap-1.5 rounded-lg bg-surface px-3 py-2 text-[11px] shadow-soft">
                <Sparkles className="h-3 w-3" /> Ideas que conectan
              </motion.div>
              <motion.div className="absolute bottom-8 left-0 z-10 flex -rotate-2 items-center gap-1.5 rounded-lg bg-surface px-3 py-2 text-[11px] shadow-soft">
                ✓ Aprende haciendo
              </motion.div>
              <BookArt paused={paused} />
            </div>
          </motion.section>

          <motion.div variants={item} className="grid gap-4 sm:grid-cols-3">
            {[
              { icon: Sparkles, n: xp, suffix: " XP", label: "Aprendizaje acumulado" },
              { icon: CheckCircle2, n: coursesDone, suffix: ` / ${courses.length}`, label: "Cursos institucionales" },
              { icon: Grid3x3, n: active ? 1 : camp?.campaigns.length ?? 0, suffix: "", label: "Campañas para explorar" },
            ].map((s) => (
              <motion.div key={s.label} whileHover={{ y: -3 }} className="flex items-center gap-4 rounded-xl border border-border bg-card p-4">
                <div className="grid h-10 w-10 place-items-center rounded-lg bg-mint text-primary"><s.icon className="h-4 w-4" /></div>
                <div>
                  <div className="text-xl font-bold">{s.n}<span className="text-xs font-semibold text-primary">{s.suffix}</span></div>
                  <small className="text-[11px] text-muted-foreground">{s.label}</small>
                </div>
              </motion.div>
            ))}
          </motion.div>
        </div>

        <div className="space-y-5">
          <motion.div variants={item} className="rounded-2xl border border-border bg-card p-6">
            <p className="eyebrow">Tu ritmo, tu progreso</p>
            <div className="mt-4 flex items-center">
              <span className="text-3xl font-bold">{practiceDays.size}</span>
              <span className="ml-1.5 text-muted-foreground">días de práctica</span>
              <motion.span className="ml-auto" animate={paused ? {} : { rotate: 360 }} transition={{ duration: 12, repeat: Infinity, ease: "linear" }}>
                <Sun className="h-6 w-6 text-gold" />
              </motion.span>
            </div>
            <div className="mt-4 grid grid-cols-7 gap-1 text-center text-[10px] text-muted-foreground">
              {DAYS.map((d, i) => (
                <div key={i}>
                  {d}
                  <div className={`mx-auto mt-2 grid h-6 w-6 place-items-center rounded-full ${weekDays[i]?.active ? "bg-primary text-primary-foreground" : weekDays[i]?.today ? "border border-primary" : "bg-muted"}`}>·</div>
                </div>
              ))}
            </div>
            <p className="mt-5 text-xs text-muted-foreground">Tu meta de hoy: completar una experiencia.</p>
          </motion.div>
          <motion.div variants={item} className="rounded-2xl bg-peach p-6">
            <p className="eyebrow !text-gold">El poder de repasar</p>
            <h3 className="mt-3 text-lg font-semibold">¿Lo recuerdas o solo lo reconoces?</h3>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">Intenta responder antes de mirar la explicación. Pon a prueba lo aprendido.</p>
            <button onClick={() => navigate({ to: "/repaso" })} className="mt-4 rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold text-primary">Repasar con tarjetas ↗</button>
          </motion.div>
        </div>
      </div>

      <motion.div variants={item} className="mt-10 flex items-end justify-between">
        <div>
          <h2 className="text-xl font-bold">Habilidades para tu día a día</h2>
          <p className="text-[13px] text-muted-foreground">Tu formación institucional, convertida en pequeñas experiencias.</p>
        </div>
        <span className="rounded bg-mint px-2 py-1 text-[11px] font-bold text-primary">PARA TODOS</span>
      </motion.div>
      <div className="mt-5 grid gap-5 md:grid-cols-3">
        {courses.map((c, i) => {
          const complete = passed.has(c.id);
          const p = pct(c);
          return (
            <motion.article key={c.id} variants={item} whileHover={{ y: -6 }} className="overflow-hidden rounded-2xl border border-border bg-card">
              <div className={`relative h-36 overflow-hidden ${TONES[c.tone] ?? TONES["mint"]}`}>
                <span className="absolute left-4 top-4 rounded-full bg-surface px-2.5 py-1 text-[9px] font-bold">TRONCO COMÚN</span>
                <div className="absolute -bottom-16 left-8 h-36 w-36 rounded-full border border-surface" />
                <motion.span className="absolute right-6 top-8 text-6xl opacity-60" animate={paused ? {} : { rotate: [0, 8, 0] }} transition={{ duration: 5, repeat: Infinity }}>{SHAPES[i % 3]}</motion.span>
              </div>
              <div className="p-5">
                <div className="flex justify-between text-[11px]">
                  <span className="text-muted-foreground">Microlección · 4–6 min</span>
                  <span className="text-primary">{complete ? "Aprobado" : p > 0 ? `${p}%` : "Pendiente"}</span>
                </div>
                <h3 className="mt-3 text-lg font-semibold">{c.title}</h3>
                <p className="mt-1 text-[13px] text-muted-foreground">{c.summary}</p>
                <div className="my-4 h-1 overflow-hidden rounded-full bg-muted">
                  <motion.i className="block h-full bg-leaf" initial={{ width: 0 }} animate={{ width: `${p}%` }} transition={{ duration: 1 }} />
                </div>
                <button onClick={() => open(c.id)} className="flex w-full items-center justify-between rounded-full border border-border px-5 py-3 text-xs font-semibold text-primary transition hover:bg-mint">
                  {complete ? "Repasar lección" : "Explorar lección"} <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.article>
          );
        })}
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[1.3fr_1fr]">
        <motion.section variants={item} className="rounded-2xl border border-border bg-card p-7">
          <p className="eyebrow">Una ruta con propósito</p>
          <h3 className="mt-3 text-lg font-semibold">De conocer a ponerlo en práctica.</h3>
          <div className="mt-5 space-y-4">
            {courses.map((c, i) => (
              <div key={c.id} className="flex items-center gap-4">
                <div className={`grid h-9 w-9 place-items-center rounded-full ${passed.has(c.id) || c.id === nextCourse?.id ? "bg-deep text-primary-foreground ring-4 ring-sage" : "bg-muted text-muted-foreground"}`}>{i + 1}</div>
                <div>
                  <div className="text-[13px] font-semibold">{c.title}</div>
                  <small className="text-[11px] text-muted-foreground">Descubre → Practica → Aplica</small>
                </div>
                <button onClick={() => open(c.id)} className="ml-auto rounded-full border border-border px-4 py-1.5 text-[11px] font-semibold text-primary">Entrar</button>
              </div>
            ))}
          </div>
        </motion.section>
        <motion.section variants={item} className="relative overflow-hidden rounded-2xl bg-deep p-7 text-deep-foreground">
          <p className="eyebrow !text-leaf">Laboratorio de conversaciones</p>
          <h3 className="mt-4 text-2xl font-bold leading-tight">Un cliente molesto.<br />Tu mejor respuesta.</h3>
          <p className="mt-4 max-w-sm text-[13px] leading-relaxed opacity-80">Decide cómo actuar en una situación de atención. Descubre por qué unas respuestas funcionan mejor que otras.</p>
          <span className="mt-3 inline-block rounded bg-primary/60 px-2 py-1 text-[11px] font-semibold">{lab ? `${lab.questionCount} decisiones · +${lab.xp} XP` : "Próximamente"}</span>
          <motion.button whileHover={{ x: 4 }} onClick={() => open(lab?.id)} className="mt-5 block rounded-full bg-sage px-5 py-3 font-semibold text-deep">Aceptar el reto →</motion.button>
          <motion.span className="font-display absolute -bottom-6 right-4 text-[9rem] opacity-10" animate={paused ? {} : { y: [0, -10, 0] }} transition={{ duration: 4, repeat: Infinity }}>?</motion.span>
        </motion.section>
      </div>

    </motion.div>
  );
}
