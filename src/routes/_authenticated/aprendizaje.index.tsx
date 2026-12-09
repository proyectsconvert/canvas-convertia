import { courseProgress } from "@/lib/progress";
import { useInstitution } from "@/lib/institution";
import { useActiveCampaign, matchesCampaign } from "@/lib/active-campaign";
import { requirePerm, warm } from "@/lib/guard";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Award } from "lucide-react";
import { KIND_LABEL, coursesQuery, eventsQuery, isAssignedTo, meQuery, myLearningQuery, campaignsQuery } from "@/lib/campus";
import { PageHead } from "@/components/campus/AppShell";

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

function Learning() {
  const { data: me } = useQuery(meQuery);
  const { data: unfilteredCourses = [] } = useQuery(coursesQuery);
  const active = useActiveCampaign();
  const {tenantId} = useInstitution();
  const courses = unfilteredCourses.filter(c=>matchesCampaign(active,c.campaign_id) && (!active || c.tenant_id===tenantId));
  const { data: events = [] } = useQuery(eventsQuery);
  const { data: camp } = useQuery(campaignsQuery);
  const { data: mine } = useQuery({ ...myLearningQuery(me?.id ?? ""), enabled: !!me });
  if (!me || !mine) return null;

  const campaignIds = camp?.campaigns.map((c) => c.id) ?? [];
  const done = new Set(mine.progress.map((p) => p.lesson_id));
  const published = courses.filter((c) => c.status === "published");
  const rows = published
    .map((c) => {
      const assign = mine.assignments.filter((a) => a.course_id === c.id && isAssignedTo(a, me.id, me.roles, me.isAdmin ? [] : campaignIds));
      const attempts = mine.attempts.filter((a) => a.course_id === c.id);
      const best = attempts.reduce((m, a) => Math.max(m, a.score), -1);
      const pr = courseProgress(c, done, new Set(attempts.filter((a) => a.passed).map((a) => a.course_id)));
      const passed = pr.complete;
      const pct = pr.pct;
      const due = assign.map((a) => a.due_at).filter(Boolean).sort()[0] ?? null;
      return { c, assigned: assign.length > 0, attempts, best, pct, passed, due, cert: mine.certificates.find((x) => x.course_id === c.id) };
    })
    .sort((a, b) => Number(b.assigned) - Number(a.assigned));
  const xp = events.filter(e=>e.user_id===me.id).filter(e=>!active || (e.activity_key.startsWith("course:") && courses.some(c=>c.id===e.activity_key.slice(7)))).reduce((s, e) => s + e.points, 0);

  return (
    <div>
      <PageHead eyebrow="Tu progreso" title="Mi aprendizaje" sub="Primero lo que te asignaron." />
      <div className="grid gap-4 sm:grid-cols-4">
        {[["XP acumulado", xp], ["Cursos aprobados", rows.filter((r) => r.passed).length], ["Intentos", mine.attempts.filter(a=>courses.some(c=>c.id===a.course_id)).length], ["Certificados", mine.certificates.filter(a=>courses.some(c=>c.id===a.course_id)).length]].map(([l, v]) => (
          <div key={l} className="rounded-xl border border-border bg-card p-5">
            <small className="text-muted-foreground">{l}</small>
            <strong className="mt-2 block text-3xl">{v}</strong>
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {rows.map((r, i) => (
          <motion.div key={r.c.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} whileHover={{ y: -3 }}>
            <Link to="/aprendizaje/$courseId" params={{ courseId: r.c.id }} className="block rounded-2xl border border-border bg-card p-5">
              <div className="flex flex-wrap gap-2 text-[11px]">
                {r.assigned && <span className="rounded bg-primary px-2 py-0.5 font-bold text-primary-foreground">ASIGNADO</span>}
                <span className="rounded bg-mint px-2 py-0.5 font-semibold text-primary">{KIND_LABEL[r.c.kind]}</span>
                {r.due && <span className={`rounded px-2 py-0.5 ${new Date(r.due) < new Date() && !r.passed ? "bg-destructive/10 text-destructive" : "bg-band text-muted-foreground"}`}>Vence {new Date(r.due).toLocaleDateString("es")}</span>}
                <span className="ml-auto text-primary">{r.passed ? "Aprobado" : r.c.questionCount > 0 && r.attempts.length >= r.c.max_attempts ? "Sin intentos" : r.pct > 0 ? "En curso" : "Pendiente"}</span>
              </div>
              <h3 className="mt-3 text-lg font-semibold">{r.c.title}</h3>
              <p className="text-[13px] text-muted-foreground">{r.c.summary || r.c.description}</p>
              <div className="my-3 h-1.5 overflow-hidden rounded-full bg-muted"><motion.i className="block h-full bg-leaf" initial={{ width: 0 }} animate={{ width: `${r.pct}%` }} /></div>
              <div className="flex text-[11px] text-muted-foreground">
                <span>{r.pct}% · {r.attempts.length}/{r.c.max_attempts} intentos{r.best >= 0 ? ` · mejor nota ${r.best}%` : ""}</span>
                {r.cert && <span className="ml-auto flex items-center gap-1 font-semibold text-gold"><Award className="h-3.5 w-3.5" /> {r.cert.code}</span>}
              </div>
            </Link>
          </motion.div>
        ))}
      </div>
      {rows.length === 0 && <p className="py-16 text-center text-muted-foreground">Aún no tienes cursos disponibles.</p>}
    </div>
  );
}
