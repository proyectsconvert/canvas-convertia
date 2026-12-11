import { courseProgress } from "@/lib/progress";
import { useInstitution } from "@/lib/institution";
import { useActiveCampaign, matchesCampaign } from "@/lib/active-campaign";
import { requirePerm, warm } from "@/lib/guard";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { useState } from "react";
import { Award, BookOpen, CheckCircle2, ClipboardCheck, GraduationCap, Search, ShieldCheck, Sparkles, X } from "lucide-react";
import { KIND_LABEL, canReceiveCourses, coursesQuery, eventsQuery, isAssignedTo, meQuery, myLearningQuery, campaignsQuery } from "@/lib/campus";
import { PageHead } from "@/components/campus/AppShell";
import { EmptyState, PageSkeleton, StatCard } from "@/components/campus/UiPrimitives";

export const Route = createFileRoute("/_authenticated/aprendizaje/")({
  beforeLoad: requirePerm("tab_aprendizaje"),
  loader: warm((me) => [coursesQuery, eventsQuery, myLearningQuery(me.id)]),
  head: () => ({
    meta: [
      { title: "Mi aprendizaje · Campus Vivo" },
      { name: "description", content: "Tus cursos, evaluaciones, notas y certificados." },
      { property: "og:title", content: "Mi aprendizaje · Campus Vivo" },
      { property: "og:description", content: "Revisa tu avance y certificados." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Learning,
});

type StatusFilter = "all" | "assigned" | "pending" | "in_progress" | "passed" | "certified";

function Learning() {
  const { data: me } = useQuery(meQuery);
  const { data: unfilteredCourses = [] } = useQuery(coursesQuery);
  const active = useActiveCampaign();
  const { tenantId } = useInstitution();
  const courses = unfilteredCourses.filter((c) => matchesCampaign(active, c.campaign_id) && (!active || c.tenant_id === tenantId));
  const { data: events = [] } = useQuery(eventsQuery);
  const { data: camp } = useQuery(campaignsQuery);
  const { data: mine } = useQuery({ ...myLearningQuery(me?.id ?? ""), enabled: !!me });
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");

  if (!me || !mine) return <PageSkeleton cards={4} rows={4} />;

  const receiveCatalog = canReceiveCourses(me, "catalog");
  const receiveAssigned = canReceiveCourses(me, "assigned");
  const receiveInstitutional = canReceiveCourses(me, "institutional");

  if (!receiveCatalog) {
    return (
      <div className="space-y-6">
        <PageHead eyebrow="Tu progreso" title="Mi aprendizaje" sub="Tus cursos asignados, avance, calificaciones y certificados obtenidos." />
        <div className="rounded-3xl border border-primary/20 bg-gradient-to-br from-mint/60 via-card to-card p-8 shadow-soft">
          <div className="flex flex-wrap items-start gap-5">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <span className="inline-flex rounded-full bg-mint px-3 py-0.5 text-[11px] font-semibold text-primary">
                Modo gestión activo
              </span>
              <h2 className="text-xl font-bold text-deep">Tu rol no recibe cursos personales</h2>
              <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
                Por configuración de <b>Permisos por rol → Asignación de cursos</b>, tu rol conserva acceso total para
                crear, editar, asignar y auditar cursos sin mezclarlos con una bandeja personal de estudiante.
              </p>
              <div className="flex flex-wrap gap-2.5 pt-3">
                {me.permissions.has("tab_creador") && (
                  <Link
                    to="/creador"
                    className="rounded-full bg-primary px-5 py-2.5 text-xs font-semibold text-primary-foreground shadow-xs transition hover:opacity-95"
                  >
                    Gestionar cursos y quizzes →
                  </Link>
                )}
                {me.permissions.has("tab_dashboard") && (
                  <Link
                    to="/dashboard"
                    className="rounded-full border border-border bg-card px-4 py-2.5 text-xs font-semibold text-foreground hover:bg-mint/40"
                  >
                    Ir al Dashboard
                  </Link>
                )}
                {me.permissions.has("tab_permisos") && (
                  <Link
                    to="/permisos"
                    className="rounded-full border border-border bg-card px-4 py-2.5 text-xs font-semibold text-primary hover:bg-mint/40"
                  >
                    Configurar en Permisos por rol
                  </Link>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const campaignIds = camp?.campaigns.map((c) => c.id) ?? [];
  const done = new Set(mine.progress.map((p) => p.lesson_id));
  const published = courses.filter((c) => c.status === "published");
  const rows = published
    .filter((c) => {
      const courseAssigns = mine.assignments.filter((a) => a.course_id === c.id);
      const assignedToMe =
        receiveAssigned &&
        courseAssigns.some((a) => isAssignedTo(a, me.id, me.roles, me.isAdmin ? [] : campaignIds));
      if (assignedToMe) return true;
      if (c.is_institutional) return receiveInstitutional;
      // If the course has explicit role/person assignments and none match this user, hide it from their personal learning inbox
      if (courseAssigns.length > 0) return false;
      return receiveCatalog;
    })
    .map((c) => {
      const assign = receiveAssigned
        ? mine.assignments.filter((a) => a.course_id === c.id && isAssignedTo(a, me.id, me.roles, me.isAdmin ? [] : campaignIds))
        : [];
      const attempts = mine.attempts.filter((a) => a.course_id === c.id);
      const best = attempts.reduce((m, a) => Math.max(m, a.score), -1);
      const pr = courseProgress(c, done, new Set(attempts.filter((a) => a.passed).map((a) => a.course_id)));
      const passed = pr.complete;
      const pct = pr.pct;
      const due = assign.map((a) => a.due_at).filter(Boolean).sort()[0] ?? null;
      return {
        c,
        assigned: assign.length > 0,
        attempts,
        best,
        pct,
        passed,
        due,
        cert: mine.certificates.find((x) => x.course_id === c.id),
      };
    })
    .sort((a, b) => Number(b.assigned) - Number(a.assigned));

  const xp = events
    .filter((e) => e.user_id === me.id)
    .filter((e) => !active || (e.activity_key.startsWith("course:") && courses.some((c) => c.id === e.activity_key.slice(7))))
    .reduce((s, e) => s + e.points, 0);

  const visible = rows.filter((r) => {
    const matchesText =
      !search.trim() ||
      `${r.c.title} ${r.c.summary ?? ""} ${r.c.description ?? ""}`.toLowerCase().includes(search.toLowerCase());
    if (!matchesText) return false;
    if (filter === "assigned") return r.assigned;
    if (filter === "pending") return !r.passed && r.pct === 0;
    if (filter === "in_progress") return !r.passed && r.pct > 0;
    if (filter === "passed") return r.passed;
    if (filter === "certified") return !!r.cert;
    return true;
  });

  return (
    <div>
      <PageHead eyebrow="Tu progreso" title="Mi aprendizaje" sub="Tus cursos asignados, avance, calificaciones y certificados obtenidos." />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="XP acumulado" value={xp} hint="Puntos por cursos aprobados" icon={Sparkles} tone="primary" />
        <StatCard label="Cursos aprobados" value={rows.filter((r) => r.passed).length} hint={`De ${rows.length} disponibles`} icon={CheckCircle2} tone="success" />
        <StatCard
          label="Evaluaciones"
          value={mine.attempts.filter((a) => courses.some((c) => c.id === a.course_id)).length}
          hint="Intentos registrados"
          icon={ClipboardCheck}
        />
        <StatCard
          label="Certificados"
          value={mine.certificates.filter((a) => courses.some((c) => c.id === a.course_id)).length}
          hint="Diplomas descargables"
          icon={Award}
          tone="warning"
        />
      </div>

      {/* Filter & Search Bar */}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar curso o evaluación…"
            className="h-10 w-full rounded-xl border border-border bg-card pl-9 pr-8 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              aria-label="Limpiar búsqueda"
              className="absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full text-muted-foreground hover:bg-muted"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "all", label: "Todos" },
              { id: "assigned", label: "Asignados" },
              { id: "pending", label: "Pendientes" },
              { id: "in_progress", label: "En curso" },
              { id: "passed", label: "Aprobados" },
              { id: "certified", label: "Con certificado" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                filter === f.id
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={GraduationCap}
          title={rows.length ? "Ningún curso coincide con el filtro" : "Aún no tienes cursos disponibles"}
          description={
            rows.length
              ? "Prueba cambiando el filtro o limpiando la búsqueda."
              : "Cuando publiquen cursos en tus campañas aparecerán aquí."
          }
          action={
            rows.length ? (
              <button
                onClick={() => {
                  setSearch("");
                  setFilter("all");
                }}
                className="rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold text-primary hover:bg-mint"
              >
                Ver todos los cursos
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visible.map((r, i) => {
            const overdue = r.due && new Date(r.due) < new Date() && !r.passed;
            const statusText = r.passed
              ? "Aprobado"
              : r.c.questionCount > 0 && r.attempts.length >= r.c.max_attempts
                ? "Sin intentos"
                : r.pct > 0
                  ? "En curso"
                  : "Pendiente";
            return (
              <motion.div
                key={r.c.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i * 0.03, 0.2) }}
              >
                <Link
                  to="/aprendizaje/$courseId"
                  params={{ courseId: r.c.id }}
                  className="group block h-full rounded-2xl border border-border bg-card p-5 shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/40"
                >
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    {r.assigned && (
                      <span className="rounded-full bg-primary px-2.5 py-0.5 font-bold text-primary-foreground">
                        ASIGNADO
                      </span>
                    )}
                    <span className="rounded-full bg-mint px-2.5 py-0.5 font-semibold text-primary">
                      {KIND_LABEL[r.c.kind]}
                    </span>
                    {r.due && (
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-medium ${
                          overdue ? "bg-destructive/10 text-destructive" : "bg-band text-muted-foreground"
                        }`}
                      >
                        {overdue ? "Vencido" : "Vence"} {new Date(r.due).toLocaleDateString("es")}
                      </span>
                    )}
                    <span
                      className={`ml-auto rounded-full px-2.5 py-0.5 font-semibold ${
                        r.passed
                          ? "bg-success-soft text-success"
                          : r.pct > 0
                            ? "bg-info-soft text-info"
                            : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {statusText}
                    </span>
                  </div>
                  <h3 className="mt-3 text-lg font-semibold transition-colors group-hover:text-primary">{r.c.title}</h3>
                  <p className="mt-1 line-clamp-2 text-[13px] text-muted-foreground">{r.c.summary || r.c.description}</p>
                  <div className="my-4 h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className={`h-full rounded-full transition-all ${r.passed ? "bg-success" : "bg-leaf"}`}
                      style={{ width: `${r.pct}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    <span>
                      <b className="text-foreground">{r.pct}%</b> · {r.attempts.length}/{r.c.max_attempts} intentos
                      {r.best >= 0 ? ` · mejor nota ${r.best}%` : ""}
                    </span>
                    {r.cert && (
                      <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-warning-soft px-2.5 py-0.5 font-semibold text-warning-foreground">
                        <Award className="h-3.5 w-3.5" /> {r.cert.code}
                      </span>
                    )}
                  </div>
                </Link>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
