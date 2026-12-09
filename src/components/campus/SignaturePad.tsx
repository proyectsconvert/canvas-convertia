import { useEffect, useRef, useState } from "react";
import { Eraser, PenLine, Save, Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

/** Freehand signature pad; saves a PNG through RLS-protected certificate_signatures. */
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
  const ref = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [empty, setEmpty] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#16323a";
  }, []);
  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) * e.currentTarget.width) / r.width, ((e.clientY - r.top) * e.currentTarget.height) / r.height] as const;
  };
  const clear = () => {
    const c = ref.current;
    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    setEmpty(true);
  };
  async function save() {
    if (!ref.current || empty) return;
    setBusy(true);
    const { data: auth } = await supabase.auth.getUser();
    const { error } = await supabase.from("certificate_signatures").insert({
      certificate_id: certificateId,
      signer_id: auth.user?.id ?? "",
      kind,
      image: ref.current.toDataURL("image/png"),
    });
    setBusy(false);
    if (error) {
      toast.error(/duplicate/i.test(error.message) ? "Ya firmaste este certificado" : error.message);
      return;
    }
    toast.success("Firma guardada en el certificado");
    clear();
    onSaved();
  }
  async function send() {
    if (!code) return;
    const url = `${window.location.origin}/verificar/${encodeURIComponent(code)}`;
    const text = `Certificado firmado · código ${code}`;
    if (navigator.share) {
      try { await navigator.share({ title: "Certificado", text, url }); } catch { /* cancelled */ }
      return;
    }
    window.location.href = `mailto:?subject=${encodeURIComponent(text)}&body=${encodeURIComponent(`Puedes verificar y descargar el certificado aquí: ${url}`)}`;
  }
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-primary">
        <PenLine className="h-4 w-4" />
        {kind === "participante" ? "Firma como participante" : "Firma como responsable de formación"}
      </p>
      <canvas
        ref={ref}
        width={660}
        height={210}
        aria-label="Área de firma"
        className="h-36 w-full touch-none rounded-lg border border-dashed border-border bg-background"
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
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={clear}><Eraser />Borrar</Button>
        <Button size="sm" disabled={empty || busy} onClick={save}><Save />{busy ? "Guardando…" : "Guardar firma"}</Button>
        {code && <Button variant="outline" size="sm" onClick={send}><Send />Enviar</Button>}
      </div>
    </div>
  );
}
