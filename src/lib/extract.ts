// Browser-side text extraction and format helpers for uploaded documents & media.
export const MAX_BYTES = 25 * 1024 * 1024; // 25 MB for documents, presentations, spreadsheets & images
export const MAX_MEDIA_BYTES = 100 * 1024 * 1024; // 100 MB for video & audio
export const MAX_CHARS = 80000;

export const isImage = (name: string) => /\.(png|jpe?g|gif|webp|svg|avif)$/i.test(name);
export const isVideo = (name: string) => /\.(mp4|webm|mov|m4v|ogv)$/i.test(name);
export const isAudio = (name: string) => /\.(mp3|wav|m4a|ogg|aac|flac)$/i.test(name);
export const isPresentation = (name: string) => /\.(pptx?|odp)$/i.test(name);
export const isSpreadsheet = (name: string) => /\.(xlsx?|csv|tsv|ods)$/i.test(name);
export const isMedia = (name: string) => isImage(name) || isVideo(name) || isAudio(name);
export const isAudioOrVideo = (name: string) => isVideo(name) || isAudio(name);

export const ACCEPT =
  ".pdf,.docx,.doc,.pptx,.ppt,.xlsx,.xls,.txt,.md,.csv,.tsv,.rtf,.png,.jpg,.jpeg,.gif,.webp,.svg,.avif,.mp4,.webm,.mov,.m4v,.ogv,.mp3,.wav,.m4a,.ogg,.aac,.flac";

const EXT_MIME: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ppt: "application/vnd.ms-powerpoint",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  tsv: "text/tab-separated-values",
  rtf: "application/rtf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  avif: "image/avif",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  m4v: "video/mp4",
  ogv: "video/ogg",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  aac: "audio/aac",
  flac: "audio/flac",
};

/** Infers a reliable MIME type when the OS/browser leaves file.type empty. */
export function inferMime(file: File): string {
  if (file.type && file.type !== "application/octet-stream") return file.type;
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  return EXT_MIME[ext] ?? file.type ?? "application/octet-stream";
}

export function maxBytesFor(name: string): number {
  return isAudioOrVideo(name) ? MAX_MEDIA_BYTES : MAX_BYTES;
}

export function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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

async function extractPptxText(buffer: ArrayBuffer): Promise<string> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(buffer);
  const slideEntries = Object.keys(zip.files)
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      return na - nb;
    });

  const parts: string[] = [];
  for (let i = 0; i < slideEntries.length; i++) {
    const entry = slideEntries[i];
    if (!entry) continue;
    const entryFile = zip.files[entry];
    if (!entryFile) continue;
    const xml = await entryFile.async("string");
    const lines = extractXmlParagraphs(xml);
    const num = entry.match(/slide(\d+)\.xml/i)?.[1] ?? String(i + 1);
    const notesFile = zip.files[`ppt/notesSlides/notesSlide${num}.xml`];
    const notesLines = notesFile ? extractXmlParagraphs(await notesFile.async("string")) : [];
    if (lines.length || notesLines.length) {
      let block = `## Diapositiva ${num}\n${lines.join("\n")}`;
      if (notesLines.length) block += `\nNotas: ${notesLines.join(" ")}`;
      parts.push(block);
    }
  }
  return parts.join("\n\n");
}

async function extractSpreadsheetText(buffer: ArrayBuffer): Promise<string> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(buffer, { type: "array" });
  const parts: string[] = [];
  for (const sheetName of wb.SheetNames.slice(0, 12)) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, blankrows: false });
    if (!rows.length) continue;
    const lines = rows
      .slice(0, 300)
      .map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? "").trim()).join(" | ") : ""))
      .filter((l) => l.replace(/\|/g, "").trim().length > 0);
    if (lines.length) parts.push(`## Hoja: ${sheetName}\n${lines.join("\n")}`);
  }
  return parts.join("\n\n");
}

export async function extractText(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  if (isMedia(name)) return "";

  let text = "";
  try {
    if (/\.(txt|md|csv|tsv|json)$/.test(name)) {
      text = await file.text();
    } else if (name.endsWith(".rtf")) {
      const raw = await file.text();
      text = raw
        .replace(/\\par[d]?/g, "\n")
        .replace(/\\'[0-9a-f]{2}/gi, "")
        .replace(/\\[a-z]+-?\d* ?/gi, "")
        .replace(/[{}]/g, "")
        .trim();
    } else if (name.endsWith(".docx")) {
      const mammoth = await import("mammoth");
      text = (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
    } else if (name.endsWith(".pptx")) {
      text = await extractPptxText(await file.arrayBuffer());
    } else if (/\.(xlsx|xls)$/.test(name)) {
      text = await extractSpreadsheetText(await file.arrayBuffer());
    } else if (name.endsWith(".pdf")) {
      const pdfjs = await import("pdfjs-dist");
      const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
      const pages = Math.min(pdf.numPages, 100);
      for (let i = 1; i <= pages; i++) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        text += content.items.map((it) => ("str" in it ? it.str : "")).join(" ") + "\n";
      }
    } else if (/\.(doc|ppt)$/.test(name)) {
      // Legacy binary Office files are accepted and downloadable; browser-side text extraction is best-effort.
      return "";
    } else {
      throw new Error("Formato no soportado");
    }
  } catch (err) {
    if (err instanceof Error && err.message === "Formato no soportado") throw err;
    // If extraction fails on a malformed/protected file, allow uploading it as downloadable/viewable file.
    return "";
  }
  return text.replace(/\s+\n/g, "\n").trim().slice(0, MAX_CHARS);
}
