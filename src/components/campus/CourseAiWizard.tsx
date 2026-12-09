import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ArrowRight, FileText, LoaderCircle, Sparkles, Upload } from "lucide-react";
import { toast } from "sonner";
import { generateDraft, type AiDraft } from "@/lib/ai.functions";
import { documentsQuery, meQuery, KIND_LABEL } from "@/lib/campus";
import { useActiveCampaign, matchesCampaign } from "@/lib/active-campaign";
import { useInstitution } from "@/lib/institution";
import { extractText, MAX_BYTES } from "@/lib/extract";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";

export function CourseAiWizard({ onClose, onDraft }: { onClose: () => void; onDraft: (draft: AiDraft, kind: string, context: string, ids: string[], text: string) => Promise<void> }) {
  const { data: docs = [] } = useQuery(documentsQuery);
  const { data: me } = useQuery(meQuery);
  const { tenantId } = useInstitution();
  const active = useActiveCampaign();
  const qc = useQueryClient();
  const gen = useServerFn(generateDraft);
  const reduced = useReducedMotion();
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState("course");
  const [audience, setAudience] = useState("");
  const [goal, setGoal] = useState("");
  const [challenges, setChallenges] = useState("");
  const [instructions, setInstructions] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [count, setCount] = useState(5);
  const [difficulty, setDifficulty] = useState<"básica" | "media" | "avanzada">("media");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const context = `Destinatarios: ${audience}\nObjetivos: ${goal}\nRetos: ${challenges}\nIndicaciones: ${instructions}`;
  const sources = docs.filter(d => d.tenant_id === tenantId && matchesCampaign(active, d.campaign_id));
  async function upload(files: FileList | null) {
    if (!files || !me || !tenantId) return;
    setUploading(true);
    try {
      for (const f of Array.from(files)) {
        if (f.size > MAX_BYTES) throw new Error("El archivo supera 8 MB");
        const extracted = await extractText(f);
        if (!extracted) throw new Error("El archivo no contiene texto extraíble");
        const path = `${active || "global"}/${crypto.randomUUID()}-${f.name.replace(/[^\w.-]/g,"_")}`;
        const up = await supabase.storage.from("documents").upload(path,f);
        if (up.error) throw up.error;
        const row = await supabase.from("documents").insert({title:f.name,extracted_text:extracted,file_path:path,mime:f.type,size_bytes:f.size,campaign_id:active || null,tenant_id:tenantId,created_by:me.id}).select("id").single();
        if(row.error) { await supabase.storage.from("documents").remove([path]); throw row.error; }
        setIds(prev=>[...prev,row.data.id]);
      }
      await qc.invalidateQueries({queryKey:["documents"]});
    } catch(e) { toast.error(e instanceof Error ? e.message : "No se pudo subir"); }
    finally { setUploading(false); }
  }
  async function run() {
    setBusy(true); setError(""); setStep(2);
    try {
      const selected = ids.filter(id=>sources.some(d=>d.id===id));
      const draft = await gen({ data: {documentIds:selected,type:kind === "quiz" || kind === "test" ? "quiz" : "course",count,difficulty,context,manualText:text,campaignId:active || null,tenantId:tenantId ?? null,existingQuestions:[]} });
      await onDraft(draft,kind,context,selected,text);
    } catch(e) { setError(e instanceof Error ? e.message : "No se pudo generar"); setStep(1); }
    finally { setBusy(false); }
  }
  return <Dialog open onOpenChange={o=>{if(!o && !busy) onClose();}}><DialogContent className="max-h-[90vh] max-w-2xl overflow-auto"><DialogTitle>Crear con IA</DialogTitle><DialogDescription>{["Contexto del recurso", "Fuentes de información", "Generando contenido"][step]}</DialogDescription>
    <ol className="mb-4 flex gap-3 text-xs text-muted-foreground">{["Contexto","Fuentes","Borrador"].map((l,i)=><li key={l} className={i===step ? "font-semibold text-primary" : ""}>{i+1} · {l}</li>)}</ol>
    {step===0 && <div className="space-y-4"><label className="block text-xs">Tipo de recurso<select aria-label="Tipo de recurso" className="mt-1 h-10 w-full rounded-md border border-input bg-card px-3" value={kind} onChange={e=>setKind(e.target.value)}>{Object.entries(KIND_LABEL).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label className="block text-xs">¿A quién va dirigido?<Input value={audience} onChange={e=>setAudience(e.target.value)} /></label><label className="block text-xs">Objetivos de aprendizaje<Textarea aria-label="Objetivos de aprendizaje" value={goal} onChange={e=>setGoal(e.target.value)} /></label><label className="block text-xs">Retos o situaciones que deben resolver<Textarea value={challenges} onChange={e=>setChallenges(e.target.value)} /></label><label className="block text-xs">Estilo e indicaciones adicionales<Textarea value={instructions} onChange={e=>setInstructions(e.target.value)} /></label><Button className="w-full" disabled={!goal.trim()} onClick={()=>setStep(1)}>Siguiente<ArrowRight/></Button></div>}
    {step===1 && <div className="space-y-4"><div className="flex items-center justify-between"><h3 className="font-semibold">Documentos</h3><label className="flex cursor-pointer items-center gap-2 text-sm text-primary"><Upload className="h-4 w-4"/>{uploading ? "Cargando…" : "Cargar documentos"}<input aria-label="Cargar fuentes" type="file" multiple accept=".pdf,.docx,.txt,.md,.csv" disabled={uploading || !me?.permissions.has("upload")} className="hidden" onChange={e=>upload(e.target.files)}/></label></div><div className="max-h-48 overflow-auto border-y border-border py-2">{sources.length===0 && <p className="text-sm text-muted-foreground">Sin documentos en esta selección.</p>}{sources.map(d=><label key={d.id} className="flex items-start gap-3 py-2 text-sm"><input type="checkbox" disabled={!d.extracted_text.trim()} checked={ids.includes(d.id)} onChange={()=>setIds(prev=>prev.includes(d.id)?prev.filter(x=>x!==d.id):[...prev,d.id])}/><FileText className="h-4 w-4 shrink-0"/><span>{d.title}<small className="block text-muted-foreground">{d.extracted_text.trim() ? `${d.extracted_text.length.toLocaleString()} caracteres` : "Sin texto · agrega una transcripción"}</small></span></label>)}</div><label className="block text-xs">Información manual o transcripción<Textarea aria-label="Información manual" className="min-h-36" value={text} maxLength={160000} onChange={e=>setText(e.target.value)}/></label><div className="grid grid-cols-2 gap-3"><label className="text-xs">Cantidad de preguntas<Input aria-label="Cantidad de preguntas" type="number" min={1} max={40} value={count} onChange={e=>setCount(Math.max(1,Math.min(40,Number(e.target.value))))}/></label><label className="text-xs">Dificultad<select className="h-10 w-full rounded-md border border-input bg-card px-3" value={difficulty} onChange={e=>setDifficulty(e.target.value as typeof difficulty)}>{["básica","media","avanzada"].map(d=><option key={d}>{d}</option>)}</select></label></div>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex justify-between"><Button variant="outline" onClick={()=>setStep(0)}><ArrowLeft/>Anterior</Button><Button disabled={busy || uploading || (!ids.length && !text.trim())} onClick={run}><Sparkles/>Generar contenido</Button></div></div>}
    {step===2 && <div role="status" className="grid min-h-64 place-content-center gap-5 text-center"><motion.div animate={reduced ? {} : {rotate:360}} transition={{duration:3,repeat:Infinity,ease:"linear"}}><LoaderCircle className="mx-auto h-12 w-12 text-primary"/></motion.div><h3 className="text-xl font-semibold">Generando contenido…</h3><p className="text-sm text-muted-foreground">Preparando lecciones, retos y preguntas a partir de tus fuentes.</p></div>}
  </DialogContent></Dialog>;
}