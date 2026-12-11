import { useInstitution } from "@/lib/institution";
import { useActiveCampaign, matchesCampaign } from "@/lib/active-campaign";
import { requirePerm, warm } from "@/lib/guard";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Award, BarChart3, CheckCircle2, ClipboardCheck, Download, Search, Users, X } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { KIND_LABEL, coursesQuery, downloadCsv, meQuery, peopleQuery } from "@/lib/campus";
import { NoAccess, PageHead } from "@/components/campus/AppShell";
import { EmptyState, StatCard } from "@/components/campus/UiPrimitives";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/reportes")({
  beforeLoad: requirePerm("tab_reportes"),
  loader: warm(() => [peopleQuery, coursesQuery]),
  head: () => ({
    meta: [
      { title: "Reportes · Campus Vivo" },
      { name: "description", content: "Resultados por curso, métricas visuales e historial de evaluaciones." },
      { property: "og:title", content: "Reportes · Campus Vivo" },
      { property: "og:description", content: "Resultados de cursos y evaluaciones." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Reports,
});

const ATTEMPTS_PAGE = 25;

function Reports() {
  const { data: me } = useQuery(meQuery);
  const { data: people } = useQuery(peopleQuery);
  const { data: unfilteredCourses = [] } = useQuery(coursesQuery);
  const active = useActiveCampaign();
  const { tenantId } = useInstitution();
  const courses = unfilteredCourses.filter(
    (c) => matchesCampaign(active, c.campaign_id) && (!active || c.tenant_id === tenantId),
  );
  const [courseId, setCourseId] = useState("");
  const [resultFilter, setResultFilter] = useState<"all" | "passed" | "failed">("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);

  const published = courses.filter((c) => c.status === "published");
  const inSelection = (id: string) =>
    !active || !!people?.members.some((m) => m.user_id === id && m.campaign_id === active);

  const summary = useMemo(
    () =>
      published.map((c) => {
        const at = (people?.attempts ?? []).filter((a) => a.course_id === c.id && inSelection(a.user_id));
        const users = new Set(at.map((a) => a.user_id));
        const passed = new Set(at.filter((a) => a.passed).map((a) => a.user_id));
        const passRate = users.size ? Math.round((passed.size / users.size) * 100) : null;
        return {
          c,
          attempts: at.length,
          people: users.size,
          passed: passed.size,
          passRate,
          avg: at.length ? Math.round(at.reduce((s, a) => s + a.score, 0) / at.length) : null,
        };
      }),
    [published, people, active],
  );

  if (me && !me.isStaff) return <NoAccess />;

  const name = (id: string) => people?.profiles.find((p) => p.id === id)?.full_name ?? "—";
  const title = (id: string) => courses.find((c) => c.id === id)?.title ?? "—";

  const allAttempts = (people?.attempts ?? []).filter(
    (a) =>
      inSelection(a.user_id) &&
      courses.some((c) => c.id === a.course_id) &&
      (!courseId || a.course_id === courseId) &&
      (resultFilter === "all" || (resultFilter === "passed" ? a.passed : !a.passed)) &&
      (!search.trim() || `${name(a.user_id)} ${title(a.course_id)}`.toLowerCase().includes(search.toLowerCase())),
  );

  const totalPages = Math.max(1, Math.ceil(allAttempts.length / ATTEMPTS_PAGE));
  const safePage = Math.min(page, totalPages - 1);
  const pageAttempts = allAttempts.slice(safePage * ATTEMPTS_PAGE, (safePage + 1) * ATTEMPTS_PAGE);

  const chartData = summary
    .filter((s) => s.attempts > 0)
    .slice(0, 8)
    .map((s) => ({
      name: s.c.title.length > 20 ? `${s.c.title.slice(0, 20)}…` : s.c.title,
      promedio: s.avg ?? 0,
      aprobacion: s.passRate ?? 0,
    }));

  const totalAttemptsCount = summary.reduce((t, s) => t + s.attempts, 0);
  const totalPassedUsers = summary.reduce((t, s) => t + s.passed, 0);
  const globalAvg = allAttempts.length
    ? Math.round(allAttempts.reduce((t, a) => t + a.score, 0) / allAttempts.length)
    : 0;

  return (
    <div className="space-y-6">
      <PageHead eyebrow="Análisis de resultados" title="Reportes" sub="Desempeño por curso, tasa de aprobación e historial detallado de evaluaciones.">
        <Button
          variant="outline"
          onClick={() =>
            downloadCsv("intentos.csv", [
              ["Persona", "Curso", "Nota", "Aprobado", "Fecha"],
              ...allAttempts.map((a) => [
                name(a.user_id),
                title(a.course_id),
                a.score,
                a.passed ? "Sí" : "No",
                new Date(a.created_at).toLocaleString("es"),
              ]),
            ])
          }
        >
          <Download className="h-4 w-4" /> Exportar CSV
        </Button>
      </PageHead>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Cursos publicados" value={published.length} hint="Evaluados en esta vista" icon={BarChart3} tone="primary" />
        <StatCard label="Intentos registrados" value={totalAttemptsCount} hint="En cursos visibles" icon={ClipboardCheck} />
        <StatCard label="Aprobaciones" value={totalPassedUsers} hint="Personas que aprobaron" icon={CheckCircle2} tone="success" />
        <StatCard label="Promedio filtrado" value={allAttempts.length ? `${globalAvg}%` : "—"} hint="Nota media de intentos" icon={Award} tone="info" />
      </div>

      {/* Chart: Pass Rate & Average Score per Course */}
      {chartData.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-5 shadow-soft">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="eyebrow text-primary">Comparativa visual</p>
              <h2 className="mt-0.5 text-base font-semibold">Promedio de nota vs. Tasa de aprobación (%)</h2>
            </div>
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-primary" /> Promedio (%)
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-leaf" /> Tasa de aprobación (%)
              </span>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: "1px solid var(--border)",
                    background: "var(--card)",
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="promedio" name="Promedio (%)" fill="var(--primary)" radius={[6, 6, 0, 0]} maxBarSize={36} />
                <Bar dataKey="aprobacion" name="Aprobación (%)" fill="var(--leaf)" radius={[6, 6, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Course Summary Table (clickable to filter attempts) */}
      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold">Resumen por curso</h2>
            <p className="text-xs text-muted-foreground">Haz clic en cualquier curso para filtrar su historial de intentos abajo.</p>
          </div>
          {courseId && (
            <button onClick={() => setCourseId("")} className="text-xs font-semibold text-primary underline">
              Mostrar todos los cursos
            </button>
          )}
        </div>
        <div className="overflow-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-band text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                {["Curso", "Tipo", "Personas", "Aprobaron", "% Aprobación", "Intentos", "Promedio"].map((h) => (
                  <th key={h} className="px-4 py-3">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {summary.map((s) => {
                const selected = courseId === s.c.id;
                return (
                  <tr
                    key={s.c.id}
                    onClick={() => {
                      setCourseId(selected ? "" : s.c.id);
                      setPage(0);
                    }}
                    className={`cursor-pointer border-t border-border transition-colors ${
                      selected ? "bg-mint/60" : "hover:bg-band/60"
                    }`}
                  >
                    <td className="px-4 py-3 font-semibold">{s.c.title}</td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-band px-2.5 py-0.5 text-[11px] font-medium">
                        {KIND_LABEL[s.c.kind]}
                      </span>
                    </td>
                    <td className="px-4 py-3">{s.people}</td>
                    <td className="px-4 py-3 font-semibold text-success">{s.passed}</td>
                    <td className="px-4 py-3">
                      {s.passRate !== null ? (
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                            <div className="h-full bg-success" style={{ width: `${s.passRate}%` }} />
                          </div>
                          <span className="font-mono-ui text-xs">{s.passRate}%</span>
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3">{s.attempts}</td>
                    <td className="px-4 py-3 font-semibold">
                      {s.avg ?? "—"}
                      {s.avg !== null && "%"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {summary.length === 0 && (
            <EmptyState compact icon={Users} title="Aún no hay cursos publicados en esta selección" className="m-4" />
          )}
        </div>
      </section>

      {/* Attempts Log with Search, Result Filter & Pagination */}
      <section className="rounded-2xl border border-border bg-card p-5 shadow-soft">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="mr-auto">
            <h2 className="text-base font-semibold">Historial de intentos ({allAttempts.length})</h2>
          </div>
          <div className="relative w-full sm:w-60">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Buscar persona o curso…"
              className="h-9 w-full rounded-xl border border-border bg-background pl-8 pr-8 text-xs outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            />
            {search && (
              <button
                onClick={() => setSearch("")}
                className="absolute right-2 top-2 grid h-5 w-5 place-items-center rounded-full text-muted-foreground hover:bg-muted"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
          <select
            value={courseId}
            onChange={(e) => {
              setCourseId(e.target.value);
              setPage(0);
            }}
            aria-label="Filtrar curso"
            className="h-9 rounded-xl border border-border bg-background px-3 text-xs font-medium"
          >
            <option value="">Todos los cursos</option>
            {published.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
          <div className="flex rounded-xl border border-border bg-band/60 p-0.5 text-xs">
            {(
              [
                { id: "all", label: "Todos" },
                { id: "passed", label: "Aprobados" },
                { id: "failed", label: "Reprobados" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                onClick={() => {
                  setResultFilter(f.id);
                  setPage(0);
                }}
                className={`rounded-lg px-2.5 py-1 font-semibold ${
                  resultFilter === f.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {pageAttempts.length === 0 ? (
          <EmptyState compact icon={ClipboardCheck} title="Sin intentos que coincidan con el filtro" />
        ) : (
          <div className="divide-y divide-border">
            {pageAttempts.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center gap-3 py-3 text-[13px]">
                <b className="text-foreground">{name(a.user_id)}</b>
                <span className="text-muted-foreground">{title(a.course_id)}</span>
                <span
                  className={`ml-auto rounded-full px-2.5 py-0.5 font-mono-ui text-xs font-bold ${
                    a.passed ? "bg-success-soft text-success" : "bg-destructive/10 text-destructive"
                  }`}
                >
                  {a.score}% {a.passed ? "· Aprobado" : "· No aprobado"}
                </span>
                <small className="text-muted-foreground">{new Date(a.created_at).toLocaleString("es")}</small>
              </div>
            ))}
          </div>
        )}

        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
            <span>
              Mostrando {safePage * ATTEMPTS_PAGE + 1}–{Math.min((safePage + 1) * ATTEMPTS_PAGE, allAttempts.length)} de{" "}
              {allAttempts.length}
            </span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>
                Anterior
              </Button>
              <span className="font-mono-ui">
                {safePage + 1} / {totalPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={safePage + 1 >= totalPages}
                onClick={() => setPage(safePage + 1)}
              >
                Siguiente
              </Button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
