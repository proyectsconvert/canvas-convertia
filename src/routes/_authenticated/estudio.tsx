import { useInstitution } from "@/lib/institution";
import { useActiveCampaign, matchesCampaign } from "@/lib/active-campaign";
import { requirePerm, warm } from "@/lib/guard";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  FileText,
  Layers,
  Sparkles,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { coursesQuery, documentsQuery, KIND_LABEL, meQuery } from "@/lib/campus";
import { generateStudyDeck, type AiDraft } from "@/lib/ai.functions";
import { CourseAiWizard, type WizardExtraOptions } from "@/components/campus/CourseAiWizard";
import { DocIcon, openDocument } from "@/routes/_authenticated/contenidos";
import { NoAccess, PageHead } from "@/components/campus/AppShell";
import { EmptyState, StatCard } from "@/components/campus/UiPrimitives";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/estudio")({
  beforeLoad: requirePerm("tab_estudio"),
  loader: warm(() => [documentsQuery, coursesQuery]),
  head: () => ({
    meta: [
      { title: "Estudio de contenidos · Campus Vivo" },
      { name: "description", content: "Centro creativo con IA: transforma documentos en cursos, quizzes, certificaciones y repaso." },
      { property: "og:title", content: "Estudio de contenidos · Campus Vivo" },
      { property: "og:description", content: "Del documento al curso publicado con IA." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Studio,
});

function Studio() {
  const { data: me } = useQuery(meQuery);
  const { data: allDocs = [] } = useQuery(documentsQuery);
  const { data: unfilteredCourses = [] } = useQuery(coursesQuery);
  const active = useActiveCampaign();
  const { tenantId } = useInstitution();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const genDeck = useServerFn(generateStudyDeck);

  const [wizardKind, setWizardKind] = useState<string | null>(null);

  if (me && me.permissions.size === 0) return <NoAccess />;

  const courses = unfilteredCourses.filter(
    (c) => matchesCampaign(active, c.campaign_id) && (!active || c.tenant_id === tenantId),
  );
  const docs = allDocs.filter(
    (d) => matchesCampaign(active, d.campaign_id) && (!active || d.tenant_id === tenantId),
  );
  const drafts = courses.filter((c) => c.status === "draft");
  const readyReview = drafts.filter((c) => c.questionCount > 0 || c.lessonIds.length > 0);
  const published = courses.filter((c) => c.status === "published");
  const canGenerate = !!me?.permissions.has("generate") && !!me?.permissions.has("create");

  async function handleWizardDraft(
    draft: AiDraft,
    kind: string,
    context: string,
    sourceIds: string[],
    manualText: string,
    extra: WizardExtraOptions,
  ) {
    if (!me || !tenantId) throw new Error("Selecciona una cuenta primero");
    const { data, error } = await supabase
      .from("courses")
      .insert({
        title: draft.title || "Nuevo curso con IA",
        description: draft.description ?? "",
        summary: draft.description?.slice(0, 140) ?? "",
        kind,
        created_by: me.id,
        status: "draft",
        campaign_id: active || null,
        tenant_id: tenantId,
        certificate_template_id: extra.certificateTemplateId ?? null,
        certificate_hours: extra.certificateHours ?? 0,
        pass_score: extra.passScore ?? 80,
        ai_context: { context, sourceIds, manualText },
      })
      .select("id")
      .single();
    if (error) throw new Error(`No se pudo crear el borrador: ${error.message}`);

    // Attach uploaded/selected study docs across the generated lessons so learners can review them before the quiz
    const modulesWithDocs = draft.modules.map((m, mi) => ({
      title: m.title,
      lessons: m.lessons.map((l, li) => ({
        ...l,
        document_id: mi === 0 && extra.attachedDocIds[li] ? extra.attachedDocIds[li] : null,
        video_url: null,
      })),
    }));

    // If it was a quiz-only generation with attached review files, add a concise "Material de repaso" module
    if (modulesWithDocs.length === 0 && extra.attachedDocIds.length > 0) {
      modulesWithDocs.push({
        title: "Material de repaso previo",
        lessons: extra.attachedDocIds.slice(0, 5).map((docId, idx) => {
          const found = docs.find((d) => d.id === docId);
          return {
            title: found?.title ?? `Recurso de apoyo ${idx + 1}`,
            content: "Revisa este material antes de presentar tu evaluación.",
            document_id: docId,
            video_url: null,
          };
        }),
      });
    }

    const struct = await supabase.rpc("save_course_structure", {
      _course: data.id,
      _modules: modulesWithDocs as unknown as import("@/integrations/supabase/types").Json,
      _questions: draft.questions as unknown as import("@/integrations/supabase/types").Json,
    });
    if (struct.error) {
      await supabase.from("courses").delete().eq("id", data.id);
      throw new Error(struct.error.message);
    }

    if (extra.assignRoles && extra.assignRoles.length > 0) {
      const { error: assignErr } = await supabase.from("course_assignments").insert(
        extra.assignRoles.map((roleKey) => ({
          course_id: data.id,
          role: roleKey as never,
          campaign_id: active || null,
          user_id: null,
          due_at: null,
        })),
      );
      if (assignErr) {
        toast.error(`El curso se creó, pero falló la asignación por roles: ${assignErr.message}`);
      }
    }

    if (extra.generateStudyDeck) {
      toast.info(`Generando ${extra.variantCount} variantes interactivas de repaso para todo el equipo…`);
      try {
        await genDeck({
          data: {
            courseId: data.id,
            variantCount: extra.variantCount,
            cardsPerVariant: extra.cardsPerVariant,
            force: true,
          },
        });
        toast.success(
          `¡Listo! Se generaron ${extra.variantCount} variantes interactivas compartidas para todos los participantes.`,
        );
      } catch (err) {
        toast.error(
          `El curso se creó, pero no se pudo generar el repaso interactivo: ${err instanceof Error ? err.message : "error"}`,
        );
      }
    }

    await qc.invalidateQueries({ queryKey: ["courses"] });
    setWizardKind(null);
    toast.success("Borrador generado con IA. Abriendo editor…");
    navigate({ to: "/creador", search: { courseId: data.id } as never });
  }

  const quickActions = [
    {
      kind: "course",
      title: "Curso completo con IA",
      desc: "Sube manuales, PPTX o guías y genera módulos, lecciones, quiz y tarjetas de repaso.",
      icon: BookOpen,
      tone: "from-mint/80 to-card border-primary/25",
    },
    {
      kind: "certification",
      title: "Programa de certificación",
      desc: "Crea curso + evaluación formal + certificado verificable y mazo interactivo.",
      icon: Award,
      tone: "from-sand/70 to-card border-warning/30",
    },
    {
      kind: "quiz",
      title: "Quiz / Evaluación rápida",
      desc: "Genera preguntas con explicaciones y adjunta documentos para repasar antes.",
      icon: ClipboardCheck,
      tone: "from-sky/70 to-card border-info/25",
    },
    {
      kind: "test",
      title: "Examen diagnóstico",
      desc: "Mide el nivel de tu equipo sobre un protocolo o campaña específica.",
      icon: Layers,
      tone: "from-peach/70 to-card border-border",
    },
  ];

  return (
    <div className="space-y-8">
      <PageHead
        eyebrow="Estudio creativo con IA"
        title="Estudio de contenidos"
        sub="Centraliza tus fuentes, produce cursos, quizzes y certificaciones con IA y lleva cada borrador a publicación."
      >
        {me?.permissions.has("upload") && (
          <Link
            to="/contenidos"
            className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-card px-4 text-xs font-semibold text-foreground hover:bg-muted"
          >
            <Upload className="h-3.5 w-3.5 text-primary" /> Subir documentos
          </Link>
        )}
        {canGenerate && (
          <Button onClick={() => setWizardKind("course")}>
            <Sparkles className="h-4 w-4" /> Nuevo proyecto con IA
          </Button>
        )}
      </PageHead>

      {/* Pipeline Overview */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="1 · Fuentes cargadas"
          value={docs.length}
          hint="Documentos, PPTX, Excel y multimedia"
          icon={FileText}
          tone="primary"
          onClick={() => navigate({ to: "/contenidos" })}
        />
        <StatCard
          label="2 · Borradores activos"
          value={drafts.length}
          hint="En construcción o generados por IA"
          icon={Sparkles}
          tone="info"
          onClick={() => navigate({ to: "/creador" })}
        />
        <StatCard
          label="3 · Listos para revisar"
          value={readyReview.length}
          hint="Con lecciones o preguntas cargadas"
          icon={ClipboardCheck}
          tone="warning"
          onClick={() => navigate({ to: "/creador" })}
        />
        <StatCard
          label="4 · Publicados"
          value={published.length}
          hint="Activos para estudiantes y campañas"
          icon={CheckCircle2}
          tone="success"
          onClick={() => navigate({ to: "/creador" })}
        />
      </div>

      {/* Quick AI Studio Launchpad */}
      {canGenerate && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="eyebrow text-primary">Producción asistida</p>
              <h2 className="mt-0.5 text-lg font-semibold">¿Qué quieres crear hoy con IA?</h2>
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {quickActions.map((a) => {
              const Icon = a.icon;
              return (
                <button
                  key={a.kind}
                  type="button"
                  onClick={() => setWizardKind(a.kind)}
                  className={`group flex flex-col justify-between rounded-2xl border bg-gradient-to-br p-5 text-left shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/45 ${a.tone}`}
                >
                  <div>
                    <div className="grid h-10 w-10 place-items-center rounded-xl bg-primary text-primary-foreground shadow-xs">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 font-semibold text-foreground">{a.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{a.desc}</p>
                  </div>
                  <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-primary">
                    Comenzar ahora <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Two-Column Workbench: Clickable Drafts + Recent Sources */}
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <section className="rounded-2xl border border-border bg-card p-5 shadow-soft">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <p className="eyebrow">Bandeja editorial</p>
              <h2 className="mt-0.5 text-base font-semibold">Borradores recientes ({drafts.length})</h2>
            </div>
            <Link to="/creador" className="text-xs font-semibold text-primary hover:underline">
              Ver todos →
            </Link>
          </div>
          {drafts.length === 0 ? (
            <EmptyState
              compact
              icon={BookOpen}
              title="No hay borradores pendientes"
              description="Crea uno nuevo con IA o desde Cursos y quizzes para empezar."
            />
          ) : (
            <div className="divide-y divide-border">
              {drafts.slice(0, 8).map((c) => (
                <Link
                  key={c.id}
                  to="/creador"
                  search={{ courseId: c.id } as never}
                  className="flex items-center gap-3 py-3 transition-colors hover:bg-band/50 px-2 -mx-2 rounded-xl"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <b className="truncate text-sm text-foreground">{c.title}</b>
                      <span className="rounded-full bg-band px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                        {KIND_LABEL[c.kind] ?? c.kind}
                      </span>
                    </div>
                    <small className="text-muted-foreground">
                      {c.lessonIds.length} lección{c.lessonIds.length === 1 ? "" : "es"} · {c.questionCount} pregunta
                      {c.questionCount === 1 ? "" : "s"}
                      {c.campaigns?.name ? ` · ${c.campaigns.name}` : ""}
                    </small>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border px-3 py-1 text-xs font-semibold text-primary">
                    Editar <ArrowRight className="h-3 w-3" />
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-border bg-card p-5 shadow-soft">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <p className="eyebrow">Fuentes recientes</p>
              <h2 className="mt-0.5 text-base font-semibold">Biblioteca disponible ({docs.length})</h2>
            </div>
            <Link to="/contenidos" className="text-xs font-semibold text-primary hover:underline">
              Administrar →
            </Link>
          </div>
          {docs.length === 0 ? (
            <EmptyState
              compact
              icon={FileText}
              title="Sin documentos todavía"
              description="Sube PDFs, presentaciones, Word o multimedia para usarlos aquí."
            />
          ) : (
            <div className="divide-y divide-border">
              {docs.slice(0, 6).map((d) => (
                <div key={d.id} className="flex items-center gap-3 py-2.5">
                  <DocIcon d={d} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-foreground">{d.title}</div>
                    <small className="text-muted-foreground">
                      {d.topic} · {d.extracted_text ? `${d.extracted_text.length.toLocaleString()} chars IA` : "Multimedia"}
                    </small>
                  </div>
                  <button
                    onClick={() => openDocument(d)}
                    className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-xs font-semibold text-primary hover:bg-mint"
                  >
                    <Eye className="h-3 w-3" /> Ver
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {wizardKind && (
        <CourseAiWizard
          initialKind={wizardKind}
          onClose={() => setWizardKind(null)}
          onDraft={handleWizardDraft}
        />
      )}
    </div>
  );
}
