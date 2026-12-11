import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Film,
  Layers,
  LoaderCircle,
  Sparkles,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { generateDraft, type AiDraft } from "@/lib/ai.functions";
import { certificateTemplatesQuery, documentsQuery, meQuery, ROLES, ROLE_LABEL } from "@/lib/campus";
import { PRESET_TEMPLATES } from "@/lib/certificates";
import { useActiveCampaign, matchesCampaign } from "@/lib/active-campaign";
import { useInstitution } from "@/lib/institution";
import {
  ACCEPT,
  extractText,
  formatBytes,
  inferMime,
  isAudioOrVideo,
  isMedia,
  maxBytesFor,
} from "@/lib/extract";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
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

export type WizardExtraOptions = {
  attachedDocIds: string[];
  generateStudyDeck: boolean;
  variantCount: 3 | 4;
  cardsPerVariant: number;
  certificateTemplateId?: string | null;
  certificateHours?: number;
  passScore?: number;
  assignRoles: string[];
};

const RESOURCE_CARDS = [
  {
    id: "course",
    label: "Curso completo",
    desc: "Módulos, lecciones prácticas, archivos de repaso y evaluación final.",
    icon: BookOpen,
  },
  {
    id: "certification",
    label: "Certificación",
    desc: "Programa completo con examen formal y diploma verificable.",
    icon: Award,
  },
  {
    id: "quiz",
    label: "Quiz rápido",
    desc: "Evaluación puntual sobre manuales o actualizaciones recientes.",
    icon: ClipboardCheck,
  },
  {
    id: "test",
    label: "Examen de conocimiento",
    desc: "Prueba diagnóstica o de validación con explicaciones.",
    icon: Layers,
  },
] as const;

