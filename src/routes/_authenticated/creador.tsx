import { requirePerm, warm } from "@/lib/guard";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Eye,
  FileText,
  Layers,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import {
  KIND_LABEL,
  ROLES,
  ROLE_LABEL,
  certificateTemplatesQuery,
  campaignsQuery,
  coursesQuery,
  courseTemplatesQuery,
  documentsQuery,
  meQuery,
  peopleQuery,
} from "@/lib/campus";
import { CertificateCanvas } from "@/components/campus/CertificateCanvas";
import { PRESET_TEMPLATES, readDesign } from "@/lib/certificates";
import { generateDraft, generateStudyDeck, type AiDraft } from "@/lib/ai.functions";
import { CourseAiWizard, type WizardExtraOptions } from "@/components/campus/CourseAiWizard";
import { openDocument } from "@/routes/_authenticated/contenidos";
import { ACCEPT, extractText, inferMime, isAudioOrVideo, maxBytesFor } from "@/lib/extract";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useActiveCampaign, matchesCampaign } from "@/lib/active-campaign";
import { useInstitution } from "@/lib/institution";
import { validateQuestions } from "@/lib/ai.schemas";
import { NoAccess, PageHead } from "@/components/campus/AppShell";
import { ConfirmDialog, EmptyState } from "@/components/campus/UiPrimitives";

