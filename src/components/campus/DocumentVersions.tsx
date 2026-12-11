import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { History, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { ACCEPT, extractText, formatBytes, inferMime, isAudioOrVideo, maxBytesFor } from "@/lib/extract";
import { openViewer } from "@/components/campus/MediaViewer";

type Doc = { id: string; title: string; topic?: string | null; version?: number; campaign_id: string | null; file_path: string; external_url: string | null };

export function DocumentVersions({ doc, canManage, onClose }: { doc: Doc; canManage: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState("");
  const [note, setNote] = useState("");
  const [title, setTitle] = useState(doc.title);
  const [topic, setTopic] = useState(doc.topic ?? "");
  const versions = useQuery({
    queryKey: ["document-versions", doc.id],
    queryFn: async () => {
      const [r, cur] = await Promise.all([
        supabase.from("document_versions").select("*").eq("document_id", doc.id).order("version", { ascending: false }),
        supabase.from("documents").select("version_author, version_note, created_by").eq("id", doc.id).maybeSingle(),
      ]);
      if (r.error) throw r.error;
      if (cur.error) throw cur.error;
      const ids = [...new Set([...(r.data ?? []).map((v) => v.author_id ?? v.saved_by), cur.data?.version_author ?? cur.data?.created_by].filter(Boolean) as string[])];
      const pr = ids.length ? await supabase.from("profiles").select("id, full_name").in("id", ids) : { data: [], error: null };
      if (pr.error) throw pr.error;
      const names = new Map((pr.data ?? []).map((x) => [x.id, x.full_name]));
      const who = (id: string | null | undefined) => (id && names.get(id)) || "Persona fuera de tu alcance";
      return {
        list: (r.data ?? []).map((v) => ({ ...v, author: v.author_id ? who(v.author_id) : "Sin registro (versión anterior a este cambio)" })),
        current: { author: who(cur.data?.version_author ?? cur.data?.created_by), note: cur.data?.version_note ?? "" },
      };
    },
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["documents"] }); qc.invalidateQueries({ queryKey: ["document-versions", doc.id] }); };

  async function uploadNew(file: File | undefined) {
    if (!file || busy) return;
    setBusy(true);
    let path = "";
    try {
      if (file.size > maxBytesFor(file.name)) throw new Error(isAudioOrVideo(file.name) ? "supera 100 MB" : "supera 25 MB");
      const mime = inferMime(file);
      const text = await extractText(file);
      path = `${doc.campaign_id || "global"}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, "_")}`;
      const up = await supabase.storage.from("documents").upload(path, file, mime ? { contentType: mime } : {});
      if (up.error) throw up.error;
      const r = await supabase.rpc("replace_document", { _doc: doc.id, _file_path: path, _mime: mime, _size: file.size, _text: text, _url: null as unknown as string, _title: "", _note: note });
      if (r.error) throw r.error;
      toast.success(`Versión ${r.data} guardada; la anterior queda en el historial`); setNote("");
      refresh();
    } catch (e) {
      if (path) await supabase.storage.from("documents").remove([path]);
      toast.error(e instanceof Error ? e.message : "No se pudo subir la versión");
    } finally { setBusy(false); }
  }
  async function saveDetails(e: React.FormEvent) {
    e.preventDefault();
    if (busy || title.trim().length < 2) return;
    setBusy(true);
    try {
      const r = await supabase.rpc("update_document_details", { _doc: doc.id, _title: title.trim(), _topic: topic.trim() });
      if (r.error) throw r.error;
      toast.success("Datos del documento actualizados"); refresh();
    } catch (err) { toast.error(err instanceof Error ? err.message : "No se pudo guardar"); }
    finally { setBusy(false); }
  }
  async function newLink(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !link.trim()) return;
    setBusy(true);
    try {
      const r = await supabase.rpc("replace_document", { _doc: doc.id, _file_path: "", _mime: "", _size: 0, _text: "", _url: link.trim(), _title: "", _note: note });
      if (r.error) throw r.error;
      toast.success(`Versión ${r.data} guardada`); setLink(""); setNote(""); refresh();
    } catch (err) { toast.error(err instanceof Error ? err.message : "No se pudo guardar"); }
    finally { setBusy(false); }
  }
  async function restore(id: string, v: number) {
    if (busy) return;
    const why = prompt(`¿Restaurar la versión ${v}? La versión actual se guardará en el historial.\n\nNota opcional sobre el motivo:`, "");
    if (why === null) return;
    setBusy(true);
    try {
      const r = await supabase.rpc("restore_document_version", { _version: id, _note: why });
      if (r.error) throw r.error;
      toast.success(`Versión ${v} restaurada como versión ${r.data}`); refresh();
    } catch (e) { toast.error(e instanceof Error ? e.message : "No se pudo restaurar"); }
    finally { setBusy(false); }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-auto">
        <DialogTitle className="flex items-center gap-2"><History className="h-4 w-4" />{canManage ? "Editar" : "Versiones de"} «{doc.title}»</DialogTitle>
        <p className="text-sm">Versión actual: <b>{doc.version ?? 1}</b>{versions.data && <> · subida por {versions.data.current.author}{versions.data.current.note && <> · «{versions.data.current.note}»</>}</>}. Los cursos que usan este documento verán siempre la versión actual.</p>
        {canManage && (
          <form onSubmit={saveDetails} className="grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-[1fr_160px_auto] sm:items-end">
            <label className="block text-xs font-semibold">Título
              <input value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} aria-label="Título del documento" className="mt-1 h-10 w-full rounded-lg border border-border bg-card px-3 text-sm font-normal" />
            </label>
            <label className="block text-xs font-semibold">Tema
              <input value={topic} maxLength={80} onChange={(e) => setTopic(e.target.value)} placeholder="General" aria-label="Tema del documento" className="mt-1 h-10 w-full rounded-lg border border-border bg-card px-3 text-sm font-normal" />
            </label>
            <button disabled={busy || title.trim().length < 2 || (title.trim() === doc.title && topic.trim() === (doc.topic ?? ""))} className="h-10 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">Guardar datos</button>
          </form>
        )}
        {canManage && (
          <div className="space-y-2 rounded-xl border border-border p-3">
            <label className="block text-xs font-semibold">Nota de cambios (opcional)
              <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="Ej.: se actualizaron los precios de octubre" className="mt-1 h-10 w-full rounded-lg border border-border bg-card px-3 text-sm font-normal" />
            </label>
            {doc.external_url ? (
              <form onSubmit={newLink} className="flex gap-2">
                <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Nuevo enlace https://…" aria-label="Nuevo enlace" className="h-10 flex-1 rounded-lg border border-border bg-card px-3 text-sm" />
                <button disabled={busy || !link.trim()} className="rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">Guardar</button>
              </form>
            ) : (
              <label className={`inline-flex cursor-pointer items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground ${busy ? "opacity-60" : ""}`}>
                <Upload className="h-4 w-4" />{busy ? "Procesando…" : "Subir nueva versión"}
                <input type="file" accept={ACCEPT} disabled={busy} className="hidden" onChange={(e) => { uploadNew(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
            )}
          </div>
        )}
        {versions.isLoading ? <p className="text-sm text-muted-foreground">Cargando historial…</p>
        : versions.isError ? <p role="alert" className="text-sm text-destructive">No se cargó el historial. <button className="underline" onClick={() => versions.refetch()}>Reintentar</button></p>
        : !versions.data?.list.length ? <p className="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">Aún no hay versiones anteriores.</p>
        : (
          <ul className="divide-y divide-border">
            {versions.data.list.map((v) => (
              <li key={v.id} className="flex flex-wrap items-center gap-2 py-3 text-sm">
                <span className="flex-1"><b>Versión {v.version}</b> · {v.title}<small className="block text-muted-foreground">Subida por {v.author}{v.note ? <> · «{v.note}»</> : ""}</small><small className="block text-muted-foreground">Reemplazada el {new Date(v.saved_at).toLocaleString("es")}{v.external_url ? " · enlace" : v.size_bytes ? ` · ${formatBytes(v.size_bytes)}` : ""}</small></span>
                <button onClick={() => openViewer({ title: `${v.title} (v${v.version})`, path: v.external_url ? null : v.file_path, url: v.external_url, mime: v.mime, text: v.extracted_text })} className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-primary">Ver</button>
                {canManage && <button disabled={busy} onClick={() => restore(v.id, v.version)} className="rounded-full border border-primary px-3 py-1.5 text-xs font-semibold text-primary disabled:opacity-50">Restaurar</button>}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
