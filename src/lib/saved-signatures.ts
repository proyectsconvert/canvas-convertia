import { supabase } from "@/integrations/supabase/client";
import type { SavedSignature } from "@/lib/certificates";

const LOCAL_KEY = "campus-vivo-saved-signatures:v1";

function readLocal(userId: string): SavedSignature[] {
  try {
    const raw = localStorage.getItem(`${LOCAL_KEY}:${userId}`);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function writeLocal(userId: string, list: SavedSignature[]) {
  try {
    localStorage.setItem(`${LOCAL_KEY}:${userId}`, JSON.stringify(list));
  } catch {
    // storage quota ignored
  }
}

/** Loads the current user's saved signatures from DB (with automatic local fallback if migration isn't applied yet). */
export async function fetchSavedSignatures(): Promise<SavedSignature[]> {
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return [];

  const sb = supabase as any;
  const r = await sb
    .from("user_signatures")
    .select("*")
    .eq("user_id", uid)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: false });

  if (!r.error && Array.isArray(r.data)) {
    const rows = r.data as SavedSignature[];
    writeLocal(uid, rows);
    return rows;
  }
  return readLocal(uid);
}

export async function createSavedSignature(input: {
  label: string;
  signer_name: string;
  signer_role: string;
  image: string;
  is_default?: boolean;
}): Promise<SavedSignature> {
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) throw new Error("Sesión requerida");

  const sb = supabase as any;
  if (input.is_default) {
    await sb.from("user_signatures").update({ is_default: false }).eq("user_id", uid);
  }
  const r = await sb
    .from("user_signatures")
    .insert({
      user_id: uid,
      label: input.label.trim().slice(0, 80),
      signer_name: input.signer_name.trim().slice(0, 120),
      signer_role: input.signer_role.trim().slice(0, 80),
      image: input.image,
      is_default: !!input.is_default,
    })
    .select("*")
    .single();

  if (!r.error && r.data) {
    return r.data as SavedSignature;
  }

  // Fallback to localStorage if table not migrated yet
  const local = readLocal(uid);
  const next: SavedSignature = {
    id: crypto.randomUUID(),
    label: input.label.trim().slice(0, 80),
    signer_name: input.signer_name.trim().slice(0, 120),
    signer_role: input.signer_role.trim().slice(0, 80),
    image: input.image,
    is_default: input.is_default || local.length === 0,
    created_at: new Date().toISOString(),
  };
  const merged = [
    next,
    ...local.map((s) => (next.is_default ? { ...s, is_default: false } : s)),
  ];
  writeLocal(uid, merged);
  return next;
}

export async function setDefaultSavedSignature(id: string): Promise<void> {
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return;
  const sb = supabase as any;
  const r1 = await sb.from("user_signatures").update({ is_default: false }).eq("user_id", uid);
  const r2 = await sb.from("user_signatures").update({ is_default: true }).eq("id", id).eq("user_id", uid);
  if (r1.error || r2.error) {
    const local = readLocal(uid).map((s) => ({ ...s, is_default: s.id === id }));
    writeLocal(uid, local);
  }
}

export async function deleteSavedSignature(id: string): Promise<void> {
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return;
  const sb = supabase as any;
  const r = await sb.from("user_signatures").delete().eq("id", id).eq("user_id", uid);
  if (r.error) {
    writeLocal(uid, readLocal(uid).filter((s) => s.id !== id));
  }
}

/**
 * Converts an uploaded signature image (PNG/JPG/WEBP) into a crisp transparent PNG data URL
 * sized for the certificate signature band (< 350 KB). Optionally removes light paper backgrounds.
 */
export async function imageFileToSignaturePng(file: File, removeLightBg = true): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("No se pudo leer la imagen"));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Imagen de firma inválida"));
    el.src = dataUrl;
  });

  const maxW = 660;
  const maxH = 210;
  const ratio = Math.min(maxW / img.width, maxH / img.height, 1);
  const w = Math.max(1, Math.round(img.width * ratio));
  const h = Math.max(1, Math.round(img.height * ratio));

  const canvas = document.createElement("canvas");
  canvas.width = maxW;
  canvas.height = maxH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo procesar la firma");

  const dx = Math.round((maxW - w) / 2);
  const dy = Math.round((maxH - h) / 2);
  ctx.drawImage(img, dx, dy, w, h);

  if (removeLightBg) {
    const imgData = ctx.getImageData(0, 0, maxW, maxH);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i] ?? 0;
      const g = d[i + 1] ?? 0;
      const b = d[i + 2] ?? 0;
      const a = d[i + 3] ?? 0;
      if (a > 0 && r > 225 && g > 225 && b > 225) {
        d[i + 3] = 0;
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  const out = canvas.toDataURL("image/png");
  if (out.length >= 390_000) {
    throw new Error("La imagen procesada supera el tamaño permitido; usa una imagen más ligera.");
  }
  return out;
}

/** Generates a calligraphic typographic signature PNG on canvas. */
export function renderTypedSignaturePng(text: string, style: "editorial" | "script" | "executive"): string {
  const canvas = document.createElement("canvas");
  canvas.width = 660;
  canvas.height = 210;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const fontSpec =
    style === "script"
      ? 'italic 68px "Instrument Serif", "Brush Script MT", "Segoe Script", Georgia, serif'
      : style === "executive"
        ? '600 italic 54px "Instrument Serif", Georgia, serif'
        : 'italic 60px Georgia, "Times New Roman", serif';

  ctx.font = fontSpec;
  ctx.fillStyle = "#16323a";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const clean = text.trim() || "Firma";
  ctx.fillText(clean, 330, 102, 600);

  // Subtle calligraphic flourish underline
  ctx.strokeStyle = "#16323a";
  ctx.lineWidth = 2.2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(155, 146);
  ctx.quadraticCurveTo(330, 134, 505, 143);
  ctx.stroke();

  return canvas.toDataURL("image/png");
}