export function CourseAiWizard({
  initialKind = "course",
  onClose,
  onDraft,
}: {
  initialKind?: string;
  onClose: () => void;
  onDraft: (
    draft: AiDraft,
    kind: string,
    context: string,
    ids: string[],
    text: string,
    extra: WizardExtraOptions,
  ) => Promise<void>;
}) {
  const { data: docs = [] } = useQuery(documentsQuery);
  const { data: templates = [] } = useQuery(certificateTemplatesQuery);
  const { data: me } = useQuery(meQuery);
  const { tenant, tenantId, identity } = useInstitution();
  const active = useActiveCampaign();
  const qc = useQueryClient();
  const gen = useServerFn(generateDraft);
  const reduced = useReducedMotion();

  const [step, setStep] = useState(0);
  const [kind, setKind] = useState(initialKind);
  const [audience, setAudience] = useState("");
  const [goal, setGoal] = useState("");
  const [challenges, setChallenges] = useState("");
  const [instructions, setInstructions] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [attachedMediaIds, setAttachedMediaIds] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [count, setCount] = useState(8);
  const [difficulty, setDifficulty] = useState<"básica" | "media" | "avanzada">("media");
  const [wantStudyDeck, setWantStudyDeck] = useState(true);
  const [variantCount, setVariantCount] = useState<3 | 4>(4);
  const [cardsPerVariant, setCardsPerVariant] = useState(4);
  const [skipDeckDialog, setSkipDeckDialog] = useState(false);
  const [certTemplateId, setCertTemplateId] = useState("");
  const [certHours, setCertHours] = useState(4);
  const [passScore, setPassScore] = useState(80);
  const [assignRoles, setAssignRoles] = useState<string[]>(["asesor"]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  const context = `Destinatarios: ${audience}\nObjetivos: ${goal}\nRetos: ${challenges}\nIndicaciones: ${instructions}`;
  const sources = docs.filter((d) => d.tenant_id === tenantId && matchesCampaign(active, d.campaign_id));
  const tenantCerts = templates.filter((t) => !t.tenant_id || t.tenant_id === tenantId);
  const extraCertPresets = PRESET_TEMPLATES.filter(
    (p) => !tenantCerts.some((t) => t.name.toLowerCase() === p.name.toLowerCase()),
  );
  const assignableRoles = ROLES.filter((r) => r !== "owner" && r !== "super_admin");

  async function resolveSelectedTemplateId(): Promise<string | null> {
    if (!certTemplateId) return null;
    if (!certTemplateId.startsWith("preset:")) return certTemplateId;
    const preset = PRESET_TEMPLATES.find((p) => p.key === certTemplateId.slice(7));
    if (!preset || !me || !tenantId) return null;
    const res = await supabase
      .from("certificate_templates")
      .insert({
        name: preset.name,
        design: { ...preset.design, identity, institutionName: tenant?.system_name ?? "" } as unknown as import("@/integrations/supabase/types").Json,
        tenant_id: tenantId,
        created_by: me.id,
      })
      .select("id")
      .single();
    if (res.error) return null;
    qc.invalidateQueries({ queryKey: ["certificate-templates"] });
    return res.data.id;
  }

  const selectedDocs = sources.filter((d) => ids.includes(d.id));
  const totalChars =
    selectedDocs.reduce((sum, d) => sum + (d.extracted_text?.length ?? 0), 0) + text.trim().length;
  const charsPct = Math.min(100, Math.round((totalChars / 200_000) * 100));

  async function upload(files: FileList | File[] | null) {
    const list = files ? Array.from(files) : [];
    if (!list.length || !me || !tenantId) return;
    setUploading(true);
    try {
      for (const f of list) {
        if (f.size > maxBytesFor(f.name)) {
          throw new Error(
            `${f.name}: supera ${isAudioOrVideo(f.name) ? "100 MB" : "25 MB"}`,
          );
        }
        const mime = inferMime(f);
        const extracted = await extractText(f);
        const path = `${active || "global"}/${crypto.randomUUID()}-${f.name.replace(/[^\w.-]/g, "_")}`;
        const up = await supabase.storage
          .from("documents")
          .upload(path, f, mime ? { contentType: mime } : {});
        if (up.error) throw up.error;
        const row = await supabase
          .from("documents")
          .insert({
            title: f.name.replace(/\.[^.]+$/, "").slice(0, 200),
            topic: "Material de curso",
            extracted_text: extracted,
            file_path: path,
            mime,
            size_bytes: f.size,
            campaign_id: active || null,
            tenant_id: tenantId,
            created_by: me.id,
          })
          .select("id")
          .single();
        if (row.error) {
          await supabase.storage.from("documents").remove([path]);
          throw row.error;
        }
        if (extracted.trim()) {
          setIds((prev) => [...new Set([...prev, row.data.id])]);
        }
        // Also keep it in attached review materials so learners can inspect slides/videos/docs before the quiz
        setAttachedMediaIds((prev) => [...new Set([...prev, row.data.id])]);
        toast.success(
          extracted.trim()
            ? `${f.name}: cargado para IA y como material de repaso`
            : `${f.name}: cargado como material de apoyo/repaso`,
        );
      }
      await qc.invalidateQueries({ queryKey: ["documents"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo subir");
    } finally {
      setUploading(false);
    }
  }

  async function run(forceEnableDeck = false) {
    const includeDeck = forceEnableDeck || wantStudyDeck;
    if (!includeDeck && !skipDeckDialog) {
      setSkipDeckDialog(true);
      return;
    }
    setSkipDeckDialog(false);
    setBusy(true);
    setError("");
    setStep(2);
    try {
      const selected = ids.filter((id) => sources.some((d) => d.id === id && d.extracted_text.trim()));
      const allAttached = [...new Set([...attachedMediaIds, ...ids])].filter((id) =>
        sources.some((d) => d.id === id),
      );
      const draft = await gen({
        data: {
          documentIds: selected,
          type: kind === "quiz" || kind === "test" ? "quiz" : "course",
          count,
          difficulty,
          context,
          manualText: text,
          campaignId: active || null,
          tenantId: tenantId ?? null,
          existingQuestions: [],
        },
      });
      const resolvedTplId = await resolveSelectedTemplateId();
      await onDraft(draft, kind, context, selected, text, {
        attachedDocIds: allAttached,
        generateStudyDeck: includeDeck,
        variantCount,
        cardsPerVariant,
        certificateTemplateId: resolvedTplId,
        certificateHours: kind === "certification" ? certHours : 0,
        passScore,
        assignRoles,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo generar");
      setStep(1);
    } finally {
      setBusy(false);
    }
  }

  const canGenerateNow =
    !busy &&
    !uploading &&
    (selectedDocs.some((d) => d.extracted_text.trim()) || text.trim().length >= 20);

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[92vh] w-[96vw] max-w-3xl overflow-auto">
        <DialogTitle className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-primary" /> Crear experiencia de aprendizaje con IA
        </DialogTitle>
        <DialogDescription>
          {
            [
              "Define qué quieres construir y el objetivo formativo",
              "Carga o selecciona tus archivos (PDF, Word, PPTX, Excel, videos, audios) para generar todo",
              "Generando curso, preguntas y material interactivo…",
            ][step]
          }
        </DialogDescription>

        {/* Stepper */}
        <ol className="mb-3 grid grid-cols-3 gap-2">
          {["1. Propósito", "2. Archivos e IA", "3. Construcción"].map((label, i) => (
            <li
              key={label}
              className={`rounded-xl border px-3 py-2 text-center text-xs font-semibold transition-colors ${
                i === step
                  ? "border-primary bg-mint text-primary"
                  : i < step
                    ? "border-success/30 bg-success-soft/60 text-success"
                    : "border-border bg-band/50 text-muted-foreground"
              }`}
            >
              {label}
            </li>
          ))}
        </ol>

        {step === 0 && (
          <div className="space-y-4">
            <div>
              <span className="text-xs font-semibold text-foreground">¿Qué deseas crear?</span>
              <div className="mt-2 grid gap-2.5 sm:grid-cols-2">
                {RESOURCE_CARDS.map((card) => {
                  const Icon = card.icon;
                  const activeCard = kind === card.id;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => setKind(card.id)}
                      className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all ${
                        activeCard
                          ? "border-primary bg-mint/60 ring-2 ring-primary/25"
                          : "border-border bg-card hover:border-primary/40"
                      }`}
                    >
                      <span
                        className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${
                          activeCard ? "bg-primary text-primary-foreground" : "bg-band text-primary"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span>
                        <strong className="block text-sm font-semibold">{card.label}</strong>
                        <small className="text-xs text-muted-foreground">{card.desc}</small>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {kind === "certification" && (
              <div className="grid gap-3 rounded-xl border border-primary/20 bg-mint/40 p-3.5 sm:grid-cols-3">
                <label className="block text-xs font-semibold">
                  Plantilla de certificado
                  <select
                    className="mt-1 h-9 w-full rounded-lg border border-input bg-card px-2 text-xs"
                    value={certTemplateId}
                    onChange={(e) => setCertTemplateId(e.target.value)}
                  >
                    <option value="">Predeterminada</option>
                    {tenantCerts.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                    {extraCertPresets.length > 0 && (
                      <optgroup label="Plantillas profesionales">
                        {extraCertPresets.map((p) => (
                          <option key={p.key} value={`preset:${p.key}`}>
                            ★ {p.name} ({p.design.signatureSlots} firma{p.design.signatureSlots === 1 ? "" : "s"})
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </label>
                <label className="block text-xs font-semibold">
                  Horas certificadas
                  <Input
                    type="number"
                    min={0.5}
                    max={500}
                    step={0.5}
                    className="mt-1 h-9 bg-card"
                    value={certHours}
                    onChange={(e) => setCertHours(Number(e.target.value) || 1)}
                  />
                </label>
                <label className="block text-xs font-semibold">
                  Nota mínima (%)
                  <Input
                    type="number"
                    min={50}
                    max={100}
                    className="mt-1 h-9 bg-card"
                    value={passScore}
                    onChange={(e) => setPassScore(Math.max(50, Math.min(100, Number(e.target.value) || 80)))}
                  />
                </label>
              </div>
            )}

            {/* Multi-Role Assignment Selector during creation */}
            <div className="rounded-xl border border-border bg-band/40 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold">¿A qué roles asignar este contenido? (1 o más)</span>
                <div className="flex gap-2 text-[11px] font-semibold text-primary">
                  <button type="button" onClick={() => setAssignRoles(assignableRoles)} className="hover:underline">
                    Todos los operativos
                  </button>
                  <button type="button" onClick={() => setAssignRoles([])} className="text-muted-foreground hover:underline">
                    Ninguno por ahora
                  </button>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {assignableRoles.map((r) => {
                  const on = assignRoles.includes(r);
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() =>
                        setAssignRoles((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]))
                      }
                      className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                        on
                          ? "bg-primary text-primary-foreground"
                          : "border border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
                      }`}
                    >
                      {on ? "✓ " : ""}
                      {ROLE_LABEL[r] ?? r}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                Owner y Súper administrador quedan excluidos de recibir cursos personales (mantienen control total en Gestión).
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold">
                ¿A quién va dirigido?
                <Input
                  className="mt-1"
                  placeholder="Ej. Asesores nuevos de atención telefónica"
                  value={audience}
                  onChange={(e) => setAudience(e.target.value)}
                />
              </label>
              <label className="block text-xs font-semibold">
                Retos o situaciones reales
                <Input
                  className="mt-1"
                  placeholder="Ej. Manejo de objeciones, verificación de identidad"
                  value={challenges}
                  onChange={(e) => setChallenges(e.target.value)}
                />
              </label>
            </div>

            <label className="block text-xs font-semibold">
              Objetivos de aprendizaje *
              <Textarea
                aria-label="Objetivos de aprendizaje"
                className="mt-1 min-h-20"
                placeholder="Describe qué debe saber o hacer el participante al terminar este contenido…"
                value={goal}
                onChange={(e) => setGoal(e.target.value)}
              />
            </label>

            <label className="block text-xs font-semibold">
              Tono e indicaciones adicionales (opcional)
              <Textarea
                className="mt-1 min-h-16"
                placeholder="Ej. Lenguaje claro y práctico, ejemplos cotidianos, enfoque en calidad…"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
              />
            </label>

            <Button className="w-full" disabled={!goal.trim()} onClick={() => setStep(1)}>
              Continuar a archivos y fuentes <ArrowRight className="h-4 w-4" />
            </Button>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            {/* Drag & Drop Universal File Upload */}
            {me?.permissions.has("upload") && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  void upload(e.dataTransfer.files);
                }}
                className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
                  dragging ? "border-primary bg-mint/60" : "border-border bg-band/40 hover:border-primary/40"
                }`}
              >
                <label className="flex cursor-pointer flex-col items-center gap-1.5">
                  <Upload className="h-5 w-5 text-primary" />
                  <span className="text-xs font-semibold text-foreground">
                    {uploading
                      ? "Subiendo y procesando archivos…"
                      : "Sube archivos desde tu PC (PDF, Word, PPTX, Excel, TXT, videos o audios)"}
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    Los textos alimentan a la IA y además quedan adjuntos para que el estudiante repase antes del quiz.
                  </span>
                  <input
                    aria-label="Cargar fuentes"
                    type="file"
                    multiple
                    accept={ACCEPT}
                    disabled={uploading}
                    className="hidden"
                    onChange={(e) => {
                      void upload(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
              </div>
            )}

            {/* Existing Library Picker */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <span className="font-semibold">Biblioteca disponible ({sources.length})</span>
                <span className="font-mono-ui text-muted-foreground">
                  Cobertura IA: {totalChars.toLocaleString()} / 200.000 chars ({charsPct}%)
                </span>
              </div>
              <div className="max-h-48 divide-y divide-border overflow-auto rounded-xl border border-border bg-card">
                {sources.length === 0 ? (
                  <p className="p-4 text-center text-xs text-muted-foreground">
                    Sin documentos en esta campaña. Sube uno arriba o pega el contenido abajo.
                  </p>
                ) : (
                  sources.map((d) => {
                    const hasText = d.extracted_text.trim().length > 0;
                    const checkedForAi = ids.includes(d.id);
                    const checkedForRepaso = attachedMediaIds.includes(d.id);
                    const isChecked = hasText ? checkedForAi : checkedForRepaso;
                    return (
                      <label
                        key={d.id}
                        className={`flex cursor-pointer items-center gap-3 px-3.5 py-2.5 text-xs transition-colors hover:bg-band/50 ${
                          isChecked ? "bg-mint/40" : ""
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="accent-primary"
                          checked={isChecked}
                          onChange={() => {
                            if (hasText) {
                              setIds((prev) =>
                                prev.includes(d.id) ? prev.filter((x) => x !== d.id) : [...prev, d.id],
                              );
                            }
                            setAttachedMediaIds((prev) =>
                              prev.includes(d.id) ? prev.filter((x) => x !== d.id) : [...prev, d.id],
                            );
                          }}
                        />
                        {isMedia(d.file_path || "") ? (
                          <Film className="h-4 w-4 shrink-0 text-info" />
                        ) : (
                          <FileText className="h-4 w-4 shrink-0 text-primary" />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold text-foreground">{d.title}</span>
                          <small className="text-muted-foreground">
                            {hasText
                              ? `${d.extracted_text.length.toLocaleString()} caracteres · Alimenta IA y repaso`
                              : `Multimedia (${formatBytes(d.size_bytes) || "archivo"}) · Se adjunta para repaso previo`}
                          </small>
                        </span>
                        {isChecked && <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" />}
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            <label className="block text-xs font-semibold">
              Notas adicionales o transcripción (opcional si seleccionaste documentos con texto)
              <Textarea
                aria-label="Información manual"
                className="mt-1 min-h-24"
                value={text}
                maxLength={160000}
                placeholder="Pega aquí guiones, políticas, transcripción de videos o puntos clave adicionales…"
                onChange={(e) => setText(e.target.value)}
              />
            </label>

            <div className="grid gap-3 rounded-xl border border-border bg-band/40 p-3.5 sm:grid-cols-3">
              <label className="text-xs font-semibold">
                Preguntas del examen
                <Input
                  aria-label="Cantidad de preguntas"
                  type="number"
                  min={1}
                  max={40}
                  className="mt-1 h-9 bg-card"
                  value={count}
                  onChange={(e) => setCount(Math.max(1, Math.min(40, Number(e.target.value) || 5)))}
                />
              </label>
              <label className="text-xs font-semibold">
                Dificultad
                <select
                  className="mt-1 h-9 w-full rounded-lg border border-input bg-card px-2 text-xs"
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}
                >
                  <option value="básica">Básica</option>
                  <option value="media">Media</option>
                  <option value="avanzada">Avanzada</option>
                </select>
              </label>
              <label className="text-xs font-semibold">
                Variantes de repaso IA
                <select
                  disabled={!wantStudyDeck}
                  className="mt-1 h-9 w-full rounded-lg border border-input bg-card px-2 text-xs disabled:opacity-50"
                  value={variantCount}
                  onChange={(e) => setVariantCount((Number(e.target.value) === 4 ? 4 : 3) as 3 | 4)}
                >
                  <option value={3}>3 variantes distintas ({3 * cardsPerVariant} tarjetas)</option>
                  <option value={4}>4 variantes distintas ({4 * cardsPerVariant} tarjetas)</option>
                </select>
              </label>
              <label className="flex items-start gap-2.5 rounded-xl border border-primary/25 bg-mint/60 p-3 text-xs text-foreground sm:col-span-3">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-primary"
                  checked={wantStudyDeck}
                  onChange={(e) => setWantStudyDeck(e.target.checked)}
                />
                <span>
                  <b className="text-deep">Activar contenido interactivo de repaso para todos los participantes</b>
                  <span className="mt-0.5 block text-muted-foreground">
                    Se generan {variantCount} variantes visuales distintas de inmediato y se guardan para toda la operación. Cada agente verá rutas diferentes y al volver a entrar rotará a otra variante sin ver las preguntas reales del examen.
                  </span>
                </span>
              </label>
              {wantStudyDeck && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground sm:col-span-3">
                  <span>Tarjetas por variante:</span>
                  {[3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setCardsPerVariant(n)}
                      className={`rounded-full px-2.5 py-0.5 font-semibold ${
                        cardsPerVariant === n ? "bg-primary text-primary-foreground" : "border border-border bg-card"
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {error && (
              <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                {error}
              </p>
            )}

            <div className="flex justify-between gap-2">
              <Button variant="outline" onClick={() => setStep(0)}>
                <ArrowLeft className="h-4 w-4" /> Anterior
              </Button>
              <Button disabled={!canGenerateNow} onClick={() => void run(false)}>
                <Sparkles className="h-4 w-4" /> Generar experiencia completa
              </Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div role="status" className="grid min-h-64 place-content-center gap-4 text-center">
            <motion.div
              animate={reduced ? {} : { rotate: 360 }}
              transition={{ duration: 2.5, repeat: Infinity, ease: "linear" }}
            >
              <LoaderCircle className="mx-auto h-12 w-12 text-primary" />
            </motion.div>
            <div>
              <h3 className="text-lg font-semibold">Construyendo tu contenido con IA…</h3>
              <p className="mt-1 max-w-md text-xs text-muted-foreground">
                Analizando tus archivos, redactando módulos, lecciones, preguntas de evaluación y preparando las variantes interactivas de repaso para todo el equipo.
              </p>
            </div>
          </div>
        )}
      </DialogContent>

      <AlertDialog open={skipDeckDialog} onOpenChange={setSkipDeckDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Continuar sin contenido interactivo de repaso?</AlertDialogTitle>
            <AlertDialogDescription>
              Dejaste desactivada la generación del contenido interactivo de repaso. Si continúas así, los agentes no tendrán tarjetas visuales ni práctica interactiva estilo Duolingo para este curso o quiz. ¿Estás de acuerdo en continuar sin generarlo?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-wrap gap-2">
            <AlertDialogCancel>Volver</AlertDialogCancel>
            <Button
              variant="outline"
              onClick={() => {
                setSkipDeckDialog(false);
                setWantStudyDeck(true);
                void run(true);
              }}
            >
              <Sparkles className="h-4 w-4 text-primary" /> Activar y generar ({variantCount} variantes)
            </Button>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                setSkipDeckDialog(false);
                setBusy(true);
                setError("");
                setStep(2);
                const selected = ids.filter((id) => sources.some((d) => d.id === id && d.extracted_text.trim()));
                const allAttached = [...new Set([...attachedMediaIds, ...ids])].filter((id) =>
                  sources.some((d) => d.id === id),
                );
                gen({
                  data: {
                    documentIds: selected,
                    type: kind === "quiz" || kind === "test" ? "quiz" : "course",
                    count,
                    difficulty,
                    context,
                    manualText: text,
                    campaignId: active || null,
                    tenantId: tenantId ?? null,
                    existingQuestions: [],
                  },
                })
                  .then(async (draft) => {
                    const resolvedTplId = await resolveSelectedTemplateId();
                    return onDraft(draft, kind, context, selected, text, {
                      attachedDocIds: allAttached,
                      generateStudyDeck: false,
                      variantCount,
                      cardsPerVariant,
                      certificateTemplateId: resolvedTplId,
                      certificateHours: kind === "certification" ? certHours : 0,
                      passScore,
                      assignRoles,
                    });
                  })
                  .catch((err) => {
                    setError(err instanceof Error ? err.message : "No se pudo generar");
                    setStep(1);
                  })
                  .finally(() => setBusy(false));
              }}
            >
              Sí, continuar sin repaso
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
