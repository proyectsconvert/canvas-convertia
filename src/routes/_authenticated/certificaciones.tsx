import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { generateCertificate, generateCertificateText } from "@/lib/ai.functions";
import { PendingSignatures } from "@/components/campus/PendingSignatures";
import { SavedSignaturesManager } from "@/components/campus/SavedSignaturesManager";
import { useInstitution } from "@/lib/institution";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  Award,
  Bold,
  Copy,
  Italic,
  Layers,
  Palette,
  PenLine,
  Plus,
  Redo2,
  Save,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  Users,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { certificateTemplatesQuery, coursesQuery, meQuery } from "@/lib/campus";
import {
  CERTIFICATE_FIELDS,
  DEFAULT_DESIGN,
  LAYOUTS,
  PALETTES,
  PRESET_TEMPLATES,
  designBlocks,
  readDesign,
  unknownPlaceholders,
  wrapCertificateText,
  type CertificateDesign,
} from "@/lib/certificates";
import { requirePerm, warm } from "@/lib/guard";
import { PageHead } from "@/components/campus/AppShell";
import { CertificateCanvas, CertificateDocument } from "@/components/campus/CertificateCanvas";
import { ConfirmDialog, EmptyState } from "@/components/campus/UiPrimitives";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_authenticated/certificaciones")({
  beforeLoad: requirePerm("tab_certificaciones"),
  loader: warm(() => [certificateTemplatesQuery, coursesQuery]),
  head: () => ({
    meta: [
      { title: "Certificaciones · Campus Vivo" },
      { name: "description", content: "Plantillas, diseños con IA, firmas guardadas y emisión de certificados." },
      { property: "og:title", content: "Certificaciones · Campus Vivo" },
      { property: "og:description", content: "Plantillas y certificados personalizados con soporte multi-firma." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Certifications,
});

const preview = {
  name: "Camila Andrea Rodríguez",
  course: "Inducción Operativa y Calidad",
  campaign: "Operación LATAM",
  hours: 8,
  score: 98,
  code: "CV-2026-9A4B",
  issued_at: new Date().toISOString(),
};

const AI_STYLE_PROMPTS = [
  "Certificado moderno tecnológico en tonos océano, alineado a la izquierda, enfoque en excelencia operativa con espacio para 2 firmas.",
  "Diploma ceremonial dorado de alta distinción para líderes y supervisores, tipografía clásica serif con 3 firmas responsables.",
  "Constancia minimalista contemporánea en tinta y blanco para aprobaciones de cumplimiento y políticas.",
  "Certificado geométrico corporativo de alto impacto visual para graduaciones de campaña e inducción.",
];

function Certifications() {
  const { data: templates = [] } = useQuery(certificateTemplatesQuery);
  const { data: me } = useQuery(meQuery);
  const { data: courses = [] } = useQuery(coursesQuery);
  const qc = useQueryClient();
  const { tenant, tenantId, identity } = useInstitution();

  const canSign = !!me?.permissions.has("sign_certificates");
  const canCreate = !!me?.permissions.has("create");
  const canEdit = !!me?.permissions.has("edit");
  const canGenerate = !!me?.permissions.has("generate");

  const [mainTab, setMainTab] = useState<string>(canSign ? "emision" : "plantillas");
  const [aiOpen, setAiOpen] = useState(false);
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [seedingPresets, setSeedingPresets] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<(typeof templates)[number] | null>(null);
  const [leaveConfirm, setLeaveConfirm] = useState(false);

  const generate = useServerFn(generateCertificate);
  const writeText = useServerFn(generateCertificateText);
  const [textCourse, setTextCourse] = useState("");
  const [textPrompt, setTextPrompt] = useState("");
  const [textBusy, setTextBusy] = useState(false);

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
  const editable = id ? canEdit : canCreate;

  const tenantTemplates = templates.filter((t) => t.tenant_id === tenantId);
  const existingNames = new Set(tenantTemplates.map((t) => t.name.toLowerCase()));
  const missingPresets = PRESET_TEMPLATES.filter((p) => !existingNames.has(p.name.toLowerCase()));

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
    setHistory([
      template
        ? { ...readDesign(template.design), identity: readDesign(template.design).identity ?? identity, institutionName: tenant?.system_name ?? "" }
        : { ...(PRESET_TEMPLATES[0]?.design ?? DEFAULT_DESIGN), identity, institutionName: tenant?.system_name ?? "" },
    ]);
    setStep(0);
    setSelected("heading");
    setEditing(true);
  };

  const startFromPreset = (preset: (typeof PRESET_TEMPLATES)[number]) => {
    setId(null);
    setName(preset.name);
    setHistory([{ ...preset.design, identity, institutionName: tenant?.system_name ?? "" }]);
    setStep(0);
    setSelected("heading");
    setEditing(true);
  };

  async function installAllPresets() {
    if (!me || !tenantId || !canCreate || missingPresets.length === 0) return;
    setSeedingPresets(true);
    try {
      const rows = missingPresets.map((p) => ({
        name: p.name,
        design: { ...p.design, identity, institutionName: tenant?.system_name ?? "" } as unknown as NonNullable<Json>,
        tenant_id: tenantId,
        created_by: me.id,
      }));
      const res = await supabase.from("certificate_templates").insert(rows);
      if (res.error) throw res.error;
      toast.success(`${rows.length} plantillas profesionales agregadas a tu biblioteca`);
      qc.invalidateQueries({ queryKey: ["certificate-templates"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudieron instalar las plantillas");
    } finally {
      setSeedingPresets(false);
    }
  }

  async function draftTexts() {
    if (!tenantId) return;
    setTextBusy(true);
    try {
      const texts = await writeText({
        data: {
          tenantId,
          courseId: textCourse || null,
          prompt: textPrompt,
          blocks: blocks.map((b) => ({ id: b.id, text: b.text })),
        },
      });
      const map = new Map(texts.map((t) => [t.id, t.text]));
      patch({
        blocks: blocks.map((b) => {
          const text = map.get(b.id) ?? b.text;
          const before = wrapCertificateText(b.text, b.size).length;
          let size = b.size;
          while (size > 16 && wrapCertificateText(text, size).length > before) size -= 2;
          return { ...b, text, size };
        }),
      });
      toast.success("Textos redactados con IA. Revísalos y guarda el diseño.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo redactar");
    } finally {
      setTextBusy(false);
    }
  }

  async function generateDesign() {
    if (!tenantId) return;
    setAiBusy(true);
    try {
      const d = await generate({ data: { prompt: aiPrompt, tenantId } });
      setHistory([{ ...readDesign(d), identity, institutionName: tenant?.system_name ?? "", useIdentityColors: false }]);
      setStep(0);
      setName(d.name);
      setId(null);
      setSelected(d.blocks[0]?.id ?? "");
      setEditing(true);
      setAiOpen(false);
      toast.success("Estilo creado con IA. Puedes ajustar bloques, paleta o número de firmas antes de guardar.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo generar");
    } finally {
      setAiBusy(false);
    }
  }

  async function save() {
    if (!me || !tenantId || !name.trim() || !editable) return;
    const bad = unknownPlaceholders(JSON.stringify(design).match(/\{\{[^}]*\}\}/g) ?? []);
    if (bad.length) {
      toast.error(
        `Campos no soportados: ${bad.map((b) => `{{${b}}}`).join(", ")}. Usa: ${CERTIFICATE_FIELDS.map((f) => `{{${f}}}`).join(", ")}`,
      );
      return;
    }
    setBusy(true);
    const values = {
      name: name.trim(),
      design: {
        ...design,
        identity: design.identity ?? identity,
        institutionName: design.institutionName ?? tenant?.system_name,
      } as unknown as NonNullable<Json>,
      updated_at: new Date().toISOString(),
    };
    const res = id
      ? await supabase.from("certificate_templates").update(values).eq("id", id).select("id").single()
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
    toast.success("Plantilla guardada");
  }

  async function confirmRemove() {
    if (!deleteTarget) return;
    const { error } = await supabase.from("certificate_templates").delete().eq("id", deleteTarget.id);
    if (error) {
      toast.error("No se pudo eliminar. Si está en uso, selecciona otro diseño en sus cursos primero.");
      setDeleteTarget(null);
      return;
    }
    toast.success("Plantilla eliminada");
    setDeleteTarget(null);
    qc.invalidateQueries({ queryKey: ["certificate-templates"] });
  }

  const move = (blockId: string, x: number, y: number) => {
    change({
      ...design,
      blocks: blocks.map((b) => (b.id === blockId ? { ...b, x: Math.round(x), y: Math.round(y) } : b)),
    });
  };

  const aiDialog = (
    <Dialog open={aiOpen} onOpenChange={(o) => !aiBusy && setAiOpen(o)}>
      <DialogContent className="max-w-xl">
        <DialogTitle className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-primary" /> Diseñar nuevo estilo de certificado con IA
        </DialogTitle>
        <DialogDescription>
          Describe el estilo visual, tono, enfoque y cantidad de firmas que buscas para {tenant?.name ?? "tu organización"}.
        </DialogDescription>
        <div className="space-y-3">
          <div>
            <span className="text-xs font-semibold text-muted-foreground">Ideas rápidas:</span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {AI_STYLE_PROMPTS.map((p, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setAiPrompt(p)}
                  className="rounded-full border border-border bg-band/70 px-3 py-1 text-left text-[11px] font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-mint/50"
                >
                  Estilo {idx + 1}: {p.slice(0, 42)}…
                </button>
              ))}
            </div>
          </div>
          <label className="block text-sm font-medium">
            Describe el estilo y elementos
            <Textarea
              aria-label="Estilo del certificado"
              className="mt-1.5 min-h-32"
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder="Ej. Composición moderna con tonos océano, reconocimiento destacado para supervisores de operación, espacio para 2 firmas…"
            />
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={aiBusy} onClick={() => setAiOpen(false)}>
              Cancelar
            </Button>
            <Button disabled={aiBusy || aiPrompt.trim().length < 10} onClick={generateDesign}>
              <Wand2 className={`h-4 w-4 ${aiBusy ? "animate-pulse" : ""}`} />
              {aiBusy ? "Creando estilo…" : "Generar estilo con IA"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );

  if (!editing) {
    const filteredTemplates = tenantTemplates.filter((t) =>
      t.name.toLowerCase().includes(search.toLowerCase()),
    );

    return (
      <div>
        <PageHead
          eyebrow="Reconocimiento y acreditación"
          title="Certificaciones"
          sub="Gestiona certificados emitidos, firma masivamente con tu cargo institucional y diseña plantillas profesionales con IA."
        >
          {canGenerate && canCreate && (
            <Button variant="outline" onClick={() => setAiOpen(true)}>
              <Sparkles className="h-4 w-4 text-primary" /> Crear estilo con IA
            </Button>
          )}
          <Button disabled={!canCreate} onClick={() => start()}>
            <Plus className="h-4 w-4" /> Nueva plantilla
          </Button>
        </PageHead>

        <Tabs value={mainTab} onValueChange={setMainTab} className="space-y-6">
          <TabsList className="h-auto flex-wrap gap-1 p-1">
            {canSign && (
              <TabsTrigger value="emision" className="gap-1.5 px-4 py-2">
                <Award className="h-4 w-4" /> Emisión y firmas
              </TabsTrigger>
            )}
            <TabsTrigger value="plantillas" className="gap-1.5 px-4 py-2">
              <Palette className="h-4 w-4" /> Plantillas y estilos ({tenantTemplates.length})
            </TabsTrigger>
            <TabsTrigger value="firmas" className="gap-1.5 px-4 py-2">
              <PenLine className="h-4 w-4" /> Mis firmas guardadas
            </TabsTrigger>
          </TabsList>

          {canSign && (
            <TabsContent value="emision" className="mt-0">
              <PendingSignatures onGoSignatures={() => setMainTab("firmas")} />
            </TabsContent>
          )}

          <TabsContent value="plantillas" className="mt-0 space-y-6">
            {/* Banner to one-click install the 5 curated templates */}
            {canCreate && missingPresets.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-primary/25 bg-gradient-to-r from-mint/80 via-card to-sky/40 p-5 shadow-soft">
                <div className="max-w-2xl">
                  <p className="eyebrow text-primary">Colección profesional lista</p>
                  <h2 className="mt-1 text-base font-semibold text-foreground">
                    5 plantillas diseñadas para tus programas de formación
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Incluye Ejecutiva Clásica, Moderna Tecnológica, Excelencia Dorada (3 firmas), Geométrica Corporativa y Minimalista Premium. Puedes instalarlas todas en 1 clic o personalizar cualquiera.
                  </p>
                </div>
                <Button disabled={seedingPresets} onClick={installAllPresets}>
                  <Layers className="h-4 w-4" />
                  {seedingPresets
                    ? "Instalando…"
                    : `Instalar ${missingPresets.length} plantilla${missingPresets.length === 1 ? "" : "s"} base`}
                </Button>
              </div>
            )}

            {/* Search bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full max-w-sm">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  aria-label="Buscar plantilla"
                  placeholder="Buscar plantilla guardada…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-9"
                />
              </div>
              <span className="text-xs text-muted-foreground">
                {filteredTemplates.length} plantilla{filteredTemplates.length === 1 ? "" : "s"} en tu cuenta
              </span>
            </div>

            {/* Saved Templates Gallery */}
            {filteredTemplates.length === 0 ? (
              <EmptyState
                icon={Palette}
                title={tenantTemplates.length ? "Sin coincidencias" : "Aún no tienes plantillas guardadas"}
                description={
                  tenantTemplates.length
                    ? "Prueba con otro término de búsqueda."
                    : "Instala las 5 plantillas base o crea un diseño nuevo con IA."
                }
              />
            ) : (
              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {filteredTemplates.map((t) => {
                  const d = readDesign(t.design);
                  return (
                    <article
                      key={t.id}
                      className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/35"
                    >
                      <div className="border-b border-border bg-band/40 p-3">
                        <div className="overflow-hidden rounded-lg border border-border bg-white shadow-xs">
                          <CertificateCanvas
                            design={{ ...d, identity, institutionName: tenant?.system_name ?? "" }}
                            details={preview}
                            showSignatureGuides
                          />
                        </div>
                      </div>
                      <div className="flex flex-1 flex-col justify-between p-4">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-semibold text-foreground">{t.name}</h3>
                            {t.is_default && (
                              <span className="shrink-0 rounded-full bg-mint px-2.5 py-0.5 text-[10px] font-semibold text-primary">
                                Predeterminada
                              </span>
                            )}
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                            <span className="rounded-md bg-band px-2 py-0.5">{LAYOUTS[d.layout as keyof typeof LAYOUTS] ?? d.layout}</span>
                            <span className="rounded-md bg-band px-2 py-0.5">{PALETTES[d.palette as keyof typeof PALETTES] ?? d.palette}</span>
                            <span className="inline-flex items-center gap-1 rounded-md bg-mint/60 px-2 py-0.5 text-primary">
                              <Users className="h-3 w-3" /> {d.signatureSlots ?? 2} firma{(d.signatureSlots ?? 2) === 1 ? "" : "s"}
                            </span>
                          </div>
                        </div>

                        <div className="mt-4 flex items-center gap-2 border-t border-border pt-3">
                          <Button variant="default" size="sm" className="flex-1" onClick={() => start(t)}>
                            {canEdit ? "Editar diseño" : "Ver diseño"}
                          </Button>
                          <Button
                            variant="outline"
                            size="icon"
                            title="Duplicar plantilla"
                            aria-label={`Duplicar ${t.name}`}
                            disabled={!canCreate}
                            onClick={() => start(t, true)}
                          >
                            <Copy className="h-4 w-4" />
                          </Button>
                          {!t.is_default && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                              title="Eliminar plantilla"
                              aria-label={`Eliminar ${t.name}`}
                              disabled={!canEdit}
                              onClick={() => setDeleteTarget(t)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {/* Curated 5 Starter Gallery (always accessible to preview or customize directly) */}
            <div className="space-y-3 border-t border-border pt-6">
              <div>
                <p className="eyebrow">Galería base de estilos</p>
                <h2 className="mt-0.5 text-base font-semibold">Explora y personaliza cualquiera de las 5 plantillas prediseñadas</h2>
              </div>
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {PRESET_TEMPLATES.map((preset) => (
                  <div
                    key={preset.key}
                    className="flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-soft"
                  >
                    <div className="border-b border-border bg-band/40 p-2.5">
                      <div className="overflow-hidden rounded-lg border border-border bg-white">
                        <CertificateCanvas
                          design={{ ...preset.design, identity, institutionName: tenant?.system_name ?? "" }}
                          details={preview}
                          showSignatureGuides
                        />
                      </div>
                    </div>
                    <div className="flex flex-1 flex-col justify-between p-4">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold">{preset.name}</h3>
                          <span className="rounded-full bg-mint px-2 py-0.5 text-[10px] font-semibold text-primary">
                            {preset.design.signatureSlots} firma{preset.design.signatureSlots === 1 ? "" : "s"}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">{preset.subtitle}</p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-3 w-full"
                        disabled={!canCreate}
                        onClick={() => startFromPreset(preset)}
                      >
                        Usar y personalizar
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </TabsContent>

          <TabsContent value="firmas" className="mt-0">
            <SavedSignaturesManager />
          </TabsContent>
        </Tabs>

        {aiDialog}
        <ConfirmDialog
          open={!!deleteTarget}
          onOpenChange={(o) => !o && setDeleteTarget(null)}
          title="¿Eliminar plantilla?"
          description={
            deleteTarget
              ? `Se eliminará «${deleteTarget.name}». Los certificados ya emitidos con este diseño conservarán su copia intacta.`
              : undefined
          }
          confirmLabel="Eliminar"
          destructive
          onConfirm={confirmRemove}
        />
      </div>
    );
  }

  return (
    <div>
      {aiDialog}
      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-3.5 shadow-soft">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Volver a plantillas"
          onClick={() => {
            if (history.length > 1) {
              setLeaveConfirm(true);
              return;
            }
            setEditing(false);
          }}
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <Input
          aria-label="Nombre del diseño"
          value={name}
          maxLength={120}
          onChange={(e) => setName(e.target.value)}
          className="w-full sm:w-72"
          placeholder="Nombre de la plantilla"
        />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {canGenerate && (
            <Button variant="outline" size="sm" onClick={() => setAiOpen(true)}>
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Regenerar estilo IA
            </Button>
          )}
          <Button
            variant="outline"
            size="icon"
            aria-label="Deshacer"
            title="Deshacer"
            disabled={step === 0}
            onClick={() => setStep(step - 1)}
          >
            <Undo2 className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Rehacer"
            title="Rehacer"
            disabled={step === history.length - 1}
            onClick={() => setStep(step + 1)}
          >
            <Redo2 className="h-4 w-4" />
          </Button>
          <Button disabled={busy || !name.trim() || !editable} onClick={save}>
            <Save className="h-4 w-4" />
            {busy ? "Guardando…" : "Guardar diseño"}
          </Button>
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[310px_minmax(0,1fr)]">
        <aside className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-soft">
          {canGenerate && (
            <div className="space-y-2 rounded-xl border border-primary/20 bg-mint/45 p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                <Sparkles className="h-3.5 w-3.5" /> Redactar textos con IA
              </p>
              <select
                aria-label="Curso para el texto"
                className="h-9 w-full rounded-lg border border-input bg-card px-2 text-xs"
                value={textCourse}
                onChange={(e) => setTextCourse(e.target.value)}
              >
                <option value="">Sin curso específico</option>
                {courses
                  .filter((c) => c.tenant_id === tenantId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
              </select>
              <Input
                aria-label="Indicaciones del texto"
                placeholder="Tono, mensaje, reconocimiento…"
                value={textPrompt}
                maxLength={400}
                className="h-9 bg-card text-xs"
                onChange={(e) => setTextPrompt(e.target.value)}
              />
              <Button size="sm" className="w-full" disabled={!editable || textBusy} onClick={draftTexts}>
                <Sparkles className={`h-3.5 w-3.5 ${textBusy ? "animate-pulse" : ""}`} />
                {textBusy ? "Redactando…" : "Redactar textos"}
              </Button>
            </div>
          )}

          <fieldset disabled={!editable} className="space-y-4">
            <label className="block text-xs font-semibold">
              Composición / Estilo de marco
              <select
                aria-label="Composición"
                className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-xs font-medium"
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
              <span className="text-xs font-semibold">Paleta de color</span>
              <div className="mt-2 flex flex-wrap gap-2">
                {Object.entries(PALETTES).map(([k, v]) => (
                  <Button
                    key={k}
                    variant="outline"
                    size="icon"
                    title={v}
                    aria-label={v}
                    aria-pressed={design.palette === k && !design.useIdentityColors}
                    className={`palette-${k} ${design.palette === k && !design.useIdentityColors ? "ring-2 ring-ring" : ""}`}
                    onClick={() => patch({ palette: k, useIdentityColors: false })}
                  >
                    <span className="cert-swatch h-5 w-5 rounded-full" />
                  </Button>
                ))}
              </div>
              <label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={!!design.useIdentityColors}
                  onChange={(e) =>
                    patch({
                      useIdentityColors: e.target.checked,
                      identity,
                      institutionName: tenant?.system_name ?? "",
                    })
                  }
                />
                Usar colores de identidad institucional
              </label>
            </div>

            {/* Number of responsable signatures (1, 2 or 3) */}
            <div>
              <span className="text-xs font-semibold">Espacios de firma responsable</span>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                {([1, 2, 3] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => patch({ signatureSlots: n })}
                    className={`rounded-lg border py-2 text-xs font-semibold transition-colors ${
                      (design.signatureSlots ?? 2) === n
                        ? "border-primary bg-mint text-primary"
                        : "border-border bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {n} firma{n === 1 ? "" : "s"}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Al firmar, las 1, 2 o 3 firmas se acomodan automáticamente en columnas limpias.
              </p>
            </div>

            <label className="block text-xs font-semibold">
              Tipografía
              <select
                aria-label="Tipografía"
                className="mt-1 h-10 w-full rounded-lg border border-input bg-background px-3 text-xs font-medium"
                value={design.font}
                onChange={(e) => patch({ font: e.target.value })}
              >
                <option value="serif">Clásica · Serif</option>
                <option value="sans">Moderna · Sans</option>
              </select>
            </label>

            <div className="flex items-center justify-between border-t border-border pt-3">
              <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Bloques de texto</h2>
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
                        y: 495,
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
                <Plus className="h-3.5 w-3.5" /> Texto
              </Button>
            </div>

            <div className="flex max-h-36 flex-col gap-0.5 overflow-auto">
              {blocks.map((b) => (
                <Button
                  key={b.id}
                  size="sm"
                  variant={selected === b.id ? "secondary" : "ghost"}
                  className="justify-start truncate text-xs"
                  onClick={() => setSelected(b.id)}
                >
                  {b.text.slice(0, 34)}
                </Button>
              ))}
            </div>

            {block && (
              <div className="space-y-3 border-t border-border pt-3">
                <Textarea
                  aria-label="Texto del elemento"
                  value={block.text}
                  maxLength={400}
                  onChange={(e) => updateBlock({ text: e.target.value })}
                />
                <label className="block text-xs font-semibold">
                  Insertar campo dinámico
                  <select
                    aria-label="Insertar campo"
                    className="mt-1 h-9 w-full rounded-lg border border-input bg-background px-2 text-xs"
                    value=""
                    onChange={(e) => {
                      if (e.target.value) updateBlock({ text: block.text + ` {{${e.target.value}}}` });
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
                    onClick={() => updateBlock({ bold: !block.bold })}
                  >
                    <Bold className="h-4 w-4" />
                  </Button>
                  <Button
                    variant={block.italic ? "secondary" : "outline"}
                    size="icon"
                    aria-label="Cursiva"
                    onClick={() => updateBlock({ italic: !block.italic })}
                  >
                    <Italic className="h-4 w-4" />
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
                      onClick={() => updateBlock({ align: a.key })}
                    >
                      <a.icon className="h-4 w-4" />
                    </Button>
                  ))}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="ml-auto text-destructive"
                    aria-label="Quitar elemento"
                    onClick={() => {
                      patch({ blocks: blocks.filter((b) => b.id !== selected) });
                      setSelected("");
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(["size", "x", "y"] as const).map((k) => (
                    <label key={k} className="text-xs">
                      {k === "size" ? "Tamaño" : k.toUpperCase()}
                      <Input
                        type="number"
                        aria-label={k === "size" ? "Tamaño del texto" : `Posición ${k.toUpperCase()}`}
                        min={k === "size" ? 12 : k === "x" ? 60 : 170}
                        max={k === "size" ? 64 : k === "x" ? 1060 : 670}
                        value={block[k]}
                        onChange={(e) =>
                          updateBlock({
                            [k]: Math.max(
                              k === "size" ? 12 : k === "x" ? 60 : 170,
                              Math.min(k === "size" ? 64 : k === "x" ? 1060 : 670, Number(e.target.value)),
                            ),
                          })
                        }
                      />
                    </label>
                  ))}
                </div>
              </div>
            )}
          </fieldset>
        </aside>

        <div className="min-w-0 space-y-5">
          <div className="overflow-hidden rounded-2xl border border-border bg-white p-3 shadow-soft">
            <CertificateCanvas
              design={design}
              details={preview}
              selected={selected}
              onSelect={setSelected}
              onMove={editable ? move : undefined}
              showSignatureGuides
            />
          </div>
          <details className="rounded-2xl border border-border bg-card p-4">
            <summary className="cursor-pointer text-sm font-semibold text-primary">
              Vista previa de impresión y descarga PDF
            </summary>
            <div className="mt-4">
              <CertificateDocument design={design} details={preview} />
            </div>
          </details>
        </div>
      </div>

      <ConfirmDialog
        open={leaveConfirm}
        onOpenChange={setLeaveConfirm}
        title="¿Salir del editor sin guardar?"
        description="Tienes cambios realizados en esta plantilla. Si sales ahora, se perderán los cambios no guardados."
        confirmLabel="Salir sin guardar"
        destructive
        onConfirm={() => {
          setLeaveConfirm(false);
          setEditing(false);
        }}
      />
    </div>
  );
}
