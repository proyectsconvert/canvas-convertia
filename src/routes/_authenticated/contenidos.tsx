import { requirePerm, warm } from "@/lib/guard";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { matchesCampaign, useActiveCampaign } from "@/lib/active-campaign";
import {
  Eye,
  FileAudio,
  FileSpreadsheet,
  FileText,
  Film,
  FolderOpen,
  History,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  List,
  Loader2,
  Presentation,
  Search,
  Trash2,
  Upload,
  X,
  Youtube,
} from "lucide-react";
import { openViewer, youtubeId } from "@/components/campus/MediaViewer";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { campaignsQuery, documentsQuery, meQuery } from "@/lib/campus";
import { useInstitution } from "@/lib/institution";
import {
  ACCEPT,
  extractText,
  formatBytes,
  inferMime,
  isAudio,
  isAudioOrVideo,
  isImage,
  isMedia,
  isPresentation,
  isSpreadsheet,
  isVideo,
  maxBytesFor,
} from "@/lib/extract";
import { DocumentVersions } from "@/components/campus/DocumentVersions";
import { PageHead } from "@/components/campus/AppShell";
import { ConfirmDialog, EmptyState, PageSkeleton, StatCard } from "@/components/campus/UiPrimitives";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_authenticated/contenidos")({
  beforeLoad: requirePerm("tab_contenidos"),
  loader: warm(() => [documentsQuery]),
  head: () => ({
    meta: [
      { title: "Documentos · Campus Vivo" },
      { name: "description", content: "Sube y organiza documentos, presentaciones, videos y audios por campaña y tema." },
      { property: "og:title", content: "Documentos · Campus Vivo" },
      { property: "og:description", content: "Biblioteca privada multimedia y documental por campaña." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Documents,
});

type DocLike = {
  title: string;
  file_path: string;
  mime?: string | null;
  external_url?: string | null;
  extracted_text?: string | null;
};

/** Opens any campus document (file or link) in the in-platform viewer. */
export function openDocument(d: DocLike) {
  openViewer({
    title: d.title,
    path: d.external_url ? null : d.file_path,
    url: d.external_url ?? null,
    mime: d.mime ?? null,
    text: d.extracted_text ?? null,
  });
}

export type DocCategory = "documento" | "presentacion" | "hoja" | "imagen" | "video" | "audio" | "web";

export function docCategory(d: { external_url?: string | null; mime?: string | null; file_path?: string | null }): DocCategory {
  if (d.external_url) {
    return youtubeId(d.external_url) || /vimeo\.com\/\d+/.test(d.external_url) ? "video" : "web";
  }
  const m = (d.mime ?? "").toLowerCase();
  const ref = (d.file_path ?? "").toLowerCase();
  if (m.startsWith("image/") || isImage(ref)) return "imagen";
  if (m.startsWith("video/") || isVideo(ref)) return "video";
  if (m.startsWith("audio/") || isAudio(ref)) return "audio";
  if (m.includes("presentation") || m.includes("powerpoint") || isPresentation(ref)) return "presentacion";
  if (m.includes("spreadsheet") || m.includes("excel") || m === "text/csv" || isSpreadsheet(ref)) return "hoja";
  return "documento";
}

export function docExtBadge(d: { external_url?: string | null; mime?: string | null; file_path?: string | null }): { label: string; tone: string } {
  if (d.external_url) {
    if (youtubeId(d.external_url)) return { label: "YouTube", tone: "bg-destructive/10 text-destructive" };
    if (/vimeo\.com\/\d+/.test(d.external_url)) return { label: "Vimeo", tone: "bg-info-soft text-info" };
    return { label: "Web", tone: "bg-muted text-foreground" };
  }
  const ext = (d.file_path ?? "").split(".").pop()?.toUpperCase() ?? "";
  const cat = docCategory(d);
  if (cat === "presentacion") return { label: ext || "PPT", tone: "bg-warning-soft text-warning-foreground" };
  if (cat === "hoja") return { label: ext || "XLS", tone: "bg-success-soft text-success" };
  if (cat === "video") return { label: ext || "VIDEO", tone: "bg-primary/15 text-primary" };
  if (cat === "audio") return { label: ext || "AUDIO", tone: "bg-peach text-warning-foreground" };
  if (cat === "imagen") return { label: ext || "IMG", tone: "bg-sky text-info" };
  if (ext === "PDF" || (d.mime ?? "").includes("pdf")) return { label: "PDF", tone: "bg-destructive/10 text-destructive" };
  if (ext === "DOCX" || ext === "DOC" || (d.mime ?? "").includes("word")) return { label: ext || "WORD", tone: "bg-info-soft text-info" };
  return { label: ext || "DOC", tone: "bg-mint text-primary" };
}

export function DocIcon({ d }: { d: { mime?: string | null; external_url?: string | null; file_path?: string | null } }) {
  const cat = docCategory(d);
  const Icon =
    d.external_url && youtubeId(d.external_url)
      ? Youtube
      : cat === "web"
        ? Link2
        : cat === "imagen"
          ? ImageIcon
          : cat === "video"
            ? Film
            : cat === "audio"
              ? FileAudio
              : cat === "presentacion"
                ? Presentation
                : cat === "hoja"
                  ? FileSpreadsheet
                  : FileText;
  const tone =
    cat === "presentacion"
      ? "bg-warning-soft text-warning-foreground"
      : cat === "hoja"
        ? "bg-success-soft text-success"
        : cat === "audio"
          ? "bg-peach text-warning-foreground"
          : cat === "imagen"
            ? "bg-sky text-info"
            : cat === "video"
              ? "bg-primary/15 text-primary"
              : "bg-mint text-primary";
  return (
    <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${tone}`}>
      <Icon className="h-4 w-4" />
    </div>
  );
}

const KIND_FILTERS: { id: "" | DocCategory; label: string }[] = [
  { id: "", label: "Todos" },
  { id: "documento", label: "Documentos" },
  { id: "presentacion", label: "Presentaciones" },
  { id: "hoja", label: "Hojas" },
  { id: "video", label: "Videos" },
  { id: "audio", label: "Audios" },
  { id: "imagen", label: "Imágenes" },
  { id: "web", label: "Enlaces" },
];

function Documents() {
  const { data: me } = useQuery(meQuery);
  const { data: docs = [], isLoading } = useQuery(documentsQuery);
  const { data: camp } = useQuery(campaignsQuery);
  const qc = useQueryClient();
  const [campaignId, setCampaignId] = useState("");
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number; name: string } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [filter, setFilter] = useState("");
  const [kind, setKind] = useState<"" | DocCategory>("");
  const [topicFilter, setTopicFilter] = useState("");
  const [versionsOf, setVersionsOf] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<{ id: string; title: string; path: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const active = useActiveCampaign();
  const { tenantId } = useInstitution();
  useEffect(() => setCampaignId(active), [active]);

  const usage = useQuery({
    queryKey: ["document-usage"],
    queryFn: async () => {
      const r = await supabase
        .from("lessons")
        .select("document_id, lesson_documents(document_id), course_modules(courses(title))");
      if (r.error) throw r.error;
      const map = new Map<string, string[]>();
      for (const l of r.data ?? []) {
        const t = (l.course_modules as { courses: { title: string } | null } | null)?.courses?.title ?? "Curso";
        for (const id of [l.document_id, ...l.lesson_documents.map((d) => d.document_id)]) {
          if (!id) continue;
          const arr = map.get(id) ?? [];
          if (!arr.includes(t)) arr.push(t);
          map.set(id, arr);
        }
      }
      return map;
    },
  });

  async function upload(files: FileList | File[] | null) {
    const list = files ? Array.from(files) : [];
    if (!list.length || !me || !tenantId) return;
    setBusy(true);
    let okCount = 0;
    for (let i = 0; i < list.length; i++) {
      const file = list[i];
      if (!file) continue;
      setUploadProgress({ current: i + 1, total: list.length, name: file.name });
      try {
        const limit = maxBytesFor(file.name);
        if (file.size > limit) {
          throw new Error(isAudioOrVideo(file.name) ? "supera 100 MB" : "supera 25 MB");
        }
        const mime = inferMime(file);
        const text = await extractText(file);
        const path = `${campaignId || "global"}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, "_")}`;
        const up = await supabase.storage.from("documents").upload(path, file, mime ? { contentType: mime } : {});
        if (up.error) throw up.error;
        const { error } = await supabase.from("documents").insert({
          title: file.name.replace(/\.[^.]+$/, "").slice(0, 200),
          topic: topic.trim().slice(0, 80) || "General",
          campaign_id: campaignId || null,
          tenant_id: tenantId,
          file_path: path,
          mime,
          size_bytes: file.size,
          extracted_text: text,
          created_by: me.id,
        });
        if (error) {
          await supabase.storage.from("documents").remove([path]);
          throw error;
        }
        okCount++;
        toast.success(
          isMedia(file.name)
            ? `${file.name}: cargado correctamente`
            : text
              ? `${file.name}: cargado (${text.length.toLocaleString()} caracteres extraídos)`
              : `${file.name}: cargado`,
        );
      } catch (e) {
        toast.error(`${file.name}: ${e instanceof Error ? e.message : "error al subir"}`);
      }
    }
    setBusy(false);
    setUploadProgress(null);
    if (okCount > 0) qc.invalidateQueries({ queryKey: ["documents"] });
  }

  const [link, setLink] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  async function addLink(e: React.FormEvent) {
    e.preventDefault();
    if (!me || !tenantId) return;
    let url: URL;
    try {
      url = new URL(link.trim());
    } catch {
      toast.error("Enlace inválido");
      return;
    }
    if (!/^https?:$/.test(url.protocol)) {
      toast.error("El enlace debe empezar por https://");
      return;
    }
    const yt = youtubeId(url.href);
    const { error } = await supabase.from("documents").insert({
      title: (linkTitle.trim() || (yt ? "Video de YouTube" : url.hostname)).slice(0, 200),
      topic: topic.trim().slice(0, 80) || "General",
      campaign_id: campaignId || null,
      tenant_id: tenantId,
      file_path: "",
      external_url: url.href,
      mime: yt ? "video/youtube" : "text/html",
      created_by: me.id,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Enlace agregado a la biblioteca");
    setLink("");
    setLinkTitle("");
    qc.invalidateQueries({ queryKey: ["documents"] });
  }

  async function confirmDelete() {
    if (!toDelete) return;
    const { id, path } = toDelete;
    const used = usage.data?.get(id);
    if (used?.length) {
      toast.error(`No se puede eliminar: lo usan ${used.join(", ")}. Quítalo de esas lecciones primero.`);
      setToDelete(null);
      return;
    }
    setDeleting(true);
    try {
      const vs = await supabase.from("document_versions").select("file_path").eq("document_id", id);
      const oldFiles = (vs.data ?? []).map((v) => v.file_path).filter((f) => f && f !== path);
      const files = [path, ...oldFiles].filter(Boolean);
      if (files.length) {
        const rm = await supabase.storage.from("documents").remove(files);
        if (rm.error) {
          toast.error(`No se pudo borrar el archivo: ${rm.error.message}`);
          return;
        }
      }
      const { error } = await supabase.from("documents").delete().eq("id", id);
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success("Archivo eliminado");
      qc.invalidateQueries({ queryKey: ["documents"] });
      setToDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  const canUpload = !!me?.permissions.has("upload");
  const canManageDoc = (d: { created_by: string | null }) =>
    canUpload && (d.created_by === me?.id || !!me?.isAdmin || !!me?.permissions.has("edit"));
  const canDeleteDoc = (d: { created_by: string | null }) =>
    d.created_by === me?.id || !!me?.isAdmin || !!me?.permissions.has("delete_content");

  const scopedDocs = docs.filter((d) => matchesCampaign(active, d.campaign_id) && (!active || d.tenant_id === tenantId));
  const topics = [...new Set(scopedDocs.map((d) => d.topic))].sort();
  const shown = scopedDocs.filter(
    (d) =>
      (!kind || docCategory(d) === kind) &&
      (!topicFilter || d.topic === topicFilter) &&
      `${d.title} ${d.topic} ${d.campaigns?.name ?? ""}`.toLowerCase().includes(filter.toLowerCase()),
  );

  const stats = {
    total: scopedDocs.length,
    docsAndSlides: scopedDocs.filter((d) => ["documento", "presentacion", "hoja"].includes(docCategory(d))).length,
    multimedia: scopedDocs.filter((d) => ["video", "audio", "imagen"].includes(docCategory(d))).length,
    inUse: scopedDocs.filter((d) => (usage.data?.get(d.id)?.length ?? 0) > 0).length,
  };

  const hasFilters = !!(filter || kind || topicFilter);

  return (
    <div>
      <PageHead
        eyebrow="Biblioteca multimedia"
        title="Documentos"
        sub="Carga documentos, presentaciones (PPT/PPTX), hojas de cálculo, imágenes, videos, audios o enlaces. Todo se previsualiza con diseño limpio dentro del campus."
      />

      {/* KPI Strip */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total en biblioteca" value={stats.total} hint="Disponibles en tu alcance" icon={FolderOpen} tone="primary" />
        <StatCard label="Docs y presentaciones" value={stats.docsAndSlides} hint="PDF, Word, PPTX, Excel y texto" icon={FileText} />
        <StatCard label="Multimedia" value={stats.multimedia} hint="Videos, audios e imágenes" icon={Film} tone="info" />
        <StatCard label="En uso en cursos" value={stats.inUse} hint="Vinculados a lecciones activas" icon={Presentation} tone="success" />
      </div>

      {/* Upload Workspace */}
      {!canUpload && me && (
        <div className="mb-6 rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">
          Puedes consultar y visualizar todos los archivos de tu alcance, pero tu rol no tiene permiso para subir nuevo contenido.
        </div>
      )}

      {canUpload && (
        <div className="mb-6 rounded-2xl border border-border bg-card p-5 shadow-soft">
          <Tabs defaultValue="files">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <TabsList>
                <TabsTrigger value="files" className="gap-1.5">
                  <Upload className="h-3.5 w-3.5" /> Subir archivos del PC
                </TabsTrigger>
                <TabsTrigger value="link" className="gap-1.5">
                  <Link2 className="h-3.5 w-3.5" /> Agregar enlace externo
                </TabsTrigger>
              </TabsList>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={campaignId}
                  onChange={(e) => setCampaignId(e.target.value)}
                  aria-label="Campaña destino"
                  className="h-9 rounded-lg border border-border bg-background px-3 text-xs font-medium"
                >
                  <option value="">Global de la cuenta</option>
                  {camp?.campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <input
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="Tema (ej. Inducción, Guiones, Producto)"
                  className="h-9 w-56 rounded-lg border border-border bg-background px-3 text-xs"
                />
              </div>
            </div>

            <TabsContent value="files" className="mt-0">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  void upload(e.dataTransfer.files);
                }}
                onClick={() => !busy && fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === " ") && !busy) fileInputRef.current?.click();
                }}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-all ${
                  dragging
                    ? "border-primary bg-mint/70"
                    : "border-border bg-band/50 hover:border-primary/50 hover:bg-mint/30"
                } ${busy ? "pointer-events-none opacity-75" : ""}`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept={ACCEPT}
                  disabled={busy}
                  className="hidden"
                  onChange={(e) => {
                    void upload(e.target.files);
                    e.target.value = "";
                  }}
                />
                {uploadProgress ? (
                  <div className="w-full max-w-md space-y-2">
                    <div className="flex items-center justify-center gap-2 text-sm font-semibold text-primary">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Subiendo {uploadProgress.current} de {uploadProgress.total}: {uploadProgress.name}
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div
                        className="h-full bg-primary transition-all"
                        style={{ width: `${Math.round((uploadProgress.current / uploadProgress.total) * 100)}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                      <Upload className="h-5 w-5" />
                    </div>
                    <p className="text-sm font-semibold text-foreground">
                      Arrastra tus archivos aquí o <span className="text-primary underline">explora tu equipo</span>
                    </p>
                    <p className="mt-1 max-w-xl text-xs text-muted-foreground">
                      Admite PDF, Word (.docx), PowerPoint (.pptx), Excel (.xlsx/.csv), texto/Markdown, imágenes, videos (.mp4/.webm/.mov hasta 100 MB) y audios (.mp3/.wav/.m4a hasta 100 MB).
                    </p>
                  </>
                )}
              </div>
            </TabsContent>

            <TabsContent value="link" className="mt-0">
              <form onSubmit={addLink} className="grid gap-3 md:grid-cols-[1fr_240px_auto]">
                <input
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  placeholder="https://youtube.com/watch?v=… o página web"
                  className="h-10 rounded-lg border border-border bg-background px-3 text-sm"
                />
                <input
                  value={linkTitle}
                  onChange={(e) => setLinkTitle(e.target.value)}
                  placeholder="Título descriptivo (opcional)"
                  className="h-10 rounded-lg border border-border bg-background px-3 text-sm"
                />
                <button
                  disabled={!link.trim()}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <Link2 className="h-4 w-4" /> Guardar enlace
                </button>
              </form>
            </TabsContent>
          </Tabs>
        </div>
      )}

      {/* Search, Kind Chips, Topic & View Switcher */}
      <div className="mb-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Buscar por título, tema o campaña…"
              aria-label="Buscar documentos"
              className="h-10 w-full rounded-xl border border-border bg-card pl-9 pr-9 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            />
            {filter && (
              <button
                onClick={() => setFilter("")}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <select
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value)}
            aria-label="Filtrar por tema"
            className="h-10 rounded-xl border border-border bg-card px-3 text-xs font-medium"
          >
            <option value="">Todos los temas ({topics.length})</option>
            {topics.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <div className="flex items-center rounded-xl border border-border bg-card p-1">
            <button
              onClick={() => setViewMode("grid")}
              aria-label="Vista en cuadrícula"
              className={`grid h-8 w-8 place-items-center rounded-lg transition-colors ${
                viewMode === "grid" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              onClick={() => setViewMode("list")}
              aria-label="Vista en lista"
              className={`grid h-8 w-8 place-items-center rounded-lg transition-colors ${
                viewMode === "list" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {KIND_FILTERS.map((f) => (
            <button
              key={f.id || "all"}
              onClick={() => setKind(f.id)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                kind === f.id
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground"
              }`}
            >
              {f.label}
            </button>
          ))}
          {hasFilters && (
            <button
              onClick={() => {
                setFilter("");
                setKind("");
                setTopicFilter("");
              }}
              className="ml-auto text-xs font-medium text-primary underline underline-offset-2"
            >
              Limpiar filtros
            </button>
          )}
        </div>
      </div>

      {/* Content List / Grid */}
      {isLoading ? (
        <PageSkeleton cards={0} rows={6} />
      ) : shown.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title={scopedDocs.length ? "Ningún archivo coincide con los filtros" : "Tu biblioteca aún está vacía"}
          description={
            scopedDocs.length
              ? "Prueba cambiando el tipo de archivo, el tema o el término de búsqueda."
              : "Sube tus primeros documentos, presentaciones, videos o audios para visualizarlos y usarlos en cursos e IA."
          }
          action={
            hasFilters ? (
              <button
                onClick={() => {
                  setFilter("");
                  setKind("");
                  setTopicFilter("");
                }}
                className="rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold text-primary hover:bg-mint"
              >
                Ver todos los archivos
              </button>
            ) : undefined
          }
        />
      ) : viewMode === "grid" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((d, i) => {
            const badge = docExtBadge(d);
            const usedIn = usage.data?.get(d.id) ?? [];
            const size = formatBytes(d.size_bytes);
            return (
              <motion.article
                key={d.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16, delay: Math.min(i * 0.02, 0.25) }}
                className="group flex flex-col justify-between rounded-2xl border border-border bg-card p-5 shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/35"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <DocIcon d={d} />
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <span className={`rounded-full px-2.5 py-0.5 font-mono-ui text-[10px] font-semibold ${badge.tone}`}>
                        {badge.label}
                      </span>
                      {d.version > 1 && (
                        <span className="rounded-full bg-muted px-2 py-0.5 font-mono-ui text-[10px] font-medium text-muted-foreground">
                          v{d.version}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => openDocument(d)}
                    className="mt-3 block w-full text-left font-semibold leading-snug text-foreground transition-colors group-hover:text-primary"
                  >
                    <span className="line-clamp-2">{d.title}</span>
                  </button>
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <span className="rounded-md bg-band px-2 py-0.5 font-medium text-foreground/80">{d.topic}</span>
                    <span>{d.campaigns?.name ?? "Global"}</span>
                    {size && <span>· {size}</span>}
                  </div>
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    {d.extracted_text
                      ? `${d.extracted_text.length.toLocaleString()} caracteres listos para IA`
                      : d.external_url
                        ? "Recurso externo incrustable"
                        : "Archivo multimedia visualizable"}
                    {" · "}
                    {new Date(d.created_at).toLocaleDateString("es")}
                  </p>
                  {usedIn.length > 0 && (
                    <p className="mt-2 truncate rounded-lg bg-mint/70 px-2.5 py-1 text-[11px] font-medium text-primary">
                      En uso: {usedIn.join(", ")}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex items-center gap-2 border-t border-border pt-3">
                  <button
                    onClick={() => openDocument(d)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
                  >
                    <Eye className="h-3.5 w-3.5" /> Abrir
                  </button>
                  <button
                    onClick={() => setVersionsOf(d.id)}
                    title={canManageDoc(d) ? "Editar o subir versión" : "Ver versiones"}
                    className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted"
                  >
                    <History className="h-3.5 w-3.5" />
                    <span>{canManageDoc(d) ? "Editar" : "Historial"}</span>
                  </button>
                  {canDeleteDoc(d) && (
                    <button
                      onClick={() => setToDelete({ id: d.id, title: d.title, path: d.file_path })}
                      aria-label="Eliminar"
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-destructive transition-colors hover:bg-destructive/10"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </motion.article>
            );
          })}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
          {shown.map((d) => {
            const badge = docExtBadge(d);
            const usedIn = usage.data?.get(d.id) ?? [];
            const size = formatBytes(d.size_bytes);
            return (
              <div
                key={d.id}
                className="flex flex-wrap items-center gap-4 border-b border-border px-5 py-3.5 transition-colors last:border-0 hover:bg-band/50"
              >
                <DocIcon d={d} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button onClick={() => openDocument(d)} className="truncate font-semibold hover:text-primary">
                      {d.title}
                    </button>
                    <span className={`rounded-full px-2 py-0.5 font-mono-ui text-[10px] font-semibold ${badge.tone}`}>
                      {badge.label}
                    </span>
                    {d.version > 1 && (
                      <span className="rounded-full bg-muted px-2 py-0.5 font-mono-ui text-[10px] text-muted-foreground">
                        v{d.version}
                      </span>
                    )}
                  </div>
                  <small className="text-muted-foreground">
                    {d.campaigns?.name ?? "Global"} · {d.topic}
                    {size ? ` · ${size}` : ""}
                    {d.extracted_text ? ` · ${d.extracted_text.length.toLocaleString()} caracteres` : ""}
                    {" · "}
                    {new Date(d.created_at).toLocaleDateString("es")}
                  </small>
                  {usedIn.length > 0 && (
                    <small className="block font-medium text-primary">En uso en: {usedIn.join(", ")}</small>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => openDocument(d)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground hover:opacity-90"
                  >
                    <Eye className="h-3.5 w-3.5" /> Abrir
                  </button>
                  <button
                    onClick={() => setVersionsOf(d.id)}
                    className="rounded-full border border-border px-3.5 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
                  >
                    {canManageDoc(d) ? "Editar" : "Versiones"}
                  </button>
                  {canDeleteDoc(d) && (
                    <button
                      onClick={() => setToDelete({ id: d.id, title: d.title, path: d.file_path })}
                      aria-label="Eliminar"
                      className="grid h-8 w-8 place-items-center rounded-full text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {versionsOf &&
        (() => {
          const d = docs.find((x) => x.id === versionsOf);
          return d ? <DocumentVersions doc={d} canManage={canManageDoc(d)} onClose={() => setVersionsOf(null)} /> : null;
        })()}

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="¿Eliminar este documento?"
        description={
          toDelete
            ? `Se eliminará permanentemente «${toDelete.title}» junto con su archivo almacenado y sus versiones anteriores.`
            : undefined
        }
        confirmLabel="Eliminar"
        destructive
        busy={deleting}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
