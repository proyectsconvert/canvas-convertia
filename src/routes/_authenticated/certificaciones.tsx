import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { generateCertificate, generateCertificateText } from "@/lib/ai.functions";
import { PendingSignatures } from "@/components/campus/PendingSignatures";
import { useInstitution } from "@/lib/institution";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Bold,
  Copy,
  Italic,
  Plus,
  Save,
  Trash2,
  Undo2,
  Redo2,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { certificateTemplatesQuery, coursesQuery, meQuery } from "@/lib/campus";
import {
  DEFAULT_DESIGN,
  LAYOUTS,
  PALETTES,
  designBlocks,
  readDesign,
  wrapCertificateText,
  type CertificateDesign,
  unknownPlaceholders,
  CERTIFICATE_FIELDS,
} from "@/lib/certificates";
import { requirePerm, warm } from "@/lib/guard";
import { PageHead } from "@/components/campus/AppShell";
import { CertificateCanvas, CertificateDocument } from "@/components/campus/CertificateCanvas";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export const Route = createFileRoute("/_authenticated/certificaciones")({
  beforeLoad: requirePerm("tab_certificaciones"),
  loader: warm(() => [certificateTemplatesQuery, coursesQuery]),
  head: () => ({
    meta: [
      { title: "Certificaciones · Campus Vivo" },
      { name: "description", content: "Diseños de certificados de formación Convertia." },
      { property: "og:title", content: "Certificaciones · Campus Vivo" },
      {
        property: "og:description",
        content: "Plantillas y certificados personalizados para cada curso.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Certifications,
});
const preview = {
  name: "Nombre del participante",
  course: "Título del curso",
  campaign: "Campaña",
  hours: 8,
  score: 100,
};
function Certifications() {
  const { data: templates = [] } = useQuery(certificateTemplatesQuery);
  const { data: me } = useQuery(meQuery);
  const qc = useQueryClient();
  const { tenant, tenantId, identity } = useInstitution();
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const generate = useServerFn(generateCertificate);
  const writeText = useServerFn(generateCertificateText);
  const { data: courses = [] } = useQuery(coursesQuery);
  const [textCourse, setTextCourse] = useState("");
  const [textPrompt, setTextPrompt] = useState("");
  const [textBusy, setTextBusy] = useState(false);
  async function draftTexts() {
    if (!tenantId) return;
    setTextBusy(true);
    try {
      const texts = await writeText({ data: { tenantId, courseId: textCourse || null, prompt: textPrompt, blocks: blocks.map((b) => ({ id: b.id, text: b.text })) } });
      const map = new Map(texts.map((t) => [t.id, t.text]));
      // Keep each block on as many lines as before so new wording never overlaps its neighbours.
      patch({ blocks: blocks.map((b) => {
        const text = map.get(b.id) ?? b.text;
        const before = wrapCertificateText(b.text, b.size).length;
        let size = b.size;
        while (size > 16 && wrapCertificateText(text, size).length > before) size -= 2;
        return { ...b, text, size };
      }) });
      toast.success("Textos redactados con IA. Revísalos y guarda el diseño.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "No se pudo redactar"); }
    finally { setTextBusy(false); }
  }
  async function generateDesign() {
    if(!tenantId) return;
    setAiBusy(true);
    try { const d = await generate({data:{prompt:aiPrompt,tenantId}}); setHistory([{...readDesign(d),identity,institutionName:tenant?.system_name ?? ""}]); setStep(0); setName(d.name); setId(null); setSelected(d.blocks[0]?.id ?? ""); setEditing(true); setAiOpen(false); }
    catch(e) { toast.error(e instanceof Error ? e.message : "No se pudo generar"); }
    finally { setAiBusy(false); }
  }
  const aiDialog = <Dialog open={aiOpen} onOpenChange={o=>{if(!aiBusy)setAiOpen(o);}}><DialogContent><DialogTitle>Diseñar certificado con IA</DialogTitle><DialogDescription>{tenant?.name}</DialogDescription><label className="text-sm">Estilo y elementos<Textarea aria-label="Estilo del certificado" className="mt-2 min-h-40" value={aiPrompt} onChange={e=>setAiPrompt(e.target.value)} placeholder="Composición editorial, nombre destacado, firma del equipo, reconocimiento de excelencia…"/></label><Button disabled={aiBusy || aiPrompt.trim().length<10} onClick={generateDesign}><Sparkles className={aiBusy ? "animate-pulse" : ""}/>{aiBusy ? "Generando composición…" : "Generar composición"}</Button></DialogContent></Dialog>;
  const [editing, setEditing] = useState(false);
  const [id, setId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [history, setHistory] = useState<CertificateDesign[]>([DEFAULT_DESIGN]);
  const [step, setStep] = useState(0);
  const [selected, setSelected] = useState("heading");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const design = history[step] ?? DEFAULT_DESIGN;
  const blocks = designBlocks(design);
  const block = blocks.find((b) => b.id === selected);
  const canCreate = !!me?.permissions.has("create");
  const canEdit = !!me?.permissions.has("edit");
  const editable = id ? canEdit : canCreate;
  const change = (d: CertificateDesign) => {
    setHistory([...history.slice(0, step + 1), d]);
    setStep(step + 1);
  };
  const patch = (values: Partial<CertificateDesign>) => change({ ...design, ...values });
  const updateBlock = (values: Partial<(typeof blocks)[number]>) =>
    patch({ blocks: blocks.map((b) => (b.id === selected ? { ...b, ...values } : b)) });
  const start = (template?: (typeof templates)[number], copy = false) => {
    setId(copy ? null : (template?.id ?? null));
    setName(template ? `${template.name}${copy ? " · copia" : ""}` : "Nuevo diseño");
    setHistory([template ? readDesign(template.design) : { ...DEFAULT_DESIGN, layout: "minimal" }]);
    setStep(0);
    setSelected("heading");
    setEditing(true);
  };
  async function save() {
    if (!me || !tenantId || !name.trim() || !editable) return;
    const bad = unknownPlaceholders(JSON.stringify(design).match(/\{\{[^}]*\}\}/g) ?? []);
    if (bad.length) { toast.error(`Campos no soportados: ${bad.map((b) => `{{${b}}}`).join(", ")}. Usa: ${CERTIFICATE_FIELDS.map((f) => `{{${f}}}`).join(", ")}`); return; }
    setBusy(true);
    const values = {
      name: name.trim(),
      design: { ...design, identity: design.identity ?? identity, institutionName: design.institutionName ?? tenant?.system_name } as unknown as NonNullable<Json>,
      updated_at: new Date().toISOString(),
    };
    const res = id
      ? await supabase
          .from("certificate_templates")
          .update(values)
          .eq("id", id)
          .select("id")
          .single()
      : await supabase
          .from("certificate_templates")
          .insert({ ...values, tenant_id: tenantId, created_by: me.id })
          .select("id")
          .single();
    setBusy(false);
    if (res.error) {
      toast.error(res.error.message);
      return;
    }
    setId(res.data.id);
    qc.invalidateQueries({ queryKey: ["certificate-templates"] });
    toast.success("Diseño guardado");
  }
  async function remove(t: (typeof templates)[number]) {
    if (!confirm(`¿Eliminar «${t.name}»?`)) return;
    const { error } = await supabase.from("certificate_templates").delete().eq("id", t.id);
    if (error) {
      toast.error(
        "No se pudo eliminar. Si está en uso, selecciona otro diseño en sus cursos primero.",
      );
      return;
    }
    qc.invalidateQueries({ queryKey: ["certificate-templates"] });
  }
  const move = (blockId: string, x: number, y: number) => {
    change({
      ...design,
      blocks: blocks.map((b) =>
        b.id === blockId ? { ...b, x: Math.round(x), y: Math.round(y) } : b,
      ),
    });
  };
  if (!editing)
    return (
      <div>
        <PageHead eyebrow="Diseño y reconocimiento" title="Certificaciones">
          {me?.permissions.has("generate") && canCreate && <Button variant="outline" onClick={()=>setAiOpen(true)}><Sparkles/>Diseñar con IA</Button>}
          <Button disabled={!canCreate} onClick={() => start()}>
            <Plus />
            Nuevo diseño
          </Button>
        </PageHead>
        {me?.permissions.has("sign_certificates") && <PendingSignatures />}
        <Input
          aria-label="Buscar plantilla"
          placeholder="Buscar plantilla"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="mb-6 max-w-sm"
        />
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {templates
            .filter(t=>t.tenant_id === tenantId)
            .filter((t) => t.name.toLowerCase().includes(search.toLowerCase()))
            .map((t) => (
              <article
                key={t.id}
                className="overflow-hidden rounded-lg border border-border bg-card"
              >
                <CertificateCanvas design={{...readDesign(t.design),identity,institutionName:tenant?.system_name ?? ""}} details={preview} />
                <div className="p-4">
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <h2 className="font-semibold">{t.name}</h2>
                    {t.is_default && <span className="text-xs text-primary">Predeterminada</span>}
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={() => start(t)}>
                      {canEdit ? "Editar" : "Ver diseño"}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      title="Duplicar plantilla"
                      aria-label={`Duplicar ${t.name}`}
                      disabled={!canCreate}
                      onClick={() => start(t, true)}
                    >
                      <Copy />
                    </Button>
                    {!t.is_default && (
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Eliminar plantilla"
                        aria-label={`Eliminar ${t.name}`}
                        disabled={!canEdit}
                        onClick={() => remove(t)}
                      >
                        <Trash2 />
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            ))}
        </div>
        {templates.length === 0 && (
          <p className="py-12 text-muted-foreground">Aún no hay diseños.</p>
        )}
        {aiDialog}
      </div>
    );
  return (
    <div>
      {aiDialog}
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Volver a plantillas"
          onClick={() => {
            if (
              history.length > 1 &&
              !confirm("¿Volver a plantillas? Guarda antes los cambios que quieras conservar.")
            )
              return;
            setEditing(false);
          }}
        >
          <ArrowLeft />
        </Button>
        <Input
          aria-label="Nombre del diseño"
          value={name}
          maxLength={120}
          onChange={(e) => setName(e.target.value)}
          className="w-full sm:w-72"
        />
        <div className="ml-auto flex gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="Deshacer"
            title="Deshacer"
            disabled={step === 0}
            onClick={() => setStep(step - 1)}
          >
            <Undo2 />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Rehacer"
            title="Rehacer"
            disabled={step === history.length - 1}
            onClick={() => setStep(step + 1)}
          >
            <Redo2 />
          </Button>
          <Button disabled={busy || !name.trim() || !editable} onClick={save}>
            <Save />
            {busy ? "Guardando…" : "Guardar diseño"}
          </Button>
        </div>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="space-y-5">
          <Button variant="outline" disabled={!editable} onClick={()=>patch({identity,institutionName:tenant?.system_name ?? ""})}>Aplicar identidad institucional</Button>
          {me?.permissions.has("generate") && (
            <div className="space-y-2 rounded-lg border border-border bg-card p-3">
              <p className="flex items-center gap-2 text-xs font-semibold text-primary"><Sparkles className="h-3.5 w-3.5" />Redactar textos con IA</p>
              <select aria-label="Curso para el texto" className="h-9 w-full rounded-md border border-input bg-card px-2 text-sm" value={textCourse} onChange={(e) => setTextCourse(e.target.value)}>
                <option value="">Sin curso específico</option>
                {courses.filter((c) => c.tenant_id === tenantId).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
              <Input aria-label="Indicaciones del texto" placeholder="Tono, mensaje, reconocimiento…" value={textPrompt} maxLength={400} onChange={(e) => setTextPrompt(e.target.value)} />
              <Button size="sm" className="w-full" disabled={!editable || textBusy} onClick={draftTexts}><Sparkles className={textBusy ? "animate-pulse" : ""} />{textBusy ? "Redactando…" : "Redactar desde esta plantilla"}</Button>
            </div>
          )}
          <fieldset disabled={!editable} className="space-y-4">
            <label className="block text-xs font-semibold">
              Composición
              <select
                aria-label="Composición"
                className="mt-1 h-10 w-full rounded-md border border-input bg-card px-3"
                value={design.layout}
                onChange={(e) => patch({ layout: e.target.value })}
              >
                {Object.entries(LAYOUTS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <div>
              <span className="text-xs font-semibold">Paleta</span>
              <div className="mt-2 flex gap-2">
                {Object.entries(PALETTES).map(([k, v]) => (
                  <Button
                    key={k}
                    variant="outline"
                    size="icon"
                    title={v}
                    aria-label={v}
                    aria-pressed={design.palette === k}
                    className={`palette-${k} ${design.palette === k ? "ring-2 ring-ring" : ""}`}
                    onClick={() => patch({ palette: k })}
                  >
                    <span className="cert-swatch h-5 w-5 rounded-full" />
                  </Button>
                ))}
              </div>
            </div>
            <label className="block text-xs font-semibold">
              Tipografía
              <select
                aria-label="Tipografía"
                className="mt-1 h-10 w-full rounded-md border border-input bg-card px-3"
                value={design.font}
                onChange={(e) => patch({ font: e.target.value })}
              >
                <option value="serif">Clásica · Serif</option>
                <option value="sans">Moderna · Sans</option>
              </select>
            </label>
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Elementos</h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  const key = crypto.randomUUID();
                  patch({
                    blocks: [
                      ...blocks,
                      {
                        id: key,
                        text: "Nuevo texto",
                        x: 560,
                        y: 520,
                        size: 20,
                        bold: false,
                        italic: false,
                        align: "middle",
                      },
                    ],
                  });
                  setSelected(key);
                }}
              >
                <Plus />
                Texto
              </Button>
            </div>
            <div className="flex max-h-40 flex-col overflow-auto">
              {blocks.map((b) => (
                <Button
                  key={b.id}
                  variant={selected === b.id ? "secondary" : "ghost"}
                  className="justify-start truncate"
                  onClick={() => setSelected(b.id)}
                >
                  {b.text.slice(0, 32)}
                </Button>
              ))}
            </div>
            {block && (
              <>
                <Textarea
                  aria-label="Texto del elemento"
                  value={block.text}
                  maxLength={400}
                  onChange={(e) => updateBlock({ text: e.target.value })}
                />
                <label className="block text-xs font-semibold">
                  Campo dinámico
                  <select
                    aria-label="Insertar campo"
                    className="mt-1 h-9 w-full rounded-md border border-input bg-card px-2"
                    value=""
                    onChange={(e) => {
                      if (e.target.value)
                        updateBlock({ text: block.text + ` {{${e.target.value}}}` });
                    }}
                  >
                    <option value="">Seleccionar…</option>
                    {[
                      ["nombre", "Participante"],
                      ["curso", "Curso"],
                      ["fecha", "Fecha"],
                      ["horas", "Duración"],
                      ["nota", "Calificación"],
                      ["campana", "Campaña"],
                      ["codigo", "Código"],
                    ].map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex flex-wrap gap-1">
                  <Button
                    variant={block.bold ? "secondary" : "outline"}
                    size="icon"
                    aria-label="Negrita"
                    title="Negrita"
                    onClick={() => updateBlock({ bold: !block.bold })}
                  >
                    <Bold />
                  </Button>
                  <Button
                    variant={block.italic ? "secondary" : "outline"}
                    size="icon"
                    aria-label="Cursiva"
                    title="Cursiva"
                    onClick={() => updateBlock({ italic: !block.italic })}
                  >
                    <Italic />
                  </Button>
                  {(
                    [
                      { key: "start", icon: AlignLeft, label: "Alinear izquierda" },
                      { key: "middle", icon: AlignCenter, label: "Centrar" },
                      { key: "end", icon: AlignRight, label: "Alinear derecha" },
                    ] as const
                  ).map((a) => (
                    <Button
                      key={a.key}
                      variant={block.align === a.key ? "secondary" : "outline"}
                      size="icon"
                      aria-label={a.label}
                      title={a.label}
                      onClick={() => updateBlock({ align: a.key })}
                    >
                      <a.icon />
                    </Button>
                  ))}
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Quitar elemento"
                    aria-label="Quitar elemento"
                    onClick={() => {
                      patch({ blocks: blocks.filter((b) => b.id !== selected) });
                      setSelected("");
                    }}
                  >
                    <Trash2 />
                  </Button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(["size", "x", "y"] as const).map((k) => (
                    <label key={k} className="text-xs">
                      {k === "size" ? "Tamaño" : k.toUpperCase()}
                      <Input
                        type="number"
                        aria-label={
                          k === "size" ? "Tamaño del texto" : `Posición ${k.toUpperCase()}`
                        }
                        min={k === "size" ? 12 : k === "x" ? 60 : 170}
                        max={k === "size" ? 64 : k === "x" ? 1060 : 670}
                        value={block[k]}
                        onChange={(e) =>
                          updateBlock({
                            [k]: Math.max(
                              k === "size" ? 12 : k === "x" ? 60 : 170,
                              Math.min(
                                k === "size" ? 64 : k === "x" ? 1060 : 670,
                                Number(e.target.value),
                              ),
                            ),
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
              </>
            )}
          </fieldset>
        </aside>
        <div className="min-w-0 space-y-6">
          <div className="overflow-hidden rounded-lg border border-border">
            <CertificateCanvas
              design={design}
              details={preview}
              selected={selected}
              onSelect={setSelected}
              onMove={editable ? move : undefined}
            />
          </div>
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-primary">
              Vista previa de impresión
            </summary>
            <div className="mt-4">
              <CertificateDocument design={design} details={preview} />
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}
