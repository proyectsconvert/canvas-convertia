import DOMPurify from "dompurify";
import { marked } from "marked";

export type PptxSlide = {
  number: number;
  title: string;
  paragraphs: string[];
  notes: string[];
  images: string[];
};

export type SpreadsheetData = {
  sheets: { name: string; rows: string[][] }[];
};

/**
 * Turns plain text manuals (with no explicit markdown) into structured markdown
 * so titles, bullet points, numbered lists, and key:value metadata look like an editorial document.
 */
function structurePlainText(raw: string, fallbackTitle?: string): string {
  const normalized = raw.replace(/\r\n/g, "\n").trim();
  if (!normalized) return "";
  // If the text already uses markdown headings/lists/tables/bold, keep it as markdown.
  if (/(^|\n)(#{1,6}\s|\*\*|```|\|.*\|)/m.test(normalized)) {
    return normalized;
  }

  const blocks = normalized.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  const out: string[] = [];

  blocks.forEach((block, idx) => {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length === 1) {
      const line = lines[0] ?? "";
      const looksLikeHeading =
        line.length <= 95 &&
        !/[.!?]$/.test(line) &&
        (idx === 0 || /^[A-ZÁÉÍÓÚÑ0-9\s\-–—:()]+$/.test(line) || line.endsWith(":"));
      if (looksLikeHeading) {
        const clean = line.replace(/:$/, "");
        if (idx === 0 && (!fallbackTitle || clean.toLowerCase() === fallbackTitle.toLowerCase())) {
          out.push(`# ${clean}`);
        } else {
          out.push(idx === 0 ? `# ${clean}` : `## ${clean}`);
        }
        return;
      }
      // Highlight "Etiqueta: contenido..." lines cleanly
      const kv = line.match(/^([A-ZÁÉÍÓÚÑ][^:]{2,42}):\s+(.+)$/);
      if (kv) {
        out.push(`**${kv[1]}:** ${kv[2]}`);
        return;
      }
      out.push(line);
      return;
    }

    // Multi-line block: detect bullet/numbered items or title + body
    const formattedLines = lines.map((line, li) => {
      if (/^[•·▪◦●–—-]\s+/.test(line)) return `- ${line.replace(/^[•·▪◦●–—-]\s+/, "")}`;
      if (/^\d+[.)]\s+/.test(line)) return line.replace(/^(\d+)[.)]\s+/, "$1. ");
      if (li === 0 && line.length <= 80 && !/[.!?]$/.test(line) && lines.length > 1) {
        return `### ${line.replace(/:$/, "")}`;
      }
      return line;
    });
    out.push(formattedLines.join("\n"));
  });

  return out.join("\n\n");
}

export function renderRichTextToHtml(raw: string, opts?: { isMarkdown?: boolean; title?: string }): string {
  const md = opts?.isMarkdown ? raw : structurePlainText(raw, opts?.title);
  const parsed = marked.parse(md, { async: false, gfm: true, breaks: true }) as string;
  return DOMPurify.sanitize(parsed, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ["script", "style", "iframe", "object", "embed", "form"],
    FORBID_ATTR: ["onerror", "onload", "onclick", "onmouseover"],
  });
}

export async function renderDocxToHtml(buffer: ArrayBuffer): Promise<string> {
  const mammoth = await import("mammoth");
  const { value } = await mammoth.convertToHtml({ arrayBuffer: buffer });
  return DOMPurify.sanitize(value, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ["script", "style", "iframe", "object", "embed", "form"],
    FORBID_ATTR: ["onerror", "onload", "onclick", "onmouseover"],
  });
}

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function extractXmlParagraphs(xml: string): string[] {
  const paragraphs: string[] = [];
  const pMatches = xml.match(/<a:p\b[^>]*>[\s\S]*?<\/a:p>/g) ?? [];
  for (const p of pMatches) {
    const texts = [...p.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)].map((m) => decodeXmlEntities(m[1] ?? ""));
    const line = texts.join("").trim();
    if (line) paragraphs.push(line);
  }
  return paragraphs;
}

const IMG_MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  bmp: "image/bmp",
};

export async function parsePptxSlides(buffer: ArrayBuffer): Promise<{ slides: PptxSlide[]; revoke: () => void }> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(buffer);
  const slideEntries = Object.keys(zip.files)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      return na - nb;
    });

  const blobUrls: string[] = [];
  const slides: PptxSlide[] = [];

  for (let idx = 0; idx < slideEntries.length; idx++) {
    const entry = slideEntries[idx];
    if (!entry) continue;
    const entryFile = zip.files[entry];
    if (!entryFile) continue;
    const num = Number(entry.match(/slide(\d+)\.xml/i)?.[1] ?? idx + 1);
    const xml = await entryFile.async("string");
    const lines = extractXmlParagraphs(xml);

    // Notes
    const notesFile = zip.files[`ppt/notesSlides/notesSlide${num}.xml`];
    const notes = notesFile
      ? extractXmlParagraphs(await notesFile.async("string")).filter((l) => !/^\d+$/.test(l))
      : [];

    // Embedded images referenced in slide rels
    const images: string[] = [];
    const relsFile = zip.files[`ppt/slides/_rels/slide${num}.xml.rels`];
    if (relsFile) {
      const relsXml = await relsFile.async("string");
      const targets = [...relsXml.matchAll(/Target="([^"]+)"/g)].map((m) => m[1] ?? "");
      for (const target of targets) {
        if (!target || !/media\//i.test(target)) continue;
        const cleanPath = `ppt/${target.replace(/^(\.\.\/)+/, "").replace(/^\/+/, "")}`;
        const mediaFile = zip.files[cleanPath];
        if (!mediaFile) continue;
        const ext = cleanPath.toLowerCase().split(".").pop() ?? "";
        const mime = IMG_MIME_BY_EXT[ext];
        if (!mime) continue;
        const bytes = await mediaFile.async("uint8array");
        const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }));
        blobUrls.push(url);
        images.push(url);
      }
    }

    const [first, ...rest] = lines;
    const title = first && first.length <= 130 ? first : `Diapositiva ${num}`;
    const paragraphs = first && first.length <= 130 ? rest : lines;

    slides.push({ number: num, title, paragraphs, notes, images });
  }

  return {
    slides,
    revoke: () => {
      for (const u of blobUrls) URL.revokeObjectURL(u);
    },
  };
}

export async function parseSpreadsheet(buffer: ArrayBuffer): Promise<SpreadsheetData> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(buffer, { type: "array" });
  const sheets = wb.SheetNames.slice(0, 15).map((name) => {
    const ws = wb.Sheets[name];
    if (!ws) return { name, rows: [] };
    const raw = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "" });
    const rows = raw
      .slice(0, 500)
      .map((r) => (Array.isArray(r) ? r.map((cell) => String(cell ?? "")) : []))
      .filter((r) => r.some((c) => c.trim().length > 0));
    return { name, rows };
  });
  return { sheets };
}

export function parseCsvToSheet(text: string, delimiter?: string): SpreadsheetData {
  const sep = delimiter ?? (text.includes("\t") && !text.includes(",") ? "\t" : ",");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === sep) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n" || (ch === "\r" && next === "\n")) {
      if (ch === "\r") i++;
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = "";
      if (rows.length >= 500) break;
    } else if (ch !== "\r") {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return { sheets: [{ name: "Datos", rows }] };
}
