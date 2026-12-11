import { warm } from "@/lib/guard";
import { courseProgress } from "@/lib/progress";
import { useInstitution } from "@/lib/institution";
import { useActiveCampaign, matchesCampaign } from "@/lib/active-campaign";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { motion, type Variants } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Compass,
  FileText,
  Flame,
  FolderOpen,
  GraduationCap,
  Grid3x3,
  Layers,
  PenTool,
  ShieldCheck,
  Sparkles,
  Users,
  Wand2,
} from "lucide-react";
import {
  campaignsQuery,
  canReceiveCourses,
  coursesQuery,
  eventsQuery,
  isAssignedTo,
  KIND_LABEL,
  meQuery,
  myLearningQuery,
  ROLE_LABEL,
} from "@/lib/campus";
import { PageSkeleton } from "@/components/campus/UiPrimitives";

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

const container: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.05 } } };
const item: Variants = {
  hidden: { opacity: 0, y: 12 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: [0.22, 1, 0.36, 1] } },
};
const DAYS = ["D", "L", "M", "M", "J", "V", "S"];
const CARD_GRADIENTS = [
  "from-primary/90 via-primary/75 to-deep",
  "from-deep via-primary/85 to-leaf/80",
  "from-primary/80 via-leaf/70 to-deep/90",
];

function ProgressRing({ pct, size = 64 }: { pct: number; size?: number }) {
  const stroke = 5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.max(0, Math.min(100, pct));
  const offset = c - (clamped / 100) * c;
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--leaf)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          className="transition-all duration-700"
        />
      </svg>
      <span className="absolute font-mono-ui text-xs font-bold text-white">{clamped}%</span>
    </div>
  );
}