export const Route = createFileRoute("/_authenticated/creador")({
  beforeLoad: requirePerm("tab_creador"),
  loader: warm(() => [coursesQuery, courseTemplatesQuery]),
  head: () => ({
    meta: [
      { title: "Cursos y quizzes · Campus Vivo" },
      { name: "description", content: "Crea cursos, quizzes, exámenes y certificaciones con archivos e IA." },
      { property: "og:title", content: "Cursos y quizzes · Campus Vivo" },
      { property: "og:description", content: "Editor visual de contenidos con generación asistida." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Creator,
});

type Q = {
  id?: string;
  prompt: string;
  qtype: "single" | "multiple" | "truefalse";
  options: string[];
  correct: number[];
  explanation: string;
};
type L = {
  id?: string;
  title: string;
  content: string;
  document_id: string | null;
  video_url: string | null;
};
type M = { id?: string; title: string; lessons: L[] };

const input =
  "h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

const KIND_BADGE: Record<string, string> = {
  course: "bg-mint text-primary",
  certification: "bg-warning-soft text-warning-foreground",
  quiz: "bg-info-soft text-info",
  test: "bg-peach text-foreground",
};

function Creator() {
  const { data: me } = useQuery(meQuery);
  const { data: courses = [] } = useQuery(coursesQuery);
  const { data: courseTemplates = [] } = useQuery(courseTemplatesQuery);
  const { data: docs = [] } = useQuery(documentsQuery);
  const [view, setView] = useState<"courses" | "templates">("courses");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "draft" | "published">("all");
  const active = useActiveCampaign();
  const { tenantId } = useInstitution();
  const [selected, setSelected] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return new URLSearchParams(window.location.search).get("courseId");
  });
  const [aiOpen, setAiOpen] = useState(false);
  const [bulkDeckProgress, setBulkDeckProgress] = useState<string | null>(null);
  const qc = useQueryClient();
  const genDeck = useServerFn(generateStudyDeck);

  async function generateAllDecksFourVariants() {
    const scopedPublished = courses.filter(
      (c) => c.status === "published" && matchesCampaign(active, c.campaign_id) && (!tenantId || c.tenant_id === tenantId),
    );
    if (!scopedPublished.length) {
      toast.info("No hay cursos publicados en esta vista para generar tarjetas.");
      return;
    }
    setBulkDeckProgress(`0/${scopedPublished.length}`);
    let okCount = 0;
    let failCount = 0;
    try {
      for (let i = 0; i < scopedPublished.length; i++) {
        const c = scopedPublished[i]!;
        setBulkDeckProgress(`${i + 1}/${scopedPublished.length}`);
        try {
          await genDeck({
            data: { courseId: c.id, variantCount: 4, cardsPerVariant: 4, force: true },
          });
          okCount++;
        } catch (err) {
          failCount++;
          toast.error(`${c.title}: ${err instanceof Error ? err.message : "error al generar"}`);
        }
      }
      await qc.invalidateQueries({ queryKey: ["study-decks"] });
      await qc.invalidateQueries({ queryKey: ["course-study-deck"] });
      if (okCount > 0) {
        toast.success(
          `Tarjetas IA generadas con 4 variantes distintas para ${okCount} curso${okCount === 1 ? "" : "s"}${failCount ? ` (${failCount} con error)` : ""}.`,
        );
      }
    } finally {
      setBulkDeckProgress(null);
    }
  }

  if (me && !(me.permissions.has("create") || me.permissions.has("edit"))) return <NoAccess />;

  async function createBlank(
    draft?: AiDraft,
    kind = "course",
    context = "",
    sourceIds: string[] = [],
    manualText = "",
    extra?: WizardExtraOptions,
  ) {
    if (!me || !tenantId) throw new Error("Selecciona una cuenta antes de crear un curso");
    const { data, error } = await supabase
      .from("courses")
      .insert({
        title: draft?.title || "Nuevo curso",
        description: draft?.description ?? "",
        summary: draft?.description?.slice(0, 140) ?? "",
        kind,
        created_by: me.id,
        status: "draft",
        campaign_id: active || null,
        tenant_id: tenantId,
        certificate_template_id: extra?.certificateTemplateId ?? null,
        certificate_hours: extra?.certificateHours ?? 0,
        pass_score: extra?.passScore ?? 80,
        ai_context: { context, sourceIds, manualText },
      })
      .select("id")
      .single();
    if (error) {
      if (draft) throw new Error(`No se pudo crear el borrador: ${error.message}`);
      toast.error(error.message);
      return;
    }
    if (draft) {
      try {
        const attached = extra?.attachedDocIds ?? [];
        const mods: M[] = draft.modules.map((m, mi) => ({
          title: m.title,
          lessons: m.lessons.map((l, li) => ({
            ...l,
            document_id: mi === 0 && attached[li] ? attached[li] : null,
            video_url: null,
          })),
        }));
        if (mods.length === 0 && attached.length > 0) {
          mods.push({
            title: "Material de repaso previo",
            lessons: attached.slice(0, 5).map((docId, idx) => {
              const found = docs.find((d) => d.id === docId);
              return {
                title: found?.title ?? `Recurso ${idx + 1}`,
                content: "Revisa este archivo antes de iniciar tu evaluación.",
                document_id: docId,
                video_url: null,
              };
            }),
          });
        }
        await saveStructure(data.id, mods, draft.questions);
      } catch (e) {
        await supabase.from("courses").delete().eq("id", data.id);
        throw new Error(
          `No se pudo guardar el contenido generado; no se creó el curso. ${e instanceof Error ? e.message : ""}`,
        );
      }
      if (extra?.assignRoles && extra.assignRoles.length > 0) {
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
          toast.error(`El curso se creó, pero no se pudieron asignar los roles: ${assignErr.message}`);
        }
      }
      if (extra?.generateStudyDeck) {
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
          toast.success(`¡Listo! ${extra.variantCount} variantes interactivas guardadas para todos.`);
          qc.invalidateQueries({ queryKey: ["study-decks"] });
        } catch (err) {
          toast.error(
            `Curso creado, pero el repaso interactivo falló: ${err instanceof Error ? err.message : "error"}`,
          );
        }
      }
    }
    qc.invalidateQueries({ queryKey: ["courses"] });
    setSelected(data.id);
    toast.success(draft ? "Borrador creado con IA. Revísalo antes de publicar." : "Borrador creado");
  }

  async function cloneCourse(source: string, asTemplate: boolean) {
    const { data, error } = await supabase.rpc("clone_course", {
      _source: source,
      _as_template: asTemplate,
      _campaign: (asTemplate ? null : active || null) as string,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    await qc.invalidateQueries({ queryKey: ["courses"] });
    setView(asTemplate ? "templates" : "courses");
    setSelected(data);
    toast.success(
      asTemplate
        ? "Plantilla creada. Edítala y publícala para tu equipo."
        : "Curso creado desde la plantilla.",
    );
  }

  const tenantTemplates = courseTemplates.filter((t) => !tenantId || t.tenant_id === tenantId);
  const rawList =
    view === "templates"
      ? tenantTemplates.map((t) => ({
          id: t.id,
          title: t.title,
          kind: "course",
          status: t.status,
          lessonsCount: t.course_modules.reduce((n, m) => n + m.lessons.length, 0),
          questionsCount: t.quiz_questions.length,
          campaignLabel: "Plantilla reutilizable",
        }))
      : courses
          .filter((c) => matchesCampaign(active, c.campaign_id) && (!tenantId || c.tenant_id === tenantId))
          .map((c) => ({
            id: c.id,
            title: c.title,
            kind: c.kind,
            status: c.status,
            lessonsCount: c.lessonIds.length,
            questionsCount: c.questionCount,
            campaignLabel: c.campaigns?.name ?? (c.is_institutional ? "Institucional" : "Sin campaña"),
          }));

  const list = rawList.filter(
    (c) =>
      (statusFilter === "all" || c.status === statusFilter) &&
      `${c.title} ${c.campaignLabel}`.toLowerCase().includes(search.toLowerCase()),
  );

  const visibleSelected = selected && rawList.some((c) => c.id === selected);

  return (
    <div>
      <PageHead
        eyebrow="Autoría y evaluación"
        title="Cursos y quizzes"
        sub="Crea cursos, evaluaciones y certificaciones con archivos de repaso y generación asistida por IA."
      >
        <div className="flex flex-wrap gap-2">
          {me?.permissions.has("generate") && (
            <>
              <Button
                variant="outline"
                disabled={!!bulkDeckProgress}
                onClick={() => void generateAllDecksFourVariants()}
                title="Genera 4 rutas distintas de tarjetas interactivas con IA para cada curso publicado"
              >
                <Layers className="h-4 w-4 text-primary" />
                {bulkDeckProgress ? `Generando tarjetas (${bulkDeckProgress})…` : "Tarjetas IA (4 rutas) para todos"}
              </Button>
              <Button variant="outline" onClick={() => setAiOpen(true)}>
                <Sparkles className="h-4 w-4 text-primary" /> Generar con IA
              </Button>
            </>
          )}
          {me?.permissions.has("create") && (
            <Button
              disabled={!tenantId}
              onClick={() =>
                createBlank().catch((e) => toast.error(e instanceof Error ? e.message : "No se pudo crear"))
              }
            >
              <Plus className="h-4 w-4" /> Nuevo curso
            </Button>
          )}
        </div>
      </PageHead>

      <div className="grid items-start gap-6 lg:grid-cols-[330px_minmax(0,1fr)]">
        {/* Left Catalog Panel */}
        <aside className="rounded-2xl border border-border bg-card p-3 shadow-soft">
          <Tabs
            value={view}
            onValueChange={(v) => {
              if (!leaveOk()) return;
              setView(v as "courses" | "templates");
              setSelected(null);
            }}
          >
            <TabsList className="mb-3 grid w-full grid-cols-2">
              <TabsTrigger value="courses">Cursos ({courses.filter((c) => matchesCampaign(active, c.campaign_id) && (!tenantId || c.tenant_id === tenantId)).length})</TabsTrigger>
              <TabsTrigger value="templates">Plantillas ({tenantTemplates.length})</TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="relative mb-2.5">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar curso o campaña…"
              className="h-9 w-full rounded-xl border border-border bg-background pl-8 pr-3 text-xs outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <div className="mb-3 flex gap-1">
            {(
              [
                { id: "all", label: "Todos" },
                { id: "draft", label: "Borradores" },
                { id: "published", label: "Publicados" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                onClick={() => setStatusFilter(f.id)}
                className={`flex-1 rounded-lg py-1 text-[11px] font-semibold transition-colors ${
                  statusFilter === f.id
                    ? "bg-primary text-primary-foreground"
                    : "bg-band/70 text-muted-foreground hover:text-foreground"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="max-h-[65vh] space-y-1.5 overflow-auto pr-0.5">
            {list.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">
                {rawList.length ? "Sin coincidencias con el filtro." : "Aún no hay elementos."}
              </p>
            ) : (
              list.map((c) => {
                const isSel = selected === c.id;
                return (
                  <div
                    key={c.id}
                    className={`rounded-xl border transition-all ${
                      isSel
                        ? "border-primary bg-mint/60 shadow-xs"
                        : "border-transparent bg-band/40 hover:border-border hover:bg-band/80"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (selected !== c.id && leaveOk()) setSelected(c.id);
                      }}
                      className="w-full p-3 text-left"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="line-clamp-2 text-[13px] font-semibold leading-snug text-foreground">
                          {c.title}
                        </span>
                        <span
                          className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${
                            c.status === "published" ? "bg-success" : "bg-warning"
                          }`}
                          title={c.status === "published" ? "Publicado" : "Borrador"}
                        />
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span className={`rounded-full px-2 py-0.5 font-semibold ${KIND_BADGE[c.kind] ?? "bg-muted"}`}>
                          {KIND_LABEL[c.kind] ?? c.kind}
                        </span>
                        <span className="text-muted-foreground">
                          {c.lessonsCount} lecc. · {c.questionsCount} preg.
                        </span>
                      </div>
                      <p className="mt-1 truncate text-[11px] text-muted-foreground">{c.campaignLabel}</p>
                    </button>
                    {view === "templates" && me?.permissions.has("create") && (
                      <div className="px-3 pb-3">
                        <Button size="sm" variant="outline" className="w-full text-xs" onClick={() => cloneCourse(c.id, false)}>
                          <Copy className="h-3.5 w-3.5" /> Usar plantilla
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Editor Canvas */}
        {visibleSelected && selected ? (
          <div className="min-w-0 space-y-3">
            {view === "courses" && me?.permissions.has("create") && (
              <div className="flex justify-end">
                <Button size="sm" variant="ghost" onClick={() => cloneCourse(selected, true)}>
                  <Copy className="h-3.5 w-3.5" /> Guardar estructura como plantilla
                </Button>
              </div>
            )}
            <Editor key={selected} courseId={selected} onDeleted={() => setSelected(null)} />
          </div>
        ) : (
          <EmptyState
            icon={BookOpen}
            title="Selecciona un curso para editar o crea uno nuevo"
            description="Puedes comenzar en blanco, clonar una plantilla o dejar que la IA cree el curso, las preguntas y las tarjetas de repaso a partir de tus archivos."
            action={
              <>
                {me?.permissions.has("generate") && (
                  <Button variant="outline" onClick={() => setAiOpen(true)}>
                    <Sparkles className="h-4 w-4 text-primary" /> Generar con IA
                  </Button>
                )}
                {me?.permissions.has("create") && (
                  <Button
                    disabled={!tenantId}
                    onClick={() =>
                      createBlank().catch((e) => toast.error(e instanceof Error ? e.message : "No se pudo crear"))
                    }
                  >
                    <Plus className="h-4 w-4" /> Crear curso en blanco
                  </Button>
                )}
              </>
            }
          />
        )}
      </div>

      {aiOpen && (
        <CourseAiWizard
          onClose={() => setAiOpen(false)}
          onDraft={async (d, kind, context, ids, text, extra) => {
            await createBlank(d, kind, context, ids, text, extra);
            setAiOpen(false);
          }}
        />
      )}
    </div>
  );
}

/** Shared flag so switching course/tab can ask before discarding unsaved edits. */
const editorDirty = { current: false };
const leaveOk = () => !editorDirty.current || confirm("Tienes cambios sin guardar en este curso. ¿Descartarlos?");

async function saveStructure(courseId: string, modules: M[], questions: Q[]) {
  const { error } = await supabase.rpc("save_course_structure", {
    _course: courseId,
    _modules: modules as unknown as import("@/integrations/supabase/types").Json,
    _questions: questions as unknown as import("@/integrations/supabase/types").Json,
  });
  if (error) throw error;
}

function Editor({ courseId, onDeleted }: { courseId: string; onDeleted: () => void }) {
  const { data: me } = useQuery(meQuery);
  const { data: templates = [] } = useQuery(certificateTemplatesQuery);
  const { data: camp } = useQuery(campaignsQuery);
  const { data: docs = [] } = useQuery(documentsQuery);
  const qc = useQueryClient();
  const [meta, setMeta] = useState<Tables<"courses"> | null>(null);
  const [modules, setModules] = useState<M[]>([]);
  const [questions, setQuestions] = useState<Q[]>([]);
  const [saving, setSaving] = useState(false);
  const [stage, setStage] = useState("info");
  const [moreCount, setMoreCount] = useState(5);
  const [moreDiff, setMoreDiff] = useState<"básica" | "media" | "avanzada">("media");
  const [generating, setGenerating] = useState(false);
  const [deckBusy, setDeckBusy] = useState(false);
  const [interactiveEnabled, setInteractiveEnabled] = useState(true);
  const [variantCount, setVariantCount] = useState<3 | 4>(4);
  const [cardsPerVariant, setCardsPerVariant] = useState(4);
  const [uploadingLessonKey, setUploadingLessonKey] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmNoInteractive, setConfirmNoInteractive] = useState(false);

  const gen = useServerFn(generateDraft);
  const genDeck = useServerFn(generateStudyDeck);
  const { tenant, tenantId, identity } = useInstitution();
  const [installingPreset, setInstallingPreset] = useState<string | null>(null);
  const stages = ["info", "settings", "questions", "review"];

  const deckInfo = useQuery({
    queryKey: ["course-study-deck", courseId],
    queryFn: async () => {
      const sb = supabase as any;
      const r = await sb.from("course_study_decks").select("*").eq("course_id", courseId).maybeSingle();
      if (r.error || !r.data) return null;
      const d = r.data as Record<string, any>;
      let variantsCount = Number(d["variants_count"]) || 0;
      if (!variantsCount && d["id"]) {
        const cr = await sb.from("course_study_cards").select("illustration").eq("deck_id", d["id"]);
        const vs = new Set((cr.data ?? []).map((x: any) => Number(x?.illustration?._v) || 1));
        variantsCount = Math.max(1, vs.size);
      }
      return {
        id: String(d["id"]),
        variants_count: variantsCount || 3,
        cards_count: Number(d["cards_count"]) || 0,
        enabled: d["enabled"] !== false,
        updated_at: String(d["updated_at"] ?? d["generated_at"] ?? ""),
      };
    },
  });

  useEffect(() => {
    if (deckInfo.data) {
      setInteractiveEnabled(deckInfo.data.enabled !== false);
      if (deckInfo.data.variants_count === 4) setVariantCount(4);
      else if (deckInfo.data.variants_count === 3) setVariantCount(3);
    }
  }, [deckInfo.data]);

  const loaded = useQuery({
    queryKey: ["editor", courseId],
    queryFn: async () => {
      const [c, mods, qs] = await Promise.all([
        supabase.from("courses").select("*").eq("id", courseId).single(),
        supabase.from("course_modules").select("*, lessons(*)").eq("course_id", courseId).order("position"),
        supabase.from("quiz_questions").select("*").eq("course_id", courseId).order("position"),
      ]);
      for (const r of [c, mods, qs]) if (r.error) throw r.error;
      const keys = qs.data?.length
        ? await supabase.from("quiz_answer_keys").select("*").in("question_id", qs.data.map((q) => q.id))
        : { data: [], error: null };
      if (keys.error) throw keys.error;
      return { c: c.data, mods: mods.data ?? [], qs: qs.data ?? [], keys: keys.data ?? [] };
    },
  });

  const [baseline, setBaseline] = useState("");
  const snapshot = meta ? JSON.stringify([{ ...meta, updated_at: null, status: null }, modules, questions]) : "";
  const dirty = !!baseline && snapshot !== baseline;
  useEffect(() => {
    if (meta && !baseline) setBaseline(snapshot);
  }, [meta, baseline, snapshot]);
  useEffect(() => {
    editorDirty.current = dirty;
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      editorDirty.current = false;
    };
  }, [dirty]);
  useEffect(() => {
    if (!loaded.data) return;
    setBaseline("");
    const { c, mods, qs, keys } = loaded.data;
    setMeta(c);
    setModules(mods.map((m) => ({ id: m.id, title: m.title, lessons: [...m.lessons].sort((a, b) => a.position - b.position) })));
    setQuestions(
      qs.map((q) => {
        const k = keys.find((x) => x.question_id === q.id);
        return {
          id: q.id,
          prompt: q.prompt,
          qtype: q.qtype as Q["qtype"],
          options: q.options as string[],
          correct: k?.correct ?? [],
          explanation: k?.explanation ?? "",
        };
      }),
    );
  }, [loaded.data]);

  if (!meta) return <div className="h-64 animate-pulse rounded-2xl bg-muted" />;
  const set = (k: keyof Tables<"courses">, v: unknown) =>
    setMeta((previous) => (previous ? ({ ...previous, [k]: v } as Tables<"courses">) : previous));
  const published = meta.status === "published";
  const scopedDocs = docs.filter(
    (d) => d.tenant_id === tenantId && matchesCampaign(meta.campaign_id ?? "", d.campaign_id),
  );
  const tenantTemplates = templates.filter((t) => !t.tenant_id || t.tenant_id === meta.tenant_id);
  const existingTplNames = new Set(tenantTemplates.map((t) => t.name.toLowerCase()));
  const extraPresets = PRESET_TEMPLATES.filter((p) => !existingTplNames.has(p.name.toLowerCase()));

  async function selectPresetTemplate(presetKey: string) {
    const preset = PRESET_TEMPLATES.find((p) => p.key === presetKey);
    if (!preset || !me || !meta?.tenant_id) return;
    // Check if already exists in DB
    const existing = tenantTemplates.find((t) => t.name.toLowerCase() === preset.name.toLowerCase());
    if (existing) {
      set("certificate_template_id", existing.id);
      return;
    }
    setInstallingPreset(presetKey);
    try {
      const res = await supabase
        .from("certificate_templates")
        .insert({
          name: preset.name,
          design: {
            ...preset.design,
            identity,
            institutionName: tenant?.system_name ?? "",
          } as unknown as import("@/integrations/supabase/types").Json,
          tenant_id: meta.tenant_id,
          created_by: me.id,
        })
        .select("id")
        .single();
      if (res.error) throw res.error;
      await qc.invalidateQueries({ queryKey: ["certificate-templates"] });
      set("certificate_template_id", res.data.id);
      toast.success(`Plantilla «${preset.name}» activada y seleccionada para este curso`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo activar la plantilla");
    } finally {
      setInstallingPreset(null);
    }
  }

  async function uploadLessonFile(mi: number, li: number, file: File | undefined) {
    if (!file || !me || !tenantId) return;
    const key = `${mi}-${li}`;
    setUploadingLessonKey(key);
    try {
      if (file.size > maxBytesFor(file.name)) {
        throw new Error(isAudioOrVideo(file.name) ? "El archivo supera 100 MB" : "El archivo supera 25 MB");
      }
      const mime = inferMime(file);
      const extracted = await extractText(file);
      const path = `${meta?.campaign_id || "global"}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, "_")}`;
      const up = await supabase.storage.from("documents").upload(path, file, mime ? { contentType: mime } : {});
      if (up.error) throw up.error;
      const row = await supabase
        .from("documents")
        .insert({
          title: file.name.replace(/\.[^.]+$/, "").slice(0, 200),
          topic: meta?.title?.slice(0, 80) || "Curso",
          campaign_id: meta?.campaign_id || null,
          tenant_id: tenantId,
          file_path: path,
          mime,
          size_bytes: file.size,
          extracted_text: extracted,
          created_by: me.id,
        })
        .select("id")
        .single();
      if (row.error) {
        await supabase.storage.from("documents").remove([path]);
        throw row.error;
      }
      setModules((prev) =>
        prev.map((m, i) =>
          i === mi
            ? {
                ...m,
                lessons: m.lessons.map((l, j) =>
                  j === li ? { ...l, document_id: row.data.id, title: l.title || file.name.replace(/\.[^.]+$/, "") } : l,
                ),
              }
            : m,
        ),
      );
      await qc.invalidateQueries({ queryKey: ["documents"] });
      toast.success(`${file.name} subido y vinculado a la lección`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo subir el archivo");
    } finally {
      setUploadingLessonKey(null);
    }
  }

  async function moreQuestions() {
    if (!meta) return;
    setGenerating(true);
    try {
      const stored = (meta.ai_context ?? {}) as { context?: string; sourceIds?: string[]; manualText?: string };
      const lessonDocIds = modules.flatMap((m) => m.lessons.map((l) => l.document_id).filter(Boolean) as string[]);
      const allSourceIds = [...new Set([...(stored.sourceIds ?? []), ...lessonDocIds])].filter((id) =>
        docs.some((d) => d.id === id && d.extracted_text.trim()),
      );
      const text = [
        meta.title,
        meta.description,
        ...modules.flatMap((m) => m.lessons.map((l) => l.content)),
        stored.manualText ?? "",
      ].join("\n\n");
      const draft = await gen({
        data: {
          documentIds: allSourceIds.slice(0, 20),
          type: "questions",
          count: moreCount,
          difficulty: moreDiff,
          context: stored.context ?? "",
          manualText: text,
          campaignId: meta.campaign_id,
          tenantId: meta.tenant_id,
          existingQuestions: questions.map((q) => q.prompt),
        },
      });
      setQuestions((prev) => [...prev, ...draft.questions]);
      toast.success(`${draft.questions.length} preguntas agregadas al borrador`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo generar");
    } finally {
      setGenerating(false);
    }
  }

  async function buildStudyDeck(): Promise<boolean> {
    if (dirty) {
      const ok = await save();
      if (!ok) return false;
    }
    setDeckBusy(true);
    try {
      const res = await genDeck({
        data: { courseId, variantCount, cardsPerVariant, force: true },
      });
      toast.success(
        `Contenido interactivo listo: ${res.deck.variants_count} variantes (${res.deck.cards.length} tarjetas) compartidas para todos`,
      );
      setInteractiveEnabled(true);
      await qc.invalidateQueries({ queryKey: ["course-study-deck", courseId] });
      qc.invalidateQueries({ queryKey: ["study-decks"] });
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo generar el contenido interactivo");
      return false;
    } finally {
      setDeckBusy(false);
    }
  }

  async function toggleInteractiveFlag(next: boolean) {
    setInteractiveEnabled(next);
    if (deckInfo.data?.id) {
      const sb = supabase as any;
      const r = await sb.rpc("set_course_study_deck_enabled", { _course: courseId, _enabled: next });
      if (!r.error) {
        qc.invalidateQueries({ queryKey: ["course-study-deck", courseId] });
        qc.invalidateQueries({ queryKey: ["study-decks"] });
        toast.success(next ? "Repaso interactivo reactivado" : "Repaso interactivo desactivado");
      }
    }
  }

  async function save() {
    if (!meta) return false;
    setSaving(true);
    try {
      validateQuestions(questions);
      const { data: stamp, error } = await supabase.rpc("save_course_full", {
        _course: courseId,
        _expected: meta.updated_at,
        _meta: {
          title: String(meta.title ?? ""),
          description: String(meta.description ?? ""),
          kind: String(meta.kind),
          campaign_id: (meta.campaign_id as string) || "",
          is_institutional: !!meta.is_institutional,
          pass_score: Number(meta.pass_score),
          max_attempts: Number(meta.max_attempts),
          xp: Number(meta.xp) || 0,
          certificate_template_id: meta.certificate_template_id || "",
          certificate_hours: Number(meta.certificate_hours) || 0,
          quiz_minutes: Number(meta.quiz_minutes) || 0,
          reveal_policy: meta.reveal_policy ?? "pass_or_exhaust",
        },
        _modules: modules as unknown as import("@/integrations/supabase/types").Json,
        _questions: questions as unknown as import("@/integrations/supabase/types").Json,
      });
      if (error) throw error;
      if (stamp) setMeta((p) => (p ? { ...p, updated_at: stamp as string } : p));
      await qc.invalidateQueries({ queryKey: ["editor", courseId] });
      await qc.invalidateQueries({ queryKey: ["courses"] });
      toast.success("Cambios guardados");
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function doTogglePublish(opts?: { ensureInteractive?: boolean }) {
    if (!published) {
      if (!(await save())) return;
      if (opts?.ensureInteractive && !deckInfo.data?.id && me?.permissions.has("generate")) {
        toast.info(`Generando ${variantCount} variantes interactivas antes de publicar…`);
        const ok = await buildStudyDeck();
        if (!ok) return;
      }
    }
    const status = published ? "draft" : "published";
    const { error } = await supabase.from("courses").update({ status }).eq("id", courseId);
    if (error) {
      toast.error(error.message);
      return;
    }
    set("status", status);
    qc.invalidateQueries({ queryKey: ["courses"] });
    toast.success(status === "published" ? "Curso publicado" : "Curso devuelto a borrador");
  }

  function requestTogglePublish() {
    if (!published) {
      if (!modules.some((m) => m.lessons.length) && questions.length < 1) {
        toast.error("Agrega al menos una lección o una pregunta antes de publicar");
        return;
      }
      if (questions.some((q) => !q.correct.length)) {
        toast.error("Cada pregunta necesita una respuesta correcta");
        return;
      }
      // If trainer disabled interactive review (or hasn't generated it while unchecked), show floating confirmation dialog
      if (!interactiveEnabled || (!deckInfo.data?.id && !me?.permissions.has("generate"))) {
        setConfirmNoInteractive(true);
        return;
      }
      setConfirmPublish(true);
      return;
    }
    void doTogglePublish();
  }

  async function doRemove() {
    const { error } = await supabase.from("courses").delete().eq("id", courseId);
    if (error) {
      toast.error(error.message);
      return;
    }
    qc.invalidateQueries({ queryKey: ["courses"] });
    toast.success("Curso eliminado");
    onDeleted();
  }

  const moveQuestion = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= questions.length) return;
    setQuestions((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      if (!item) return prev;
      next.splice(target, 0, item);
      return next;
    });
  };

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="min-w-0 space-y-5">
      {/* Top Status & Action Bar */}
      <div className="rounded-2xl border border-border bg-card p-4 shadow-soft">
        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold ${
              published ? "bg-success-soft text-success" : "bg-warning-soft text-warning-foreground"
            }`}
          >
            <CheckCircle2 className="h-3 w-3" />
            {published ? "PUBLICADO" : "BORRADOR"}
          </span>
          <h2 className="min-w-0 flex-1 truncate text-base font-semibold">{meta.title || "Sin título"}</h2>
          <span
            role="status"
            className={`text-xs ${dirty ? "font-semibold text-warning-foreground" : "text-muted-foreground"}`}
          >
            {dirty ? "● Cambios sin guardar" : "Todo guardado"}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={save} disabled={saving}>
              <Save className="h-3.5 w-3.5" /> {saving ? "Guardando…" : "Guardar"}
            </Button>
            {me?.permissions.has("publish") && (
              <Button size="sm" onClick={requestTogglePublish}>
                {published ? "Retirar a borrador" : "Publicar"}
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setConfirmDelete(true)}
              aria-label="Eliminar curso"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <Tabs value={stage} onValueChange={setStage} className="mt-4">
          <TabsList className="grid h-auto w-full grid-cols-2 gap-1 bg-band p-1 sm:grid-cols-4">
            <TabsTrigger value="info" className="text-xs">
              1 · Contenido y archivos
            </TabsTrigger>
            <TabsTrigger value="settings" className="text-xs">
              2 · Reglas y diploma
            </TabsTrigger>
            <TabsTrigger value="questions" className="text-xs">
              3 · Examen ({questions.length})
            </TabsTrigger>
            <TabsTrigger value="review" className="text-xs">
              4 · Repaso y asignación
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* Stage 1: Info + Modules + Direct File Upload */}
      {stage === "info" && (
        <div className="space-y-5">
          <section className="rounded-2xl border border-border bg-card p-5 shadow-soft">
            <h3 className="mb-3 text-sm font-semibold">Datos principales</h3>
            <div className="grid gap-3 md:grid-cols-2">
              <label className="block text-xs font-semibold">
                Título del curso
                <input
                  className={`${input} mt-1`}
                  value={String(meta.title)}
                  onChange={(e) => set("title", e.target.value)}
                  placeholder="Título claro para los participantes"
                />
              </label>
              <label className="block text-xs font-semibold">
                Tipo de contenido
                <select
                  className={`${input} mt-1`}
                  value={String(meta.kind)}
                  onChange={(e) => set("kind", e.target.value)}
                >
                  {Object.entries(KIND_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold md:col-span-2">
                Descripción y objetivos
                <textarea
                  className="mt-1 min-h-20 w-full rounded-xl border border-border bg-background p-3 text-sm"
                  value={String(meta.description ?? "")}
                  onChange={(e) => set("description", e.target.value)}
                  placeholder="Resume qué aprenderá el colaborador en este curso…"
                />
              </label>
              <label className="block text-xs font-semibold">
                Campaña
                <select
                  className={`${input} mt-1`}
                  value={String(meta.campaign_id ?? "")}
                  onChange={(e) => set("campaign_id", e.target.value)}
                >
                  <option value="">Sin campaña específica</option>
                  {camp?.campaigns
                    .filter((c) => c.tenant_id === meta.tenant_id)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </label>
              <label className="flex items-center gap-2 self-end pb-2 text-xs font-medium">
                <input
                  type="checkbox"
                  className="accent-primary"
                  checked={!!meta.is_institutional}
                  onChange={(e) => set("is_institutional", e.target.checked)}
                />
                Contenido institucional (visible para todas las campañas de la cuenta)
              </label>
            </div>
          </section>

          <section className="rounded-2xl border border-border bg-card p-5 shadow-soft">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Módulos, lecciones y archivos de repaso</h3>
                <p className="text-xs text-muted-foreground">
                  Adjunta PDFs, presentaciones PPTX, Word, videos o audios en cada lección para que el estudiante los repase antes del quiz.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setModules([...modules, { title: `Módulo ${modules.length + 1}`, lessons: [] }])}
              >
                <Plus className="h-3.5 w-3.5" /> Nuevo módulo
              </Button>
            </div>

            {modules.length === 0 && (
              <EmptyState
                compact
                icon={BookOpen}
                title="Aún no hay módulos"
                description="Agrega tu primer módulo para organizar lecciones, lecturas y archivos multimedia."
              />
            )}

            <div className="space-y-4">
              {modules.map((m, mi) => (
                <div key={mi} className="rounded-2xl border border-border bg-band/50 p-4">
                  <div className="flex items-center gap-2">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-primary text-xs font-bold text-primary-foreground">
                      {mi + 1}
                    </span>
                    <input
                      className={`${input} bg-card font-semibold`}
                      value={m.title}
                      onChange={(e) =>
                        setModules(modules.map((x, i) => (i === mi ? { ...x, title: e.target.value } : x)))
                      }
                      placeholder="Nombre del módulo"
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setModules(modules.filter((_, i) => i !== mi))}
                      className="text-destructive hover:bg-destructive/10"
                      aria-label="Eliminar módulo"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>

                  <div className="mt-3 space-y-3">
                    {m.lessons.map((l, li) => {
                      const upd = (patch: Partial<L>) =>
                        setModules(
                          modules.map((x, i) =>
                            i === mi
                              ? { ...x, lessons: x.lessons.map((y, j) => (j === li ? { ...y, ...patch } : y)) }
                              : x,
                          ),
                        );
                      const attachedDoc = scopedDocs.find((d) => d.id === l.document_id);
                      const lessonUploadBusy = uploadingLessonKey === `${mi}-${li}`;
                      return (
                        <div
                          key={li}
                          className="space-y-2.5 rounded-xl border border-border bg-card p-3.5 shadow-xs"
                        >
                          <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
                            <span>Lección {mi + 1}.{li + 1}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setModules(
                                  modules.map((x, i) =>
                                    i === mi ? { ...x, lessons: x.lessons.filter((_, j) => j !== li) } : x,
                                  ),
                                )
                              }
                              className="text-destructive hover:underline"
                            >
                              Quitar lección
                            </button>
                          </div>
                          <div className="grid gap-2.5 md:grid-cols-2">
                            <input
                              className={input}
                              value={l.title}
                              onChange={(e) => upd({ title: e.target.value })}
                              placeholder="Título de la lección"
                            />
                            <input
                              className={input}
                              value={l.video_url ?? ""}
                              onChange={(e) => upd({ video_url: e.target.value })}
                              placeholder="Enlace a video YouTube/Vimeo (opcional)"
                            />
                          </div>
                          <textarea
                            className="min-h-20 w-full rounded-xl border border-border bg-background p-3 text-sm"
                            value={l.content}
                            onChange={(e) => upd({ content: e.target.value })}
                            placeholder="Contenido explicativo de la lección…"
                          />
                          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-band/50 p-2.5">
                            <FileText className="h-4 w-4 shrink-0 text-primary" />
                            <select
                              className="h-9 min-w-[200px] flex-1 rounded-lg border border-border bg-card px-2.5 text-xs"
                              value={l.document_id ?? ""}
                              onChange={(e) => upd({ document_id: e.target.value || null })}
                            >
                              <option value="">Sin archivo adjunto…</option>
                              {scopedDocs.map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.title}
                                </option>
                              ))}
                            </select>
                            {attachedDoc && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => openDocument(attachedDoc)}
                              >
                                <Eye className="h-3.5 w-3.5" /> Previsualizar
                              </Button>
                            )}
                            {me?.permissions.has("upload") && (
                              <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-primary/30 bg-mint/70 px-3 text-xs font-semibold text-primary hover:bg-mint">
                                <Upload className="h-3.5 w-3.5" />
                                {lessonUploadBusy ? "Subiendo…" : "Subir archivo"}
                                <input
                                  type="file"
                                  accept={ACCEPT}
                                  disabled={lessonUploadBusy}
                                  className="hidden"
                                  onChange={(e) => {
                                    void uploadLessonFile(mi, li, e.target.files?.[0]);
                                    e.target.value = "";
                                  }}
                                />
                              </label>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setModules(
                        modules.map((x, i) =>
                          i === mi
                            ? {
                                ...x,
                                lessons: [
                                  ...x.lessons,
                                  { title: "", content: "", document_id: null, video_url: null },
                                ],
                              }
                            : x,
                        ),
                      )
                    }
                    className="mt-3"
                  >
                    <Plus className="h-3.5 w-3.5" /> Agregar lección
                  </Button>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Stage 2: Rules & Certificate */}
      {stage === "settings" && (
        <section className="space-y-5 rounded-2xl border border-border bg-card p-5 shadow-soft">
          <div>
            <h3 className="text-sm font-semibold">Reglas de evaluación y certificación</h3>
            <p className="text-xs text-muted-foreground">
              Configura criterios de aprobación, límite de tiempo y plantilla de certificado.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="text-xs font-semibold">
              Tiempo del examen (minutos, 0 = sin límite)
              <input
                aria-label="Tiempo del quiz"
                type="number"
                min={0}
                max={240}
                className={`${input} mt-1`}
                value={Number(meta.quiz_minutes)}
                onChange={(e) => set("quiz_minutes", Number(e.target.value))}
              />
            </label>
            <label className="text-xs font-semibold">
              Puntaje mínimo para aprobar (%)
              <input
                type="number"
                min={0}
                max={100}
                className={`${input} mt-1`}
                value={Number(meta.pass_score)}
                onChange={(e) => set("pass_score", e.target.value)}
              />
            </label>
            <label className="text-xs font-semibold">
              Intentos permitidos
              <input
                type="number"
                min={1}
                max={20}
                className={`${input} mt-1`}
                value={Number(meta.max_attempts)}
                onChange={(e) => set("max_attempts", e.target.value)}
              />
            </label>
            <label className="text-xs font-semibold">
              XP otorgados al aprobar
              <input
                type="number"
                min={0}
                max={500}
                className={`${input} mt-1`}
                value={Number(meta.xp)}
                onChange={(e) => set("xp", e.target.value)}
              />
            </label>
            <label className="text-xs font-semibold md:col-span-2">
              Política de respuestas del examen
              <select
                aria-label="Mostrar respuestas correctas"
                className={`${input} mt-1`}
                value={meta.reveal_policy ?? "pass_or_exhaust"}
                onChange={(e) => set("reveal_policy", e.target.value)}
              >
                <option value="pass_or_exhaust">Al aprobar o al agotar intentos</option>
                <option value="pass">Solo al aprobar</option>
                <option value="never">Nunca (solo si acertó o no)</option>
              </select>
            </label>
            <label className="text-xs font-semibold">
              Duración para el certificado (horas)
              <input
                aria-label="Duración para el certificado"
                type="number"
                min={0}
                max={10000}
                step={0.5}
                className={`${input} mt-1`}
                value={Number(meta.certificate_hours)}
                onChange={(e) => set("certificate_hours", Number(e.target.value))}
              />
            </label>
            <label className="text-xs font-semibold">
              Plantilla de certificado
              <select
                aria-label="Diseño de certificado"
                className={`${input} mt-1`}
                value={meta.certificate_template_id ?? ""}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val.startsWith("preset:")) {
                    void selectPresetTemplate(val.slice(7));
                  } else {
                    set("certificate_template_id", val || null);
                  }
                }}
              >
                <option value="">Predeterminada institucional</option>
                {tenantTemplates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
                {extraPresets.length > 0 && (
                  <optgroup label="Plantillas profesionales (se instalan al elegir)">
                    {extraPresets.map((p) => (
                      <option key={p.key} value={`preset:${p.key}`}>
                        ★ {p.name} ({p.design.signatureSlots} firma{p.design.signatureSlots === 1 ? "" : "s"})
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </label>
          </div>

          {/* Visual Diploma Gallery Picker */}
          <div className="space-y-2.5 border-t border-border pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold">Elige visualmente el diploma para este curso</span>
              <span className="text-[11px] text-muted-foreground">
                {tenantTemplates.length + extraPresets.length} estilo{tenantTemplates.length + extraPresets.length === 1 ? "" : "s"} disponible{tenantTemplates.length + extraPresets.length === 1 ? "" : "s"}
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {tenantTemplates.map((t) => {
                const isActive = meta.certificate_template_id === t.id || (!meta.certificate_template_id && t.is_default);
                const d = readDesign(t.design);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => set("certificate_template_id", t.id)}
                    className={`group overflow-hidden rounded-xl border p-2 text-left transition-all ${
                      isActive
                        ? "border-primary bg-mint/50 ring-2 ring-primary/30"
                        : "border-border bg-background hover:border-primary/40"
                    }`}
                  >
                    <div className="overflow-hidden rounded-lg border border-border bg-white">
                      <CertificateCanvas
                        design={{ ...d, identity, institutionName: tenant?.system_name ?? "" }}
                        details={{
                          name: "Nombre del participante",
                          course: meta.title || "Título del curso",
                          campaign: camp?.campaigns.find((c) => c.id === meta.campaign_id)?.name ?? "Institucional",
                          hours: Number(meta.certificate_hours) || 4,
                          score: Number(meta.pass_score) || 95,
                        }}
                        showSignatureGuides
                      />
                    </div>
                    <div className="mt-2 flex items-center justify-between px-1 text-xs">
                      <span className="truncate font-semibold">{t.name}</span>
                      {isActive && <span className="shrink-0 font-bold text-primary">Elegida ✓</span>}
                    </div>
                  </button>
                );
              })}

              {extraPresets.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  disabled={installingPreset === p.key}
                  onClick={() => void selectPresetTemplate(p.key)}
                  className="group overflow-hidden rounded-xl border border-dashed border-primary/35 bg-card p-2 text-left transition-all hover:border-primary hover:bg-mint/30 disabled:opacity-60"
                >
                  <div className="overflow-hidden rounded-lg border border-border bg-white">
                    <CertificateCanvas
                      design={{ ...p.design, identity, institutionName: tenant?.system_name ?? "" }}
                      details={{
                        name: "Nombre del participante",
                        course: meta.title || "Título del curso",
                        campaign: camp?.campaigns.find((c) => c.id === meta.campaign_id)?.name ?? "Institucional",
                        hours: Number(meta.certificate_hours) || 4,
                        score: Number(meta.pass_score) || 95,
                      }}
                      showSignatureGuides
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between px-1 text-xs">
                    <span className="truncate font-semibold">{p.name}</span>
                    <span className="shrink-0 rounded-full bg-mint px-2 py-0.5 text-[10px] font-semibold text-primary">
                      {installingPreset === p.key ? "Activando…" : "Usar"}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Stage 3: Questions */}
      {stage === "questions" && (
        <section className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-soft">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">Banco de preguntas formales ({questions.length})</h3>
              <p className="text-xs text-muted-foreground">
                Estas preguntas se usan únicamente en la evaluación oficial; el módulo de Repaso usa tarjetas independientes.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                setQuestions([
                  ...questions,
                  { prompt: "", qtype: "single", options: ["", "", ""], correct: [], explanation: "" },
                ])
              }
            >
              <Plus className="h-3.5 w-3.5" /> Nueva pregunta
            </Button>
          </div>

          {questions.length === 0 && (
            <EmptyState
              compact
              icon={ClipboardCheck}
              title="Sin preguntas todavía"
              description="Agrega preguntas manualmente o usa la IA abajo para crearlas a partir de las lecciones y archivos."
            />
          )}

          <div className="space-y-3">
            {questions.map((q, qi) => {
              const upd = (patch: Partial<Q>) =>
                setQuestions(questions.map((x, i) => (i === qi ? { ...x, ...patch } : x)));
              return (
                <div key={qi} className="rounded-xl border border-border bg-band/50 p-4">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="rounded-full bg-primary/10 px-2.5 py-0.5 font-mono-ui text-[11px] font-semibold text-primary">
                      Pregunta #{qi + 1}
                    </span>
                    <div className="flex items-center gap-1">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        disabled={qi === 0}
                        onClick={() => moveQuestion(qi, -1)}
                        aria-label="Subir pregunta"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7"
                        disabled={qi === questions.length - 1}
                        onClick={() => moveQuestion(qi, 1)}
                        aria-label="Bajar pregunta"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 text-destructive hover:bg-destructive/10"
                        onClick={() => setQuestions(questions.filter((_, i) => i !== qi))}
                        aria-label="Eliminar pregunta"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <input
                      className={`${input} flex-1 bg-card`}
                      value={q.prompt}
                      onChange={(e) => upd({ prompt: e.target.value })}
                      placeholder="Escribe el enunciado de la pregunta…"
                    />
                    <select
                      className="h-10 rounded-xl border border-border bg-card px-3 text-xs font-medium"
                      value={q.qtype}
                      onChange={(e) => {
                        const t = e.target.value as Q["qtype"];
                        upd(
                          t === "truefalse"
                            ? { qtype: t, options: ["Verdadero", "Falso"], correct: [] }
                            : { qtype: t, correct: [] },
                        );
                      }}
                    >
                      <option value="single">Opción única</option>
                      <option value="multiple">Opción múltiple</option>
                      <option value="truefalse">Verdadero/Falso</option>
                    </select>
                  </div>
                  <div className="mt-2.5 space-y-2">
                    {q.options.map((o, oi) => (
                      <div key={oi} className="flex items-center gap-2">
                        <input
                          type={q.qtype === "multiple" ? "checkbox" : "radio"}
                          className="h-4 w-4 accent-primary"
                          checked={q.correct.includes(oi)}
                          onChange={() =>
                            upd({
                              correct:
                                q.qtype === "multiple"
                                  ? q.correct.includes(oi)
                                    ? q.correct.filter((c) => c !== oi)
                                    : [...q.correct, oi]
                                  : [oi],
                            })
                          }
                        />
                        <input
                          className={`${input} bg-card`}
                          value={o}
                          disabled={q.qtype === "truefalse"}
                          onChange={(e) =>
                            upd({ options: q.options.map((x, i) => (i === oi ? e.target.value : x)) })
                          }
                          placeholder={`Opción ${oi + 1}`}
                        />
                        {q.qtype !== "truefalse" && q.options.length > 2 && (
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() =>
                              upd({
                                options: q.options.filter((_, i) => i !== oi),
                                correct: q.correct
                                  .filter((c) => c !== oi)
                                  .map((c) => (c > oi ? c - 1 : c)),
                              })
                            }
                            className="h-8 w-8 text-destructive"
                          >
                            ×
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                  {q.qtype !== "truefalse" && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => upd({ options: [...q.options, ""] })}
                      className="mt-2 text-xs text-primary"
                    >
                      + Agregar opción
                    </Button>
                  )}
                  <input
                    className={`${input} mt-2 bg-card`}
                    value={q.explanation}
                    onChange={(e) => upd({ explanation: e.target.value })}
                    placeholder="Explicación de la respuesta correcta…"
                  />
                </div>
              );
            })}
          </div>

          {me?.permissions.has("generate") && (
            <div className="flex flex-wrap items-end gap-3 rounded-xl border border-primary/20 bg-mint/45 p-4">
              <label className="text-xs font-semibold">
                Cantidad
                <input
                  aria-label="Preguntas adicionales"
                  className={`${input} mt-1 w-24 bg-card`}
                  type="number"
                  min={1}
                  max={40}
                  value={moreCount}
                  onChange={(e) => setMoreCount(Math.max(1, Math.min(40, Number(e.target.value) || 5)))}
                />
              </label>
              <label className="text-xs font-semibold">
                Dificultad
                <select
                  className="mt-1 h-10 rounded-xl border border-border bg-card px-3 text-xs font-medium"
                  value={moreDiff}
                  onChange={(e) => setMoreDiff(e.target.value as typeof moreDiff)}
                >
                  <option value="básica">Básica</option>
                  <option value="media">Media</option>
                  <option value="avanzada">Avanzada</option>
                </select>
              </label>
              <Button disabled={generating} onClick={moreQuestions}>
                <Sparkles className={`h-4 w-4 ${generating ? "animate-pulse" : ""}`} />
                {generating ? "Generando preguntas…" : "Generar más preguntas con IA"}
              </Button>
            </div>
          )}
        </section>
      )}

      {/* Stage 4: Review, AI Study Deck & Assignments */}
      {stage === "review" && (
        <div className="space-y-5">
          <section className="rounded-2xl border border-border bg-card p-5 shadow-soft">
            <h2 className="text-lg font-semibold">{meta.title}</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-band/60 p-3 text-xs">
                <span className="text-muted-foreground">Contenido</span>
                <p className="mt-0.5 font-semibold text-foreground">
                  {modules.length} módulo{modules.length === 1 ? "" : "s"} ·{" "}
                  {modules.reduce((s, m) => s + m.lessons.length, 0)} lecciones
                </p>
              </div>
              <div className="rounded-xl bg-band/60 p-3 text-xs">
                <span className="text-muted-foreground">Evaluación</span>
                <p className="mt-0.5 font-semibold text-foreground">
                  {questions.length} preguntas · Aprueba con {meta.pass_score}%
                </p>
              </div>
              <div className="rounded-xl bg-band/60 p-3 text-xs">
                <span className="text-muted-foreground">Reglas</span>
                <p className="mt-0.5 font-semibold text-foreground">
                  {meta.max_attempts} intento{meta.max_attempts === 1 ? "" : "s"} ·{" "}
                  {meta.quiz_minutes ? `${meta.quiz_minutes} min` : "Sin límite"}
                </p>
              </div>
            </div>

            {/* Trainer-Controlled Multi-Variant Interactive Review Activation */}
            <div className="mt-4 space-y-4 rounded-2xl border border-primary/25 bg-gradient-to-r from-mint/70 via-card to-sky/40 p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <label className="flex max-w-xl cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-1 h-4 w-4 accent-primary"
                    checked={interactiveEnabled}
                    onChange={(e) => void toggleInteractiveFlag(e.target.checked)}
                  />
                  <span>
                    <span className="flex items-center gap-1.5 text-sm font-bold text-deep">
                      <Layers className="h-4 w-4 text-primary" /> Activar contenido interactivo de repaso para todos
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      Se genera una sola vez por curso con 3 o 4 variantes visuales distintas (estilo Duolingo). Los agentes ven rutas distintas y al terminar una y volver a entrar rotan a otra variante sin ver las preguntas reales del examen.
                    </span>
                  </span>
                </label>
                {deckInfo.data ? (
                  <span
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                      interactiveEnabled
                        ? "bg-success-soft text-success"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {interactiveEnabled
                      ? `Activo · ${deckInfo.data.variants_count} variantes (${deckInfo.data.cards_count} tarjetas)`
                      : "Desactivado"}
                  </span>
                ) : (
                  <span className="rounded-full bg-warning-soft px-3 py-1 text-[11px] font-semibold text-warning-foreground">
                    Pendiente de generar
                  </span>
                )}
              </div>

              {interactiveEnabled && me?.permissions.has("generate") && (
                <div className="flex flex-wrap items-center gap-3 border-t border-border/60 pt-3">
                  <label className="flex items-center gap-2 text-xs font-semibold">
                    <span>Variantes:</span>
                    <select
                      className="h-9 rounded-lg border border-border bg-card px-2.5 text-xs"
                      value={variantCount}
                      onChange={(e) => setVariantCount((Number(e.target.value) === 4 ? 4 : 3) as 3 | 4)}
                    >
                      <option value={3}>3 variantes distintas</option>
                      <option value={4}>4 variantes distintas</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-2 text-xs font-semibold">
                    <span>Tarjetas por variante:</span>
                    <select
                      className="h-9 rounded-lg border border-border bg-card px-2.5 text-xs"
                      value={cardsPerVariant}
                      onChange={(e) => setCardsPerVariant(Number(e.target.value) || 4)}
                    >
                      <option value={3}>3 tarjetas</option>
                      <option value={4}>4 tarjetas</option>
                      <option value={5}>5 tarjetas</option>
                    </select>
                  </label>
                  <Button size="sm" disabled={deckBusy} onClick={() => void buildStudyDeck()} className="ml-auto">
                    <Sparkles className={`h-4 w-4 ${deckBusy ? "animate-pulse" : ""}`} />
                    {deckBusy
                      ? `Generando ${variantCount} variantes…`
                      : deckInfo.data
                        ? `Regenerar ${variantCount} variantes`
                        : `Generar ${variantCount} variantes ahora`}
                  </Button>
                </div>
              )}
            </div>
          </section>

          {me?.permissions.has("assign") && <Assignments courseId={courseId} />}
        </div>
      )}

      {/* Stage Navigation Footer */}
      <div className="flex justify-between border-t border-border pt-4">
        <Button
          variant="outline"
          disabled={stage === "info"}
          onClick={() => setStage(stages[stages.indexOf(stage) - 1] ?? "info")}
        >
          <ArrowLeft className="h-4 w-4" /> Paso anterior
        </Button>
        <Button
          disabled={stage === "review"}
          onClick={() => setStage(stages[stages.indexOf(stage) + 1] ?? "review")}
        >
          Siguiente paso <ArrowRight className="h-4 w-4" />
        </Button>
      </div>

      <ConfirmDialog
        open={confirmPublish}
        onOpenChange={setConfirmPublish}
        title="¿Publicar este curso?"
        description={
          interactiveEnabled && !deckInfo.data?.id && me?.permissions.has("generate")
            ? `Se guardarán los cambios, se generarán automáticamente las ${variantCount} variantes interactivas de repaso para todos los participantes y el curso quedará publicado.`
            : "Se guardarán los cambios actuales y el curso quedará visible para las personas o campañas con acceso."
        }
        confirmLabel={
          interactiveEnabled && !deckInfo.data?.id && me?.permissions.has("generate")
            ? `Generar ${variantCount} variantes y publicar`
            : "Guardar y publicar"
        }
        busy={deckBusy || saving}
        onConfirm={async () => {
          setConfirmPublish(false);
          await doTogglePublish({ ensureInteractive: interactiveEnabled });
        }}
      />

      {/* Floating Warning Modal when Trainer left Interactive Review disabled */}
      <AlertDialog open={confirmNoInteractive} onOpenChange={setConfirmNoInteractive}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Publicar sin contenido interactivo de repaso?</AlertDialogTitle>
            <AlertDialogDescription>
              Dejaste desactivado el contenido interactivo de repaso. Si continúas así, los participantes no tendrán tarjetas visuales ni práctica estilo Duolingo para prepararse antes de este curso, quiz o certificación. ¿Estás de acuerdo en continuar sin generarlo?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-wrap gap-2">
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            {me?.permissions.has("generate") && (
              <Button
                variant="outline"
                disabled={deckBusy || saving}
                onClick={async () => {
                  setConfirmNoInteractive(false);
                  setInteractiveEnabled(true);
                  await doTogglePublish({ ensureInteractive: true });
                }}
              >
                <Sparkles className="h-4 w-4 text-primary" /> Activar, generar ({variantCount} variantes) y publicar
              </Button>
            )}
            <AlertDialogAction
              onClick={async (e) => {
                e.preventDefault();
                setConfirmNoInteractive(false);
                await doTogglePublish({ ensureInteractive: false });
              }}
            >
              Sí, continuar sin repaso
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="¿Eliminar este curso permanentemente?"
        description={`Se eliminará «${meta.title}» junto con todos sus módulos, lecciones y preguntas.`}
        confirmLabel="Eliminar curso"
        destructive
        onConfirm={async () => {
          setConfirmDelete(false);
          await doRemove();
        }}
      />
    </motion.div>
  );
}

function Assignments({ courseId }: { courseId: string }) {
  const { data: camp } = useQuery(campaignsQuery);
  const { data: people } = useQuery(peopleQuery);
  const { data: courses } = useQuery(coursesQuery);
  const course = courses?.find((c) => c.id === courseId);
  const qc = useQueryClient();
  const key = ["assignments", courseId];
  const { data: rows = [], error: readError } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const r = await supabase.from("course_assignments").select("*").eq("course_id", courseId);
      if (r.error) throw new Error(r.error.message);
      return r.data ?? [];
    },
  });
  const [campaignId, setCampaignId] = useState("");
  const [selectedRoles, setSelectedRoles] = useState<string[]>([]);
  const [userId, setUserId] = useState("");
  const [due, setDue] = useState("");
  const [busy, setBusy] = useState(false);
  const [toRemoveId, setToRemoveId] = useState<string | null>(null);

  const assignableRoles = ROLES.filter((r) => r !== "owner" && r !== "super_admin");
  const campaignOptions = (camp?.campaigns ?? []).filter(
    (c) => (!course?.campaign_id || c.id === course.campaign_id) && (!course?.tenant_id || !c.tenant_id || c.tenant_id === course.tenant_id),
  );
  const peopleOptions = (people?.profiles ?? []).filter(
    (p) =>
      (!course?.tenant_id || p.tenant_id === course.tenant_id) &&
      (!course?.campaign_id || people!.members.some((m) => m.user_id === p.id && m.campaign_id === course.campaign_id)),
  );

  const toggleRole = (r: string) =>
    setSelectedRoles((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]));

  async function add() {
    if (busy) return;
    if (!campaignId && selectedRoles.length === 0 && !userId) {
      toast.error("Elige al menos un rol, una campaña o una persona");
      return;
    }
    const dueIso = due ? new Date(due).toISOString() : null;
    const targets: { campaign_id: string | null; role: string | null; user_id: string | null }[] =
      selectedRoles.length > 0
        ? selectedRoles.map((r) => ({
            campaign_id: campaignId || null,
            role: r,
            user_id: userId || null,
          }))
        : [{ campaign_id: campaignId || null, role: null, user_id: userId || null }];

    const fresh = targets.filter(
      (t) =>
        !rows.some(
          (r) =>
            (r.campaign_id ?? "") === (t.campaign_id ?? "") &&
            (r.role ?? "") === (t.role ?? "") &&
            (r.user_id ?? "") === (t.user_id ?? ""),
        ),
    );
    if (!fresh.length) {
      toast.error("Todas las asignaciones elegidas ya existen");
      return;
    }

    setBusy(true);
    try {
      const { error } = await supabase.from("course_assignments").insert(
        fresh.map((t) => ({
          course_id: courseId,
          campaign_id: t.campaign_id,
          role: t.role as never,
          user_id: t.user_id,
          due_at: dueIso,
        })),
      );
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success(
        fresh.length === 1 ? "Asignación guardada" : `${fresh.length} asignaciones por rol guardadas`,
      );
      setCampaignId("");
      setSelectedRoles([]);
      setUserId("");
      setDue("");
      await qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ["people"] });
      qc.invalidateQueries({ queryKey: ["my-learning"] });
    } finally {
      setBusy(false);
    }
  }

  async function confirmDel() {
    if (!toRemoveId) return;
    setBusy(true);
    try {
      const { error, count } = await supabase.from("course_assignments").delete({ count: "exact" }).eq("id", toRemoveId);
      if (error || !count) {
        toast.error(error?.message ?? "No tienes permiso para retirar esta asignación");
        return;
      }
      toast.success("Asignación retirada");
      setToRemoveId(null);
      await qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ["people"] });
    } finally {
      setBusy(false);
    }
  }

  const name = (id: string | null) => people?.profiles.find((p) => p.id === id)?.full_name;

  return (
    <section className="rounded-2xl border border-border bg-card p-5 shadow-soft">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <Award className="h-4 w-4 text-primary" /> Asignación a uno o varios roles, campañas o personas
        </h3>
        <div className="flex items-center gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => setSelectedRoles([...assignableRoles])}
            className="rounded-full bg-mint px-2.5 py-1 font-semibold text-primary hover:bg-primary hover:text-primary-foreground"
          >
            Todos los roles operativos
          </button>
          {selectedRoles.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedRoles([])}
              className="rounded-full border border-border px-2.5 py-1 text-muted-foreground hover:text-foreground"
            >
              Limpiar ({selectedRoles.length})
            </button>
          )}
        </div>
      </div>

      {/* Multi-role chip picker */}
      <div className="mb-4 rounded-xl border border-border bg-band/40 p-3">
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Selecciona 1 o más roles destino (Owner y Súper administrador quedan excluidos por defecto)
        </p>
        <div className="flex flex-wrap gap-1.5">
          {assignableRoles.map((r) => {
            const on = selectedRoles.includes(r);
            return (
              <button
                key={r}
                type="button"
                onClick={() => toggleRole(r)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                  on
                    ? "border-primary bg-primary text-primary-foreground shadow-xs"
                    : "border-border bg-card text-foreground hover:border-primary/40 hover:bg-mint/40"
                }`}
              >
                <span>{ROLE_LABEL[r] ?? r}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-2 md:grid-cols-4">
        <select className={input} value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
          <option value="">Campaña (opcional)…</option>
          {campaignOptions.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select className={input} value={userId} onChange={(e) => setUserId(e.target.value)}>
          <option value="">Persona específica (opcional)…</option>
          {peopleOptions.map((p) => (
            <option key={p.id} value={p.id}>
              {p.full_name}
            </option>
          ))}
        </select>
        <input type="date" className={input} value={due} onChange={(e) => setDue(e.target.value)} />
        <Button onClick={add} disabled={busy} className="h-10 rounded-xl">
          {selectedRoles.length > 1 ? `Asignar a ${selectedRoles.length} roles` : "Asignar"}
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Solo los roles asignados (y habilitados en Permisos por rol → Asignación de cursos) verán este curso como obligatorio.
      </p>
      {readError && <p className="mt-2 text-sm text-destructive">No se pudieron cargar las asignaciones: {readError.message}</p>}
      {!readError && !rows.length && <p className="mt-3 text-xs text-muted-foreground">Aún no hay asignaciones registradas.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {rows.map((r) => (
          <div key={r.id} className="inline-flex items-center gap-2 rounded-full border border-border bg-band/60 py-1.5 pl-3.5 pr-1.5 text-xs">
            <span className="font-medium">
              {[r.campaign_id && camp?.campaigns.find((c) => c.id === r.campaign_id)?.name, r.role && (ROLE_LABEL[r.role] ?? r.role), r.user_id && name(r.user_id)]
                .filter(Boolean)
                .join(" · ")}
              {r.due_at && (
                <small className="ml-1.5 text-muted-foreground">
                  vence {new Date(r.due_at).toLocaleDateString("es")}
                </small>
              )}
            </span>
            <Button
              size="icon"
              variant="ghost"
              onClick={() => setToRemoveId(r.id)}
              disabled={busy}
              aria-label="Retirar asignación"
              className="h-6 w-6 rounded-full text-destructive hover:bg-destructive/10"
            >
              ×
            </Button>
          </div>
        ))}
      </div>

      <ConfirmDialog
        open={!!toRemoveId}
        onOpenChange={(o) => !o && setToRemoveId(null)}
        title="¿Retirar esta asignación?"
        description="Las personas asignadas dejarán de ver este curso como obligatorio en su inicio."
        confirmLabel="Retirar"
        destructive
        busy={busy}
        onConfirm={confirmDel}
      />
    </section>
  );
}
