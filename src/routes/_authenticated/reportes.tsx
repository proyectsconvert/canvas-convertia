import { useInstitution } from "@/lib/institution";
import { useActiveCampaign, matchesCampaign } from "@/lib/active-campaign";
import { requirePerm, warm } from "@/lib/guard";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Download } from "lucide-react";
import { KIND_LABEL, coursesQuery, downloadCsv, meQuery, peopleQuery } from "@/lib/campus";
import { NoAccess, PageHead } from "@/components/campus/AppShell";

export const Route = createFileRoute("/_authenticated/reportes")({
  beforeLoad: requirePerm("tab_reportes"),
  loader: warm(() => [peopleQuery, coursesQuery]),
  head: () => ({
    meta: [
      { title: "Reportes · Campus Vivo" },
      { name: "description", content: "Resultados por curso e historial de evaluaciones." },
      { property: "og:title", content: "Reportes · Campus Vivo" },
      { property: "og:description", content: "Resultados de cursos y evaluaciones." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Reports,
});

// Course-level view (the Dashboard covers the person-level view).
function Reports() {
  const { data: me } = useQuery(meQuery);
  const { data: people } = useQuery(peopleQuery);
  const { data: unfilteredCourses = [] } = useQuery(coursesQuery);
  const active = useActiveCampaign();
  const {tenantId} = useInstitution();
  const courses = unfilteredCourses.filter(c=>matchesCampaign(active,c.campaign_id) && (!active || c.tenant_id===tenantId));
  const [courseId, setCourseId] = useState("");
  if (me && !me.isStaff) return <NoAccess />;

  const name = (id: string) => people?.profiles.find((p) => p.id === id)?.full_name ?? "—";
  const published = courses.filter((c) => c.status === "published");
  const inSelection = (id:string) => !active || !!people?.members.some(m=>m.user_id===id && m.campaign_id===active);
  const summary = published.map((c) => {
    const at = (people?.attempts ?? []).filter((a) => a.course_id === c.id && inSelection(a.user_id));
    const users = new Set(at.map((a) => a.user_id));
    const passed = new Set(at.filter((a) => a.passed).map((a) => a.user_id));
    return { c, attempts: at.length, people: users.size, passed: passed.size, avg: at.length ? Math.round(at.reduce((s, a) => s + a.score, 0) / at.length) : null };
  });
  const attempts = (people?.attempts ?? []).filter((a) => inSelection(a.user_id) && courses.some(c=>c.id===a.course_id) && (!courseId || a.course_id === courseId));
  const title = (id: string) => courses.find((c) => c.id === id)?.title ?? "—";

  return (
    <div>
      <PageHead eyebrow="Resultados" title="Reportes" sub="Desempeño por curso e historial de evaluaciones.">
        <button
          onClick={() => downloadCsv("intentos.csv", [["Persona", "Curso", "Nota", "Aprobado", "Fecha"], ...attempts.map((a) => [name(a.user_id), title(a.course_id), a.score, a.passed ? "Sí" : "No", new Date(a.created_at).toLocaleString("es")])])}
          className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5 text-sm font-semibold text-primary"
        >
          <Download className="h-4 w-4" /> Exportar CSV
        </button>
      </PageHead>
      <div className="overflow-auto rounded-2xl border border-border bg-card">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-band text-[11px] uppercase tracking-wider text-muted-foreground">
            <tr>{["Curso", "Tipo", "Personas", "Aprobaron", "Intentos", "Promedio"].map((h) => <th key={h} className="px-4 py-3">{h}</th>)}</tr>
          </thead>
          <tbody>
            {summary.map((s) => (
              <tr key={s.c.id} className="border-t border-border">
                <td className="px-4 py-3 font-semibold">{s.c.title}</td>
                <td className="px-4 py-3">{KIND_LABEL[s.c.kind]}</td>
                <td className="px-4 py-3">{s.people}</td>
                <td className="px-4 py-3">{s.passed}</td>
                <td className="px-4 py-3">{s.attempts}</td>
                <td className="px-4 py-3">{s.avg ?? "—"}{s.avg !== null && "%"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-xl font-bold">Historial de intentos</h2>
        <select value={courseId} onChange={(e) => setCourseId(e.target.value)} className="h-10 w-full min-w-0 max-w-full rounded-lg sm:w-auto border border-border bg-card px-3">
          <option value="">Todos los cursos</option>
          {published.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
      </div>
      <div className="mt-3 rounded-2xl border border-border bg-card">
        {attempts.length === 0 && <p className="py-12 text-center text-muted-foreground">Aún no hay intentos.</p>}
        {attempts.slice(0, 200).map((a) => (
          <div key={a.id} className="flex flex-wrap gap-3 border-b border-border px-5 py-3 text-[13px] last:border-0">
            <b>{name(a.user_id)}</b> <span className="text-muted-foreground">{title(a.course_id)}</span>
            <span className={`ml-auto font-semibold ${a.passed ? "text-primary" : "text-destructive"}`}>{a.score}%</span>
            <small className="text-muted-foreground">{new Date(a.created_at).toLocaleString("es")}</small>
          </div>
        ))}
      </div>
    </div>
  );
}
