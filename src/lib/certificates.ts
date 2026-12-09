import { readIdentity, type InstitutionIdentity } from "@/lib/institution";
export type CertificateBlock = {
  id: string;
  text: string;
  x: number;
  y: number;
  size: number;
  bold: boolean;
  italic: boolean;
  align: "start" | "middle" | "end";
};
export type CertificateDesign = {
  layout: string;
  palette: string;
  font: string;
  heading: string;
  body: string;
  signer: string;
  role: string;
  blocks?: CertificateBlock[];
  identity?: InstitutionIdentity;
  institutionName?: string;
};
export type CertificateSignature = {
  name: string;
  role: string;
  kind: "participante" | "responsable";
  image: string;
  signed_at?: string;
};
export type CertificateDetails = {
  name: string;
  course: string;
  description?: string;
  campaign?: string;
  hours?: number;
  score?: number | null;
  issued_at?: string;
  code?: string;
  signatures?: CertificateSignature[];
};
/** Only PNG data URLs drawn in the signature pad are rendered. */
export function readSignatures(value: unknown): CertificateSignature[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (s) =>
        s &&
        typeof s.image === "string" &&
        s.image.startsWith("data:image/png;base64,") &&
        (s.kind === "participante" || s.kind === "responsable"),
    )
    .map((s) => ({
      name: String(s.name ?? "").slice(0, 120),
      role: String(s.role ?? "").slice(0, 80),
      kind: s.kind,
      image: s.image,
      signed_at: typeof s.signed_at === "string" ? s.signed_at : undefined,
    }));
}
export const DEFAULT_DESIGN: CertificateDesign = {
  layout: "classic",
  palette: "forest",
  font: "serif",
  heading: "Certificado de aprobación",
  body: "Por completar y aprobar satisfactoriamente el programa de formación",
  signer: "Equipo de formación",
  role: "Equipo de formación institucional",
};
export const LAYOUTS = {
  classic: "Clásico",
  modern: "Editorial",
  elegant: "Excelencia",
  geometric: "Geométrico",
  minimal: "Esencial",
};
export const PALETTES = {
  forest: "Bosque",
  teal: "Océano",
  gold: "Oro",
  coral: "Coral",
  ink: "Tinta",
};
export function readDesign(value: unknown): CertificateDesign {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ...DEFAULT_DESIGN };
  const v = value as Record<string, unknown>;
  const d = { ...DEFAULT_DESIGN };
  for (const k of ["heading", "body", "signer", "role"] as const)
    if (typeof v[k] === "string") d[k] = v[k].slice(0, 400);
  if (typeof v["layout"] === "string" && v["layout"] in LAYOUTS) d.layout = v["layout"];
  if (typeof v["palette"] === "string" && v["palette"] in PALETTES) d.palette = v["palette"];
  if (v["font"] === "sans" || v["font"] === "serif") d.font = v["font"];
  if (Array.isArray(v["blocks"]))
    d.blocks = v["blocks"]
      .slice(0, 30)
      .filter((b) => b && typeof b.text === "string" && typeof b.id === "string")
      .map((b) => ({
        id: b.id,
        text: b.text.slice(0, 400),
        x: Math.max(60, Math.min(1060, Number(b.x) || 560)),
        y: Math.max(170, Math.min(670, Number(b.y) || 350)),
        size: Math.max(12, Math.min(64, Number(b.size) || 24)),
        bold: !!b.bold,
        italic: !!b.italic,
        align: ["start", "middle", "end"].includes(b.align) ? b.align : "middle",
      }));
  if (v["identity"]) d.identity = readIdentity(v["identity"]);
  if (typeof v["institutionName"] === "string") d.institutionName = v["institutionName"].slice(0,120);
  return d;
}
export function designBlocks(d: CertificateDesign): CertificateBlock[] {
  return (
    d.blocks ?? [
      {
        id: "heading",
        text: d.heading,
        x: 560,
        y: 240,
        size: 44,
        bold: true,
        italic: false,
        align: "middle",
      },
      {
        id: "intro",
        text: "Se otorga a",
        x: 560,
        y: 310,
        size: 20,
        bold: false,
        italic: false,
        align: "middle",
      },
      {
        id: "name",
        text: "{{nombre}}",
        x: 560,
        y: 375,
        size: 46,
        bold: true,
        italic: false,
        align: "middle",
      },
      {
        id: "body",
        text: d.body,
        x: 560,
        y: 430,
        size: 20,
        bold: false,
        italic: false,
        align: "middle",
      },
      {
        id: "course",
        text: "{{curso}}",
        x: 560,
        y: 492,
        size: 30,
        bold: true,
        italic: false,
        align: "middle",
      },
      {
        id: "signature",
        text: d.signer,
        x: 560,
        y: 605,
        size: 23,
        bold: false,
        italic: true,
        align: "middle",
      },
      {
        id: "role",
        text: d.role,
        x: 560,
        y: 640,
        size: 16,
        bold: false,
        italic: false,
        align: "middle",
      },
    ]
  );
}
export function resolveText(text: string, data: CertificateDetails) {
  const fields: Record<string, string> = {
    nombre: data.name,
    curso: data.course,
    fecha: data.issued_at
      ? new Date(data.issued_at).toLocaleDateString("es", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })
      : "Fecha de emisión",
    codigo: data.code || "CÓDIGO DE VERIFICACIÓN",
    horas: data.hours ? `${data.hours} horas` : "",
    nota: data.score == null ? "" : `${data.score}%`,
    campana: data.campaign || "",
    descripcion: data.description || "",
  };
  // Campos no soportados nunca se muestran con llaves en un certificado.
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_match, key) => fields[key] ?? "");
}
export const CERTIFICATE_FIELDS = ["nombre", "curso", "fecha", "codigo", "horas", "nota", "campana", "descripcion"];
/** Devuelve los marcadores {{...}} que el certificado no sabe completar. */
export function unknownPlaceholders(texts: string[]) {
  const bad = new Set<string>();
  for (const t of texts) for (const m of t.matchAll(/\{\{\s*(\w+)\s*\}\}/g)) if (!CERTIFICATE_FIELDS.includes((m[1] ?? ""))) bad.add((m[1] ?? ""));
  return [...bad];
}
export function wrapCertificateText(text: string, size: number, width = 880) {
  const max = Math.max(10, Math.floor(width / (size * 0.57)));
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if ((line + " " + word).trim().length > max && line) {
      lines.push(line);
      line = word;
    } else line = (line + " " + word).trim();
  }
  if (line) lines.push(line);
  return lines;
}
export function readDetails(
  snapshot: unknown,
  fallback: CertificateDetails,
): { design: CertificateDesign; details: CertificateDetails } {
  const s =
    snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)
      ? (snapshot as Record<string, unknown>)
      : {};
  return {
    design: readDesign(s["design"]),
    details: {
      ...fallback,
      name: typeof s["name"] === "string" ? s["name"] : fallback.name,
      course: typeof s["course"] === "string" ? s["course"] : fallback.course,
      campaign: typeof s["campaign"] === "string" ? s["campaign"] : (fallback.campaign ?? ""),
      hours: Number(s["hours"]) || 0,
      score: typeof s["score"] === "number" ? s["score"] : null,
    },
  };
}
