import { useInstitution } from "@/lib/institution";
import { requirePerm, warm } from "@/lib/guard";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { useMemo, useState } from "react";
import { useActiveCampaign, setActiveCampaign, matchesCampaign } from "@/lib/active-campaign";
import { Download } from "lucide-react";
import { ROLES, ROLE_LABEL, campaignsQuery, coursesQuery, downloadCsv, initials, meQuery, peopleQuery, personStats } from "@/lib/campus";
import { NoAccess, PageHead } from "@/components/campus/AppShell";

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

function Dashboard() {
  const { data: me } = useQuery(meQuery);
  const { data: people } = useQuery(peopleQuery);
  const { data: courses = [] } = useQuery(coursesQuery);
  const { data: camp } = useQuery(campaignsQuery);
  const active = useActiveCampaign();
  const {tenantId} = useInstitution();
  const campaign = active;
  const setCampaign = setActiveCampaign;
  const [role, setRole] = useState("");
  const [q, setQ] = useState("");
  const [detail, setDetail] = useState<string | null>(null);

  const stats = useMemo(() => (people ? personStats(people, courses.filter(c=>matchesCampaign(active,c.campaign_id) && (!active || c.tenant_id===tenantId))) : []), [people, courses, active, tenantId]);
  if (me && !me.isStaff) return <NoAccess />;

  const rows = stats.filter(
    (s) => (!campaign || s.campaignIds.includes(campaign)) && (!role || s.roles.includes(role)) && `${s.profile.full_name} ${s.profile.email ?? ""}`.toLowerCase().includes(q.toLowerCase()),
  );
  const avg = (f: (s: (typeof rows)[number]) => number) => (rows.length ? Math.round(rows.reduce((t, s) => t + f(s), 0) / rows.length) : 0);
  const sel = stats.find((s) => s.profile.id === detail);

  function exportCsv() {
    downloadCsv("dashboard-campus.csv", [
      ["Nombre", "Correo", "Rol", "Avance %", "Promedio", "Aprobados", "Reprobados", "Vencidas", "XP"],
      ...rows.map((s) => [s.profile.full_name, s.profile.email ?? "", s.roles.map((r) => ROLE_LABEL[r]).join("/"), s.progress, s.avg ?? "", s.passed, s.failed, s.overdue, s.xp]),
    ]);
  }

  return (
    <div>
      <PageHead eyebrow="Seguimiento" title="Dashboard" sub="Solo ves las campañas a las que tienes acceso.">
        <button onClick={exportCsv} className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5 text-sm font-semibold text-primary"><Download className="h-4 w-4" /> Exportar CSV</button>
      </PageHead>
      <div className="mb-5 flex flex-wrap gap-3">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre" className="h-11 flex-1 rounded-lg border border-border bg-card px-3" />
        <select value={campaign} onChange={(e) => setCampaign(e.target.value)} className="h-11 rounded-lg border border-border bg-card px-3">
          <option value="">Todas las campañas</option>
          {camp?.campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={role} onChange={(e) => setRole(e.target.value)} className="h-11 rounded-lg border border-border bg-card px-3">
          <option value="">Todos los roles</option>
          {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </select>
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        {[
          ["Personas", rows.length],
          ["Avance promedio", `${avg((s) => s.progress)}%`],
          ["Aprobados", rows.reduce((t, s) => t + s.passed, 0)],
          ["Reprobados", rows.reduce((t, s) => t + s.failed, 0)],
          ["Tareas vencidas", rows.reduce((t, s) => t + s.overdue, 0)],
        ].map(([l, v]) => (
          <div key={l} className="rounded-xl border border-border bg-card p-4">
            <small className="text-muted-foreground">{l}</small>
            <strong className="mt-1 block text-2xl">{v}</strong>
          </div>
        ))}
      </div>
      <div className="overflow-auto rounded-2xl border border-border bg-card">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-band text-[11px] uppercase tracking-wider text-muted-foreground">
            <tr>{["Persona", "Rol", "Avance", "Promedio", "Aprob.", "Reprob.", "Vencidas", "XP"].map((h) => <th key={h} className="px-4 py-3">{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.profile.id} onClick={() => setDetail(s.profile.id)} className="cursor-pointer border-t border-border hover:bg-mint/40">
                <td className="px-4 py-3 font-semibold">{s.profile.full_name}<small className="block font-normal text-muted-foreground">{s.profile.email}</small></td>
                <td className="px-4 py-3">{s.roles.map((r) => ROLE_LABEL[r]).join(", ")}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2"><div className="h-1.5 w-20 overflow-hidden rounded-full bg-muted"><i className="block h-full bg-leaf" style={{ width: `${s.progress}%` }} /></div>{s.progress}%</div>
                </td>
                <td className="px-4 py-3">{s.avg ?? "—"}{s.avg !== null && "%"}</td>
                <td className="px-4 py-3">{s.passed}</td>
                <td className="px-4 py-3">{s.failed}</td>
                <td className={`px-4 py-3 ${s.overdue ? "font-semibold text-destructive" : ""}`}>{s.overdue}</td>
                <td className="px-4 py-3">{s.xp}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="py-12 text-center text-muted-foreground">Sin resultados.</p>}
      </div>

      {sel && (
        <div className="fixed inset-0 z-50 flex justify-end bg-deep/30 backdrop-blur-sm" onClick={() => setDetail(null)}>
          <motion.aside initial={{ x: 400 }} animate={{ x: 0 }} onClick={(e) => e.stopPropagation()} className="h-full w-full max-w-md overflow-auto bg-card p-7">
            <div className="flex items-center gap-3">
              <div className="grid h-12 w-12 place-items-center rounded-full bg-sage font-bold text-primary">{initials(sel.profile.full_name)}</div>
              <div>
                <h2 className="text-lg font-bold">{sel.profile.full_name}</h2>
                <small className="text-muted-foreground">{sel.profile.email}</small>
              </div>
              <button onClick={() => setDetail(null)} className="ml-auto rounded-full bg-band px-3 py-1">×</button>
            </div>
            <p className="mt-4 text-sm text-muted-foreground">Campañas: {sel.campaignIds.map((id) => camp?.campaigns.find((c) => c.id === id)?.name).filter(Boolean).join(", ") || "—"}</p>
            <h3 className="mt-6 font-semibold">Cursos asignados</h3>
            {sel.assigned.map((c) => {
              const at = sel.attempts.filter((a) => a.course_id === c.id);
              return (
                <div key={c.id} className="mt-2 rounded-lg bg-band p-3 text-[13px]">
                  <div className="font-semibold">{c.title}</div>
                  <small className="text-muted-foreground">{at.length ? at.map((a) => `${a.score}%${a.passed ? "✓" : ""}`).join(" · ") : "Sin intentos"}</small>
                </div>
              );
            })}
          </motion.aside>
        </div>
      )}
    </div>
  );
}
