import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileAudio,
  FileSpreadsheet,
  FileText,
  Film,
  Image as ImageIcon,
  Link2,
  Loader2,
  Maximize2,
  Minimize2,
  Presentation,
  Search,
  Volume2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  parseCsvToSheet,
  parsePptxSlides,
  parseSpreadsheet,
  renderDocxToHtml,
  renderRichTextToHtml,
  type PptxSlide,
  type SpreadsheetData,
} from "@/lib/document-render";

export type ViewerItem = {
  title: string;
  path?: string | null;
  url?: string | null;
  mime?: string | null;
  text?: string | null;
};

let current: ViewerItem | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Open any document, presentation, spreadsheet, image, video, audio or link inside the platform. */
export function openViewer(item: ViewerItem) {
  current = item;
  emit();
}

type Kind =
  | "youtube"
  | "vimeo"
  | "image"
  | "video"
  | "audio"
  | "pdf"
  | "docx"
  | "pptx"
  | "spreadsheet"
  | "csv"
  | "markdown"
  | "text"
  | "office-legacy"
  | "web";

export function youtubeId(url: string) {
  const m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/);
  return m?.[1] ?? null;
}

function kindOf(item: ViewerItem): Kind {
  const ref = (item.url || item.path || "").toLowerCase().split("?")[0] ?? "";
  const mime = (item.mime ?? "").toLowerCase();
  if (item.url && youtubeId(item.url)) return "youtube";
  if (item.url && /vimeo\.com\/\d+/.test(item.url)) return "vimeo";
  if (mime.startsWith("image/") || /\.(png|jpe?g|gif|webp|svg|avif)$/.test(ref)) return "image";
  if (mime.startsWith("video/") || /\.(mp4|webm|mov|m4v|ogv)$/.test(ref)) return "video";
  if (mime.startsWith("audio/") || /\.(mp3|wav|m4a|ogg|aac|flac)$/.test(ref)) return "audio";
  if (mime === "application/pdf" || ref.endsWith(".pdf")) return "pdf";
  if (item.url && !item.path) return "web";
  if (ref.endsWith(".pptx") || mime.includes("presentationml")) return "pptx";
  if (ref.endsWith(".docx") || mime.includes("wordprocessingml")) return "docx";
  if (/\.(xlsx|xls)$/.test(ref) || mime.includes("spreadsheetml") || mime.includes("ms-excel")) return "spreadsheet";
  if (/\.(csv|tsv)$/.test(ref) || mime === "text/csv" || mime === "text/tab-separated-values") return "csv";
  if (ref.endsWith(".md") || mime === "text/markdown") return "markdown";
  if (mime.startsWith("text/") || /\.(txt|json|rtf)$/.test(ref)) return "text";
  if (/\.(doc|ppt)$/.test(ref) || mime.includes("msword") || mime.includes("ms-powerpoint")) return "office-legacy";
  return "web";
}

const KIND_META: Record<Kind, { label: string; badge: string; icon: typeof FileText }> = {
  youtube: { label: "YouTube", badge: "bg-destructive/10 text-destructive", icon: Film },
  vimeo: { label: "Vimeo", badge: "bg-info-soft text-info", icon: Film },
  image: { label: "Imagen", badge: "bg-sky text-info", icon: ImageIcon },
  video: { label: "Video", badge: "bg-primary/15 text-primary", icon: Film },
  audio: { label: "Audio", badge: "bg-peach text-warning-foreground", icon: FileAudio },
  pdf: { label: "PDF", badge: "bg-destructive/10 text-destructive", icon: FileText },
  docx: { label: "Documento Word", badge: "bg-info-soft text-info", icon: FileText },
  pptx: { label: "Presentación", badge: "bg-warning-soft text-warning-foreground", icon: Presentation },
  spreadsheet: { label: "Hoja de cálculo", badge: "bg-success-soft text-success", icon: FileSpreadsheet },
  csv: { label: "Tabla de datos", badge: "bg-success-soft text-success", icon: FileSpreadsheet },
  markdown: { label: "Documento", badge: "bg-mint text-primary", icon: FileText },
  text: { label: "Lectura", badge: "bg-mint text-primary", icon: FileText },
  "office-legacy": { label: "Documento Office", badge: "bg-muted text-foreground", icon: FileText },
  web: { label: "Enlace web", badge: "bg-muted text-foreground", icon: Link2 },
};

