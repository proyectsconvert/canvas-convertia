import { requirePerm, warm } from "@/lib/guard";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Plus, Sparkles, Trash2, ArrowLeft, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { KIND_LABEL, ROLES, ROLE_LABEL, certificateTemplatesQuery, campaignsQuery, coursesQuery, courseTemplatesQuery, documentsQuery, meQuery, peopleQuery } from "@/lib/campus";
import { CertificateCanvas } from "@/components/campus/CertificateCanvas";
import { readDesign } from "@/lib/certificates";
import { generateDraft, type AiDraft } from "@/lib/ai.functions";
import { CourseAiWizard } from "@/components/campus/CourseAiWizard";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useActiveCampaign, matchesCampaign } from "@/lib/active-campaign";
import { useInstitution } from "@/lib/institution";
import { validateQuestions } from "@/lib/ai.schemas";
import { NoAccess, PageHead } from "@/components/campus/AppShell";

export const Route = createFileRoute("/_authenticated/creador")({
  beforeLoad: requirePerm("tab_creador"),
  loader: warm(() => [coursesQuery, courseTemplatesQuery]),
  head: () => ({
    meta: [
      { title: "Cursos y quizzes · Campus Vivo" },
      { name: "description", content: "Crea cursos, quizzes, tests y certificaciones." },
      { property: "og:title", content: "Cursos y quizzes · Campus Vivo" },
      { property: "og:description", content: "Editor de contenidos con generación asistida." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Creator,
});

type Q = { id?: string; prompt: string; qtype: "single" | "multiple" | "truefalse"; options: string[]; correct: number[]; explanation: string };
type L = { id?: string; title: string; content: string; document_id: string | null; video_url: string | null };
type M = { id?: string; title: string; lessons: L[] };

const input = "h-10 w-full rounded-lg border border-border bg-card px-3";

function Creator() {
  const { data: me } = useQuery(meQuery);
  const { data: courses = [] } = useQuery(coursesQuery);
  const { data: courseTemplates = [] } = useQuery(courseTemplatesQuery);
  const [view, setView] = useState<"courses" | "templates">("courses");
  const active = useActiveCampaign();
  const { tenantId } = useInstitution();
  const [selected, setSelected] = useState<string | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const qc = useQueryClient();
  if (me && !(me.permissions.has("create") || me.permissions.has("edit"))) return <NoAccess />;

  async function createBlank(draft?: AiDraft, kind = "course", context = "", sourceIds: string[] = [], manualText = "") {
    if (!me || !tenantId) throw new Error("Selecciona una cuenta antes de crear un curso");
    const { data, error } = await supabase
      .from("courses")
      .insert({ title: draft?.title || "Nuevo curso", description: draft?.description ?? "", summary: draft?.description?.slice(0, 140) ?? "", kind, created_by: me.id, status: "draft", campaign_id: active || null, tenant_id: tenantId, ai_context: { context, sourceIds, manualText } })
      .select("id")
      .single();
    if (error) {
      if (draft) throw new Error(`No se pudo crear el borrador: ${error.message}`);
      toast.error(error.message);
      return;
    }
    if (draft) try { await saveStructure(data.id, draft.modules.map((m) => ({ title: m.title, lessons: m.lessons.map((l) => ({ ...l, document_id: null, video_url: null })) })), draft.questions); } catch (e) {
      // Never leave an empty draft behind: remove it (it has no activity) and keep the wizard open.
      await supabase.from("courses").delete().eq("id", data.id);
      throw new Error(`No se pudo guardar el contenido generado; no se creó el curso. ${e instanceof Error ? e.message : ""}`);
    }
    qc.invalidateQueries({ queryKey: ["courses"] });
    setSelected(data.id);
    toast.success(draft ? "Borrador creado con IA. Revísalo antes de publicar." : "Borrador creado");
  }

  async function cloneCourse(source: string, asTemplate: boolean) {
    const { data, error } = await supabase.rpc("clone_course", { _source: source, _as_template: asTemplate, _campaign: (asTemplate ? null : active || null) as string });
    if (error) { toast.error(error.message); return; }
    await qc.invalidateQueries({ queryKey: ["courses"] });
    setView(asTemplate ? "templates" : "courses");
    setSelected(data);
    toast.success(asTemplate ? "Plantilla creada. Edítala y publícala para tu equipo." : "Curso creado desde la plantilla. Completa los videos y publícalo.");
  }
  const tenantTemplates = courseTemplates.filter((t) => !tenantId || t.tenant_id === tenantId);
  const list = view === "templates" ? tenantTemplates.map((t) => ({ ...t, sub: `${t.status === "published" ? "Plantilla publicada" : "Plantilla en borrador"} · ${t.course_modules.reduce((n, m) => n + m.lessons.length, 0)} lecciones · ${t.quiz_questions.length} preguntas` })) : courses.filter(c => matchesCampaign(active, c.campaign_id) && (!tenantId || c.tenant_id === tenantId)).map((c) => ({ ...c, sub: `${KIND_LABEL[c.kind]} · ${c.status === "published" ? "Publicado" : "Borrador"} · ${c.campaigns?.name ?? (c.is_institutional ? "Institucional" : "Sin campaña")}` }));
  const visibleSelected = selected && list.some((c) => c.id === selected);

  return (
    <div>
      <PageHead eyebrow="Crear y editar" title="Cursos y quizzes" sub="Borrador → revisión → publicado. Nada se publica sin revisión.">
        <div className="flex gap-2">
          {me?.permissions.has("generate") && (
            <Button onClick={() => setAiOpen(true)} className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2.5 text-sm font-semibold text-primary"><Sparkles className="h-4 w-4" /> Generar con IA</Button>
          )}
          {me?.permissions.has("create") && (
            <Button disabled={!tenantId} onClick={() => createBlank().catch(e=>toast.error(e instanceof Error ? e.message : "No se pudo crear"))} className="flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"><Plus className="h-4 w-4" /> Nuevo</Button>
          )}
        </div>
      </PageHead>
      <div className="grid items-start gap-5 lg:grid-cols-[300px_1fr]">
        <div className="rounded-2xl border border-border bg-card p-2">
          <Tabs value={view} onValueChange={(v) => { if (!leaveOk()) return; setView(v as "courses" | "templates"); setSelected(null); }}><TabsList className="mb-2 grid w-full grid-cols-2"><TabsTrigger value="courses">Cursos</TabsTrigger><TabsTrigger value="templates">Plantillas</TabsTrigger></TabsList></Tabs>
          {view === "templates" && <p className="px-2 pb-2 text-[11px] text-muted-foreground">Estructuras fijas de lecciones, videos y preguntas. Edita una plantilla o úsala para crear un curso en la campaña activa.</p>}
          {list.map((c) => (
            <div key={c.id} className={`rounded-lg ${selected === c.id ? "bg-mint" : ""}`}>
              <Button variant="ghost" onClick={() => { if (selected !== c.id && leaveOk()) setSelected(c.id); }} className="block h-auto w-full whitespace-normal rounded-lg px-3 py-3 text-left">
                <div className="whitespace-normal text-[13px] font-semibold">{c.title}</div>
                <small className="text-[11px] text-muted-foreground">{c.sub}</small>
              </Button>
              {view === "templates" && me?.permissions.has("create") && <Button size="sm" variant="outline" className="mx-3 mb-3" onClick={() => cloneCourse(c.id, false)}>Usar plantilla</Button>}
            </div>
          ))}
          {view === "templates" && list.length === 0 && <p className="p-4 text-sm text-muted-foreground">No hay plantillas en esta cuenta.</p>}
        </div>
        {visibleSelected && selected ? <div className="space-y-3">{view === "courses" && me?.permissions.has("create") && <Button size="sm" variant="ghost" onClick={() => cloneCourse(selected, true)}>Guardar estructura como plantilla</Button>}<Editor key={selected} courseId={selected} onDeleted={() => setSelected(null)} /></div> : <p className="rounded-2xl border border-dashed border-border p-16 text-center text-muted-foreground">Elige un curso o plantilla, o crea uno nuevo.</p>}
      </div>
      {aiOpen && <CourseAiWizard onClose={() => setAiOpen(false)} onDraft={async (d, kind, context, ids, text) => { await createBlank(d, kind, context, ids, text); setAiOpen(false); }} />}
    </div>
  );
}

/** Shared flag so switching course/tab can ask before discarding unsaved edits. */
const editorDirty = { current: false };
const leaveOk = () => !editorDirty.current || confirm("Tienes cambios sin guardar en este curso. ¿Descartarlos?");

async function saveStructure(courseId: string, modules: M[], questions: Q[]) {
  const { error } = await supabase.rpc("save_course_structure", { _course: courseId, _modules: modules as unknown as import("@/integrations/supabase/types").Json, _questions: questions as unknown as import("@/integrations/supabase/types").Json });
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
  const [generating, setGenerating] = useState(false);
  const gen = useServerFn(generateDraft);
  const { tenantId } = useInstitution();
  const stages = ["info", "settings", "questions", "review"];
  async function moreQuestions() {
    if (!meta) return;
    setGenerating(true);
    try {
      const stored = meta.ai_context as {context?:string;sourceIds?:string[];manualText?:string};
      const text = [meta.title, meta.description, ...modules.flatMap(m=>m.lessons.map(l=>l.content)), stored.manualText ?? ""].join("\n\n");
      const draft = await gen({data:{documentIds:stored.sourceIds ?? [],type:"questions",count:moreCount,difficulty:"media",context:stored.context ?? "",manualText:text,campaignId:meta.campaign_id,tenantId:meta.tenant_id,existingQuestions:questions.map(q=>q.prompt)}});
      setQuestions(prev=>[...prev,...draft.questions]); toast.success("Preguntas agregadas al borrador");
    } catch(e) { toast.error(e instanceof Error ? e.message : "No se pudo generar"); }
    finally { setGenerating(false); }
  }

  const loaded = useQuery({queryKey:["editor",courseId],queryFn:async()=>{
    const [c,mods,qs] = await Promise.all([supabase.from("courses").select("*").eq("id",courseId).single(),supabase.from("course_modules").select("*, lessons(*)").eq("course_id",courseId).order("position"),supabase.from("quiz_questions").select("*").eq("course_id",courseId).order("position")]);
    for(const r of [c,mods,qs]) if(r.error) throw r.error;
    const keys = qs.data?.length ? await supabase.from("quiz_answer_keys").select("*").in("question_id",qs.data.map(q=>q.id)) : {data:[],error:null};
    if(keys.error)throw keys.error;
    return {c:c.data,mods:mods.data ?? [],qs:qs.data ?? [],keys:keys.data ?? []};
  }});
  const [baseline, setBaseline] = useState("");
  const snapshot = meta ? JSON.stringify([{ ...meta, updated_at: null, status: null }, modules, questions]) : "";
  const dirty = !!baseline && snapshot !== baseline;
  useEffect(() => { if (meta && !baseline) setBaseline(snapshot); }, [meta, baseline, snapshot]);
  useEffect(() => {
    editorDirty.current = dirty;
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => { window.removeEventListener("beforeunload", warn); editorDirty.current = false; };
  }, [dirty]);
  useEffect(()=>{if(!loaded.data)return;setBaseline("");const {c,mods,qs,keys}=loaded.data;setMeta(c);setModules(mods.map(m=>({id:m.id,title:m.title,lessons:[...m.lessons].sort((a,b)=>a.position-b.position)})));setQuestions(qs.map(q=>{const k=keys.find(x=>x.question_id===q.id);return {id:q.id,prompt:q.prompt,qtype:q.qtype as Q["qtype"],options:q.options as string[],correct:k?.correct ?? [],explanation:k?.explanation ?? ""};}));},[loaded.data]);

  if (!meta) return <div className="h-64 animate-pulse rounded-2xl bg-muted" />;
  const set = (k: keyof Tables<"courses">, v: unknown) => setMeta(previous => previous ? { ...previous, [k]: v } as Tables<"courses"> : previous);
  const published = meta.status === "published";

  async function save() {
    if (!meta) return;
    setSaving(true);
    try {
      validateQuestions(questions);
      // One transaction: metadata + structure + answer keys, rejected if someone else saved first.
      const { data: stamp, error } = await supabase.rpc("save_course_full", {
        _course: courseId,
        _expected: meta.updated_at,
        _meta: {
          title: String(meta.title ?? ""), description: String(meta.description ?? ""), kind: String(meta.kind),
          campaign_id: (meta.campaign_id as string) || "", is_institutional: !!meta.is_institutional,
          pass_score: Number(meta.pass_score), max_attempts: Number(meta.max_attempts), xp: Number(meta.xp) || 0,
          certificate_template_id: meta.certificate_template_id || "", certificate_hours: Number(meta.certificate_hours) || 0,
          quiz_minutes: Number(meta.quiz_minutes) || 0,
          reveal_policy: meta.reveal_policy ?? "pass_or_exhaust",
        },
        _modules: modules as unknown as import("@/integrations/supabase/types").Json,
        _questions: questions as unknown as import("@/integrations/supabase/types").Json,
      });
      if (error) throw error;
      if (stamp) setMeta((p) => (p ? { ...p, updated_at: stamp as string } : p));
      await qc.invalidateQueries({queryKey:["editor",courseId]});
      await qc.invalidateQueries({ queryKey: ["courses"] });
      toast.success("Cambios guardados");
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
      return false;
    } finally { setSaving(false); }
  }

  async function togglePublish() {
    if (!published) {
      if (!modules.some((m) => m.lessons.length) && questions.length < 1) {
        toast.error("Agrega al menos una lección o una pregunta antes de publicar");
        return;
      }
      if (questions.some((q) => !q.correct.length)) {
        toast.error("Cada pregunta necesita una respuesta correcta");
        return;
      }
      if (!confirm("¿Confirmas que revisaste el contenido y quieres publicarlo?")) return;
      if (!(await save())) return;
    }
    const status = published ? "draft" : "published";
    const { error } = await supabase.from("courses").update({ status }).eq("id", courseId);
    if (error) {
      toast.error(error.message);
      return;
    }
    set("status", status);
    qc.invalidateQueries({ queryKey: ["courses"] });
  }

  async function remove() {
    if (!confirm("¿Eliminar este curso y todo su contenido?")) return;
    const { error } = await supabase.from("courses").delete().eq("id", courseId);
    if (error) {
      toast.error(error.message);
      return;
    }
    qc.invalidateQueries({ queryKey: ["courses"] });
    onDeleted();
  }

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="min-w-0 space-y-5">
      <Tabs value={stage} onValueChange={setStage}><TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 bg-band">{[["info","1 · Información"],["settings","2 · Configuración"],["questions",`3 · Preguntas (${questions.length})`],["review","4 · Revisión"]].map(([v,l])=><TabsTrigger key={v} value={v ?? ""}>{l}</TabsTrigger>)}</TabsList></Tabs>
      <section className="rounded-2xl border border-border bg-card p-6">
        <div className="flex flex-wrap items-center gap-3">
          <span className={`rounded-full px-3 py-1 text-[11px] font-bold ${published ? "bg-mint text-primary" : "bg-peach text-gold"}`}>{published ? "PUBLICADO" : "BORRADOR"}</span>
          <div className="ml-auto flex gap-2">
            <span role="status" className={`self-center text-xs ${dirty ? "font-semibold text-destructive" : "text-muted-foreground"}`}>{dirty ? "Cambios sin guardar" : "Guardado"}</span>
            <Button variant="outline" onClick={save} disabled={saving} className="rounded-full border border-border px-4 py-2 text-xs font-semibold text-primary">{saving ? "Guardando…" : "Guardar"}</Button>
            {me?.permissions.has("publish") && <Button onClick={togglePublish} className="rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground">{published ? "Retirar" : "Publicar"}</Button>}
            <Button onClick={remove} aria-label="Eliminar" className="grid h-8 w-8 place-items-center rounded-full text-destructive hover:bg-destructive/10"><Trash2 className="h-4 w-4" /></Button>
          </div>
        </div>
        <div hidden={stage !== "info"} className="mt-4 grid gap-3 md:grid-cols-2">
          <input className={input} value={String(meta.title)} onChange={(e) => set("title", e.target.value)} placeholder="Título" />
          <select className={input} value={String(meta.kind)} onChange={(e) => set("kind", e.target.value)}>
            {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <textarea className="min-h-20 rounded-lg border border-border bg-card p-3 md:col-span-2" value={String(meta.description ?? "")} onChange={(e) => set("description", e.target.value)} placeholder="Descripción" />
          <select className={input} value={String(meta.campaign_id ?? "")} onChange={(e) => set("campaign_id", e.target.value)}>
            <option value="">Sin campaña</option>
            {camp?.campaigns.filter(c=>c.tenant_id===meta.tenant_id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="accent-primary" checked={!!meta.is_institutional} onChange={(e) => set("is_institutional", e.target.checked)} /> Institucional (visible para todos)</label>
        </div>
        <div hidden={stage !== "settings"} className="mt-4 grid gap-3 md:grid-cols-2">
          <label className="text-xs">Tiempo del quiz (minutos, 0 = sin límite)<input aria-label="Tiempo del quiz" type="number" min={0} max={240} className={input} value={Number(meta.quiz_minutes)} onChange={e=>set("quiz_minutes",Number(e.target.value))} /></label>
          <label className="text-xs">Puntaje para aprobar (%)<input type="number" min={0} max={100} className={input} value={Number(meta.pass_score)} onChange={(e) => set("pass_score", e.target.value)} /></label>
          <label className="text-xs">Intentos permitidos<input type="number" min={1} max={20} className={input} value={Number(meta.max_attempts)} onChange={(e) => set("max_attempts", e.target.value)} /></label>
          <label className="text-xs">Mostrar respuestas correctas del examen<select aria-label="Mostrar respuestas correctas" className={input} value={meta.reveal_policy ?? "pass_or_exhaust"} onChange={(e) => set("reveal_policy", e.target.value)}><option value="pass_or_exhaust">Al aprobar o al agotar intentos</option><option value="pass">Solo al aprobar</option><option value="never">Nunca (solo si acertó o no)</option></select><small className="block text-muted-foreground">Nunca se muestran tras un intento fallido con intentos restantes. La práctica sin calificación se habilita al terminar el examen formal.</small></label>
          <label className="text-xs">XP al aprobar<input type="number" min={0} max={100} className={input} value={Number(meta.xp)} onChange={(e) => set("xp", e.target.value)} /></label>
          <label className="text-xs">Duración para el certificado (horas)<input aria-label="Duración para el certificado" type="number" min={0} max={10000} step={0.5} className={input} value={Number(meta.certificate_hours)} onChange={(e) => set("certificate_hours", Number(e.target.value))} /></label>
          <label className="text-xs md:col-span-2">Diseño de certificado<select aria-label="Diseño de certificado" className={input} value={meta.certificate_template_id ?? ""} onChange={(e) => set("certificate_template_id", e.target.value || null)}><option value="">Predeterminado institucional</option>{templates.filter(t=>t.tenant_id===meta.tenant_id).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        </div>
        <details hidden={stage !== "settings"} className="mt-4"><summary className="cursor-pointer text-sm font-semibold text-primary">Vista previa del certificado</summary><div className="mt-3 max-w-2xl"><CertificateCanvas design={readDesign(templates.find(t => t.id === meta.certificate_template_id)?.design ?? templates.find(t => t.is_default)?.design)} details={{ name: "Nombre del participante", course: meta.title, campaign: camp?.campaigns.find(c => c.id === meta.campaign_id)?.name ?? "Institucional", hours: Number(meta.certificate_hours) }} /></div></details>
      </section>

      <section hidden={stage !== "info"} className="border-t border-border py-6">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-semibold">Módulos y lecciones</h3>
          <Button variant="outline" onClick={() => setModules([...modules, { title: `Módulo ${modules.length + 1}`, lessons: [] }])} className="text-xs font-semibold text-primary">+ Módulo</Button>
        </div>
        {modules.map((m, mi) => (
          <div key={mi} className="mb-4 rounded-xl bg-band p-4">
            <div className="flex gap-2">
              <input className={input} value={m.title} onChange={(e) => setModules(modules.map((x, i) => (i === mi ? { ...x, title: e.target.value } : x)))} />
              <Button onClick={() => setModules(modules.filter((_, i) => i !== mi))} className="px-2 text-destructive"><Trash2 className="h-4 w-4" /></Button>
            </div>
            {m.lessons.map((l, li) => {
              const upd = (patch: Partial<L>) => setModules(modules.map((x, i) => (i === mi ? { ...x, lessons: x.lessons.map((y, j) => (j === li ? { ...y, ...patch } : y)) } : x)));
              return (
                <div key={li} className="mt-3 grid gap-2 rounded-lg border border-border bg-card p-3 md:grid-cols-2">
                  <input className={input} value={l.title} onChange={(e) => upd({ title: e.target.value })} placeholder="Título de la lección" />
                  <input className={input} value={l.video_url ?? ""} onChange={(e) => upd({ video_url: e.target.value })} placeholder="Enlace a video (opcional)" />
                  <textarea className="min-h-20 rounded-lg border border-border p-3 md:col-span-2" value={l.content} onChange={(e) => upd({ content: e.target.value })} placeholder="Texto" />
                  <select className={input} value={l.document_id ?? ""} onChange={(e) => upd({ document_id: e.target.value || null })}>
                    <option value="">Sin documento adjunto</option>
                    {docs.filter(d => d.tenant_id === tenantId && matchesCampaign(meta.campaign_id ?? "",d.campaign_id)).map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
                  </select>
                  <Button onClick={() => setModules(modules.map((x, i) => (i === mi ? { ...x, lessons: x.lessons.filter((_, j) => j !== li) } : x)))} className="text-left text-xs text-destructive">Quitar lección</Button>
                </div>
              );
            })}
            <Button variant="outline" onClick={() => setModules(modules.map((x, i) => (i === mi ? { ...x, lessons: [...x.lessons, { title: "", content: "", document_id: null, video_url: null }] } : x)))} className="mt-3 text-xs font-semibold text-primary">+ Lección</Button>
          </div>
        ))}
      </section>

      <section hidden={stage !== "questions"} className="border-t border-border py-6">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-semibold">Preguntas ({questions.length})</h3>
          <Button variant="outline" onClick={() => setQuestions([...questions, { prompt: "", qtype: "single", options: ["", "", ""], correct: [], explanation: "" }])} className="text-xs font-semibold text-primary">+ Pregunta</Button>
        </div>
        {questions.map((q, qi) => {
          const upd = (patch: Partial<Q>) => setQuestions(questions.map((x, i) => (i === qi ? { ...x, ...patch } : x)));
          return (
            <div key={qi} className="mb-4 rounded-xl bg-band p-4">
              <div className="flex gap-2">
                <input className={input} value={q.prompt} onChange={(e) => upd({ prompt: e.target.value })} placeholder="Enunciado" />
                <select className="h-10 rounded-lg border border-border bg-card px-2" value={q.qtype} onChange={(e) => {
                  const t = e.target.value as Q["qtype"];
                  upd(t === "truefalse" ? { qtype: t, options: ["Verdadero", "Falso"], correct: [] } : { qtype: t, correct: [] });
                }}>
                  <option value="single">Opción única</option>
                  <option value="multiple">Opción múltiple</option>
                  <option value="truefalse">Verdadero/Falso</option>
                </select>
                <Button onClick={() => setQuestions(questions.filter((_, i) => i !== qi))} className="px-2 text-destructive"><Trash2 className="h-4 w-4" /></Button>
              </div>
              {q.options.map((o, oi) => (
                <div key={oi} className="mt-2 flex items-center gap-2">
                  <input
                    type={q.qtype === "multiple" ? "checkbox" : "radio"}
                    className="accent-primary"
                    checked={q.correct.includes(oi)}
                    onChange={() => upd({ correct: q.qtype === "multiple" ? (q.correct.includes(oi) ? q.correct.filter((c) => c !== oi) : [...q.correct, oi]) : [oi] })}
                  />
                  <input className={input} value={o} disabled={q.qtype === "truefalse"} onChange={(e) => upd({ options: q.options.map((x, i) => (i === oi ? e.target.value : x)) })} placeholder={`Opción ${oi + 1}`} />
                  {q.qtype !== "truefalse" && q.options.length > 2 && (
                    <Button onClick={() => upd({ options: q.options.filter((_, i) => i !== oi), correct: q.correct.filter((c) => c !== oi).map((c) => (c > oi ? c - 1 : c)) })} className="text-destructive">×</Button>
                  )}
                </div>
              ))}
              {q.qtype !== "truefalse" && <Button variant="outline" onClick={() => upd({ options: [...q.options, ""] })} className="mt-2 text-xs font-semibold text-primary">+ Opción</Button>}
              <input className={`${input} mt-2`} value={q.explanation} onChange={(e) => upd({ explanation: e.target.value })} placeholder="Explicación (se muestra al responder)" />
            </div>
          );
        })}
      </section>

      {stage === "questions" && me?.permissions.has("generate") && <div className="flex flex-wrap items-end gap-3 border-t border-border py-4"><label className="text-xs">Preguntas adicionales<input aria-label="Preguntas adicionales" className={input} type="number" min={1} max={40} value={moreCount} onChange={e=>setMoreCount(Math.max(1,Math.min(40,Number(e.target.value))))}/></label><Button disabled={generating} onClick={moreQuestions}><Sparkles className={generating ? "animate-pulse" : ""}/>{generating ? "Generando preguntas…" : "Generar más preguntas"}</Button></div>}
      {stage === "review" && <div className="space-y-4 border-t border-border py-5"><h2 className="text-xl font-semibold">{meta.title}</h2><p>{modules.length} módulos · {modules.reduce((s,m)=>s+m.lessons.length,0)} lecciones · {questions.length} preguntas</p><p className="text-muted-foreground">Aprobación: {meta.pass_score}% · {meta.max_attempts} intentos · {meta.quiz_minutes ? `${meta.quiz_minutes} minutos` : "Sin límite de tiempo"}</p>{me?.permissions.has("assign") && <Assignments courseId={courseId} />}</div>}
      <div className="flex justify-between border-t border-border pt-4"><Button variant="outline" disabled={stage === "info"} onClick={()=>setStage(stages[stages.indexOf(stage)-1] ?? "info")}><ArrowLeft/>Anterior</Button><Button disabled={stage === "review"} onClick={()=>setStage(stages[stages.indexOf(stage)+1] ?? "review")}>Siguiente<ArrowRight/></Button></div>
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
  const { data: rows = [], error: readError } = useQuery({ queryKey: key, queryFn: async () => {
    const r = await supabase.from("course_assignments").select("*").eq("course_id", courseId);
    if (r.error) throw new Error(r.error.message);
    return r.data ?? [];
  } });
  const [campaignId, setCampaignId] = useState("");
  const [role, setRole] = useState("");
  const [userId, setUserId] = useState("");
  const [due, setDue] = useState("");
  const [busy, setBusy] = useState(false);
  // Only offer recipients inside the course's scope: its campaign (if any) and its account.
  const campaignOptions = (camp?.campaigns ?? []).filter((c) => (!course?.campaign_id || c.id === course.campaign_id) && (!course?.tenant_id || !c.tenant_id || c.tenant_id === course.tenant_id));
  const peopleOptions = (people?.profiles ?? []).filter((p) => (!course?.tenant_id || p.tenant_id === course.tenant_id) && (!course?.campaign_id || people!.members.some((m) => m.user_id === p.id && m.campaign_id === course.campaign_id)));

  async function add() {
    if (busy) return;
    if (!campaignId && !role && !userId) {
      toast.error("Elige campaña, rol o persona");
      return;
    }
    const dueIso = due ? new Date(due).toISOString() : null;
    if (rows.some((r) => (r.campaign_id ?? "") === campaignId && (r.role ?? "") === role && (r.user_id ?? "") === userId)) {
      toast.error("Esa asignación ya existe");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.from("course_assignments").insert({ course_id: courseId, campaign_id: campaignId || null, role: (role || null) as never, user_id: userId || null, due_at: dueIso });
      if (error) { toast.error(error.message); return; }
      toast.success("Asignación guardada");
      setCampaignId(""); setRole(""); setUserId(""); setDue("");
      await qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ["people"] });
    } finally { setBusy(false); }
  }
  async function del(id: string) {
    if (busy || !confirm("¿Retirar esta asignación?")) return;
    setBusy(true);
    try {
      const { error, count } = await supabase.from("course_assignments").delete({ count: "exact" }).eq("id", id);
      if (error || !count) { toast.error(error?.message ?? "No tienes permiso para retirar esta asignación"); return; }
      toast.success("Asignación retirada");
      await qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ["people"] });
    } finally { setBusy(false); }
  }
  const name = (id: string | null) => people?.profiles.find((p) => p.id === id)?.full_name;

  return (
    <section className="rounded-2xl border border-border bg-card p-6">
      <h3 className="mb-3 font-semibold">Asignación</h3>
      <div className="grid gap-2 md:grid-cols-5">
        <select className={input} value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
          <option value="">Campaña…</option>
          {campaignOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className={input} value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">Rol…</option>
          {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
        </select>
        <select className={input} value={userId} onChange={(e) => setUserId(e.target.value)}>
          <option value="">Persona…</option>
          {peopleOptions.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
        </select>
        <input type="date" className={input} value={due} onChange={(e) => setDue(e.target.value)} />
        <Button onClick={add} disabled={busy} className="h-10 rounded-full bg-primary text-sm font-semibold text-primary-foreground">Asignar</Button>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Solo se ofrecen campañas y personas dentro del alcance de este curso.</p>
      {readError && <p className="mt-2 text-sm text-destructive">No se pudieron cargar las asignaciones: {readError.message}</p>}
      {!readError && !rows.length && <p className="mt-2 text-sm text-muted-foreground">Aún no hay asignaciones.</p>}
      <div className="mt-3 space-y-2">
        {rows.map((r) => (
          <div key={r.id} className="flex items-center gap-3 rounded-lg bg-band px-3 py-2 text-[13px]">
            <span>
              {[r.campaign_id && camp?.campaigns.find((c) => c.id === r.campaign_id)?.name, r.role && ROLE_LABEL[r.role], r.user_id && name(r.user_id)].filter(Boolean).join(" · ")}
              {r.due_at && <small className="ml-2 text-muted-foreground">vence {new Date(r.due_at).toLocaleDateString("es")}</small>}
            </span>
            <Button onClick={() => del(r.id)} disabled={busy} aria-label="Retirar asignación" className="ml-auto text-destructive">×</Button>
          </div>
        ))}
      </div>
    </section>
  );
}