function Home() {
  const { data: me } = useQuery(meQuery);
  const { data: unfilteredCourses = [], isLoading: loadingCourses } = useQuery(coursesQuery);
  const active = useActiveCampaign();
  const { tenant, tenantId } = useInstitution();
  const campusBrand = tenant?.name ? `${tenant.name} · Campus Vivo` : "Campus Vivo";
  const allCourses = unfilteredCourses.filter(
    (c) => matchesCampaign(active, c.campaign_id) && (!active || c.tenant_id === tenantId),
  );
  const { data: allEvents = [] } = useQuery(eventsQuery);
  const { data: camp } = useQuery(campaignsQuery);
  const { data: mine, isLoading: loadingMine } = useQuery({ ...myLearningQuery(me?.id ?? ""), enabled: !!me });
  const navigate = useNavigate();

  if (loadingCourses || (me && loadingMine)) {
    return <PageSkeleton cards={3} rows={4} />;
  }

  const receiveCatalog = canReceiveCourses(me, "catalog");
  const receiveAssigned = canReceiveCourses(me, "assigned");
  const receiveInstitutional = canReceiveCourses(me, "institutional");

  const firstName = (me?.profile?.full_name || "").split(" ")[0];
  const primaryRoleLabel = me?.roles[0] ? (ROLE_LABEL[me.roles[0]] ?? me.roles[0]) : "Campus";
  const published = allCourses.filter((c) => c.status === "published");
  const drafts = allCourses.filter((c) => c.status !== "published");
  const campaignIds = camp?.campaigns.map((c) => c.id) ?? [];

  /* ==================== MANAGEMENT / EXECUTIVE HOME (Owner, Super Admin, etc.) ==================== */
  if (me && !receiveCatalog) {
    const quickModules = [
      me.permissions.has("tab_estudio") && {
        to: "/estudio" as const,
        title: "Estudio de contenidos IA",
        desc: "Genera cursos, quizzes y certificaciones desde tus archivos.",
        icon: Wand2,
        tone: "bg-mint text-primary",
      },
      me.permissions.has("tab_creador") && {
        to: "/creador" as const,
        title: "Cursos y quizzes",
        desc: `${published.length} publicados · ${drafts.length} en borrador.`,
        icon: PenTool,
        tone: "bg-info-soft text-info",
      },
      me.permissions.has("tab_certificaciones") && {
        to: "/certificaciones" as const,
        title: "Certificaciones y firmas",
        desc: "Estilos con IA, plantillas y firma masiva de diplomas.",
        icon: Award,
        tone: "bg-warning-soft text-warning-foreground",
      },
      me.permissions.has("tab_dashboard") && {
        to: "/dashboard" as const,
        title: "Dashboard operativo",
        desc: "Métricas de cumplimiento, notas y avance por campaña.",
        icon: BarChart3,
        tone: "bg-success-soft text-success",
      },
      me.permissions.has("tab_contenidos") && {
        to: "/contenidos" as const,
        title: "Documentos y multimedia",
        desc: "PDF, Word, PowerPoint, Excel, video y audio listos para IA.",
        icon: FileText,
        tone: "bg-peach text-foreground",
      },
      me.permissions.has("tab_permisos") && {
        to: "/permisos" as const,
        title: "Permisos y asignación",
        desc: "Controla qué roles reciben cursos y sus accesos.",
        icon: ShieldCheck,
        tone: "bg-mint text-primary",
      },
    ].filter(Boolean) as {
      to: "/estudio" | "/creador" | "/certificaciones" | "/dashboard" | "/contenidos" | "/permisos";
      title: string;
      desc: string;
      icon: typeof Wand2;
      tone: string;
    }[];

    return (
      <motion.div variants={container} initial="hidden" animate="show" className="space-y-7">
        {/* Executive Hero */}
        <motion.section
          variants={item}
          className="relative overflow-hidden rounded-3xl border border-primary/20 bg-deep p-7 text-white shadow-soft md:p-9"
        >
          {/* Decorative Ambient Grid + Glow */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-30"
            style={{
              backgroundImage:
                "radial-gradient(circle at 82% 18%, var(--leaf), transparent 46%), radial-gradient(circle at 14% 92%, var(--primary), transparent 52%), linear-gradient(rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.05) 1px, transparent 1px)",
              backgroundSize: "100% 100%, 100% 100%, 32px 32px, 32px 32px",
            }}
          />

          <div className="relative z-10 grid gap-7 lg:grid-cols-[1.25fr_0.95fr] lg:items-center">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1 text-[11px] font-semibold tracking-wide text-white/95 backdrop-blur-xs">
                <ShieldCheck className="h-3.5 w-3.5 text-leaf" />
                <span>{campusBrand}</span>
                <span className="opacity-50">·</span>
                <span className="text-leaf">{primaryRoleLabel}</span>
              </div>

              <h1 className="mt-4 text-3xl font-bold leading-[1.08] tracking-tight sm:text-4xl lg:text-[2.75rem]">
                Hola{firstName ? `, ${firstName}` : ""}.
                <br />
                <span className="font-display font-normal text-leaf">Dirige tu campus</span> en tiempo real.
              </h1>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-white/75">
                Tu rol está en <b>modo gestión</b>: no recibes cursos personales, pero tienes control total para diseñar
                contenidos con IA, asignar roles, emitir certificaciones y monitorear resultados.
              </p>

              <div className="mt-6 flex flex-wrap gap-2.5">
                {me.permissions.has("tab_estudio") && (
                  <Link
                    to="/estudio"
                    className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-bold text-deep shadow-sm transition hover:bg-mint"
                  >
                    <Wand2 className="h-4 w-4 text-primary" /> Crear curso con IA <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )}
                {me.permissions.has("tab_creador") && (
                  <Link
                    to="/creador"
                    className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-5 py-2.5 text-xs font-semibold text-white backdrop-blur-xs transition hover:bg-white/20"
                  >
                    <PenTool className="h-3.5 w-3.5" /> Cursos y quizzes
                  </Link>
                )}
                {me.permissions.has("tab_dashboard") && (
                  <Link
                    to="/dashboard"
                    className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white backdrop-blur-xs transition hover:bg-white/20"
                  >
                    <BarChart3 className="h-3.5 w-3.5" /> Dashboard
                  </Link>
                )}
              </div>
            </div>

            {/* Live Executive Telemetry Panel */}
            <div className="grid grid-cols-2 gap-3 rounded-2xl border border-white/12 bg-white/[0.07] p-4 backdrop-blur-md">
              {[
                { label: "Cursos publicados", value: published.length, sub: "Activos para el equipo", icon: BookOpen },
                { label: "En borrador", value: drafts.length, sub: "Listos para editar", icon: PenTool },
                {
                  label: "Campañas activas",
                  value: active ? 1 : (camp?.campaigns.length ?? 0),
                  sub: active ? "Filtro activo" : "En tu operación",
                  icon: Grid3x3,
                },
                {
                  label: "Países configurados",
                  value: camp?.countries.length ?? 0,
                  sub: "Cobertura regional",
                  icon: Compass,
                },
              ].map((stat) => (
                <div key={stat.label} className="rounded-xl border border-white/10 bg-black/15 p-3.5">
                  <div className="flex items-center justify-between text-white/65">
                    <span className="text-[10px] font-semibold uppercase tracking-wider">{stat.label}</span>
                    <stat.icon className="h-3.5 w-3.5 text-leaf" />
                  </div>
                  <div className="mt-2 font-mono-ui text-2xl font-bold text-white">{stat.value}</div>
                  <div className="mt-0.5 text-[11px] text-white/60">{stat.sub}</div>
                </div>
              ))}
            </div>
          </div>
        </motion.section>

        {/* Quick Command Modules */}
        <motion.section variants={item}>
          <div className="mb-3.5 flex items-end justify-between">
            <div>
              <p className="eyebrow">Accesos directos</p>
              <h2 className="mt-0.5 text-xl font-bold">Centro de creación y control</h2>
            </div>
            {me.permissions.has("tab_permisos") && (
              <Link to="/permisos" className="text-xs font-semibold text-primary hover:underline">
                Ajustar recepción de cursos por rol →
              </Link>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {quickModules.map((m) => (
              <Link
                key={m.to}
                to={m.to}
                className="group flex items-start gap-4 rounded-2xl border border-border bg-card p-5 shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/40"
              >
                <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${m.tone}`}>
                  <m.icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-foreground group-hover:text-primary">{m.title}</h3>
                    <ArrowUpRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary" />
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{m.desc}</p>
                </div>
              </Link>
            ))}
          </div>
        </motion.section>

        {/* Recent Courses Overview for Management */}
        {allCourses.length > 0 && (
          <motion.section variants={item} className="rounded-2xl border border-border bg-card p-6 shadow-soft">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="eyebrow">Catálogo de tu operación</p>
                <h2 className="mt-0.5 text-lg font-bold">Últimos cursos, quizzes y certificaciones</h2>
              </div>
              <Link to="/creador" className="text-xs font-semibold text-primary hover:underline">
                Abrir editor completo →
              </Link>
            </div>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {allCourses.slice(0, 6).map((c) => (
                <Link
                  key={c.id}
                  to="/creador"
                  search={{ courseId: c.id } as never}
                  className="group flex flex-col justify-between rounded-xl border border-border bg-band/35 p-4 transition hover:border-primary/40 hover:bg-card"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 text-[10px] font-semibold">
                      <span className="rounded-full bg-mint px-2.5 py-0.5 text-primary">
                        {KIND_LABEL[c.kind] ?? c.kind}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 ${
                          c.status === "published"
                            ? "bg-success-soft text-success"
                            : "bg-warning-soft text-warning-foreground"
                        }`}
                      >
                        {c.status === "published" ? "Publicado" : "Borrador"}
                      </span>
                    </div>
                    <h3 className="mt-2.5 line-clamp-1 text-sm font-bold text-foreground group-hover:text-primary">
                      {c.title}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                      {c.summary || c.description || "Sin descripción"}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-2.5 text-[11px] text-muted-foreground">
                    <span>
                      {c.lessonIds.length} lecc. · {c.questionCount} preg.
                    </span>
                    <span className="font-semibold text-primary">Editar →</span>
                  </div>
                </Link>
              ))}
            </div>
          </motion.section>
        )}
      </motion.div>
    );
  }

  /* ==================== LEARNER HOME ==================== */
  const events = allEvents
    .filter((e) => e.user_id === me?.id)
    .filter(
      (e) => !active || (e.activity_key.startsWith("course:") && allCourses.some((c) => c.id === e.activity_key.slice(7))),
    );

  const courses = receiveInstitutional ? published.filter((c) => c.is_institutional && c.kind === "course") : [];
  const lab = receiveInstitutional ? published.find((c) => c.is_institutional && c.kind !== "course") : undefined;

  const assignedList =
    me && mine && receiveAssigned
      ? published
          .map((c) => {
            const match = mine.assignments.filter((a) => a.course_id === c.id && isAssignedTo(a, me.id, me.roles, campaignIds));
            const due = match.map((a) => a.due_at).filter(Boolean).sort()[0] ?? null;
            return match.length ? { course: c, due } : null;
          })
          .filter(Boolean) as { course: (typeof published)[number]; due: string | null }[]
      : [];

  const passed = new Set((mine?.attempts ?? []).filter((a) => a.passed).map((a) => a.course_id));
  const doneLessons = new Set((mine?.progress ?? []).map((p) => p.lesson_id));
  const pct = (c: (typeof published)[number]) => courseProgress(c, doneLessons, passed).pct;
  const open = (id?: string) => id && navigate({ to: "/aprendizaje/$courseId", params: { courseId: id } });
  const xp = events.reduce((s, e) => s + e.points, 0);
  const certsCount = (mine?.certificates ?? []).filter((x) => allCourses.some((c) => c.id === x.course_id)).length;
  const practiceDays = new Set(events.map((e) => new Date(e.created_at).toDateString()));
  const weekDays = DAYS.map((_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - d.getDay() + i);
    return { active: practiceDays.has(d.toDateString()), today: i === new Date().getDay() };
  });

  // Prioritize an in-progress assigned course, then institutional, then any allowed published course
  const eligiblePublished = published.filter((c) => {
    const courseAssigns = (mine?.assignments ?? []).filter((a) => a.course_id === c.id);
    const assignedToMe =
      receiveAssigned &&
      !!me &&
      courseAssigns.some((a) => isAssignedTo(a, me.id, me.roles, campaignIds));
    if (assignedToMe) return true;
    if (c.is_institutional) return receiveInstitutional;
    if (courseAssigns.length > 0) return false;
    return receiveCatalog;
  });

  const nextCourse =
    assignedList.find((a) => !passed.has(a.course.id))?.course ??
    eligiblePublished.find((c) => !passed.has(c.id) && pct(c) > 0) ??
    courses.find((c) => !passed.has(c.id)) ??
    eligiblePublished[0];
  const nextPct = nextCourse ? pct(nextCourse) : 0;
  const approvedCount = eligiblePublished.filter((c) => passed.has(c.id)).length;

  const quickStrip = [
    me?.permissions.has("tab_aprendizaje") && {
      to: "/aprendizaje" as const,
      label: "Mi aprendizaje",
      meta: `${approvedCount}/${eligiblePublished.length} aprobados`,
      icon: GraduationCap,
      tone: "bg-mint text-primary",
    },
    me?.permissions.has("tab_aprendizaje") && {
      to: "/repaso" as const,
      label: "Repaso interactivo IA",
      meta: "Tarjetas visuales y retos",
      icon: Layers,
      tone: "bg-warning-soft text-warning-foreground",
    },
    me?.permissions.has("tab_campanas") && {
      to: "/campanas" as const,
      label: "Campañas",
      meta: `${active ? 1 : (camp?.campaigns.length ?? 0)} disponibles`,
      icon: Compass,
      tone: "bg-info-soft text-info",
    },
    me?.permissions.has("tab_recursos") && {
      to: "/recursos" as const,
      label: "Mis recursos",
      meta: "Guías y manuales clave",
      icon: FolderOpen,
      tone: "bg-peach text-foreground",
    },
  ].filter(Boolean) as {
    to: "/aprendizaje" | "/repaso" | "/campanas" | "/recursos";
    label: string;
    meta: string;
    icon: typeof GraduationCap;
    tone: string;
  }[];

  return (
    <motion.div variants={container} initial="hidden" animate="show" className="space-y-7">
      {/* Main Hero Banner */}
      <motion.section
        variants={item}
        className="relative overflow-hidden rounded-3xl border border-primary/20 bg-deep p-6 text-white shadow-soft sm:p-8 lg:p-9"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-35"
          style={{
            backgroundImage:
              "radial-gradient(circle at 86% 15%, var(--leaf), transparent 44%), radial-gradient(circle at 10% 95%, var(--primary), transparent 50%), linear-gradient(rgba(255,255,255,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.045) 1px, transparent 1px)",
            backgroundSize: "100% 100%, 100% 100%, 28px 28px, 28px 28px",
          }}
        />

        <div className="relative z-10 grid gap-7 lg:grid-cols-[1.25fr_0.9fr] lg:items-center">
          <div>
            <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1 text-[11px] font-semibold text-white/95 backdrop-blur-xs">
              <Sparkles className="h-3.5 w-3.5 text-leaf" />
              <span>{campusBrand}</span>
              <span className="opacity-45">·</span>
              <span className="text-leaf">{primaryRoleLabel}</span>
              {assignedList.length > 0 && (
                <>
                  <span className="opacity-45">·</span>
                  <span>
                    {assignedList.length} asignado{assignedList.length === 1 ? "" : "s"}
                  </span>
                </>
              )}
            </div>

            <h1 className="mt-4 text-3xl font-bold leading-[1.06] tracking-tight sm:text-4xl lg:text-[2.85rem]">
              Qué bueno verte{firstName ? `, ${firstName}` : ""}.
              <br />
              <span className="font-display font-normal text-leaf">Aprende algo. Cambia algo.</span>
            </h1>

            <p className="mt-3 max-w-lg text-sm leading-relaxed text-white/75">
              Avanza en tus cursos asignados, practica con tarjetas visuales IA y obtén tus certificados verificables.
            </p>

            {/* Next Course Spotlight */}
            {nextCourse && (
              <div className="mt-5 flex items-center gap-4 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-md">
                <ProgressRing pct={nextPct} size={58} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-leaf">
                    <span>{nextPct > 0 ? "Continúa donde lo dejaste" : "Siguiente paso recomendado"}</span>
                    <span className="text-white/40">·</span>
                    <span className="text-white/75">{KIND_LABEL[nextCourse.kind] ?? "Curso"}</span>
                  </div>
                  <div className="mt-0.5 truncate text-base font-bold text-white">{nextCourse.title}</div>
                  <div className="mt-0.5 text-xs text-white/65">
                    {nextCourse.lessonIds.length} lección{nextCourse.lessonIds.length === 1 ? "" : "es"}
                    {nextCourse.questionCount ? ` · ${nextCourse.questionCount} preguntas` : ""}
                  </div>
                </div>
                <button
                  onClick={() => open(nextCourse.id)}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2.5 text-xs font-bold text-deep shadow-sm transition hover:bg-mint"
                >
                  {nextPct > 0 ? "Continuar" : "Iniciar"} <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="mt-5 flex flex-wrap gap-2.5">
              {!nextCourse && (
                <Link
                  to="/campanas"
                  className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-bold text-deep shadow-sm transition hover:bg-mint"
                >
                  Explorar campañas <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
              <button
                onClick={() => navigate({ to: "/repaso" })}
                className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-semibold text-white backdrop-blur-xs transition hover:bg-white/20"
              >
                <Layers className="h-3.5 w-3.5 text-leaf" /> Repaso interactivo IA
              </button>
              <Link
                to="/aprendizaje"
                className="inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-2.5 text-xs font-semibold text-white/85 transition hover:bg-white/10 hover:text-white"
              >
                Ver mi aprendizaje →
              </Link>
            </div>
          </div>

          {/* Right Column: Live Progress & Weekly Streak Card */}
          <div className="space-y-3 rounded-2xl border border-white/12 bg-white/[0.07] p-5 backdrop-blur-md">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-leaf">Tu ritmo semanal</div>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="font-mono-ui text-3xl font-bold text-white">{practiceDays.size}</span>
                  <span className="text-xs text-white/70">días de práctica</span>
                </div>
              </div>
              <div className="grid h-11 w-11 place-items-center rounded-2xl bg-white/10 text-leaf">
                <Flame className="h-5 w-5" />
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 pt-1 text-center text-[10px] text-white/65">
              {DAYS.map((d, i) => (
                <div key={i}>
                  <div>{d}</div>
                  <div
                    className={`mx-auto mt-1.5 grid h-7 w-7 place-items-center rounded-full text-[11px] font-bold transition ${
                      weekDays[i]?.active
                        ? "bg-leaf text-deep shadow-xs"
                        : weekDays[i]?.today
                          ? "border border-leaf text-leaf"
                          : "bg-white/10 text-white/40"
                    }`}
                  >
                    {weekDays[i]?.active ? "✓" : "·"}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 border-t border-white/10 pt-3.5 text-center">
              <div className="rounded-xl bg-black/15 px-2 py-2.5">
                <div className="font-mono-ui text-base font-bold text-white">{xp}</div>
                <div className="text-[10px] text-white/60">XP total</div>
              </div>
              <div className="rounded-xl bg-black/15 px-2 py-2.5">
                <div className="font-mono-ui text-base font-bold text-white">{approvedCount}</div>
                <div className="text-[10px] text-white/60">Aprobados</div>
              </div>
              <div className="rounded-xl bg-black/15 px-2 py-2.5">
                <div className="font-mono-ui text-base font-bold text-white">{certsCount}</div>
                <div className="text-[10px] text-white/60">Diplomas</div>
              </div>
            </div>
          </div>
        </div>
      </motion.section>

      {/* Quick Access Strip */}
      {quickStrip.length > 0 && (
        <motion.div variants={item} className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
          {quickStrip.map((q) => (
            <Link
              key={q.to + q.label}
              to={q.to}
              className="group flex items-center gap-3.5 rounded-2xl border border-border bg-card p-4 shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/35"
            >
              <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${q.tone}`}>
                <q.icon className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold text-foreground group-hover:text-primary">{q.label}</div>
                <div className="truncate text-[11px] text-muted-foreground">{q.meta}</div>
              </div>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary" />
            </Link>
          ))}
        </motion.div>
      )}

      {/* Priority Assigned Courses + Practice Lab */}
      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        <motion.section variants={item} className="rounded-2xl border border-border bg-card p-6 shadow-soft">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="eyebrow">Prioridad de la semana</p>
              <h2 className="mt-0.5 text-lg font-bold">Tus asignaciones y próximos pasos</h2>
            </div>
            <Link to="/aprendizaje" className="text-xs font-semibold text-primary hover:underline">
              Ver todo →
            </Link>
          </div>

          {assignedList.length === 0 ? (
            <div className="mt-5 flex items-center gap-3.5 rounded-2xl border border-dashed border-border bg-band/35 p-5 text-sm text-muted-foreground">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-mint text-primary">
                <Users className="h-5 w-5" />
              </div>
              <span>No tienes cursos obligatorios pendientes ahora. Explora tus campañas o practica en Repaso.</span>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-border">
              {assignedList.slice(0, 6).map(({ course: c, due }) => {
                const p = pct(c);
                const isDone = passed.has(c.id);
                const overdue = due && new Date(due) < new Date() && !isDone;
                return (
                  <div key={c.id} className="flex items-center gap-3.5 py-3.5">
                    <div
                      className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-xs font-bold ${
                        isDone ? "bg-success-soft text-success" : "bg-mint text-primary"
                      }`}
                    >
                      {isDone ? <CheckCircle2 className="h-4 w-4" /> : `${p}%`}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-foreground">{c.title}</div>
                      <small
                        className={`flex items-center gap-1.5 text-[11px] ${
                          overdue ? "font-semibold text-destructive" : "text-muted-foreground"
                        }`}
                      >
                        <span className="rounded bg-band px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
                          {KIND_LABEL[c.kind] ?? "Curso"}
                        </span>
                        {due ? (
                          <span className="inline-flex items-center gap-1">
                            <CalendarClock className="h-3 w-3" />
                            {overdue ? "Vencido" : "Vence"} {new Date(due).toLocaleDateString("es")}
                          </span>
                        ) : (
                          <span>Sin fecha límite</span>
                        )}
                      </small>
                    </div>
                    <button
                      onClick={() => open(c.id)}
                      className="rounded-full border border-border bg-card px-3.5 py-1.5 text-xs font-semibold text-primary transition hover:border-primary/40 hover:bg-mint"
                    >
                      {isDone ? "Revisar" : "Entrar"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </motion.section>

        <motion.section
          variants={item}
          className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-br from-deep via-deep to-primary p-7 text-white shadow-soft"
        >
          <div className="relative z-10">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-leaf">
              <Layers className="h-3 w-3" /> {lab ? "Laboratorio de práctica" : "Repaso interactivo IA"}
            </span>
            <h3 className="mt-3.5 text-2xl font-bold leading-tight">
              {lab ? lab.title : "¿Lo recuerdas o solo lo reconoces?"}
            </h3>
            <p className="mt-2.5 max-w-sm text-[13px] leading-relaxed text-white/80">
              {lab
                ? lab.summary ||
                  lab.description ||
                  "Entrena tu criterio con decisiones reales de atención y descubre qué respuestas generan confianza."
                : "Explora ilustraciones educativas y retos interactivos estilo Duolingo con rutas que cambian cada vez que vuelves."}
            </p>
            {lab && (
              <span className="mt-3 inline-block rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold">
                {lab.questionCount} decisiones · +{lab.xp} XP
              </span>
            )}
          </div>
          <div className="relative z-10 mt-6">
            <button
              onClick={() => (lab ? open(lab.id) : navigate({ to: "/repaso" }))}
              className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-bold text-deep shadow-sm transition hover:bg-mint"
            >
              {lab ? "Aceptar el reto" : "Ir al repaso interactivo"} <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <Sparkles className="pointer-events-none absolute -bottom-5 -right-4 h-36 w-36 text-white/[0.06]" />
        </motion.section>
      </div>

      {/* Institutional Courses */}
      {courses.length > 0 && (
        <motion.section variants={item}>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="eyebrow">Formación institucional</p>
              <h2 className="mt-0.5 text-xl font-bold">Habilidades para tu día a día</h2>
            </div>
            <span className="rounded-full bg-mint px-3 py-1 text-[11px] font-bold text-primary">TRONCO COMÚN</span>
          </div>
          <div className="mt-4 grid gap-5 md:grid-cols-3">
            {courses.map((c, i) => {
              const complete = passed.has(c.id);
              const p = pct(c);
              return (
                <article
                  key={c.id}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-soft transition-all hover:-translate-y-1 hover:border-primary/40"
                >
                  <div className={`relative h-28 overflow-hidden bg-gradient-to-br ${CARD_GRADIENTS[i % CARD_GRADIENTS.length]} p-4 text-white`}>
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
                      <span className="rounded-full bg-white/15 px-2.5 py-0.5 backdrop-blur-xs">Tronco común</span>
                      <span className="font-mono-ui text-leaf">{complete ? "100%" : `${p}%`}</span>
                    </div>
                    <div className="absolute -bottom-8 -right-6 h-24 w-24 rounded-full border border-white/15" />
                    <div className="absolute -bottom-3 right-3 h-14 w-14 rounded-full bg-white/10" />
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-muted-foreground">
                        {c.lessonIds.length} lección{c.lessonIds.length === 1 ? "" : "es"}
                        {c.questionCount ? ` · ${c.questionCount} preguntas` : ""}
                      </span>
                      <span className={`font-semibold ${complete ? "text-success" : "text-primary"}`}>
                        {complete ? "Aprobado" : p > 0 ? "En curso" : "Pendiente"}
                      </span>
                    </div>
                    <h3 className="mt-2 text-base font-bold leading-snug text-foreground group-hover:text-primary">
                      {c.title}
                    </h3>
                    <p className="mt-1 line-clamp-2 flex-1 text-[13px] text-muted-foreground">
                      {c.summary || c.description}
                    </p>
                    <div className="my-4 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-full rounded-full transition-all ${complete ? "bg-success" : "bg-primary"}`}
                        style={{ width: `${p}%` }}
                      />
                    </div>
                    <button
                      onClick={() => open(c.id)}
                      className="flex w-full items-center justify-between rounded-full border border-border px-4 py-2.5 text-xs font-semibold text-primary transition hover:border-primary/40 hover:bg-mint"
                    >
                      {complete ? "Repasar curso" : p > 0 ? "Continuar curso" : "Explorar curso"}{" "}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </motion.section>
      )}
    </motion.div>
  );
}
