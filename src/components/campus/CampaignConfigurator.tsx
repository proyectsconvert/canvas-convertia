import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, ArrowDown, ArrowUp, Archive, ChevronDown, ChevronUp, Plus, RotateCcw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { campaignsQuery, type Me } from "@/lib/campus";
import { routeQuery, type StageDraft } from "@/lib/campaign-route";
import { isRouteConflict, stagesEqual, moveItem } from "@/lib/route-editor";

type Campaign = { id: string; name: string; country_code: string; active: boolean; tenant_id: string | null };
type Course = { id: string; title: string; status: string; campaign_id: string | null; tenant_id: string | null };

const clone = (l: StageDraft[]) => l.map((s) => ({ ...s, courses: [...s.courses] }));

/**
 * Editing works on a local copy taken once when the dialog opens (`base`). Background refetches never
 * overwrite it; if the server version moves ahead, a banner warns before saving, and a rejected save
 * keeps the local work so nothing is lost.
 */
export function CampaignConfigurator({ open, onOpenChange, campaign, courses, me }: { open: boolean; onOpenChange: (o: boolean) => void; campaign: Campaign; courses: Course[]; me: Me }) {
  const qc = useQueryClient();
  const routeQ = useQuery({ ...routeQuery(campaign.id), enabled: open });
  const route = routeQ.data;
  const { data: camp } = useQuery(campaignsQuery);
  const isSuper = me.roles.includes("super_admin");
  const [tab, setTab] = useState<"general" | "ruta">("ruta");
  const [base, setBase] = useState<{ version: number; stages: StageDraft[] } | null>(null);
  const [stages, setStages] = useState<StageDraft[]>([]);
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [name, setName] = useState(campaign.name);
  const [country, setCountry] = useState(campaign.country_code);
  const [active, setActive] = useState(campaign.active);
  const own = courses.filter((c) => c.campaign_id === campaign.id && c.tenant_id === campaign.tenant_id);
  const titleOf = new Map(own.map((c) => [c.id, c]));

  // Take the editing base once per opening; later refetches only update `route` (used to detect conflicts).
  useEffect(() => {
    if (!open) { setBase(null); setConflict(false); return; }
    if (route && !base) { const b = { version: route.version, stages: clone(route.stages) }; setBase(b); setStages(clone(b.stages)); }
  }, [open, route, base]);
  useEffect(() => { if (open) { setName(campaign.name); setCountry(campaign.country_code); setActive(campaign.active); } }, [open, campaign.id, campaign.name, campaign.country_code, campaign.active]);

  const routeDirty = useMemo(() => !!base && !stagesEqual(base.stages, stages), [base, stages]);
  const generalDirty = name !== campaign.name || country !== campaign.country_code || active !== campaign.active;
  const dirty = routeDirty || generalDirty;
  const remoteAhead = !!base && !!route && route.version !== base.version;

  useEffect(() => {
    if (!open || !dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [open, dirty]);

  const edit = (i: number, patch: Partial<StageDraft>) => setStages((l) => l.map((s, k) => (k === i ? { ...s, ...patch } : s)));
  const move = (i: number, d: number) => setStages((l) => moveItem(l, i, i + d));
  const moveCourse = (i: number, ci: number, d: number) => setStages((l) => l.map((s, k) => (k === i ? { ...s, courses: moveItem(s.courses, ci, ci + d) } : s)));

  async function run(fn: () => Promise<void>) {
    if (busyRef.current) return; // blocks double submit even before React re-renders
    busyRef.current = true; setBusy(true);
    try { await fn(); }
    catch (e) { toast.error(e instanceof Error ? `No se pudo guardar: ${e.message}` : "No se pudo guardar. Revisa tu conexión e inténtalo de nuevo."); }
    finally { busyRef.current = false; setBusy(false); }
  }

  const save = (publish: boolean) => run(async () => {
    if (!base) return;
    for (const [i, s] of stages.entries()) {
      if (s.archived) continue;
      if (!s.title.trim()) { toast.error(`La etapa ${i + 1} necesita un título.`); return; }
      if (s.kind === "declaration" && !s.declaration_text.trim()) { toast.error(`La etapa ${i + 1} necesita el texto de la declaración.`); return; }
      if (publish && s.kind === "course" && s.required && s.courses.length === 0) { toast.error(`La etapa obligatoria ${i + 1} no tiene cursos vinculados.`); return; }
      if (publish && s.kind === "course" && s.required && s.courses.some((id) => titleOf.get(id)?.status !== "published")) { toast.error(`La etapa obligatoria ${i + 1} incluye cursos sin publicar.`); return; }
    }
    const payload = stages.map((s) => ({ id: s.id, title: s.title.trim(), description: s.description, kind: s.kind, required: s.required, archived: s.archived, declaration_text: s.declaration_text, courses: s.courses }));
    const { data, error } = await supabase.rpc("save_campaign_route", { _campaign: campaign.id, _expected_version: base.version, _stages: payload, _publish: publish });
    if (error) {
      if (isRouteConflict(error.message)) { setConflict(true); toast.error("Otra persona guardó la ruta mientras editabas. Tus cambios siguen aquí."); return; }
      throw new Error(error.message);
    }
    const fresh = await qc.fetchQuery({ ...routeQuery(campaign.id), staleTime: 0 });
    const b = { version: typeof data === "number" ? data : fresh.version, stages: clone(fresh.stages) };
    setBase(b); setStages(clone(b.stages)); setConflict(false);
    toast.success(publish ? "Ruta publicada" : "Borrador guardado");
  });

  const unpublish = () => run(async () => {
    if (!confirm("Los participantes dejarán de ver la ruta hasta que vuelvas a publicarla. ¿Continuar?")) return;
    const { error } = await supabase.rpc("unpublish_campaign_route", { _campaign: campaign.id });
    if (error) throw new Error(error.message);
    await qc.invalidateQueries({ queryKey: ["campaign-route", campaign.id] });
    toast.success("La ruta volvió a borrador; los participantes ya no la ven");
  });

  const saveGeneral = () => run(async () => {
    if (!name.trim()) { toast.error("El nombre no puede quedar vacío."); return; }
    const { error } = await supabase.rpc("update_campaign_general", { _campaign: campaign.id, _name: name.trim(), _country: country, _active: active });
    if (error) throw new Error(error.message);
    await qc.invalidateQueries({ queryKey: campaignsQuery.queryKey });
    toast.success("Datos de la campaña guardados");
  });

  function resetRoute() { if (base && confirm("¿Restablecer la ruta a la última versión guardada? Perderás los cambios de esta sesión.")) setStages(clone(base.stages)); }
  function resetGeneral() { setName(campaign.name); setCountry(campaign.country_code); setActive(campaign.active); }
  async function loadLatest() {
    if (!confirm("Se cargará la versión que guardó la otra persona y se descartarán tus cambios. ¿Continuar?")) return;
    const fresh = await qc.fetchQuery({ ...routeQuery(campaign.id), staleTime: 0 });
    const b = { version: fresh.version, stages: clone(fresh.stages) };
    setBase(b); setStages(clone(b.stages)); setConflict(false);
  }

  function close(o: boolean) {
    if (!o && busyRef.current) return;
    if (!o && dirty && !confirm("Tienes cambios sin guardar. ¿Cerrar y descartarlos?")) return;
    if (!o) resetGeneral();
    onOpenChange(o);
  }

  const field = "w-full rounded-md border border-border bg-background px-3 py-2 text-sm";
  const iconBtn = "rounded p-1 hover:bg-mint disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-primary";
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90vh] w-[96vw] max-w-4xl overflow-auto">
        <DialogTitle>Configurar campaña · {campaign.name}</DialogTitle>
        <DialogDescription>Los cambios solo afectan a esta campaña{country ? ` (${camp?.countries.find((c) => c.code === campaign.country_code)?.name ?? campaign.country_code})` : ""}.</DialogDescription>
        <div role="tablist" aria-label="Secciones de configuración" className="flex gap-2 border-b border-border">
          {(["ruta", "general"] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`px-3 py-2 text-sm font-semibold ${tab === t ? "border-b-2 border-primary text-primary" : "text-muted-foreground"}`}>
              {t === "ruta" ? "Ruta de formación" : "Datos generales"}{(t === "ruta" ? routeDirty : generalDirty) && <span aria-label="con cambios sin guardar"> •</span>}
            </button>
          ))}
        </div>

        {tab === "general" ? (
          <div className="space-y-4">
            <label className="block text-sm font-semibold">Nombre<input className={field} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} aria-invalid={!name.trim()} /></label>
            {!name.trim() && <p className="text-xs text-destructive">El nombre es obligatorio.</p>}
            <label className="block text-sm font-semibold">País
              <select className={field} value={country} disabled={!isSuper} onChange={(e) => setCountry(e.target.value)}>
                {(camp?.countries ?? []).map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={active} disabled={!isSuper} onChange={(e) => setActive(e.target.checked)} /> Campaña activa (si se desactiva, su equipo pierde el acceso operativo)</label>
            {!isSuper && <p className="text-xs text-muted-foreground">El país y el estado solo los cambia el súper administrador.</p>}
            <p className="rounded-lg bg-mint p-3 text-xs text-primary">Mover una campaña a otra cuenta está bloqueado: sus cursos, documentos y resultados pertenecen a la cuenta actual y requieren una migración segura.</p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={saveGeneral} disabled={busy || !generalDirty || !name.trim()}>{busy ? "Guardando…" : "Guardar datos"}</Button>
              <Button variant="ghost" onClick={resetGeneral} disabled={busy || !generalDirty}>Restablecer</Button>
            </div>
          </div>
        ) : routeQ.isError && !base ? (
          <div role="alert" className="py-8 text-center text-sm">
            <p className="mb-3 text-destructive">No se pudo cargar la ruta: {(routeQ.error as Error).message}</p>
            <Button variant="outline" onClick={() => routeQ.refetch()}>Reintentar</Button>
          </div>
        ) : !base || !route ? <p className="py-8 text-center text-sm text-muted-foreground" aria-live="polite">Cargando ruta…</p> : (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">Estado: <b>{route.status === "published" ? (route.hasDraft ? "Publicada, con borrador sin publicar" : "Publicada") : "Borrador"}</b> · editando versión {base.version}. Los participantes solo ven la versión publicada. Las etapas quitadas se archivan, no se borran. Solo puedes vincular cursos de esta campaña.</p>
            {(conflict || remoteAhead) && (
              <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm">
                <AlertTriangle className="h-4 w-4 text-destructive" />
                <span className="flex-1">{conflict ? "No se guardó: otra persona guardó una versión más reciente (v" + route.version + "). Tus cambios siguen aquí sin perderse." : `Otra persona guardó la versión ${route.version} mientras editabas. Si guardas, el sistema lo rechazará para no sobrescribir su trabajo.`}</span>
                <Button size="sm" variant="outline" onClick={loadLatest} disabled={busy}>Cargar versión actual</Button>
              </div>
            )}
            {stages.length === 0 && <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">La ruta aún no tiene etapas. Añade la primera para definir el recorrido de la campaña.</p>}
            {stages.map((s, i) => (
              <fieldset key={s.id ?? `new-${i}`} className={`rounded-xl border border-border p-4 ${s.archived ? "opacity-60" : ""}`}>
                <legend className="sr-only">Etapa {i + 1}</legend>
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <strong className="text-sm">Etapa {i + 1}{s.archived && " · archivada"}</strong>
                  <select aria-label={`Tipo de la etapa ${i + 1}`} value={s.kind} onChange={(e) => edit(i, { kind: e.target.value as StageDraft["kind"] })} className="rounded-md border border-border bg-background px-2 py-1 text-xs">
                    <option value="course">Cursos</option>
                    <option value="declaration">Declaración / aceptación</option>
                  </select>
                  <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={s.required} onChange={(e) => edit(i, { required: e.target.checked })} /> Obligatoria</label>
                  <span className="ml-auto flex gap-1">
                    <button type="button" aria-label={`Subir etapa ${i + 1}`} disabled={i === 0} onClick={() => move(i, -1)} className={iconBtn}><ArrowUp className="h-4 w-4" /></button>
                    <button type="button" aria-label={`Bajar etapa ${i + 1}`} disabled={i === stages.length - 1} onClick={() => move(i, 1)} className={iconBtn}><ArrowDown className="h-4 w-4" /></button>
                    <button type="button" aria-label={s.id ? (s.archived ? `Restaurar etapa ${i + 1}` : `Archivar etapa ${i + 1}`) : `Quitar etapa nueva ${i + 1}`} onClick={() => (s.id ? edit(i, { archived: !s.archived }) : setStages((l) => l.filter((_, k) => k !== i)))} className={iconBtn}>{s.archived ? <RotateCcw className="h-4 w-4" /> : <Archive className="h-4 w-4" />}</button>
                  </span>
                </div>
                <input aria-label={`Título de la etapa ${i + 1}`} className={field} value={s.title} placeholder="Título de la etapa" onChange={(e) => edit(i, { title: e.target.value })} maxLength={120} aria-invalid={!s.archived && !s.title.trim()} />
                <textarea aria-label={`Descripción de la etapa ${i + 1}`} className={`${field} mt-2`} rows={2} value={s.description} placeholder="Qué debe lograr la persona en esta etapa" onChange={(e) => edit(i, { description: e.target.value })} />
                {s.kind === "course" ? (
                  <div className="mt-2">
                    <small className="font-semibold">Cursos vinculados (en orden)</small>
                    {s.courses.length > 0 && (
                      <ol className="mt-1 space-y-1">
                        {s.courses.map((id, ci) => { const c = titleOf.get(id); return (
                          <li key={id} className="flex items-center gap-2 rounded-md bg-mint/40 px-2 py-1 text-xs">
                            <span className="w-5 text-muted-foreground">{ci + 1}.</span>
                            <span className="flex-1">{c?.title ?? "Curso no disponible en esta campaña"}{c && c.status !== "published" && <em className="text-destructive"> (borrador: no visible para participantes)</em>}</span>
                            <button type="button" aria-label={`Subir ${c?.title ?? "curso"}`} disabled={ci === 0} onClick={() => moveCourse(i, ci, -1)} className={iconBtn}><ChevronUp className="h-3.5 w-3.5" /></button>
                            <button type="button" aria-label={`Bajar ${c?.title ?? "curso"}`} disabled={ci === s.courses.length - 1} onClick={() => moveCourse(i, ci, 1)} className={iconBtn}><ChevronDown className="h-3.5 w-3.5" /></button>
                          </li>
                        ); })}
                      </ol>
                    )}
                    {own.length === 0 && <p className="text-xs text-muted-foreground">Esta campaña aún no tiene cursos. Créalos en Cursos y quizzes.</p>}
                    <div className="mt-2 grid gap-1 sm:grid-cols-2">
                      {own.map((c) => (
                        <label key={c.id} className="flex items-center gap-2 text-xs">
                          <input type="checkbox" checked={s.courses.includes(c.id)} onChange={(e) => edit(i, { courses: e.target.checked ? [...s.courses, c.id] : s.courses.filter((x) => x !== c.id) })} />
                          {c.title}{c.status !== "published" && <em className="text-muted-foreground"> (borrador)</em>}
                        </label>
                      ))}
                    </div>
                  </div>
                ) : (
                  <textarea aria-label={`Texto de la declaración de la etapa ${i + 1}`} className={`${field} mt-2`} rows={4} value={s.declaration_text} placeholder="Texto que la persona leerá y aceptará. Si lo cambias, se pedirá aceptar la nueva versión." onChange={(e) => edit(i, { declaration_text: e.target.value })} />
                )}
              </fieldset>
            ))}
            <Button variant="outline" onClick={() => setStages((l) => [...l, { id: null, title: "", description: "", kind: "course", required: true, archived: false, declaration_text: "", declaration_version: 1, courses: [] }])}><Plus /> Añadir etapa</Button>
            <div className="flex flex-wrap gap-2 border-t border-border pt-4">
              <Button variant="outline" onClick={() => save(false)} disabled={busy || !routeDirty}>{busy ? "Guardando…" : "Guardar borrador"}</Button>
              <Button onClick={() => save(true)} disabled={busy}>Publicar ruta</Button>
              <Button variant="ghost" onClick={resetRoute} disabled={busy || !routeDirty}>Restablecer</Button>
              {route.status === "published" && <Button variant="ghost" onClick={unpublish} disabled={busy}>Volver a borrador</Button>}
              <Button variant="ghost" className="ml-auto" onClick={() => close(false)} disabled={busy}>Cancelar</Button>
              {dirty && <span className="w-full text-xs text-muted-foreground" aria-live="polite">Cambios sin guardar</span>}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
