import { requirePerm, warm } from "@/lib/guard";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { routeQuery } from "@/lib/campaign-route";
import { CampaignConfigurator } from "@/components/campus/CampaignConfigurator";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, BookOpen, CheckCircle2, Lock, Settings, SlidersHorizontal, TrendingUp } from "lucide-react";
import { KIND_LABEL, campaignsQuery, coursesQuery, meQuery, myLearningQuery } from "@/lib/campus";
import { setActiveCampaign } from "@/lib/active-campaign";
import { courseProgress } from "@/lib/progress";
import { CampaignMark, Flag } from "@/components/campus/Marks";
import { EmptyState, PageSkeleton, StatCard } from "@/components/campus/UiPrimitives";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/campanas/$slug")({
  beforeLoad: requirePerm("tab_campanas"),
  loader: warm((me) => [coursesQuery, myLearningQuery(me.id)]),
  head: () => ({
    meta: [
      { title: "Centro de campaña · Campus Vivo" },
      { name: "description", content: "Cursos publicados de la campaña y tu avance personal." },
      { property: "og:title", content: "Centro de campaña · Campus Vivo" },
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

  if (data && !campaign) {
    return (
      <EmptyState
        icon={Lock}
        title="Sin acceso a esta campaña"
        description="Esta operación no está asignada a tu perfil."
        action={
          <Link to="/campanas" className="rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground">
            Volver a campañas
          </Link>
        }
      />
    );
  }
  if (!campaign) return <PageSkeleton cards={3} rows={5} />;

  const country = data?.countries.find((c) => c.code === campaign.country_code);
  const courses = [
    ...new Map(
      allCourses
        .filter((c) => c.campaign_id === campaign.id && c.tenant_id === campaign.tenant_id && c.status === "published")
        .map((c) => [c.id, c]),
    ).values(),
  ];
  const done = new Set((mine?.progress ?? []).map((p) => p.lesson_id));
  const passed = new Set((mine?.attempts ?? []).filter((a) => a.passed).map((a) => a.course_id));
  const rows = courses.map((c) => ({ c, p: courseProgress(c, done, passed) }));
  const units = rows.reduce((t, r) => t + r.p.units, 0);
  const personal = units ? Math.round((rows.reduce((t, r) => t + r.p.done, 0) / units) * 100) : 0;
  const canManage = !!(me?.permissions.has("tab_creador") && (me.permissions.has("create") || me.permissions.has("edit")));
  const canConfigure = !!me?.permissions.has("configure_campaign");
  const byId = new Map(rows.map((r) => [r.c.id, r]));
  const published = route?.published ?? [];
  const stageDone = (st: (typeof published)[number]) =>
    st.kind === "declaration"
      ? !!route?.accepted.has(`${st.id}:${st.declaration_version}`)
      : st.courses.length > 0 && st.courses.every((id) => byId.get(id)?.p.complete);

  async function accept(id: string) {
    const { error } = await supabase.rpc("accept_stage", { _stage: id });
    if (error) {
      toast.error(error.message);
      return;
    }
    await qc.invalidateQueries({ queryKey: ["campaign-route", campaign!.id] });
    toast.success("Aceptación registrada");
  }

  function manage() {
    setActiveCampaign(campaign!.id);
    navigate({ to: "/creador" });
  }

  return (
    <div className="space-y-6">
      <Link to="/campanas" className="inline-flex items-center gap-2 text-xs font-semibold text-primary hover:underline">
        <ArrowLeft className="h-3.5 w-3.5" /> Volver a campañas
      </Link>

      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-card p-5 shadow-soft">
        <CampaignMark
          mark={campaign.mark}
          bg={campaign.mark_bg}
          fg={campaign.mark_fg}
          logoUrl={(campaign as any).logo_url}
          icon={(campaign as any).icon}
        />
        <div className="min-w-0 flex-1">
          <p className="eyebrow flex items-center gap-2">
            <Flag code={campaign.country_code} logoUrl={(country as any)?.logo_url} icon={(country as any)?.icon} />{" "}
            {country?.name ?? campaign.country_code}
          </p>
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl">{campaign.name}</h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {canManage && (
            <Button onClick={manage}>
              <Settings className="h-4 w-4" /> Gestionar cursos
            </Button>
          )}
          {canConfigure && (
            <Button variant="outline" onClick={() => setConfigOpen(true)}>
              <SlidersHorizontal className="h-4 w-4" /> Configurar ruta
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Tu avance en la campaña"
          value={units ? `${personal}%` : "—"}
          hint="Lecciones leídas y evaluaciones aprobadas"
          icon={TrendingUp}
          tone="primary"
        />
        <StatCard label="Cursos publicados" value={courses.length} hint="Disponibles en esta operación" icon={BookOpen} />
        <StatCard
          label="Completados por ti"
          value={rows.filter((r) => r.p.complete).length}
          hint={`De ${courses.length} publicados`}
          icon={CheckCircle2}
          tone="success"
        />
      </div>

      {/* Vertical Timeline Route */}
      {published.length > 0 && (
        <section className="rounded-2xl border border-border bg-card p-6 shadow-soft">
          <div className="mb-5">
            <p className="eyebrow text-primary">Etapas secuenciales</p>
            <h2 className="mt-0.5 text-lg font-semibold">Ruta de formación</h2>
          </div>
          {canConfigure && route?.hasDraft && (
            <p className="mb-4 rounded-xl bg-warning-soft px-3.5 py-2 text-xs text-warning-foreground">
              Hay cambios guardados como borrador; los participantes ven esta versión publicada hasta que publiques los cambios.
            </p>
          )}
          <ol className="relative space-y-5 pl-7 before:absolute before:bottom-4 before:left-3 before:top-4 before:w-0.5 before:bg-border">
            {published.map((st, i) => {
              const prevOpen = published.slice(0, i).every((p) => !p.required || stageDone(p));
              const isDone = stageDone(st);
              return (
                <li key={st.id} className="relative rounded-2xl border border-border bg-background/60 p-4">
                  <span
                    className={`absolute -left-7 top-4 grid h-6 w-6 place-items-center rounded-full border-2 border-card text-[11px] font-bold ${
                      isDone
                        ? "bg-success text-white"
                        : !prevOpen
                          ? "bg-muted text-muted-foreground"
                          : "bg-primary text-primary-foreground"
                    }`}
                  >
                    {isDone ? <CheckCircle2 className="h-3.5 w-3.5" /> : !prevOpen ? <Lock className="h-3 w-3" /> : i + 1}
                  </span>

                  <div className="flex flex-wrap items-center gap-2">
                    <strong className="text-sm">{st.title}</strong>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        st.required ? "bg-mint text-primary" : "bg-muted text-muted-foreground"
                      }`}
                    >
                      {st.required ? "Obligatoria" : "Opcional"}
                    </span>
                    {isDone && (
                      <span className="ml-auto rounded-full bg-success-soft px-2.5 py-0.5 text-[10px] font-semibold text-success">
                        Completada
                      </span>
                    )}
                  </div>
                  {st.description && <p className="mt-1 text-xs text-muted-foreground">{st.description}</p>}
                  {!prevOpen && (
                    <p className="mt-2 text-xs text-muted-foreground">Completa primero las etapas obligatorias anteriores.</p>
                  )}
                  {st.kind === "course" ? (
                    <ul className="mt-3 space-y-1.5">
                      {st.courses.map((id) => {
                        const r = byId.get(id);
                        return r ? (
                          <li key={id}>
                            {prevOpen ? (
                              <Link
                                to="/aprendizaje/$courseId"
                                params={{ courseId: id }}
                                className="flex items-center justify-between rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-medium transition hover:border-primary/40 hover:text-primary"
                              >
                                <span>{r.c.title}</span>
                                <span className="font-mono-ui text-primary">
                                  {r.p.complete ? "Completado ✓" : `${r.p.pct}%`}
                                </span>
                              </Link>
                            ) : (
                              <span
                                aria-disabled="true"
                                className="flex items-center justify-between rounded-xl border border-border bg-band/60 px-3.5 py-2 text-xs text-muted-foreground"
                              >
                                <span>{r.c.title}</span>
                                <Lock className="h-3.5 w-3.5" />
                              </span>
                            )}
                          </li>
                        ) : (
                          <li key={id} className="text-xs text-muted-foreground">
                            Curso aún no publicado
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <div className="mt-3 rounded-xl border border-primary/20 bg-mint/50 p-3.5 text-sm">
                      <p className="whitespace-pre-wrap text-xs leading-relaxed">{st.declaration_text}</p>
                      {isDone ? (
                        <p className="mt-2 text-xs font-semibold text-success">
                          ✓ Aceptada (versión {st.declaration_version})
                        </p>
                      ) : (
                        <Button size="sm" className="mt-3" disabled={!prevOpen} onClick={() => accept(st.id!)}>
                          Leí y acepto
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      )}

      <section className="rounded-2xl border border-border bg-card p-6 shadow-soft">
        <h2 className="mb-1 text-lg font-semibold">Cursos de la campaña</h2>
        {!published.length && (
          <p className="mb-4 text-xs text-muted-foreground">
            La ruta por etapas aún no está publicada{canConfigure ? "; usa Configurar ruta para crearla" : ""}. Aquí tienes todos los cursos disponibles.
          </p>
        )}
        {rows.length ? (
          <div className="divide-y divide-border">
            {rows.map(({ c, p }, i) => (
              <motion.div
                key={c.id}
                initial={reduce ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(0.03 * i, 0.2) }}
              >
                <Link
                  to="/aprendizaje/$courseId"
                  params={{ courseId: c.id }}
                  className="flex items-center gap-4 py-3.5 transition-colors hover:text-primary"
                >
                  <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-mint text-primary">
                    <BookOpen className="h-4 w-4" />
                  </div>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{c.title}</span>
                    <small className="text-muted-foreground">
                      {KIND_LABEL[c.kind]} · {c.lessonIds.length} lecciones · {c.questionCount} preguntas
                    </small>
                  </span>
                  <span className="w-28 shrink-0 text-right text-xs font-semibold">
                    {p.complete ? "Completado" : p.units ? `${p.pct}%` : "Sin contenido"}
                    <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted">
                      <i className="block h-full bg-leaf" style={{ width: `${p.pct}%` }} />
                    </span>
                  </span>
                </Link>
              </motion.div>
            ))}
          </div>
        ) : (
          <EmptyState compact icon={BookOpen} title="Esta campaña aún no tiene cursos publicados" />
        )}
      </section>

      {canConfigure && me && (
        <CampaignConfigurator key={campaign.id} open={configOpen} onOpenChange={setConfigOpen} campaign={campaign} courses={allCourses} me={me} />
      )}
    </div>
  );
}
