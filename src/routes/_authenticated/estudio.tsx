import { useInstitution } from "@/lib/institution";
import { useActiveCampaign, matchesCampaign } from "@/lib/active-campaign";
import { requirePerm, warm } from "@/lib/guard";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { coursesQuery, documentsQuery, meQuery } from "@/lib/campus";
import { NoAccess, PageHead } from "@/components/campus/AppShell";

export const Route = createFileRoute("/_authenticated/estudio")({
  beforeLoad: requirePerm("tab_estudio"),
  loader: warm(() => [documentsQuery, coursesQuery]),
  head: () => ({
    meta: [
      { title: "Estudio de contenidos · Campus Vivo" },
      { name: "description", content: "Flujo editorial: fuente, borrador, revisión, publicación y asignación." },
      { property: "og:title", content: "Estudio de contenidos · Campus Vivo" },
      { property: "og:description", content: "Del documento al curso publicado." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Studio,
});

// Editorial overview: links into Documentos and Cursos y quizzes instead of duplicating them.
function Studio() {
  const { data: me } = useQuery(meQuery);
  const { data: allDocs = [] } = useQuery(documentsQuery);
  const { data: unfilteredCourses = [] } = useQuery(coursesQuery);
  const active = useActiveCampaign();
  const {tenantId} = useInstitution();
  const courses = unfilteredCourses.filter(c=>matchesCampaign(active,c.campaign_id) && (!active || c.tenant_id===tenantId));
  if (me && me.permissions.size === 0) return <NoAccess />;

  const docs = allDocs.filter(d=>matchesCampaign(active,d.campaign_id) && (!active || d.tenant_id===tenantId));
  const drafts = courses.filter((c) => c.status === "draft");
  const steps = [
    { n: docs.length, label: "Fuentes subidas", desc: "Sube PDF, Word, texto o CSV. El texto se extrae solo.", to: "/contenidos", cta: "Ir a Documentos", perm: "upload" },
    { n: drafts.length, label: "Borradores", desc: "Crea a mano o genera con IA a partir de tus fuentes.", to: "/creador", cta: "Crear contenido", perm: "create" },
    { n: drafts.filter((c) => c.questionCount > 0 || c.lessonIds.length > 0).length, label: "Listos para revisar", desc: "Revisa lecciones, preguntas y respuestas correctas.", to: "/creador", cta: "Revisar", perm: "edit" },
    { n: courses.filter((c) => c.status === "published").length, label: "Publicados", desc: "Asígnalos a una campaña, un rol o personas concretas.", to: "/creador", cta: "Asignar", perm: "assign" },
  ] as const;

  return (
    <div>
      <PageHead eyebrow="Flujo editorial" title="Estudio de contenidos" sub="Fuente → borrador → revisión → publicado → asignado." />
      <div className="grid gap-4 md:grid-cols-4">
        {steps.map((s, i) => (
          <motion.div key={s.label} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }} className="relative rounded-2xl border border-border bg-card p-6">
            <div className="grid h-9 w-9 place-items-center rounded-full bg-deep text-primary-foreground">{i + 1}</div>
            <strong className="mt-4 block text-3xl">{s.n}</strong>
            <div className="font-semibold">{s.label}</div>
            <p className="mt-1 text-[13px] text-muted-foreground">{s.desc}</p>
            {me?.permissions.has(s.perm) && (
              <Link to={s.to} className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-primary">{s.cta} <ArrowRight className="h-3.5 w-3.5" /></Link>
            )}
          </motion.div>
        ))}
      </div>
      <h2 className="mt-10 text-xl font-bold">Borradores recientes</h2>
      <div className="mt-3 rounded-2xl border border-border bg-card">
        {drafts.length === 0 && <p className="py-10 text-center text-muted-foreground">No hay borradores pendientes.</p>}
        {drafts.slice(0, 10).map((c) => (
          <div key={c.id} className="flex items-center gap-3 border-b border-border px-5 py-3 last:border-0">
            <b className="text-[13px]">{c.title}</b>
            <small className="text-muted-foreground">{c.lessonIds.length} lecciones · {c.questionCount} preguntas</small>
          </div>
        ))}
      </div>
    </div>
  );
}
