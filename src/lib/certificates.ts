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
  signatureSlots?: 1 | 2 | 3;
  useIdentityColors?: boolean;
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

export type SavedSignature = {
  id: string;
  label: string;
  signer_name: string;
  signer_role: string;
  image: string;
  is_default: boolean;
  created_at?: string;
};

export const SIGNER_ROLE_SUGGESTIONS = [
  "Supervisor de operaciones",
  "Gerente de operaciones",
  "Formador",
  "Coordinador de formación",
  "Líder de calidad",
  "Director de operaciones",
  "Especialista de entrenamiento",
  "Jefe de campaña",
  "Responsable de formación",
] as const;

/** Only PNG data URLs drawn/converted in the signature studio are rendered. */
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
      role: sanitizeSignerRole(String(s.role ?? "")),
      kind: s.kind,
      image: s.image,
      signed_at: typeof s.signed_at === "string" ? s.signed_at : undefined,
    }));
}

/** Never exposes internal technical role keys like "Owner" or "super_admin" on a certificate. */
export function sanitizeSignerRole(role: string): string {
  const clean = role.trim().slice(0, 80);
  if (!clean) return "Responsable de formación";
  if (/^(owner|super[\s_-]*admin(istrador)?|s[uú]per\s*administrador)$/i.test(clean)) {
    return "Responsable de formación";
  }
  return clean;
}

export const DEFAULT_DESIGN: CertificateDesign = {
  layout: "classic",
  palette: "forest",
  font: "serif",
  heading: "Certificado de aprobación",
  body: "Por completar y aprobar satisfactoriamente el programa de formación",
  signer: "Equipo de formación",
  role: "Formación y Desarrollo",
  signatureSlots: 2,
  useIdentityColors: false,
};

export const LAYOUTS = {
  classic: "Clásico ceremonial",
  modern: "Moderno tecnológico",
  elegant: "Excelencia editorial",
  geometric: "Geométrico corporativo",
  minimal: "Minimalista premium",
};

export const PALETTES = {
  forest: "Bosque",
  teal: "Océano",
  gold: "Oro",
  coral: "Coral",
  ink: "Tinta",
};

