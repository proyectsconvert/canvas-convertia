import { useInstitution } from "@/lib/institution";
import { requirePerm, warm } from "@/lib/guard";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useActiveCampaign, matchesCampaign } from "@/lib/active-campaign";
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  Download,
  Search,
  TrendingUp,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  ROLES,
  ROLE_LABEL,
  campaignsQuery,
  coursesQuery,
  downloadCsv,
  initials,
  meQuery,
  peopleQuery,
  personStats,
} from "@/lib/campus";
import { NoAccess, PageHead } from "@/components/campus/AppShell";
import { EmptyState, StatCard } from "@/components/campus/UiPrimitives";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

export const Route = createFileRoute("/_authenticated/dashboard")({
  beforeLoad: requirePerm("tab_dashboard"),
  loader: warm(() => [peopleQuery, coursesQuery]),
  head: () => ({
    meta: [
      { title: "Dashboard · Campus Vivo" },
      { name: "description", content: "Seguimiento de avance, notas y tareas por persona." },
      { property: "og:title", content: "Dashboard · Campus Vivo" },
      { property: "og:description", content: "Seguimiento para jefatura y formadores." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Dashboard,
});

type QuickFilter = "all" | "overdue" | "failed" | "zero" | "done";
type SortKey = "name" | "progress" | "avg" | "overdue" | "xp";

function Dashboard() {
  const { data: me } = useQuery(meQuery);
  const { data: people } = useQuery(peopleQuery);
  const { data: courses = [] } = useQuery(coursesQuery);
  const { data: camp } = useQuery(campaignsQuery);
  const active = useActiveCampaign();
  const { tenantId } = useInstitution();
  const [role, setRole] = useState("");
  const [q, setQ] = useState("");
  const [quick, setQuick] = useState<QuickFilter>("all");
  const [sortBy, setSortBy] = useState<SortKey>("progress");
  const [sortAsc, setSortAsc] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);

  const stats = useMemo(
    () =>
      people
        ? personStats(
            people,
            courses.filter((c) => matchesCampaign(active, c.campaign_id) && (!active || c.tenant_id === tenantId)),
          )
        : [],
    [people, courses, active, tenantId],
  );

  if (me && !me.isStaff) return <NoAccess />;

  const baseRows = stats.filter(
    (s) =>
      (!active || s.campaignIds.includes(active)) &&
      (!role || s.roles.includes(role)) &&
      `${s.profile.full_name} ${s.profile.email ?? ""}`.toLowerCase().includes(q.toLowerCase()),
  );

  const rows = [...baseRows]
    .filter((s) => {
      if (quick === "overdue") return s.overdue > 0;
      if (quick === "failed") return s.failed > 0;
      if (quick === "zero") return s.progress === 0;
      if (quick === "done") return s.progress === 100;
      return true;
    })
    .sort((a, b) => {
      const dir = sortAsc ? 1 : -1;
      if (sortBy === "name") return a.profile.full_name.localeCompare(b.profile.full_name) * dir;
      if (sortBy === "progress") return (a.progress - b.progress) * dir;
      if (sortBy === "avg") return ((a.avg ?? -1) - (b.avg ?? -1)) * dir;
      if (sortBy === "overdue") return (a.overdue - b.overdue) * dir;
      return (a.xp - b.xp) * dir;
    });

  const avg = (f: (s: (typeof rows)[number]) => number) =>
    rows.length ? Math.round(rows.reduce((t, s) => t + f(s), 0) / rows.length) : 0;
  const sel = stats.find((s) => s.profile.id === detail);

  const distribution = [
    { rango: "0%", personas: baseRows.filter((s) => s.progress === 0).length },
    { rango: "1–49%", personas: baseRows.filter((s) => s.progress > 0 && s.progress < 50).length },
    { rango: "50–99%", personas: baseRows.filter((s) => s.progress >= 50 && s.progress < 100).length },
    { rango: "100%", personas: baseRows.filter((s) => s.progress === 100).length },
  ];

  function toggleSort(key: SortKey) {
    if (sortBy === key) setSortAsc((a) => !a);
    else {
      setSortBy(key);
      setSortAsc(key === "name");
    }
  }

  function exportCsv() {
    downloadCsv("dashboard-campus.csv", [
      ["Nombre", "Correo", "Rol", "Avance %", "Promedio", "Aprobados", "Reprobados", "Vencidas", "XP"],
      ...rows.map((s) => [
        s.profile.full_name,
        s.profile.email ?? "",
        s.roles.map((r) => ROLE_LABEL[r]).join("/"),
        s.progress,
        s.avg ?? "",
        s.passed,
        s.failed,
        s.overdue,
        s.xp,
      ]),
    ]);
  }

  const totalOverdue = rows.reduce((t, s) => t + s.overdue, 0);

  return (
    <div className="space-y-6">
      <PageHead
        eyebrow="Seguimiento de equipo"
        title="Dashboard"
        sub="Indicadores por persona dentro de tu alcance. Usa el selector superior para filtrar por campaña."
      >
        <Button variant="outline" onClick={exportCsv}>
          <Download className="h-4 w-4" /> Exportar CSV
        </Button>
      </PageHead>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        <StatCard label="Personas" value={rows.length} icon={Users} tone="primary" />
        <StatCard label="Avance promedio" value={`${avg((s) => s.progress)}%`} icon={TrendingUp} tone="info" />
        <StatCard label="Aprobados" value={rows.reduce((t, s) => t + s.passed, 0)} icon={CheckCircle2} tone="success" />
        <StatCard label="Reprobados" value={rows.reduce((t, s) => t + s.failed, 0)} icon={XCircle} />
        <StatCard
          label="Tareas vencidas"
          value={totalOverdue}
          icon={AlertTriangle}
          tone={totalOverdue > 0 ? "destructive" : "default"}
          onClick={() => setQuick(quick === "overdue" ? "all" : "overdue")}
          active={quick === "overdue"}
        />
      </div>

      {/* Distribution Chart + Filters */}
      <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
        <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
          <div className="mb-3">
            <p className="eyebrow text-primary">Distribución de avance</p>
            <h2 className="mt-0.5 text-sm font-semibold">Personas por rango de progreso</h2>
          </div>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={distribution} margin={{ top: 6, right: 8, left: -22, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                <XAxis dataKey="rango" tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 12,
                    border: "1px solid var(--border)",
                    background: "var(--card)",
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="personas" name="Personas" fill="var(--primary)" radius={[8, 8, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-card p-5 shadow-soft">
          <div className="space-y-3">
            <p className="eyebrow">Filtros rápidos</p>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Buscar persona por nombre o correo…"
                className="h-10 w-full rounded-xl border border-border bg-background pl-9 pr-8 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
              />
              {q && (
                <button
                  onClick={() => setQ("")}
                  className="absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full text-muted-foreground hover:bg-muted"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              aria-label="Filtrar por rol"
              className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
            >
              <option value="">Todos los roles</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "all", label: "Todos" },
                { id: "overdue", label: "Con vencidas" },
                { id: "failed", label: "Con reprobados" },
                { id: "zero", label: "Sin iniciar" },
                { id: "done", label: "Completados (100%)" },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                onClick={() => setQuick(chip.id)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  quick === chip.id
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-band/60 text-muted-foreground hover:text-foreground"
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Sortable People Table */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        <div className="overflow-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-band text-[11px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">
                  <button onClick={() => toggleSort("name")} className="inline-flex items-center gap-1 font-semibold hover:text-foreground">
                    Persona <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3">Rol</th>
                <th className="px-4 py-3">
                  <button onClick={() => toggleSort("progress")} className="inline-flex items-center gap-1 font-semibold hover:text-foreground">
                    Avance <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button onClick={() => toggleSort("avg")} className="inline-flex items-center gap-1 font-semibold hover:text-foreground">
                    Promedio <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3">Aprob.</th>
                <th className="px-4 py-3">Reprob.</th>
                <th className="px-4 py-3">
                  <button onClick={() => toggleSort("overdue")} className="inline-flex items-center gap-1 font-semibold hover:text-foreground">
                    Vencidas <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button onClick={() => toggleSort("xp")} className="inline-flex items-center gap-1 font-semibold hover:text-foreground">
                    XP <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => (
                <tr
                  key={s.profile.id}
                  onClick={() => setDetail(s.profile.id)}
                  className="cursor-pointer border-t border-border transition-colors hover:bg-mint/40"
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-sage text-xs font-bold text-primary">
                        {initials(s.profile.full_name)}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{s.profile.full_name}</div>
                        <small className="block truncate font-normal text-muted-foreground">{s.profile.email}</small>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">{s.roles.map((r) => ROLE_LABEL[r]).join(", ")}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted">
                        <i className={`block h-full ${s.progress === 100 ? "bg-success" : "bg-leaf"}`} style={{ width: `${s.progress}%` }} />
                      </div>
                      <span className="font-mono-ui text-xs font-semibold">{s.progress}%</span>
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono-ui">
                    {s.avg ?? "—"}
                    {s.avg !== null && "%"}
                  </td>
                  <td className="px-4 py-3 font-semibold text-success">{s.passed}</td>
                  <td className="px-4 py-3">{s.failed}</td>
                  <td className={`px-4 py-3 ${s.overdue ? "font-bold text-destructive" : "text-muted-foreground"}`}>{s.overdue}</td>
                  <td className="px-4 py-3 font-mono-ui font-semibold text-primary">{s.xp}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && (
            <EmptyState compact icon={Users} title="Sin resultados para los filtros actuales" className="m-4" />
          )}
        </div>
      </div>

      {/* Accessible Sheet Detail Drawer */}
      <Sheet open={!!sel} onOpenChange={(o) => !o && setDetail(null)}>
        <SheetContent className="w-full overflow-auto sm:max-w-md">
          {sel && (
            <>
              <SheetHeader>
                <div className="flex items-center gap-3">
                  <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-sage text-sm font-bold text-primary">
                    {initials(sel.profile.full_name)}
                  </div>
                  <div className="min-w-0 text-left">
                    <SheetTitle className="truncate">{sel.profile.full_name}</SheetTitle>
                    <SheetDescription className="truncate">{sel.profile.email}</SheetDescription>
                  </div>
                </div>
              </SheetHeader>

              <div className="mt-5 grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-mint/60 p-3 text-center">
                  <small className="text-[10px] uppercase text-muted-foreground">Avance</small>
                  <strong className="block text-lg text-primary">{sel.progress}%</strong>
                </div>
                <div className="rounded-xl bg-band p-3 text-center">
                  <small className="text-[10px] uppercase text-muted-foreground">Promedio</small>
                  <strong className="block text-lg">{sel.avg != null ? `${sel.avg}%` : "—"}</strong>
                </div>
                <div className="rounded-xl bg-band p-3 text-center">
                  <small className="text-[10px] uppercase text-muted-foreground">XP</small>
                  <strong className="block text-lg text-primary">{sel.xp}</strong>
                </div>
              </div>

              <div className="mt-5">
                <span className="eyebrow">Campañas asignadas</span>
                <p className="mt-1 text-xs text-muted-foreground">
                  {sel.campaignIds.map((id) => camp?.campaigns.find((c) => c.id === id)?.name).filter(Boolean).join(" · ") || "—"}
                </p>
              </div>

              <div className="mt-5 space-y-2.5">
                <span className="eyebrow">Cursos asignados ({sel.assigned.length})</span>
                {sel.assigned.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Sin cursos asignados en esta selección.</p>
                ) : (
                  sel.assigned.map((c) => {
                    const at = sel.attempts.filter((a) => a.course_id === c.id);
                    const passedCourse = at.some((a) => a.passed);
                    return (
                      <div key={c.id} className="rounded-xl border border-border bg-band/50 p-3.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-foreground">{c.title}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                              passedCourse ? "bg-success-soft text-success" : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {passedCourse ? "Aprobado" : "Pendiente"}
                          </span>
                        </div>
                        <small className="mt-1 block text-muted-foreground">
                          {at.length
                            ? `Intentos: ${at.map((a) => `${a.score}%${a.passed ? " ✓" : ""}`).join(" · ")}`
                            : "Sin intentos registrados"}
                        </small>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
