import { requirePerm, warm } from "@/lib/guard";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { routeQuery } from "@/lib/campaign-route";
import { CampaignConfigurator } from "@/components/campus/CampaignConfigurator";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, BookOpen, CheckCircle2, Lock, Settings, SlidersHorizontal } from "lucide-react";
import { KIND_LABEL, campaignsQuery, coursesQuery, meQuery, myLearningQuery } from "@/lib/campus";
import { setActiveCampaign } from "@/lib/active-campaign";
import { courseProgress } from "@/lib/progress";
import { CampaignMark, Flag } from "@/components/campus/Marks";

export const Route = createFileRoute("/_authenticated/campanas/$slug")({
  beforeLoad: requirePerm("tab_campanas"),
  loader: warm((me) => [coursesQuery, myLearningQuery(me.id)]),
  head: () => ({
    meta: [
      { title: "Centro de campaña · Campus Virtual" },
      { name: "description", content: "Cursos publicados de la campaña y tu avance personal." },
      { property: "og:title", content: "Centro de campaña · Campus Virtual" },
      { property: "og:description", content: "Cursos de la campaña y avance personal." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CampaignPage,
});

function CampaignPage() {
  const { slug } = Route.useParams();
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const { data } = useQuery(campaignsQuery);
  const { data: me } = useQuery(meQuery);
  const { data: allCourses = [] } = useQuery(coursesQuery);
  const { data: mine } = useQuery({ ...myLearningQuery(me?.id ?? ""), enabled: !!me });
  const campaign = data?.campaigns.find((c) => c.slug === slug);
  const qc = useQueryClient();
  const [configOpen, setConfigOpen] = useState(false);
  const { data: route } = useQuery({ ...routeQuery(campaign?.id ?? ""), enabled: !!campaign });

  if (data && !campaign) return <p className="py-20 text-center text-muted-foreground">No tienes acceso a esta campaña.</p>;
  if (!campaign) return null;
  const country = data?.countries.find((c) => c.code === campaign.country_code);
  // Published courses of exactly this campaign and account, each listed once.
  const courses = [...new Map(allCourses.filter((c) => c.campaign_id === campaign.id && c.tenant_id === campaign.tenant_id && c.status === "published").map((c) => [c.id, c])).values()];
  const done = new Set((mine?.progress ?? []).map((p) => p.lesson_id));
  const passed = new Set((mine?.attempts ?? []).filter((a) => a.passed).map((a) => a.course_id));
  const rows = courses.map((c) => ({ c, p: courseProgress(c, done, passed) }));
  const units = rows.reduce((t, r) => t + r.p.units, 0);
  const personal = units ? Math.round((rows.reduce((t, r) => t + r.p.done, 0) / units) * 100) : 0;
  const canManage = !!(me?.permissions.has("tab_creador") && (me.permissions.has("create") || me.permissions.has("edit")));

  const canConfigure = !!me?.permissions.has("configure_campaign");
  const byId = new Map(rows.map((r) => [r.c.id, r]));
  const published = route?.published ?? [];
  // A stage is passed when every linked published course is complete, or its current declaration is accepted.
  const stageDone = (st: (typeof published)[number]) => st.kind === "declaration" ? !!route?.accepted.has(`${st.id}:${st.declaration_version}`) : st.courses.length > 0 && st.courses.every((id) => byId.get(id)?.p.complete);
  async function accept(id: string) {
    const { error } = await supabase.rpc("accept_stage", { _stage: id });
    if (error) { toast.error(error.message); return; }
    await qc.invalidateQueries({ queryKey: ["campaign-route", campaign!.id] });
    toast.success("Aceptación registrada");
  }

  function manage() {
    setActiveCampaign(campaign!.id);
    navigate({ to: "/creador" });
  }

  return (
    <div>
      <Link to="/campanas" className="mb-5 inline-flex items-center gap-2 text-xs font-semibold text-primary"><ArrowLeft className="h-3.5 w-3.5" /> Campañas</Link>
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <CampaignMark mark={campaign.mark} bg={campaign.mark_bg} fg={campaign.mark_fg} />
        <div className="flex-1">
          <p className="eyebrow flex items-center gap-2"><Flag code={campaign.country_code} /> {country?.name ?? campaign.country_code}</p>
          <h1 className="text-3xl font-bold">{campaign.name}</h1>
        </div>
        {canManage && <button onClick={manage} className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground"><Settings className="h-4 w-4" />Gestionar cursos de esta campaña</button>}
        {canConfigure && <button onClick={() => setConfigOpen(true)} className="inline-flex items-center gap-2 rounded-full border border-primary px-4 py-2.5 text-xs font-semibold text-primary"><SlidersHorizontal className="h-4 w-4" />Configurar campaña</button>}
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-card p-4"><small className="text-muted-foreground">Tu avance en la campaña</small><strong className="mt-1 block text-2xl">{units ? `${personal}%` : "—"}</strong><small className="text-muted-foreground">Lecciones leídas y evaluaciones aprobadas</small></div>
        <div className="rounded-xl border border-border bg-card p-4"><small className="text-muted-foreground">Cursos publicados</small><strong className="mt-1 block text-2xl">{courses.length}</strong></div>
        <div className="rounded-xl border border-border bg-card p-4"><small className="text-muted-foreground">Completados por ti</small><strong className="mt-1 block text-2xl">{rows.filter((r) => r.p.complete).length}</strong></div>
      </div>

      {published.length > 0 && (
        <section className="mb-6 rounded-2xl border border-border bg-card p-6">
          <h2 className="mb-4 text-lg font-semibold">Ruta de formación</h2>
          {canConfigure && route?.hasDraft && <p className="mb-3 rounded-lg bg-mint/50 p-2 text-xs">Hay cambios guardados como borrador; los participantes siguen viendo esta versión publicada hasta que publiques.</p>}
          <ol className="space-y-4">
            {published.map((st, i) => {
              const prevOpen = published.slice(0, i).every((p) => !p.required || stageDone(p));
              const done = stageDone(st);
              return (
                <li key={st.id} className="rounded-xl border border-border p-4">
                  <div className="flex items-center gap-2">
                    {done ? <CheckCircle2 className="h-5 w-5 text-leaf" /> : !prevOpen ? <Lock className="h-4 w-4 text-muted-foreground" /> : <span className="grid h-5 w-5 place-items-center rounded-full bg-mint text-[11px] font-bold text-primary">{i + 1}</span>}
                    <strong>{st.title}</strong>
                    <small className="text-muted-foreground">{st.required ? "Obligatoria" : "Opcional"}</small>
                  </div>
                  {st.description && <p className="mt-1 text-sm text-muted-foreground">{st.description}</p>}
                  {!prevOpen && <p className="mt-2 text-xs text-muted-foreground">Completa primero las etapas obligatorias anteriores.</p>}
                  {st.kind === "course" ? (
                    <ul className="mt-2">
                      {st.courses.map((id) => { const r = byId.get(id); return r ? (
                        <li key={id}>{prevOpen ? <Link to="/aprendizaje/$courseId" params={{ courseId: id }} className="flex justify-between py-1 text-sm hover:text-primary"><span>{r.c.title}</span><span>{r.p.complete ? "Completado" : `${r.p.pct}%`}</span></Link> : <span aria-disabled="true" className="flex justify-between py-1 text-sm text-muted-foreground"><span>{r.c.title}</span><Lock className="h-3.5 w-3.5" /></span>}</li>
                      ) : <li key={id} className="py-1 text-xs text-muted-foreground">Curso aún no publicado</li>; })}
                    </ul>
                  ) : (
                    <div className="mt-2 rounded-lg bg-mint/50 p-3 text-sm">
                      <p className="whitespace-pre-wrap">{st.declaration_text}</p>
                      {done ? <p className="mt-2 text-xs font-semibold text-primary">Aceptada (versión {st.declaration_version})</p>
                        : <button disabled={!prevOpen} onClick={() => accept(st.id!)} className="mt-2 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50">Leí y acepto</button>}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <section className="rounded-2xl border border-border bg-card p-6">
        <h2 className="mb-1 text-lg font-semibold">Cursos de la campaña</h2>
        {!published.length && <p className="mb-4 text-sm text-muted-foreground">La ruta por etapas de esta campaña aún no está publicada{canConfigure ? "; usa Configurar campaña para crearla" : ""}. Aquí ves los cursos disponibles.</p>}
        {rows.length ? rows.map(({ c, p }, i) => (
          <motion.div key={c.id} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * i }}>
            <Link to="/aprendizaje/$courseId" params={{ courseId: c.id }} className="flex items-center gap-4 border-b border-border py-3 last:border-0 hover:text-primary">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-mint text-primary"><BookOpen className="h-4 w-4" /></div>
              <span className="flex-1">{c.title}<small className="block text-muted-foreground">{KIND_LABEL[c.kind]} · {c.lessonIds.length} lecciones · {c.questionCount} preguntas</small></span>
              <span className="w-28 text-right text-sm">
                {p.complete ? "Completado" : p.units ? `${p.pct}%` : "Sin contenido"}
                <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted"><i className="block h-full bg-leaf" style={{ width: `${p.pct}%` }} /></span>
              </span>
            </Link>
          </motion.div>
        )) : <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Esta campaña aún no tiene cursos publicados.</p>}
      </section>
      {canConfigure && me && <CampaignConfigurator key={campaign.id} open={configOpen} onOpenChange={setConfigOpen} campaign={campaign} courses={allCourses} me={me} />}
    </div>
  );
}
