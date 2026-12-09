import { useEffect, useState, useSyncExternalStore } from "react";
import { Download, ExternalLink, Maximize2, Minimize2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

export type ViewerItem = { title: string; path?: string | null; url?: string | null; mime?: string | null; text?: string | null };

let current: ViewerItem | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Open any document, image, video, audio or link (YouTube, Vimeo…) inside the platform. */
export function openViewer(item: ViewerItem) {
  current = item;
  emit();
}

type Kind = "youtube" | "vimeo" | "image" | "video" | "audio" | "pdf" | "text" | "office" | "web";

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
  if (mime.startsWith("audio/") || /\.(mp3|wav|m4a|ogg|aac)$/.test(ref)) return "audio";
  if (mime === "application/pdf" || ref.endsWith(".pdf")) return "pdf";
  if (item.url && !item.path) return "web";
  if (mime.startsWith("text/") || /\.(txt|md|csv)$/.test(ref)) return "text";
  if (/\.(docx?|pptx?|xlsx?)$/.test(ref) || mime.includes("officedocument") || mime.includes("msword")) return "office";
  return "web";
}

export function ViewerHost() {
  const item = useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => current, () => null);
  const [src, setSrc] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [full, setFull] = useState(false);
  const kind = item ? kindOf(item) : null;

  useEffect(() => {
    setSrc(null);
    setText(null);
    if (!item) return;
    let cancelled = false;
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
      if (kindOf(item) === "text" && url) {
        const res = await fetch(url);
        if (!cancelled) setText((await res.text()).slice(0, 200_000));
      }
    })();
    return () => { cancelled = true; };
  }, [item]);

  const close = () => { current = null; setFull(false); emit(); };
  const ytId = item?.url ? youtubeId(item.url) : null;
  const vimeoId = item?.url?.match(/vimeo\.com\/(\d+)/)?.[1];

  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && close()}>
      <DialogContent
        className={`flex flex-col gap-0 overflow-hidden p-0 [&>button]:hidden ${full ? "h-screen max-h-screen w-screen max-w-none rounded-none" : "h-[88vh] w-[94vw] max-w-6xl rounded-2xl"}`}
      >
        <div className="flex items-center gap-2 border-b border-border bg-surface px-4 py-3">
          <DialogTitle className="min-w-0 flex-1 truncate text-base font-semibold">{item?.title}</DialogTitle>
          {src && kind !== "youtube" && kind !== "vimeo" && (
            <a href={src} download={item?.title} target="_blank" rel="noreferrer" aria-label="Descargar" className="grid h-9 w-9 place-items-center rounded-full text-primary hover:bg-mint"><Download className="h-4 w-4" /></a>
          )}
          {src && (
            <a href={src} target="_blank" rel="noreferrer" aria-label="Abrir en otra pestaña" className="grid h-9 w-9 place-items-center rounded-full text-primary hover:bg-mint"><ExternalLink className="h-4 w-4" /></a>
          )}
          <button onClick={() => setFull((f) => !f)} aria-label={full ? "Reducir" : "Pantalla completa"} className="grid h-9 w-9 place-items-center rounded-full text-primary hover:bg-mint">
            {full ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
          <button onClick={close} aria-label="Cerrar" className="grid h-9 w-9 place-items-center rounded-full text-primary hover:bg-mint"><X className="h-4 w-4" /></button>
        </div>
        <div className="relative min-h-0 flex-1 bg-band">
          {!src && <div className="grid h-full place-items-center text-sm text-muted-foreground">Cargando…</div>}
          {src && kind === "youtube" && (
            <iframe className="h-full w-full" src={`https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&rel=0`} title={item?.title} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />
          )}
          {src && kind === "vimeo" && (
            <iframe className="h-full w-full" src={`https://player.vimeo.com/video/${vimeoId}?autoplay=1`} title={item?.title} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen />
          )}
          {src && kind === "image" && <div className="grid h-full place-items-center overflow-auto p-4"><img src={src} alt={item?.title} className="max-h-full max-w-full object-contain" /></div>}
          {src && kind === "video" && <video src={src} controls autoPlay className="h-full w-full bg-foreground/90" />}
          {src && kind === "audio" && <div className="grid h-full place-items-center"><audio src={src} controls autoPlay className="w-full max-w-xl" /></div>}
          {src && kind === "pdf" && <iframe className="h-full w-full" src={src} title={item?.title} />}
          {src && kind === "web" && (
            <div className="flex h-full flex-col">
              <p className="flex flex-wrap items-center gap-2 bg-mint px-4 py-2 text-xs text-primary">
                Algunas páginas no permiten mostrarse dentro del campus. Si ves la vista en blanco,
                <a href={src} target="_blank" rel="noreferrer" className="font-semibold underline">ábrela en otra pestaña</a>.
              </p>
              <iframe className="min-h-0 w-full flex-1 bg-card" src={src} title={item?.title} sandbox="allow-scripts allow-same-origin allow-popups allow-forms" />
            </div>
          )}
          {kind === "text" && text !== null && <pre className="h-full overflow-auto whitespace-pre-wrap p-6 text-sm leading-relaxed">{text}</pre>}
          {src && kind === "office" && (
            <div className="h-full overflow-auto p-6">
              <p className="mb-4 rounded-lg bg-mint px-4 py-2 text-xs text-primary">Vista de lectura del documento. Usa “Descargar” para abrirlo con su formato original.</p>
              <pre className="whitespace-pre-wrap text-sm leading-relaxed">{item?.text || "Este documento no tiene texto para mostrar."}</pre>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
