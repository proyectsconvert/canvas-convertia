import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Globe, Plus, Save, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { campaignsQuery, meQuery } from "@/lib/campus";
import { tenantsQuery, useInstitution, readIdentity, FONT_OPTIONS } from "@/lib/institution";
import { requirePerm, warm } from "@/lib/guard";
import { PageHead } from "@/components/campus/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { CertificateCanvas } from "@/components/campus/CertificateCanvas";
import { DEFAULT_DESIGN } from "@/lib/certificates";

export const Route = createFileRoute("/_authenticated/paises")({ beforeLoad: requirePerm("tab_paises"), loader: warm(() => [tenantsQuery]), head: () => ({ meta: [{title:"Países y cuentas · Campus Vivo"},{name:"description",content:"Cuentas, países e identidad visual institucional."},{property:"og:title",content:"Países y cuentas · Campus Vivo"},{property:"og:description",content:"Configuración del nombre, logo y certificados de la institución."},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary"}] }), component: Accounts });
function Accounts() {
  const { data: tenants = [] } = useQuery(tenantsQuery);
  const { data: camp } = useQuery(campaignsQuery);
  const { data: me } = useQuery(meQuery);
  const { tenantId } = useInstitution();
  const qc = useQueryClient();
  const [selected, setSelected] = useState("");
  const tenant = tenants.find(t=>t.id===(selected || tenantId));
  const [name,setName] = useState(""); const [system,setSystem] = useState(""); const [tagline,setTagline] = useState("");
  const [identity,setIdentity] = useState(readIdentity(null));
  const [busy,setBusy] = useState(false);
  const [countryCode,setCountryCode] = useState(""); const [countryName,setCountryName] = useState("");
  const [campaignName,setCampaignName] = useState(""); const [campaignCountry,setCampaignCountry] = useState("");
  const [newAccount,setNewAccount] = useState("");
  useEffect(()=>{if(tenant){setName(tenant.name);setSystem(tenant.system_name);setTagline(tenant.tagline);setIdentity(readIdentity(tenant.identity));}},[tenant]);
  async function refresh(){await Promise.all([qc.invalidateQueries({queryKey:["tenants"]}),qc.invalidateQueries({queryKey:["campaigns"]}),qc.invalidateQueries({queryKey:["certificate-templates"]})]);}
  async function save() {
    if(!tenant) return; setBusy(true);
    try {
      const r = await supabase.from("tenants").update({name,system_name:system,tagline,identity:identity as unknown as NonNullable<Json>}).eq("id",tenant.id);
      if(r.error) throw r.error;
      const applied = await supabase.rpc("apply_institution_identity",{_tenant:tenant.id});
      if(applied.error) throw applied.error;
      await refresh(); toast.success("Identidad guardada y aplicada a las plantillas");
    } catch(e){toast.error(e instanceof Error ? e.message : "No se pudo guardar");} finally{setBusy(false);}
  }
  async function logo(file?:File){
    if(!file)return;
    if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>500000){toast.error("Usa PNG, JPG o WebP de hasta 500 KB");return;}
    const reader=new FileReader();reader.onload=()=>setIdentity(prev=>({...prev,logo:String(reader.result)}));reader.readAsDataURL(file);
  }
  async function createTenant(){
    const r=await supabase.from("tenants").insert({name:newAccount.trim(),system_name:newAccount.trim()}).select("id").single();
    if(r.error){toast.error(r.error.message);return;} await refresh();setSelected(r.data.id);setNewAccount("");toast.success("Cuenta creada");
  }
  async function saveCountry(){
    const r=await supabase.from("countries").upsert({code:countryCode.toUpperCase(),name:countryName,sort:camp?.countries.length ?? 0});
    if(r.error){toast.error(r.error.message);return;}await refresh();setCountryCode("");setCountryName("");
  }
  async function createCampaign(){
    if(!tenant)return;
    const slug=campaignName.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-")+"-"+crypto.randomUUID().slice(0,6);
    const r=await supabase.from("campaigns").insert({name:campaignName,slug,country_code:campaignCountry,mark:campaignName.slice(0,4).toUpperCase(),tenant_id:tenant.id});
    if(r.error){toast.error(r.error.message);return;}await refresh();setCampaignName("");toast.success("Campaña creada en esta cuenta");
  }
  return <div><PageHead eyebrow="Administración institucional" title="Países y cuentas"><Globe className="h-7 w-7 text-primary"/></PageHead><div className="mb-6 flex flex-wrap gap-3"><select aria-label="Cuenta institucional" className="h-10 rounded-md border border-input bg-card px-3" value={tenant?.id ?? ""} onChange={e=>setSelected(e.target.value)}>{tenants.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>{me?.isSuper && <><Input aria-label="Nueva cuenta" className="max-w-xs" value={newAccount} onChange={e=>setNewAccount(e.target.value)} placeholder="Nombre de nueva cuenta"/><Button variant="outline" disabled={newAccount.trim().length<2} onClick={createTenant}><Plus/>Crear cuenta</Button></>}</div>
  <Tabs defaultValue="identity"><TabsList className="mb-6"><TabsTrigger value="identity">Identidad visual</TabsTrigger><TabsTrigger value="campaigns">Cuentas y campañas</TabsTrigger><TabsTrigger value="countries">Países</TabsTrigger></TabsList>
  <TabsContent value="identity"><div className="grid items-start gap-8 lg:grid-cols-[340px_minmax(0,1fr)]"><div className="space-y-4"><label className="block text-xs">Institución<Input aria-label="Institución" value={name} onChange={e=>setName(e.target.value)} maxLength={120}/></label><label className="block text-xs">Nombre del sistema<Input aria-label="Nombre del sistema" value={system} onChange={e=>setSystem(e.target.value)} maxLength={120}/></label><label className="block text-xs">Frase secundaria<Input aria-label="Frase secundaria" value={tagline} onChange={e=>setTagline(e.target.value)} maxLength={200}/></label><div className="flex items-center gap-4"><img src={identity.logo} alt="Logo institucional" className="h-14 max-w-40 object-contain"/><label className="flex cursor-pointer items-center gap-2 text-primary"><Upload className="h-4 w-4"/>Logo<input aria-label="Logo institucional" type="file" className="hidden" accept="image/png,image/jpeg,image/webp" onChange={e=>logo(e.target.files?.[0])}/></label></div><div className="flex gap-5">{([['primary','Principal'],['secondary','Secundario'],['ink','Texto']] as const).map(([k,l])=><label key={k} className="text-xs">{l}<input aria-label={`Color ${l}`} type="color" className="mt-1 block h-10 w-16 cursor-pointer rounded-md border border-input" value={identity[k]} onChange={e=>setIdentity({...identity,[k]:e.target.value})}/></label>)}</div><label className="block text-xs">Tipografía institucional<select aria-label="Tipografía institucional" className="h-10 w-full rounded-md border border-input bg-card px-3" value={identity.font} onChange={e=>setIdentity({...identity,font:e.target.value as typeof identity.font})}>{Object.keys(FONT_OPTIONS).map(f=><option key={f} value={f}>{({sans:"Arial · Moderna",serif:"Georgia · Clásica",humanist:"Verdana · Humanista",editorial:"Palatino · Editorial"} as Record<string,string>)[f]}</option>)}</select></label><Button disabled={busy||!name.trim()||!system.trim()} onClick={save}><Save/>{busy?"Guardando…":"Guardar identidad"}</Button></div><div className="min-w-0"><CertificateCanvas design={{...DEFAULT_DESIGN,identity,institutionName:system}} details={{name:"Nombre del participante",course:"Título del curso",hours:8,score:100}}/></div></div></TabsContent>
  <TabsContent value="campaigns"><h2 className="mb-4 text-xl font-semibold">Campañas de {tenant?.name}</h2><div className="divide-y divide-border">{camp?.campaigns.filter(c=>c.tenant_id===tenant?.id).map(c=><div key={c.id} className="flex items-center gap-4 py-3"><Input aria-label={`Nombre de ${c.name}`} defaultValue={c.name} className="max-w-sm" onBlur={async e=>{if(e.target.value===c.name)return;const r=await supabase.from("campaigns").update({name:e.target.value}).eq("id",c.id);if(r.error)toast.error(r.error.message);else refresh();}} disabled={!me?.isSuper}/><span className="text-sm text-muted-foreground">{camp.countries.find(x=>x.code===c.country_code)?.name}</span></div>)}</div>{me?.isSuper && <div className="mt-6 flex flex-wrap gap-3 border-t border-border pt-5"><Input className="max-w-sm" aria-label="Nombre de campaña" value={campaignName} onChange={e=>setCampaignName(e.target.value)} placeholder="Nueva campaña"/><select aria-label="País de campaña" className="h-10 rounded-md border border-input bg-card px-3" value={campaignCountry} onChange={e=>setCampaignCountry(e.target.value)}><option value="">País…</option>{camp?.countries.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select><Button disabled={!campaignName.trim()||!campaignCountry} onClick={createCampaign}><Plus/>Agregar campaña</Button></div>}</TabsContent>
  <TabsContent value="countries"><div className="divide-y divide-border">{camp?.countries.map(c=><div key={c.code} className="flex gap-4 py-3"><span className="w-12 font-semibold">{c.code}</span><span>{c.name}</span>{me?.isSuper && <Button variant="ghost" size="sm" onClick={()=>{setCountryCode(c.code);setCountryName(c.name);}}>Editar</Button>}</div>)}</div>{me?.isSuper && <div className="mt-5 flex flex-wrap gap-3"><Input aria-label="Código de país" className="w-24" maxLength={2} value={countryCode} onChange={e=>setCountryCode(e.target.value)} placeholder="Código"/><Input aria-label="Nombre de país" className="max-w-sm" value={countryName} onChange={e=>setCountryName(e.target.value)} placeholder="País"/><Button disabled={countryCode.length!==2||!countryName.trim()} onClick={saveCountry}><Save/>Guardar país</Button></div>}</TabsContent></Tabs></div>;
}