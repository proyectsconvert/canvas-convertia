import { requirePerm, warm } from "@/lib/guard";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { matchesCampaign, useActiveCampaign } from "@/lib/active-campaign";
import { FileAudio, FileText, Film, Image as ImageIcon, Link2, Trash2, Upload, Youtube } from "lucide-react";
import { openViewer, youtubeId } from "@/components/campus/MediaViewer";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { campaignsQuery, documentsQuery, meQuery } from "@/lib/campus";
import { useInstitution } from "@/lib/institution";
import { ACCEPT, MAX_BYTES, MAX_MEDIA_BYTES, extractText, isMedia } from "@/lib/extract";
import { DocumentVersions } from "@/components/campus/DocumentVersions";
import { PageHead } from "@/components/campus/AppShell";

export const Route = createFileRoute("/_authenticated/contenidos")({
  beforeLoad: requirePerm("tab_contenidos"),
  loader: warm(() => [documentsQuery]),
  head: () => ({
    meta: [
      { title: "Documentos · Campus Vivo" },
      { name: "description", content: "Sube y organiza documentos por campaña y tema." },
      { property: "og:title", content: "Documentos · Campus Vivo" },
      { property: "og:description", content: "Biblioteca privada de documentos por campaña." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Documents,
});

type DocLike = { title: string; file_path: string; mime?: string | null; external_url?: string | null; extracted_text?: string | null };

/** Opens any campus document (file or link) in the in-platform viewer. */
export function openDocument(d: DocLike) {
  openViewer({ title: d.title, path: d.external_url ? null : d.file_path, url: d.external_url ?? null, mime: d.mime ?? null, text: d.extracted_text ?? null });
}

export function DocIcon({ d }: { d: { mime?: string | null; external_url?: string | null } }) {
  const m = d.mime ?? "";
  const Icon = d.external_url && youtubeId(d.external_url) ? Youtube : d.external_url ? Link2 : m.startsWith("image/") ? ImageIcon : m.startsWith("video/") ? Film : m.startsWith("audio/") ? FileAudio : FileText;
  return <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-mint text-primary"><Icon className="h-4 w-4" /></div>;
}

function Documents() {
  const { data: me } = useQuery(meQuery);
  const { data: docs = [] } = useQuery(documentsQuery);
  const { data: camp } = useQuery(campaignsQuery);
  const qc = useQueryClient();
  const [campaignId, setCampaignId] = useState("");
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");
  const active = useActiveCampaign();
  const {tenantId} = useInstitution();
  useEffect(()=>setCampaignId(active),[active]);
  const [kind, setKind] = useState("");
  const [versionsOf, setVersionsOf] = useState<string | null>(null);
  const [topicFilter, setTopicFilter] = useState("");
  const usage = useQuery({
    queryKey: ["document-usage"],
    queryFn: async () => {
      const r = await supabase.from("lessons").select("document_id, course_modules(courses(title))").not("document_id", "is", null);
      if (r.error) throw r.error;
      const map = new Map<string, string[]>();
      for (const l of r.data ?? []) {
        const t = (l.course_modules as { courses: { title: string } | null } | null)?.courses?.title ?? "Curso";
        const arr = map.get(l.document_id!) ?? [];
        if (!arr.includes(t)) arr.push(t);
        map.set(l.document_id!, arr);
      }
      return map;
    },
  });

  async function upload(files: FileList | null) {
    if (!files?.length || !me || !tenantId) return;
    setBusy(true);
    for (const file of Array.from(files)) {
      try {
        if (file.size > (isMedia(file.name) ? MAX_MEDIA_BYTES : MAX_BYTES)) throw new Error(isMedia(file.name) ? "supera 50 MB" : "supera 8 MB");
        const text = await extractText(file);
        const path = `${campaignId || "global"}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, "_")}`;
        const up = await supabase.storage.from("documents").upload(path, file, file.type ? { contentType: file.type } : {});
        if (up.error) throw up.error;
        const { error } = await supabase.from("documents").insert({
          title: file.name.replace(/\.[^.]+$/, "").slice(0, 200),
          topic: topic.trim().slice(0, 80) || "General",
          campaign_id: campaignId || null,
      tenant_id: tenantId,
          file_path: path,
          mime: file.type,
          size_bytes: file.size,
          extracted_text: text,
          created_by: me.id,
        });
        if (error) {
          await supabase.storage.from("documents").remove([path]);
          throw error;
        }
        toast.success(isMedia(file.name) ? `${file.name}: subido` : `${file.name}: ${text.length.toLocaleString()} caracteres extraídos`);
      } catch (e) {
        toast.error(`${file.name}: ${e instanceof Error ? e.message : "error"}`);
      }
    }
    setBusy(false);
    qc.invalidateQueries({ queryKey: ["documents"] });
  }

  const [link, setLink] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  async function addLink(e: React.FormEvent) {
    e.preventDefault();
    if (!me || !tenantId) return;
    let url: URL;
    try { url = new URL(link.trim()); } catch { toast.error("Enlace inválido"); return; }
    if (!/^https?:$/.test(url.protocol)) { toast.error("El enlace debe empezar por https://"); return; }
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
    if (error) { toast.error(error.message); return; }
    toast.success("Enlace agregado");
    setLink(""); setLinkTitle("");
    qc.invalidateQueries({ queryKey: ["documents"] });
  }

  async function remove(id: string, path: string) {
    const used = usage.data?.get(id);
    if (used?.length) { toast.error(`No se puede eliminar: lo usan ${used.join(", ")}. Quítalo de esas lecciones primero.`); return; }
    if (!confirm("¿Eliminar este documento? El archivo también se borrará.")) return;
    const vs = await supabase.from("document_versions").select("file_path").eq("document_id", id);
    const oldFiles = (vs.data ?? []).map((v) => v.file_path).filter((f) => f && f !== path);
    // Files first: storage access is checked against the document row, which must still exist.
    const files = [path, ...oldFiles].filter(Boolean);
    if (files.length) {
      const rm = await supabase.storage.from("documents").remove(files);
      if (rm.error) { toast.error(`No se pudo borrar el archivo: ${rm.error.message}`); return; }
    }
    const { error } = await supabase.from("documents").delete().eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    qc.invalidateQueries({ queryKey: ["documents"] });
  }

  const canUpload = !!me?.permissions.has("upload");
  // Editing/deleting others' documents is delegable from "Permisos por rol" (Editar / Eliminar contenidos).
  const canManageDoc = (d: { created_by: string | null }) => canUpload && (d.created_by === me?.id || !!me?.isAdmin || !!me?.permissions.has("edit"));
  const canDeleteDoc = (d: { created_by: string | null }) => d.created_by === me?.id || !!me?.isAdmin || !!me?.permissions.has("delete_content");
  const kindOf = (d: { external_url?: string | null; mime?: string | null }) => d.external_url ? (youtubeId(d.external_url) || /vimeo/.test(d.external_url) ? "video" : "web") : (d.mime ?? "").startsWith("image/") ? "imagen" : (d.mime ?? "").startsWith("video/") || (d.mime ?? "").startsWith("audio/") ? "video" : "documento";
  const topics = [...new Set(docs.map((d) => d.topic))].sort();
  const shown = docs.filter((d) => (!kind || kindOf(d) === kind) && (!topicFilter || d.topic === topicFilter)).filter((d) => matchesCampaign(active, d.campaign_id) && (!active || d.tenant_id===tenantId) && `${d.title} ${d.topic} ${d.campaigns?.name ?? ""}`.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div>
      <PageHead eyebrow="Biblioteca privada" title="Documentos" sub="PDF, Word, texto, imágenes, videos, audios o enlaces (YouTube, Vimeo, páginas). Todo se visualiza dentro del campus." />
      {!canUpload && me && <p className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">Puedes consultar los documentos, pero no tienes permiso para subir archivos o enlaces.</p>}
      {canUpload && <>
      <div className="grid gap-3 rounded-2xl border border-border bg-card p-5 md:grid-cols-[220px_1fr_auto]">
        <select value={campaignId} onChange={(e) => setCampaignId(e.target.value)} className="h-11 rounded-lg border border-border bg-card px-3">
          <option value="">Global (todas las campañas)</option>
          {camp?.campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Tema (ej. Oferta, Políticas, Procesos)" className="h-11 rounded-lg border border-border bg-card px-3" />
        <label className={`flex h-11 cursor-pointer items-center gap-2 rounded-full bg-primary px-5 font-semibold text-primary-foreground ${busy ? "opacity-60" : ""}`}>
          <Upload className="h-4 w-4" /> {busy ? "Procesando…" : "Subir archivos"}
          <input type="file" multiple accept={ACCEPT} disabled={busy} className="hidden" onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
        </label>
      </div>
      <form onSubmit={addLink} className="mt-3 grid gap-3 rounded-2xl border border-border bg-card p-5 md:grid-cols-[1fr_260px_auto]">
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Pega un enlace de YouTube, Vimeo o página web" className="h-11 rounded-lg border border-border bg-card px-3" />
        <input value={linkTitle} onChange={(e) => setLinkTitle(e.target.value)} placeholder="Título (opcional)" className="h-11 rounded-lg border border-border bg-card px-3" />
        <button disabled={!link.trim()} className="flex h-11 items-center gap-2 rounded-full border border-border px-5 font-semibold text-primary disabled:opacity-50"><Link2 className="h-4 w-4" /> Agregar enlace</button>
      </form>
      <p className="mt-2 text-xs text-muted-foreground">«Global» significa: visible para todas las campañas de tu cuenta, no para otras cuentas. Límites: 8 MB por documento, 50 MB por video o audio. Se extrae texto de PDF, Word, texto y CSV; las imágenes, videos y enlaces solo se visualizan (no hay lectura automática de imágenes ni transcripción).</p>
      </>}
      <div className="mt-5 grid gap-3 sm:grid-cols-[1fr_180px_180px]">
      <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Buscar por título, tema o campaña" aria-label="Buscar documentos" className="h-11 w-full rounded-lg border border-border bg-card px-3" />
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Tipo" className="h-11 rounded-lg border border-border bg-card px-3">
          <option value="">Todos los tipos</option><option value="documento">Documentos</option><option value="imagen">Imágenes</option><option value="video">Videos y audios</option><option value="web">Páginas web</option>
        </select>
        <select value={topicFilter} onChange={(e) => setTopicFilter(e.target.value)} aria-label="Tema" className="h-11 rounded-lg border border-border bg-card px-3">
          <option value="">Todos los temas</option>{topics.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      <div className="mt-4 overflow-hidden rounded-2xl border border-border bg-card">
        {shown.length === 0 && <p className="py-14 text-center text-muted-foreground">{docs.length ? "Ningún documento coincide con los filtros." : "Aún no hay documentos."}</p>}
        {shown.map((d, i) => (
          <motion.div key={d.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: i * 0.03 }} className="flex flex-wrap items-center gap-4 border-b border-border px-5 py-4 last:border-0">
            <DocIcon d={d} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{d.title}</div>
              <small className="text-muted-foreground">
                {d.campaigns?.name ?? "Global de la cuenta"} · {d.topic} · {d.external_url ? "Página web" : d.extracted_text ? `${d.extracted_text.length.toLocaleString()} caracteres` : (d.mime ?? "Archivo")} · {new Date(d.created_at).toLocaleDateString("es")}
              </small>
              {usage.data?.get(d.id)?.length ? <small className="block text-primary">En uso en: {usage.data.get(d.id)!.join(", ")}</small> : null}
            </div>
            <button onClick={() => setVersionsOf(d.id)} className="rounded-full border border-border px-4 py-2 text-xs font-semibold text-primary">{canManageDoc(d) ? "Editar" : "Versiones"}{d.version > 1 ? ` (v${d.version})` : ""}</button>
            <button onClick={() => openDocument(d)} className="rounded-full border border-border px-4 py-2 text-xs font-semibold text-primary">Ver</button>
            {canDeleteDoc(d) && (
              <button onClick={() => remove(d.id, d.file_path)} aria-label="Eliminar" className="grid h-8 w-8 place-items-center rounded-full text-destructive hover:bg-destructive/10"><Trash2 className="h-4 w-4" /></button>
            )}
          </motion.div>
        ))}
      </div>
      {versionsOf && (() => { const d = docs.find((x) => x.id === versionsOf); return d ? <DocumentVersions doc={d} canManage={canManageDoc(d)} onClose={() => setVersionsOf(null)} /> : null; })()}
    </div>
  );
}