/** 5 ready-to-use professional certificate templates covering all visual styles. */
export const PRESET_TEMPLATES: {
  key: string;
  name: string;
  subtitle: string;
  design: CertificateDesign;
}[] = [
  {
    key: "preset-ejecutiva-clasica",
    name: "Ejecutiva Clásica",
    subtitle: "Marco doble ceremonial con tipografía serif equilibrada y 2 firmas.",
    design: {
      layout: "classic",
      palette: "forest",
      font: "serif",
      heading: "Certificado de aprobación",
      body: "Por haber completado y aprobado satisfactoriamente el programa de formación",
      signer: "Dirección de Formación",
      role: "Gerente de operaciones",
      signatureSlots: 2,
      useIdentityColors: false,
      blocks: [
        { id: "heading", text: "Certificado de aprobación", x: 560, y: 222, size: 46, bold: true, italic: false, align: "middle" },
        { id: "intro", text: "Se otorga el presente reconocimiento a", x: 560, y: 278, size: 19, bold: false, italic: false, align: "middle" },
        { id: "name", text: "{{nombre}}", x: 560, y: 344, size: 46, bold: true, italic: false, align: "middle" },
        { id: "body", text: "Por haber completado y aprobado satisfactoriamente el programa de formación", x: 560, y: 400, size: 19, bold: false, italic: false, align: "middle" },
        { id: "course", text: "{{curso}}", x: 560, y: 462, size: 30, bold: true, italic: false, align: "middle" },
      ],
    },
  },
  {
    key: "preset-moderna-tech",
    name: "Moderna Tecnológica",
    subtitle: "Composición contemporánea con banda lateral y jerarquía limpia.",
    design: {
      layout: "modern",
      palette: "teal",
      font: "sans",
      heading: "CERTIFICACIÓN PROFESIONAL",
      body: "Acreditamos la finalización sobresaliente del programa especializado",
      signer: "Liderazgo Operativo",
      role: "Supervisor de operaciones",
      signatureSlots: 2,
      useIdentityColors: false,
      blocks: [
        { id: "heading", text: "CERTIFICACIÓN PROFESIONAL", x: 110, y: 222, size: 34, bold: true, italic: false, align: "start" },
        { id: "intro", text: "Otorgada oficialmente a", x: 110, y: 274, size: 18, bold: false, italic: false, align: "start" },
        { id: "name", text: "{{nombre}}", x: 110, y: 342, size: 46, bold: true, italic: false, align: "start" },
        { id: "body", text: "Acreditamos la finalización sobresaliente del programa especializado", x: 110, y: 398, size: 18, bold: false, italic: false, align: "start" },
        { id: "course", text: "{{curso}}", x: 110, y: 458, size: 30, bold: true, italic: false, align: "start" },
      ],
    },
  },
  {
    key: "preset-excelencia-dorada",
    name: "Excelencia Dorada",
    subtitle: "Diploma de distinción en tonos oro con soporte para hasta 3 firmas.",
    design: {
      layout: "elegant",
      palette: "gold",
      font: "serif",
      heading: "Diploma de Excelencia",
      body: "En reconocimiento a su destacado desempeño y dominio de competencias en",
      signer: "Comité de Certificación",
      role: "Gerente de operaciones",
      signatureSlots: 3,
      useIdentityColors: false,
      blocks: [
        { id: "heading", text: "Diploma de Excelencia", x: 560, y: 222, size: 48, bold: true, italic: false, align: "middle" },
        { id: "intro", text: "Conferido con honores a", x: 560, y: 278, size: 20, bold: false, italic: true, align: "middle" },
        { id: "name", text: "{{nombre}}", x: 560, y: 346, size: 46, bold: true, italic: false, align: "middle" },
        { id: "body", text: "En reconocimiento a su destacado desempeño y dominio de competencias en", x: 560, y: 402, size: 19, bold: false, italic: false, align: "middle" },
        { id: "course", text: "{{curso}}", x: 560, y: 462, size: 30, bold: true, italic: false, align: "middle" },
      ],
    },
  },
  {
    key: "preset-geometrica-corporativa",
    name: "Geométrica Corporativa",
    subtitle: "Ángulos dinámicos de alto impacto para inducciones y campañas.",
    design: {
      layout: "geometric",
      palette: "coral",
      font: "sans",
      heading: "Certificado de Competencias",
      body: "Certifica que ha cumplido con todos los estándares operativos de",
      signer: "Equipo de Entrenamiento",
      role: "Formador",
      signatureSlots: 2,
      useIdentityColors: false,
      blocks: [
        { id: "heading", text: "Certificado de Competencias", x: 560, y: 222, size: 40, bold: true, italic: false, align: "middle" },
        { id: "intro", text: "Reconocimiento otorgado a", x: 560, y: 276, size: 18, bold: false, italic: false, align: "middle" },
        { id: "name", text: "{{nombre}}", x: 560, y: 344, size: 46, bold: true, italic: false, align: "middle" },
        { id: "body", text: "Certifica que ha cumplido con todos los estándares operativos de", x: 560, y: 398, size: 18, bold: false, italic: false, align: "middle" },
        { id: "course", text: "{{curso}}", x: 560, y: 460, size: 30, bold: true, italic: false, align: "middle" },
      ],
    },
  },
  {
    key: "preset-minimalista-premium",
    name: "Minimalista Premium",
    subtitle: "Estética sobria en tinta con amplia legibilidad y firma principal.",
    design: {
      layout: "minimal",
      palette: "ink",
      font: "sans",
      heading: "Constancia de Formación",
      body: "Se deja constancia de la aprobación integral del programa",
      signer: "Coordinación Académica",
      role: "Coordinador de formación",
      signatureSlots: 1,
      useIdentityColors: false,
      blocks: [
        { id: "heading", text: "Constancia de Formación", x: 560, y: 232, size: 40, bold: true, italic: false, align: "middle" },
        { id: "intro", text: "A nombre de", x: 560, y: 284, size: 17, bold: false, italic: false, align: "middle" },
        { id: "name", text: "{{nombre}}", x: 560, y: 348, size: 46, bold: true, italic: false, align: "middle" },
        { id: "body", text: "Se deja constancia de la aprobación integral del programa", x: 560, y: 404, size: 18, bold: false, italic: false, align: "middle" },
        { id: "course", text: "{{curso}}", x: 560, y: 462, size: 28, bold: true, italic: false, align: "middle" },
      ],
    },
  },
];

export type SignaturePlacement = {
  key: string;
  x: number;
  width: number;
  signature?: CertificateSignature | undefined;
  placeholderLabel?: string | undefined;
  placeholderRole?: string | undefined;
};

/**
 * Computes clean, balanced horizontal slots for 1, 2, 3 (or up to 4 with participant) signatures
 * inside the 1120x790 certificate canvas without overlapping or clipping.
 */
