import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Eraser, ImagePlus, PenLine, Save, Send, Star, Type } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { meQuery } from "@/lib/campus";
import { SIGNER_ROLE_SUGGESTIONS } from "@/lib/certificates";
import {
  createSavedSignature,
  fetchSavedSignatures,
  imageFileToSignaturePng,
  renderTypedSignaturePng,
} from "@/lib/saved-signatures";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Signature pad supporting saved signatures, freehand drawing, image upload, typed style, and custom signer role. */
export function SignaturePad({
  certificateId,
  kind,
  code,
  onSaved,
}: {
  certificateId: string;
  kind: "participante" | "responsable";
  code?: string;
  onSaved: () => void;
}) {
  const qc = useQueryClient();
  const { data: me } = useQuery(meQuery);
  const { data: saved = [] } = useQuery({
    queryKey: ["user-signatures"],
    queryFn: fetchSavedSignatures,
  });

  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [mode, setMode] = useState<"saved" | "draw" | "upload" | "type">("draw");
  const [selectedSavedId, setSelectedSavedId] = useState<string>("");
  const [empty, setEmpty] = useState(true);
  const [uploadedPng, setUploadedPng] = useState<string | null>(null);
  const [typedText, setTypedText] = useState("");
  const [signerName, setSignerName] = useState("");
  const [signerRole, setSignerRole] = useState(kind === "participante" ? "Participante" : "Formador");
  const [saveToLibrary, setSaveToLibrary] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (me?.profile?.full_name && !signerName) {
      setSignerName(me.profile.full_name);
      setTypedText(me.profile.full_name);
    }
  }, [me?.profile?.full_name, signerName]);

  useEffect(() => {
    if (saved.length > 0 && !selectedSavedId) {
      const def = saved.find((s) => s.is_default) ?? saved[0];
      if (!def) return;
      setSelectedSavedId(def.id);
      setMode("saved");
      if (kind === "responsable") {
        setSignerName(def.signer_name);
        setSignerRole(def.signer_role);
      }
    }
  }, [saved, selectedSavedId, kind]);

  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.lineWidth = 3;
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

  const clear = () => {
    const c = ref.current;
    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    setEmpty(true);
  };

  const selectedSaved = saved.find((s) => s.id === selectedSavedId);

  async function save() {
    let image = "";
    if (mode === "saved") {
      if (!selectedSaved) return;
      image = selectedSaved.image;
    } else if (mode === "draw") {
      if (!ref.current || empty) return;
      image = ref.current.toDataURL("image/png");
    } else if (mode === "upload") {
      if (!uploadedPng) return;
      image = uploadedPng;
    } else {
      image = renderTypedSignaturePng(typedText || signerName || "Firma", "script");
    }

    setBusy(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id ?? "";
      const finalName = kind === "participante" ? undefined : signerName.trim() || undefined;
      const finalRole = kind === "participante" ? undefined : signerRole.trim() || "Responsable de formación";

      const { error } = await supabase.from("certificate_signatures").insert({
        certificate_id: certificateId,
        signer_id: uid,
        kind,
        image,
        ...(finalName ? { signer_name: finalName } : {}),
        ...(finalRole ? { signer_role: finalRole } : {}),
      });
      if (error) {
        toast.error(/duplicate/i.test(error.message) ? "Ya firmaste este certificado" : error.message);
        return;
      }

      if (mode !== "saved" && saveToLibrary) {
        try {
          await createSavedSignature({
            label: finalRole ? `Firma · ${finalRole}` : "Mi firma",
            signer_name: finalName || me?.profile?.full_name || "Firmante",
            signer_role: finalRole || "Participante",
            image,
            is_default: saved.length === 0,
          });
          qc.invalidateQueries({ queryKey: ["user-signatures"] });
        } catch {
          // Saving to library is optional convenience
        }
      }

      toast.success("Firma guardada en el certificado");
      clear();
      onSaved();
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (!code) return;
    const url = `${window.location.origin}/verificar/${encodeURIComponent(code)}`;
    const text = `Certificado firmado · código ${code}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Certificado", text, url });
      } catch {
        /* cancelled */
      }
      return;
    }
    window.location.href = `mailto:?subject=${encodeURIComponent(text)}&body=${encodeURIComponent(`Puedes verificar y descargar el certificado aquí: ${url}`)}`;
  }

  const canSubmit =
    !busy &&
    ((mode === "saved" && !!selectedSaved) ||
      (mode === "draw" && !empty) ||
      (mode === "upload" && !!uploadedPng) ||
      (mode === "type" && (typedText || signerName).trim().length > 1));

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-soft">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold text-primary">
          <PenLine className="h-4 w-4" />
          {kind === "participante" ? "Firma como participante" : "Firmar certificado como responsable"}
        </p>
        <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-band/70 p-1 text-xs">
          {saved.length > 0 && (
            <button
              type="button"
              onClick={() => setMode("saved")}
              className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${mode === "saved" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
            >
              Guardadas ({saved.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setMode("draw")}
            className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${mode === "draw" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
          >
            Dibujar
          </button>
          <button
            type="button"
            onClick={() => setMode("upload")}
            className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${mode === "upload" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
          >
            Subir imagen
          </button>
          <button
            type="button"
            onClick={() => setMode("type")}
            className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${mode === "type" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
          >
            Generar
          </button>
        </div>
      </div>

      {/* Custom Name & Role for Responsables */}
      {kind === "responsable" && (
        <div className="space-y-2 rounded-xl border border-border bg-band/40 p-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-semibold">
              Nombre del firmante
              <Input
                className="mt-1 h-9 bg-card"
                value={signerName}
                maxLength={120}
                onChange={(e) => setSignerName(e.target.value)}
                placeholder="Ej. Harold Sneider Álvarez"
              />
            </label>
            <label className="block text-xs font-semibold">
              Cargo / Rol a mostrar
              <Input
                className="mt-1 h-9 bg-card"
                value={signerRole}
                maxLength={80}
                onChange={(e) => setSignerRole(e.target.value)}
                placeholder="Ej. Supervisor de operaciones"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-1">
            {SIGNER_ROLE_SUGGESTIONS.slice(0, 6).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setSignerRole(r)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  signerRole === r ? "bg-primary text-primary-foreground" : "border border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      )}

      {mode === "saved" && saved.length > 0 && (
        <div className="grid gap-2.5 sm:grid-cols-2">
          {saved.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setSelectedSavedId(s.id);
                if (kind === "responsable") {
                  setSignerName(s.signer_name);
                  setSignerRole(s.signer_role);
                }
              }}
              className={`rounded-xl border p-3 text-left transition-all ${
                selectedSavedId === s.id
                  ? "border-primary bg-mint/50 ring-2 ring-primary/30"
                  : "border-border bg-background hover:border-primary/40"
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-semibold">{s.label}</span>
                {selectedSavedId === s.id ? (
                  <Check className="h-4 w-4 text-primary" />
                ) : s.is_default ? (
                  <Star className="h-3.5 w-3.5 text-warning" />
                ) : null}
              </div>
              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                {s.signer_name} · {s.signer_role}
              </p>
              <div className="mt-2 rounded-lg border border-border bg-white p-1.5">
                <img src={s.image} alt={s.label} className="mx-auto h-12 object-contain" />
              </div>
            </button>
          ))}
        </div>
      )}

      {mode === "draw" && (
        <canvas
          ref={ref}
          width={660}
          height={210}
          aria-label="Área de firma"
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
            setEmpty(false);
          }}
          onPointerUp={() => (drawing.current = false)}
        />
      )}

      {mode === "upload" && (
        <div className="space-y-2.5">
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-band/40 py-5 text-center hover:border-primary/50">
            <ImagePlus className="mb-1.5 h-5 w-5 text-primary" />
            <span className="text-xs font-semibold">Cargar imagen de firma (PNG, JPG, WEBP)</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                try {
                  setUploadedPng(await imageFileToSignaturePng(f, true));
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "No se pudo procesar la imagen");
                }
              }}
            />
          </label>
          {uploadedPng && (
            <div className="rounded-xl border border-border bg-white p-2 text-center">
              <img src={uploadedPng} alt="Firma cargada" className="mx-auto h-20 object-contain" />
            </div>
          )}
        </div>
      )}

      {mode === "type" && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2">
            <Type className="h-4 w-4 text-muted-foreground" />
            <Input
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder="Escribe tu firma"
              maxLength={60}
            />
          </div>
          <div className="rounded-xl border border-border bg-white p-2 text-center">
            <img
              src={renderTypedSignaturePng(typedText || signerName || "Firma", "script")}
              alt="Firma generada"
              className="mx-auto h-20 object-contain"
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        {mode !== "saved" ? (
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <input type="checkbox" checked={saveToLibrary} onChange={(e) => setSaveToLibrary(e.target.checked)} />
            Guardar en mi biblioteca para próximos certificados
          </label>
        ) : (
          <span className="text-xs text-muted-foreground">Se aplicará la firma seleccionada</span>
        )}
        <div className="flex flex-wrap gap-2">
          {mode === "draw" && (
            <Button variant="outline" size="sm" onClick={clear}>
              <Eraser className="h-3.5 w-3.5" /> Borrar
            </Button>
          )}
          <Button size="sm" disabled={!canSubmit} onClick={save}>
            <Save className="h-3.5 w-3.5" /> {busy ? "Firmando…" : "Aplicar firma"}
          </Button>
          {code && (
            <Button variant="outline" size="sm" onClick={send}>
              <Send className="h-3.5 w-3.5" /> Enviar
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
