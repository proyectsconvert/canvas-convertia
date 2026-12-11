import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Eraser, ImagePlus, PenLine, Plus, Star, Trash2, Type } from "lucide-react";
import { toast } from "sonner";
import { meQuery } from "@/lib/campus";
import { SIGNER_ROLE_SUGGESTIONS, type SavedSignature } from "@/lib/certificates";
import {
  createSavedSignature,
  deleteSavedSignature,
  fetchSavedSignatures,
  imageFileToSignaturePng,
  renderTypedSignaturePng,
  setDefaultSavedSignature,
} from "@/lib/saved-signatures";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfirmDialog, EmptyState } from "@/components/campus/UiPrimitives";

export function SavedSignaturesManager({
  onSelect,
  compact = false,
}: {
  onSelect?: (sig: SavedSignature) => void;
  compact?: boolean;
}) {
  const qc = useQueryClient();
  const { data: me } = useQuery(meQuery);
  const { data: saved = [], isLoading } = useQuery({
    queryKey: ["user-signatures"],
    queryFn: fetchSavedSignatures,
  });

  const [mode, setMode] = useState<"draw" | "upload" | "type">("draw");
  const [label, setLabel] = useState("Mi firma principal");
  const [signerName, setSignerName] = useState("");
  const [signerRole, setSignerRole] = useState("Supervisor de operaciones");
  const [typedText, setTypedText] = useState("");
  const [typedStyle, setTypedStyle] = useState<"editorial" | "script" | "executive">("script");
  const [uploadedPng, setUploadedPng] = useState<string | null>(null);
  const [removeBg, setRemoveBg] = useState(true);
  const [isDefault, setIsDefault] = useState(true);
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState<SavedSignature | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [canvasEmpty, setCanvasEmpty] = useState(true);

  useEffect(() => {
    if (me?.profile?.full_name && !signerName) {
      setSignerName(me.profile.full_name);
      setTypedText(me.profile.full_name);
    }
  }, [me?.profile?.full_name, signerName]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx) return;
    ctx.lineWidth = 3.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#16323a";
  }, [mode]);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      ((e.clientX - r.left) * e.currentTarget.width) / r.width,
      ((e.clientY - r.top) * e.currentTarget.height) / r.height,
    ] as const;
  };

  const clearCanvas = () => {
    const c = canvasRef.current;
    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    setCanvasEmpty(true);
  };

  async function handleFileUpload(file: File | undefined) {
    if (!file) return;
    try {
      const png = await imageFileToSignaturePng(file, removeBg);
      setUploadedPng(png);
      toast.success("Imagen de firma lista");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo cargar la imagen");
    }
  }

  async function saveNewSignature() {
    if (!signerName.trim() || !signerRole.trim()) {
      toast.error("Indica el nombre y el cargo institucional que aparecerán en el certificado");
      return;
    }
    let image = "";
    if (mode === "draw") {
      if (!canvasRef.current || canvasEmpty) {
        toast.error("Dibuja tu firma en el recuadro");
        return;
      }
      image = canvasRef.current.toDataURL("image/png");
    } else if (mode === "upload") {
      if (!uploadedPng) {
        toast.error("Carga primero una imagen de firma");
        return;
      }
      image = uploadedPng;
    } else {
      image = renderTypedSignaturePng(typedText || signerName, typedStyle);
    }

    setBusy(true);
    try {
      const created = await createSavedSignature({
        label: label.trim() || signerRole.trim(),
        signer_name: signerName.trim(),
        signer_role: signerRole.trim(),
        image,
        is_default: isDefault || saved.length === 0,
      });
      toast.success("Firma guardada en tu biblioteca");
      clearCanvas();
      setUploadedPng(null);
      qc.invalidateQueries({ queryKey: ["user-signatures"] });
      onSelect?.(created);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar la firma");
    } finally {
      setBusy(false);
    }
  }

  const typedPreview = mode === "type" ? renderTypedSignaturePng(typedText || signerName || "Tu Firma", typedStyle) : "";

  return (
    <div className={compact ? "space-y-5" : "grid gap-6 lg:grid-cols-[1.15fr_1fr]"}>
      {/* Create New Signature Studio */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
        <div className="mb-4">
          <p className="eyebrow text-primary">Estudio de firma</p>
          <h3 className="mt-1 text-base font-semibold">Crear o cargar una firma reutilizable</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Guarda tu firma con tu cargo real (por ejemplo, Supervisor de operaciones o Formador) para usarla en certificados individuales o firma masiva.
          </p>
        </div>

        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <label className="block text-xs font-semibold">
            Nombre que aparecerá en el certificado
            <Input
              className="mt-1"
              value={signerName}
              maxLength={120}
              onChange={(e) => setSignerName(e.target.value)}
              placeholder="Ej. Harold Sneider Álvarez"
            />
          </label>
          <label className="block text-xs font-semibold">
            Cargo / Rol institucional
            <Input
              className="mt-1"
              value={signerRole}
              maxLength={80}
              onChange={(e) => setSignerRole(e.target.value)}
              placeholder="Ej. Gerente de operaciones"
            />
          </label>
        </div>

        {/* Role Quick Pills */}
        <div className="mb-4">
          <span className="text-[11px] font-medium text-muted-foreground">Cargos frecuentes:</span>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {SIGNER_ROLE_SUGGESTIONS.map((role) => (
              <button
                key={role}
                type="button"
                onClick={() => setSignerRole(role)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  signerRole === role
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-band/60 text-muted-foreground hover:border-primary/40 hover:text-foreground"
                }`}
              >
                {role}
              </button>
            ))}
          </div>
        </div>

        <Tabs value={mode} onValueChange={(v) => setMode(v as "draw" | "upload" | "type")}>
          <TabsList className="mb-3 grid w-full grid-cols-3">
            <TabsTrigger value="draw" className="gap-1.5 text-xs">
              <PenLine className="h-3.5 w-3.5" /> Dibujar
            </TabsTrigger>
            <TabsTrigger value="upload" className="gap-1.5 text-xs">
              <ImagePlus className="h-3.5 w-3.5" /> Subir imagen
            </TabsTrigger>
            <TabsTrigger value="type" className="gap-1.5 text-xs">
              <Type className="h-3.5 w-3.5" /> Generar estilo
            </TabsTrigger>
          </TabsList>

          <TabsContent value="draw" className="space-y-2">
            <canvas
              ref={canvasRef}
              width={660}
              height={210}
              aria-label="Lienzo de firma"
              className="h-36 w-full touch-none rounded-xl border-2 border-dashed border-border bg-white"
              onPointerDown={(e) => {
                drawing.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                const ctx = e.currentTarget.getContext("2d");
                const [x, y] = point(e);
                ctx?.beginPath();
                ctx?.moveTo(x, y);
              }}
              onPointerMove={(e) => {
                if (!drawing.current) return;
                const ctx = e.currentTarget.getContext("2d");
                const [x, y] = point(e);
                ctx?.lineTo(x, y);
                ctx?.stroke();
                setCanvasEmpty(false);
              }}
              onPointerUp={() => (drawing.current = false)}
            />
            <div className="flex justify-end">
              <Button variant="ghost" size="sm" type="button" onClick={clearCanvas}>
                <Eraser className="h-3.5 w-3.5" /> Limpiar trazo
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="upload" className="space-y-3">
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-band/50 px-4 py-6 text-center transition-colors hover:border-primary/50 hover:bg-mint/30">
              <ImagePlus className="mb-2 h-6 w-6 text-primary" />
              <span className="text-xs font-semibold text-foreground">Selecciona una imagen PNG, JPG o WEBP</span>
              <span className="mt-0.5 text-[11px] text-muted-foreground">Fondo blanco o transparente recomendado</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  void handleFileUpload(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={removeBg} onChange={(e) => setRemoveBg(e.target.checked)} />
              Limpiar fondo blanco automáticamente para que luzca transparente
            </label>
            {uploadedPng && (
              <div className="rounded-xl border border-border bg-white p-3 text-center">
                <img src={uploadedPng} alt="Vista previa de firma cargada" className="mx-auto h-24 object-contain" />
              </div>
            )}
          </TabsContent>

          <TabsContent value="type" className="space-y-3">
            <Input
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder="Texto de tu firma"
              maxLength={60}
            />
            <div className="flex gap-2">
              {(
                [
                  { id: "script", label: "Caligráfica" },
                  { id: "executive", label: "Ejecutiva" },
                  { id: "editorial", label: "Clásica" },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setTypedStyle(st.id)}
                  className={`flex-1 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    typedStyle === st.id ? "border-primary bg-mint text-primary" : "border-border hover:bg-muted"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
            {typedPreview && (
              <div className="rounded-xl border border-border bg-white p-3 text-center">
                <img src={typedPreview} alt="Vista previa de firma generada" className="mx-auto h-24 object-contain" />
              </div>
            )}
          </TabsContent>
        </Tabs>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-center gap-3">
            <Input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Etiqueta (ej. Firma Gerencia)"
              className="h-9 w-48 text-xs"
            />
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
              Usar como predeterminada
            </label>
          </div>
          <Button disabled={busy} onClick={saveNewSignature}>
            <Plus className="h-4 w-4" />
            {busy ? "Guardando…" : "Guardar en mi biblioteca"}
          </Button>
        </div>
      </div>

      {/* Saved Signatures List */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <p className="eyebrow">Biblioteca personal</p>
            <h3 className="mt-1 text-base font-semibold">Mis firmas guardadas ({saved.length})</h3>
          </div>
        </div>

        {isLoading ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Cargando firmas…</p>
        ) : saved.length === 0 ? (
          <EmptyState
            compact
            icon={PenLine}
            title="Aún no tienes firmas guardadas"
            description="Crea una firma dibujada, tipográfica o sube una imagen para firmar certificados con 1 clic."
          />
        ) : (
          <div className="space-y-3">
            {saved.map((sig) => (
              <div
                key={sig.id}
                className={`rounded-xl border p-3.5 transition-colors ${
                  sig.is_default ? "border-primary/40 bg-mint/40" : "border-border bg-background"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-foreground">{sig.label}</span>
                      {sig.is_default && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground">
                          <Star className="h-2.5 w-2.5" /> Principal
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      <b className="text-foreground">{sig.signer_name}</b> · {sig.signer_role}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    {onSelect && (
                      <Button size="sm" variant="default" onClick={() => onSelect(sig)}>
                        <Check className="h-3.5 w-3.5" /> Usar
                      </Button>
                    )}
                    {!sig.is_default && (
                      <Button
                        size="sm"
                        variant="ghost"
                        title="Marcar como principal"
                        onClick={async () => {
                          await setDefaultSavedSignature(sig.id);
                          qc.invalidateQueries({ queryKey: ["user-signatures"] });
                          toast.success("Firma predeterminada actualizada");
                        }}
                      >
                        <Star className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                      aria-label={`Eliminar ${sig.label}`}
                      onClick={() => setToDelete(sig)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
                <div className="mt-2.5 rounded-lg border border-border bg-white px-3 py-2 text-center">
                  <img src={sig.image} alt={sig.label} className="mx-auto h-14 object-contain" />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="¿Eliminar firma guardada?"
        description={
          toDelete
            ? `Se quitará «${toDelete.label}» de tu biblioteca. Los certificados que ya firmaste con ella no se verán afectados.`
            : undefined
        }
        confirmLabel="Eliminar"
        destructive
        onConfirm={async () => {
          if (!toDelete) return;
          await deleteSavedSignature(toDelete.id);
          qc.invalidateQueries({ queryKey: ["user-signatures"] });
          toast.success("Firma eliminada");
          setToDelete(null);
        }}
      />
    </div>
  );
}