export function computeSignatureLayout(
  signatures: CertificateSignature[] | undefined,
  expectedResponsableSlots: 1 | 2 | 3 = 2,
  showPlaceholders = false,
): SignaturePlacement[] {
  const list = signatures ?? [];
  const participant = list.find((s) => s.kind === "participante");
  const responsables = list.filter((s) => s.kind === "responsable").slice(0, 3);
  const actual: CertificateSignature[] = [...(participant ? [participant] : []), ...responsables];

  const items: { sig?: CertificateSignature; label?: string; role?: string; key: string }[] = actual.length
    ? actual.map((s, i) => ({ sig: s, key: `${s.kind}-${i}-${s.name}` }))
    : showPlaceholders
      ? Array.from({ length: expectedResponsableSlots }).map((_, i) => ({
          key: `slot-${i}`,
          label: expectedResponsableSlots === 1 ? "Firma autorizada" : `Firma responsable ${i + 1}`,
          role:
            i === 0
              ? "Gerente de operaciones"
              : i === 1
                ? "Supervisor de operaciones"
                : "Formador",
        }))
      : [];

  const n = items.length;
  if (n === 0) return [];

  const canvasWidth = 1120;
  const marginX = n >= 4 ? 68 : 95;
  const gap = n >= 4 ? 26 : n === 3 ? 44 : 76;
  const slotWidth = Math.min(250, Math.floor((canvasWidth - marginX * 2 - gap * (n - 1)) / n));
  const totalWidth = n * slotWidth + (n - 1) * gap;
  const startX = Math.round((canvasWidth - totalWidth) / 2);

  return items.map((item, i) => ({
    key: item.key,
    x: startX + i * (slotWidth + gap),
    width: slotWidth,
    signature: item.sig,
    placeholderLabel: item.label,
    placeholderRole: item.role,
  }));
}

export function readDesign(value: unknown): CertificateDesign {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ...DEFAULT_DESIGN };
  const v = value as Record<string, unknown>;
  const d: CertificateDesign = { ...DEFAULT_DESIGN };
  for (const k of ["heading", "body", "signer", "role"] as const)
    if (typeof v[k] === "string") d[k] = v[k].slice(0, 400);
  if (typeof v["layout"] === "string" && v["layout"] in LAYOUTS) d.layout = v["layout"];
  if (typeof v["palette"] === "string" && v["palette"] in PALETTES) d.palette = v["palette"];
  if (v["font"] === "sans" || v["font"] === "serif") d.font = v["font"];
  if (v["signatureSlots"] === 1 || v["signatureSlots"] === 2 || v["signatureSlots"] === 3) {
    d.signatureSlots = v["signatureSlots"];
  }
  if (typeof v["useIdentityColors"] === "boolean") d.useIdentityColors = v["useIdentityColors"];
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
  if (typeof v["institutionName"] === "string") d.institutionName = v["institutionName"].slice(0, 120);
  return d;
}

export function designBlocks(d: CertificateDesign): CertificateBlock[] {
  return (
    d.blocks ?? [
      { id: "heading", text: d.heading, x: 560, y: 222, size: 44, bold: true, italic: false, align: "middle" },
      { id: "intro", text: "Se otorga a", x: 560, y: 280, size: 20, bold: false, italic: false, align: "middle" },
      { id: "name", text: "{{nombre}}", x: 560, y: 344, size: 46, bold: true, italic: false, align: "middle" },
      { id: "body", text: d.body, x: 560, y: 400, size: 20, bold: false, italic: false, align: "middle" },
      { id: "course", text: "{{curso}}", x: 560, y: 462, size: 30, bold: true, italic: false, align: "middle" },
      { id: "signature", text: d.signer, x: 560, y: 605, size: 22, bold: false, italic: true, align: "middle" },
      { id: "role", text: d.role, x: 560, y: 638, size: 15, bold: false, italic: false, align: "middle" },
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
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_match, key) => fields[key] ?? "");
}

export const CERTIFICATE_FIELDS = ["nombre", "curso", "fecha", "codigo", "horas", "nota", "campana", "descripcion"];

export function unknownPlaceholders(texts: string[]) {
  const bad = new Set<string>();
  for (const t of texts)
    for (const m of t.matchAll(/\{\{\s*(\w+)\s*\}\}/g))
      if (!CERTIFICATE_FIELDS.includes(m[1] ?? "")) bad.add(m[1] ?? "");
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