/* ---------------- PDF Canvas Viewer ---------------- */
function PdfViewer({ url, title }: { url: string; title: string }) {
  const [nativeMode, setNativeMode] = useState(false);
  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(1);
  const [scale, setScale] = useState(1.25);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const pdfRef = useRef<any>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
        const res = await fetch(url);
        const buf = await res.arrayBuffer();
        const doc = await pdfjs.getDocument({ data: buf }).promise;
        if (cancelled) return;
        pdfRef.current = doc;
        setNumPages(doc.numPages);
        setPage(1);
        setLoading(false);
      } catch {
        if (!cancelled) {
          setError(true);
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [url]);

  useEffect(() => {
    if (!pdfRef.current || !canvasRef.current || nativeMode || loading || error) return;
    let renderTask: any = null;
    let cancelled = false;
    (async () => {
      const p = await pdfRef.current.getPage(page);
      if (cancelled) return;
      const viewport = p.getViewport({ scale });
      const canvas = canvasRef.current!;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderTask = p.render({ canvasContext: ctx, viewport });
      await renderTask.promise.catch(() => undefined);
    })();
    return () => {
      cancelled = true;
      renderTask?.cancel?.();
    };
  }, [page, scale, nativeMode, loading, error]);

  if (nativeMode || error) {
    return (
      <div className="flex h-full flex-col">
        {!error && (
          <div className="flex items-center justify-end gap-2 border-b border-border bg-card px-4 py-2 text-xs">
            <button onClick={() => setNativeMode(false)} className="rounded-full border border-border px-3 py-1 font-medium text-primary hover:bg-mint">
              Volver al visor integrado
            </button>
          </div>
        )}
        <iframe className="min-h-0 w-full flex-1 bg-card" src={url} title={title} />
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-2 text-xs">
        <div className="flex items-center gap-1.5">
          <button
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="grid h-8 w-8 place-items-center rounded-lg border border-border hover:bg-muted disabled:opacity-40"
            aria-label="Página anterior"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="px-2 font-mono-ui text-xs text-muted-foreground">
            Página <b className="text-foreground">{page}</b> de {numPages || "…"}
          </span>
          <button
            disabled={page >= numPages}
            onClick={() => setPage((p) => Math.min(numPages, p + 1))}
            className="grid h-8 w-8 place-items-center rounded-lg border border-border hover:bg-muted disabled:opacity-40"
            aria-label="Página siguiente"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setScale((s) => Math.max(0.6, +(s - 0.2).toFixed(2)))}
            className="grid h-8 w-8 place-items-center rounded-lg border border-border hover:bg-muted"
            aria-label="Alejar"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="w-12 text-center font-mono-ui">{Math.round((scale / 1.25) * 100)}%</span>
          <button
            onClick={() => setScale((s) => Math.min(2.6, +(s + 0.2).toFixed(2)))}
            className="grid h-8 w-8 place-items-center rounded-lg border border-border hover:bg-muted"
            aria-label="Acercar"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setNativeMode(true)}
            className="ml-2 rounded-full border border-border px-3 py-1 font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            Visor nativo
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto bg-band/80 p-6">
        {loading ? (
          <div className="grid h-full place-items-center text-sm text-muted-foreground">
            <span className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin text-primary" /> Renderizando PDF…</span>
          </div>
        ) : (
          <div className="mx-auto w-fit rounded-xl border border-border bg-white shadow-soft">
            <canvas ref={canvasRef} className="block rounded-xl" />
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------------- PPTX Interactive Slide Deck Viewer ---------------- */
function PptxViewer({ slides, title }: { slides: PptxSlide[]; title: string }) {
  const [index, setIndex] = useState(0);
  const currentSlide = slides[index];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "PageDown") setIndex((i) => Math.min(slides.length - 1, i + 1));
      if (e.key === "ArrowLeft" || e.key === "PageUp") setIndex((i) => Math.max(0, i - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [slides.length]);

  if (!slides.length || !currentSlide) {
    return (
      <div className="grid h-full place-items-center p-8 text-center text-sm text-muted-foreground">
        No se encontraron diapositivas legibles en esta presentación. Usa “Descargar” para abrirla en PowerPoint.
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col bg-band">
      <div className="flex items-center justify-between border-b border-border bg-card px-4 py-2 text-xs">
        <span className="font-medium text-muted-foreground">
          Diapositiva <b className="text-foreground">{index + 1}</b> de {slides.length}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            disabled={index <= 0}
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 font-semibold hover:bg-muted disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Anterior
          </button>
          <button
            disabled={index >= slides.length - 1}
            onClick={() => setIndex((i) => Math.min(slides.length - 1, i + 1))}
            className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1 font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-40"
          >
            Siguiente <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main 16:9 Stage */}
      <div className="min-h-0 flex-1 overflow-auto p-4 sm:p-6">
        <div className="mx-auto flex min-h-[380px] max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
          <div className="relative bg-gradient-to-r from-deep via-deep to-primary px-7 py-5 text-deep-foreground">
            <div className="flex items-center justify-between text-[11px] uppercase tracking-widest opacity-75 font-mono-ui">
              <span className="truncate">{title}</span>
              <span>Lámina {currentSlide.number}</span>
            </div>
            <h2 className="mt-2 text-xl font-bold leading-snug sm:text-2xl">{currentSlide.title}</h2>
          </div>

          <div className={`grid flex-1 gap-6 p-7 ${currentSlide.images.length ? "md:grid-cols-[1.2fr_1fr]" : ""}`}>
            <div className="space-y-3">
              {currentSlide.paragraphs.length > 0 ? (
                <ul className="space-y-2.5 text-[15px] leading-relaxed text-foreground">
                  {currentSlide.paragraphs.map((p, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                      <span>{p}</span>
                    </li>
                  ))}
                </ul>
              ) : !currentSlide.images.length ? (
                <p className="text-sm italic text-muted-foreground">Diapositiva de portada o visual sin texto adicional.</p>
              ) : null}
            </div>
            {currentSlide.images.length > 0 && (
              <div className="flex flex-col items-center justify-center gap-3">
                {currentSlide.images.slice(0, 3).map((img, i) => (
                  <img
                    key={i}
                    src={img}
                    alt={`Elemento visual diapositiva ${currentSlide.number}`}
                    className="max-h-72 w-full rounded-xl border border-border bg-band/40 object-contain p-1.5"
                  />
                ))}
              </div>
            )}
          </div>

          {currentSlide.notes.length > 0 && (
            <div className="border-t border-border bg-mint/45 px-7 py-3 text-xs text-muted-foreground">
              <b className="text-deep">Notas del presentador:</b> {currentSlide.notes.join(" ")}
            </div>
          )}
        </div>
      </div>

      {/* Thumbnail Filmstrip */}
      <div className="flex gap-2 overflow-x-auto border-t border-border bg-card px-4 py-2.5">
        {slides.map((s, i) => (
          <button
            key={s.number}
            onClick={() => setIndex(i)}
            className={`w-36 shrink-0 rounded-xl border p-2 text-left transition-all ${
              i === index
                ? "border-primary bg-mint/70 ring-2 ring-primary/30"
                : "border-border bg-band/50 hover:border-primary/40"
            }`}
          >
            <div className="flex items-center justify-between text-[10px] font-mono-ui text-muted-foreground">
              <span>#{s.number}</span>
              {s.images.length > 0 && <ImageIcon className="h-3 w-3 text-primary" />}
            </div>
            <p className="mt-1 line-clamp-2 text-[11px] font-semibold text-foreground">{s.title}</p>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------------- Spreadsheet / CSV Viewer ---------------- */
function SpreadsheetViewer({ data }: { data: SpreadsheetData }) {
  const [sheetIdx, setSheetIdx] = useState(0);
  const [q, setQ] = useState("");
  const sheet = data.sheets[sheetIdx] ?? data.sheets[0];
  const header = sheet?.rows[0] ?? [];
  const body = sheet?.rows.slice(1) ?? [];
  const filtered = q.trim()
    ? body.filter((r) => r.some((c) => c.toLowerCase().includes(q.toLowerCase())))
    : body;

  return (
    <div className="flex h-full flex-col bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-band/70 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1">
          {data.sheets.map((s, i) => (
            <button
              key={s.name}
              onClick={() => setSheetIdx(i)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                i === sheetIdx ? "bg-primary text-primary-foreground" : "border border-border bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>
        <div className="relative ml-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filtrar filas…"
            className="h-8 w-full rounded-lg border border-border bg-card pl-8 pr-3 text-xs outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <span className="text-[11px] font-mono-ui text-muted-foreground">
          {filtered.length} fila{filtered.length === 1 ? "" : "s"}
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {!header.length ? (
          <p className="p-10 text-center text-sm text-muted-foreground">Esta hoja no tiene datos.</p>
        ) : (
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-band shadow-xs">
              <tr>
                <th className="w-10 border-b border-r border-border px-3 py-2 text-right font-mono-ui text-[10px] text-muted-foreground">#</th>
                {header.map((col, ci) => (
                  <th key={ci} className="whitespace-nowrap border-b border-r border-border px-3 py-2 font-semibold text-deep last:border-r-0">
                    {col || `Col ${ci + 1}`}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((row, ri) => (
                <tr key={ri} className="border-b border-border odd:bg-card even:bg-band/35 hover:bg-mint/40">
                  <td className="border-r border-border px-3 py-2 text-right font-mono-ui text-[10px] text-muted-foreground">{ri + 1}</td>
                  {header.map((_, ci) => (
                    <td key={ci} className="max-w-xs border-r border-border px-3 py-2 text-foreground last:border-r-0">
                      {row[ci] ?? ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

/* ---------------- Styled Audio & Video Players ---------------- */
const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

function AudioPlayer({ src, title }: { src: string; title: string }) {
  const ref = useRef<HTMLAudioElement | null>(null);
  const [rate, setRate] = useState(1);

  const changeRate = (r: number) => {
    setRate(r);
    if (ref.current) ref.current.playbackRate = r;
  };

  return (
    <div className="grid h-full place-items-center bg-gradient-to-br from-mint/60 via-band to-sky/50 p-6">
      <div className="w-full max-w-xl rounded-3xl border border-border bg-card p-8 shadow-soft">
        <div className="flex items-center gap-4">
          <div className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-primary to-deep text-primary-foreground shadow-soft">
            <Volume2 className="h-7 w-7" />
          </div>
          <div className="min-w-0">
            <span className="eyebrow text-primary">Reproductor de audio</span>
            <h3 className="mt-0.5 truncate text-lg font-semibold text-foreground">{title}</h3>
          </div>
        </div>
        {/* Decorative equalizer bar */}
        <div className="my-6 flex h-12 items-end justify-center gap-1.5 rounded-2xl bg-band/80 px-6 py-3" aria-hidden="true">
          {[32, 65, 48, 86, 55, 95, 70, 42, 80, 62, 90, 44, 72, 58, 85, 38, 66, 50].map((h, i) => (
            <span
              key={i}
              className="w-1.5 rounded-full bg-primary/55"
              style={{ height: `${h}%` }}
            />
          ))}
        </div>
        <audio ref={ref} src={src} controls autoPlay className="w-full" />
        <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
          <span>Velocidad de reproducción</span>
          <div className="flex items-center gap-1">
            {SPEEDS.map((s) => (
              <button
                key={s}
                onClick={() => changeRate(s)}
                className={`rounded-full px-2.5 py-1 font-mono-ui text-[11px] font-semibold transition-colors ${
                  rate === s ? "bg-primary text-primary-foreground" : "border border-border hover:bg-muted"
                }`}
              >
                {s}x
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function VideoPlayer({ src }: { src: string }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const [rate, setRate] = useState(1);

  const changeRate = (r: number) => {
    setRate(r);
    if (ref.current) ref.current.playbackRate = r;
  };

  return (
    <div className="flex h-full flex-col bg-neutral-950">
      <div className="relative min-h-0 flex-1 grid place-items-center p-2 sm:p-4">
        <video ref={ref} src={src} controls autoPlay className="max-h-full max-w-full rounded-xl shadow-2xl" />
      </div>
      <div className="flex items-center justify-end gap-2 border-t border-white/10 bg-neutral-900 px-4 py-2 text-xs text-neutral-300">
        <span>Velocidad:</span>
        {SPEEDS.map((s) => (
          <button
            key={s}
            onClick={() => changeRate(s)}
            className={`rounded-full px-2.5 py-0.5 font-mono-ui text-[11px] font-semibold ${
              rate === s ? "bg-primary text-white" : "bg-white/10 hover:bg-white/20"
            }`}
          >
            {s}x
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------------- Main Viewer Host ---------------- */
export function ViewerHost() {
  const item = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => current,
    () => null,
  );
  const [src, setSrc] = useState<string | null>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [slides, setSlides] = useState<PptxSlide[] | null>(null);
  const [sheet, setSheet] = useState<SpreadsheetData | null>(null);
  const [parsing, setParsing] = useState(false);
  const [imgZoom, setImgZoom] = useState(1);
  const [full, setFull] = useState(false);
  const kind = item ? kindOf(item) : null;

  useEffect(() => {
    setSrc(null);
    setHtml(null);
    setSlides(null);
    setSheet(null);
    setImgZoom(1);
    setParsing(false);
    if (!item) return;

    let cancelled = false;
    let revokePptx: (() => void) | null = null;
    const k = kindOf(item);

    (async () => {
      let url = item.url ?? null;
      if (!url && item.path) {
        const { data, error } = await supabase.storage.from("documents").createSignedUrl(item.path, 60 * 30);
        if (error) {
          toast.error("No tienes acceso a este archivo");
          current = null;
          emit();
          return;
        }
        url = data.signedUrl;
      }
      if (cancelled) return;
      setSrc(url);
      if (!url) return;

      if (k === "text" || k === "markdown") {
        setParsing(true);
        try {
          const res = await fetch(url);
          const raw = (await res.text()).slice(0, 220_000);
          if (!cancelled) setHtml(renderRichTextToHtml(raw, { isMarkdown: k === "markdown", title: item.title }));
        } catch {
          if (!cancelled && item.text) setHtml(renderRichTextToHtml(item.text, { title: item.title }));
        } finally {
          if (!cancelled) setParsing(false);
        }
      } else if (k === "csv") {
        setParsing(true);
        try {
          const res = await fetch(url);
          const raw = (await res.text()).slice(0, 300_000);
          if (!cancelled) setSheet(parseCsvToSheet(raw));
        } finally {
          if (!cancelled) setParsing(false);
        }
      } else if (k === "docx") {
        setParsing(true);
        try {
          const res = await fetch(url);
          const buf = await res.arrayBuffer();
          const rendered = await renderDocxToHtml(buf);
          if (!cancelled) setHtml(rendered || renderRichTextToHtml(item.text ?? "", { title: item.title }));
        } catch {
          if (!cancelled) setHtml(renderRichTextToHtml(item.text || "No se pudo previsualizar este documento.", { title: item.title }));
        } finally {
          if (!cancelled) setParsing(false);
        }
      } else if (k === "pptx") {
        setParsing(true);
        try {
          const res = await fetch(url);
          const buf = await res.arrayBuffer();
          const parsed = await parsePptxSlides(buf);
          if (cancelled) {
            parsed.revoke();
            return;
          }
          revokePptx = parsed.revoke;
          setSlides(parsed.slides);
        } catch {
          if (!cancelled) setHtml(renderRichTextToHtml(item.text || "No se pudo leer la presentación.", { title: item.title }));
        } finally {
          if (!cancelled) setParsing(false);
        }
      } else if (k === "spreadsheet") {
        setParsing(true);
        try {
          const res = await fetch(url);
          const buf = await res.arrayBuffer();
          const parsed = await parseSpreadsheet(buf);
          if (!cancelled) setSheet(parsed);
        } catch {
          if (!cancelled) setHtml(renderRichTextToHtml(item.text || "No se pudo leer la hoja de cálculo.", { title: item.title }));
        } finally {
          if (!cancelled) setParsing(false);
        }
      } else if (k === "office-legacy") {
        setHtml(
          renderRichTextToHtml(
            item.text || "Vista previa limitada para formatos Office clásicos (.doc/.ppt). Usa el botón Descargar para abrir el archivo original.",
            { title: item.title },
          ),
        );
      }
    })();

    return () => {
      cancelled = true;
      revokePptx?.();
    };
  }, [item]);

  const close = () => {
    current = null;
    setFull(false);
    emit();
  };
  const ytId = item?.url ? youtubeId(item.url) : null;
  const vimeoId = item?.url?.match(/vimeo\.com\/(\d+)/)?.[1];
  const meta = kind ? KIND_META[kind] : null;
  const MetaIcon = meta?.icon ?? FileText;

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && close()}>
      <DialogContent
        className={`flex flex-col gap-0 overflow-hidden p-0 [&>button]:hidden ${
          full ? "h-screen max-h-screen w-screen max-w-none rounded-none" : "h-[88vh] w-[94vw] max-w-6xl rounded-2xl"
        }`}
      >
        <div className="flex items-center gap-2.5 border-b border-border bg-surface px-4 py-3">
          {meta && (
            <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${meta.badge}`}>
              <MetaIcon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{meta.label}</span>
            </span>
          )}
          <DialogTitle className="min-w-0 flex-1 truncate text-base font-semibold">{item?.title}</DialogTitle>
          {src && kind !== "youtube" && kind !== "vimeo" && (
            <a
              href={src}
              download={item?.title}
              target="_blank"
              rel="noreferrer"
              aria-label="Descargar"
              title="Descargar archivo"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-semibold text-primary transition-colors hover:bg-mint"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Descargar</span>
            </a>
          )}
          {src && (
            <a
              href={src}
              target="_blank"
              rel="noreferrer"
              aria-label="Abrir en otra pestaña"
              title="Abrir en otra pestaña"
              className="grid h-9 w-9 place-items-center rounded-full text-primary transition-colors hover:bg-mint"
            >
              <ExternalLink className="h-4 w-4" />
            </a>
          )}
          <button
            onClick={() => setFull((f) => !f)}
            aria-label={full ? "Reducir" : "Pantalla completa"}
            title={full ? "Reducir" : "Pantalla completa"}
            className="grid h-9 w-9 place-items-center rounded-full text-primary transition-colors hover:bg-mint"
          >
            {full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
          <button
            onClick={close}
            aria-label="Cerrar"
            className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative min-h-0 flex-1 bg-band">
          {(!src || parsing) && (
            <div className="grid h-full place-items-center text-sm text-muted-foreground">
              <span className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                {parsing ? "Preparando vista enriquecida…" : "Cargando archivo…"}
              </span>
            </div>
          )}

          {src && !parsing && kind === "youtube" && (
            <iframe
              className="h-full w-full"
              src={`https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&rel=0`}
              title={item?.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          )}

          {src && !parsing && kind === "vimeo" && (
            <iframe
              className="h-full w-full"
              src={`https://player.vimeo.com/video/${vimeoId}?autoplay=1`}
              title={item?.title}
              allow="autoplay; fullscreen; picture-in-picture"
              allowFullScreen
            />
          )}

          {src && !parsing && kind === "image" && (
            <div className="flex h-full flex-col">
              <div className="flex items-center justify-end gap-1.5 border-b border-border bg-card px-4 py-2 text-xs">
                <button onClick={() => setImgZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))} className="grid h-8 w-8 place-items-center rounded-lg border border-border hover:bg-muted" aria-label="Alejar">
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button onClick={() => setImgZoom(1)} className="rounded-lg border border-border px-2.5 py-1 font-mono-ui hover:bg-muted">
                  {Math.round(imgZoom * 100)}%
                </button>
                <button onClick={() => setImgZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))} className="grid h-8 w-8 place-items-center rounded-lg border border-border hover:bg-muted" aria-label="Acercar">
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid min-h-0 flex-1 place-items-center overflow-auto bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:16px_16px] p-6">
                <img
                  src={src}
                  alt={item?.title}
                  style={{ transform: `scale(${imgZoom})`, transformOrigin: "center" }}
                  className="max-h-full max-w-full rounded-xl object-contain shadow-soft transition-transform"
                />
              </div>
            </div>
          )}

          {src && !parsing && kind === "video" && <VideoPlayer src={src} />}

          {src && !parsing && kind === "audio" && <AudioPlayer src={src} title={item?.title ?? "Audio"} />}

          {src && !parsing && kind === "pdf" && <PdfViewer url={src} title={item?.title ?? "PDF"} />}

          {src && !parsing && kind === "pptx" && slides && <PptxViewer slides={slides} title={item?.title ?? "Presentación"} />}

          {src && !parsing && (kind === "spreadsheet" || kind === "csv") && sheet && <SpreadsheetViewer data={sheet} />}

          {src && !parsing && kind === "web" && (
            <div className="flex h-full flex-col">
              <p className="flex flex-wrap items-center gap-2 border-b border-border bg-mint/70 px-4 py-2 text-xs text-primary">
                Algunas páginas bloquean su visualización incrustada. Si ves la vista en blanco,
                <a href={src} target="_blank" rel="noreferrer" className="font-semibold underline">
                  ábrela en otra pestaña
                </a>
                .
              </p>
              <iframe
                className="min-h-0 w-full flex-1 bg-card"
                src={src}
                title={item?.title}
                sandbox="allow-scripts allow-same-origin allow-popups allow-forms"
              />
            </div>
          )}

          {!parsing && html !== null && (
            <div className="h-full overflow-auto bg-band/80 p-4 sm:p-8">
              <article className="mx-auto max-w-3xl rounded-2xl border border-border bg-card px-6 py-7 shadow-soft sm:px-10 sm:py-9">
                <div className="mb-6 flex items-center justify-between border-b border-border pb-3 text-xs text-muted-foreground">
                  <span className="eyebrow text-primary">{meta?.label ?? "Documento"}</span>
                  <span>Lectura optimizada</span>
                </div>
                <div className="doc-prose" dangerouslySetInnerHTML={{ __html: html }} />
              </article>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
