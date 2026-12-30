import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Building2, Globe2, Link2, Palette, Plus, RotateCcw, Save, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { campaignsQuery, meQuery } from "@/lib/campus";
import {
  applyInstitutionTheme,
  DEFAULT_IDENTITY,
  FONT_OPTIONS,
  readIdentity,
  tenantsQuery,
  useInstitution,
} from "@/lib/institution";
import { requirePerm, warm } from "@/lib/guard";
import { PageHead } from "@/components/campus/AppShell";
import { BRAND_ICONS, CampaignMark, Flag } from "@/components/campus/Marks";
import { ConfirmDialog } from "@/components/campus/UiPrimitives";
import { errorMessage } from "@/lib/errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { CertificateCanvas } from "@/components/campus/CertificateCanvas";
import { DEFAULT_DESIGN } from "@/lib/certificates";

export const Route = createFileRoute("/_authenticated/paises")({
  beforeLoad: requirePerm("tab_paises"),
  loader: warm(() => [tenantsQuery]),
  head: () => ({
    meta: [
      { title: "Países y cuentas · Campus Vivo" },
      { name: "description", content: "Cuentas, países, logos, íconos e identidad visual institucional." },
      { property: "og:title", content: "Países y cuentas · Campus Vivo" },
      { property: "og:description", content: "Configuración del nombre, logo, colores y certificados de la institución." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Accounts,
});

type CampaignVisualDraft = {
  name: string;
  mark: string;
  mark_bg: string;
  mark_fg: string;
  logo_url: string;
  icon: string;
};

type CountryVisualDraft = {
  code: string;
  name: string;
  logo_url: string;
  icon: string;
};

function Accounts() {
  const { data: tenants = [] } = useQuery(tenantsQuery);
  const { data: camp } = useQuery(campaignsQuery);
  const { data: me } = useQuery(meQuery);
  const { tenantId } = useInstitution();
  const qc = useQueryClient();
  const [selected, setSelected] = useState("");
  const tenant = tenants.find((t) => t.id === (selected || tenantId));

  const [name, setName] = useState("");
  const [system, setSystem] = useState("");
  const [tagline, setTagline] = useState("");
  const [identity, setIdentity] = useState(readIdentity(null));
  const [logoLink, setLogoLink] = useState("");
  const [busy, setBusy] = useState(false);

  const [removing, setRemoving] = useState<{
    kind: "country" | "campaign";
    id: string;
    name: string;
    count: number;
  } | null>(null);
  const { data: archived = [] } = useQuery({
    queryKey: ["campaigns", "archived"],
    enabled: !!me?.isSuper,
    queryFn: async () => {
      const r = await supabase.from("campaigns").select("id, name, country_code").eq("active", false).order("name");
      if (r.error) throw r.error;
      return r.data;
    },
  });
  const [newAccount, setNewAccount] = useState("");
  const [campaignDrafts, setCampaignDrafts] = useState<Record<string, CampaignVisualDraft>>({});
  const [newCamp, setNewCamp] = useState({
    name: "",
    country_code: "",
    logo_url: "",
    icon: "",
    mark_bg: "#1b4332",
    mark_fg: "#ffffff",
  });

  const [countryForm, setCountryForm] = useState<CountryVisualDraft>({
    code: "",
    name: "",
    logo_url: "",
    icon: "",
  });

  useEffect(() => {
    if (tenant) {
      setName(tenant.name);
      setSystem(tenant.system_name);
      setTagline(tenant.tagline);
      const idn = readIdentity(tenant.identity);
      setIdentity(idn);
      setLogoLink(/^https?:\/\//i.test(idn.logo) ? idn.logo : "");
    }
  }, [tenant]);

  // Live preview of identity theme while editing colors
  useEffect(() => {
    if (tenant) applyInstitutionTheme(identity);
  }, [identity, tenant]);

  async function refresh() {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ["tenants"] }),
      qc.invalidateQueries({ queryKey: ["campaigns"] }),
      qc.invalidateQueries({ queryKey: ["certificate-templates"] }),
    ]);
  }

  async function saveIdentity() {
    if (!tenant) return;
    setBusy(true);
    try {
      const r = await supabase
        .from("tenants")
        .update({
          name: name.trim(),
          system_name: system.trim(),
          tagline: tagline.trim(),
          identity: identity as unknown as NonNullable<Json>,
        })
        .eq("id", tenant.id);
      if (r.error) throw r.error;
      const applied = await supabase.rpc("apply_institution_identity", { _tenant: tenant.id });
      if (applied.error) throw applied.error;
      applyInstitutionTheme(identity);
      await refresh();
      toast.success("Identidad visual guardada y aplicada a toda la plataforma y certificados");
    } catch (e) {
      toast.error(errorMessage(e, "No se pudo guardar"));
    } finally {
      setBusy(false);
    }
  }

  async function uploadLogoFile(file?: File) {
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp", "image/svg+xml"].includes(file.type) || file.size > 500000) {
      toast.error("Usa PNG, JPG, SVG o WebP de hasta 500 KB");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setIdentity((prev) => ({ ...prev, logo: String(reader.result) }));
      setLogoLink("");
    };
    reader.readAsDataURL(file);
  }

  async function createTenant() {
    const r = await supabase
      .from("tenants")
      .insert({ name: newAccount.trim(), system_name: newAccount.trim() })
      .select("id")
      .single();
    if (r.error) {
      toast.error(r.error.message);
      return;
    }
    await refresh();
    setSelected(r.data.id);
    setNewAccount("");
    toast.success("Cuenta creada");
  }

  function getCampDraft(c: any): CampaignVisualDraft {
    return (
      campaignDrafts[c.id] ?? {
        name: c.name ?? "",
        mark: c.mark ?? "",
        mark_bg: c.mark_bg ?? "#1b4332",
        mark_fg: c.mark_fg ?? "#ffffff",
        logo_url: c.logo_url ?? "",
        icon: c.icon ?? "",
      }
    );
  }

  function patchCampDraft(c: any, patch: Partial<CampaignVisualDraft>) {
    setCampaignDrafts((prev) => ({
      ...prev,
      [c.id]: { ...getCampDraft(c), ...patch },
    }));
  }

  async function saveCampaignRow(c: any) {
    const d = getCampDraft(c);
    if (!d.name.trim()) return;
    const sb = supabase as any;
    let r = await sb
      .from("campaigns")
      .update({
        name: d.name.trim(),
        mark: (d.mark.trim() || d.name.trim().slice(0, 4)).toUpperCase().slice(0, 6),
        mark_bg: d.mark_bg,
        mark_fg: d.mark_fg,
        logo_url: d.logo_url.trim() || null,
        icon: d.icon || null,
      })
      .eq("id", c.id);
    // Fallback if migration 0040 columns aren't applied yet
    if (r.error && /column|schema/i.test(r.error.message)) {
      r = await supabase
        .from("campaigns")
        .update({
          name: d.name.trim(),
          mark: (d.mark.trim() || d.name.trim().slice(0, 4)).toUpperCase().slice(0, 6),
          mark_bg: d.mark_bg,
          mark_fg: d.mark_fg,
        })
        .eq("id", c.id);
      if (!r.error) toast.info("Nombre y colores guardados. Aplica migración 0040 para persistir logo/ícono.");
    }
    if (r.error) {
      toast.error(r.error.message);
      return;
    }
    await refresh();
    toast.success(`Campaña «${d.name.trim()}» actualizada`);
  }

  async function createCampaign() {
    if (!tenant || !newCamp.name.trim() || !newCamp.country_code) return;
    const slug =
      newCamp.name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-") +
      "-" +
      crypto.randomUUID().slice(0, 6);
    const sb = supabase as any;
    let r = await sb.from("campaigns").insert({
      name: newCamp.name.trim(),
      slug,
      country_code: newCamp.country_code,
      mark: newCamp.name.trim().slice(0, 4).toUpperCase(),
      mark_bg: newCamp.mark_bg,
      mark_fg: newCamp.mark_fg,
      logo_url: newCamp.logo_url.trim() || null,
      icon: newCamp.icon || null,
      tenant_id: tenant.id,
    });
    if (r.error && /column|schema/i.test(r.error.message)) {
      r = await supabase.from("campaigns").insert({
        name: newCamp.name.trim(),
        slug,
        country_code: newCamp.country_code,
        mark: newCamp.name.trim().slice(0, 4).toUpperCase(),
        mark_bg: newCamp.mark_bg,
        mark_fg: newCamp.mark_fg,
        tenant_id: tenant.id,
      });
    }
    if (r.error) {
      toast.error(r.error.message);
      return;
    }
    await refresh();
    setNewCamp({ name: "", country_code: "", logo_url: "", icon: "", mark_bg: "#1b4332", mark_fg: "#ffffff" });
    toast.success("Campaña creada en esta cuenta");
  }

  async function saveCountry() {
    if (countryForm.code.trim().length !== 2 || !countryForm.name.trim()) return;
    const sb = supabase as any;
    let r = await sb.from("countries").upsert({
      code: countryForm.code.trim().toUpperCase(),
      name: countryForm.name.trim(),
      logo_url: countryForm.logo_url.trim() || null,
      icon: countryForm.icon || null,
      active: true, // re-adding an archived country brings it back
      sort: camp?.countries.length ?? 0,
    });
    if (r.error && /column|schema/i.test(r.error.message)) {
      r = await supabase.from("countries").upsert({
        code: countryForm.code.trim().toUpperCase(),
        name: countryForm.name.trim(),
        sort: camp?.countries.length ?? 0,
      });
      if (!r.error) toast.info("País guardado. Aplica migración 0040 para persistir logo/ícono de país.");
    }
    if (r.error) {
      toast.error(r.error.message);
      return;
    }
    await refresh();
    toast.success(`País ${countryForm.name.trim()} guardado`);
    setCountryForm({ code: "", name: "", logo_url: "", icon: "" });
  }

  async function confirmRemove() {
    if (!removing) return;
    setBusy(true);
    try {
      let archivedOnly: boolean;
      if (removing.kind === "country") {
        const r = await supabase.rpc("remove_country", { _code: removing.id });
        if (r.error) throw r.error;
        archivedOnly = (r.data as { result: string }).result === "archived";
      } else {
        const r = await supabase.rpc("remove_campaign", { _campaign: removing.id });
        if (r.error) throw r.error;
        archivedOnly = r.data === "archived";
      }
      await refresh();
      toast.success(
        archivedOnly ? `${removing.name} tenía contenido: quedó en el archivo, oculto` : `${removing.name}: eliminado`,
      );
      setRemoving(null);
    } catch (e) {
      toast.error(errorMessage(e, "No se pudo eliminar"));
    } finally {
      setBusy(false);
    }
  }

  async function restoreCampaign(id: string, label: string) {
    const r = await supabase.rpc("restore_campaign", { _campaign: id });
    if (r.error) {
      toast.error(r.error.message);
      return;
    }
    await refresh();
    toast.success(`${label}: campaña restaurada`);
  }

  const tenantCampaigns = (camp?.campaigns ?? []).filter((c) => c.tenant_id === tenant?.id);

  return (
    <div>
      <PageHead
        eyebrow="Administración institucional"
        title="Países y cuentas"
        sub="Personaliza la identidad visual en vivo de tu cuenta, elige íconos o enlaces de logo para cada campaña y país."
      />

      {/* Tenant Picker & New Account Bar */}
      <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-4 shadow-soft">
        <label className="flex items-center gap-2 text-xs font-semibold">
          <span>Cuenta activa:</span>
          <select
            aria-label="Cuenta institucional"
            className="h-10 rounded-xl border border-input bg-background px-3 text-sm font-medium"
            value={tenant?.id ?? ""}
            onChange={(e) => setSelected(e.target.value)}
          >
            {tenants.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        {me?.isSuper && (
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Input
              aria-label="Nueva cuenta"
              className="w-56"
              value={newAccount}
              onChange={(e) => setNewAccount(e.target.value)}
              placeholder="Nombre de nueva cuenta"
            />
            <Button variant="outline" disabled={newAccount.trim().length < 2} onClick={createTenant}>
              <Plus className="h-4 w-4" /> Crear cuenta
            </Button>
          </div>
        )}
      </div>

      <Tabs defaultValue="identity" className="space-y-5">
        <TabsList>
          <TabsTrigger value="identity" className="gap-1.5">
            <Palette className="h-3.5 w-3.5" /> Identidad visual
          </TabsTrigger>
          <TabsTrigger value="campaigns" className="gap-1.5">
            <Building2 className="h-3.5 w-3.5" /> Cuentas y campañas ({tenantCampaigns.length})
          </TabsTrigger>
          <TabsTrigger value="countries" className="gap-1.5">
            <Globe2 className="h-3.5 w-3.5" /> Países ({camp?.countries.length ?? 0})
          </TabsTrigger>
        </TabsList>

        {/* ==================== TAB 1: LIVE VISUAL IDENTITY ==================== */}
        <TabsContent value="identity" className="mt-0">
          <div className="grid items-start gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
            <div className="space-y-4 rounded-2xl border border-border bg-card p-5 shadow-soft">
              <div className="flex items-center justify-between">
                <span className="eyebrow text-primary">Tema en vivo</span>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 text-xs text-muted-foreground"
                  onClick={() => {
                    setIdentity(DEFAULT_IDENTITY);
                    setLogoLink("");
                  }}
                >
                  <RotateCcw className="h-3 w-3" /> Restaurar Convertia
                </Button>
              </div>
              <label className="block text-xs font-semibold">
                Institución
                <Input aria-label="Institución" className="mt-1" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
              </label>
              <label className="block text-xs font-semibold">
                Nombre del sistema
                <Input aria-label="Nombre del sistema" className="mt-1" value={system} onChange={(e) => setSystem(e.target.value)} maxLength={120} />
              </label>
              <label className="block text-xs font-semibold">
                Frase secundaria
                <Input aria-label="Frase secundaria" className="mt-1" value={tagline} onChange={(e) => setTagline(e.target.value)} maxLength={200} />
              </label>

              {/* Logo upload OR paste URL */}
              <div className="space-y-2.5 rounded-xl border border-border bg-band/40 p-3.5">
                <div className="flex items-center gap-3">
                  <img src={identity.logo} alt="Logo institucional" className="h-12 max-w-36 rounded object-contain" />
                  <label className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-semibold text-primary hover:bg-mint">
                    <Upload className="h-3.5 w-3.5" /> Subir logo
                    <input
                      aria-label="Logo institucional"
                      type="file"
                      className="hidden"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={(e) => uploadLogoFile(e.target.files?.[0])}
                    />
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  <Link2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <Input
                    value={logoLink}
                    onChange={(e) => {
                      const val = e.target.value;
                      setLogoLink(val);
                      if (/^https?:\/\//i.test(val.trim())) {
                        setIdentity((prev) => ({ ...prev, logo: val.trim() }));
                      }
                    }}
                    placeholder="O pega un enlace https://… del logo"
                    className="h-8 bg-card text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                {(
                  [
                    ["primary", "Principal"],
                    ["secondary", "Secundario"],
                    ["ink", "Texto"],
                  ] as const
                ).map(([k, l]) => (
                  <label key={k} className="text-xs font-semibold">
                    {l}
                    <div className="mt-1 flex items-center gap-1.5">
                      <input
                        aria-label={`Color ${l}`}
                        type="color"
                        className="h-9 w-11 cursor-pointer rounded-lg border border-input"
                        value={identity[k]}
                        onChange={(e) => setIdentity({ ...identity, [k]: e.target.value })}
                      />
                      <span className="font-mono-ui text-[10px] text-muted-foreground">{identity[k]}</span>
                    </div>
                  </label>
                ))}
              </div>

              <label className="block text-xs font-semibold">
                Tipografía institucional
                <select
                  aria-label="Tipografía institucional"
                  className="mt-1 h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
                  value={identity.font}
                  onChange={(e) => setIdentity({ ...identity, font: e.target.value as typeof identity.font })}
                >
                  {Object.keys(FONT_OPTIONS).map((f) => (
                    <option key={f} value={f}>
                      {({ sans: "Inter / Arial · Moderna", serif: "Georgia · Clásica", humanist: "Verdana · Humanista", editorial: "Palatino · Editorial" } as Record<string, string>)[f]}
                    </option>
                  ))}
                </select>
              </label>

              <Button className="w-full" disabled={busy || !name.trim() || !system.trim()} onClick={saveIdentity}>
                <Save className="h-4 w-4" />
                {busy ? "Aplicando identidad…" : "Guardar y aplicar identidad"}
              </Button>
            </div>

            <div className="min-w-0 space-y-4">
              {/* Live App Bar Preview */}
              <div className="rounded-2xl border border-border bg-card p-4 shadow-soft">
                <p className="eyebrow mb-3 text-primary">Vista previa en la plataforma</p>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-background p-3.5">
                  <div className="flex items-center gap-3">
                    <img src={identity.logo} alt={name} className="h-7 w-auto object-contain" />
                    <div className="leading-tight">
                      <div className="text-xs font-bold" style={{ color: identity.ink }}>
                        {system || "Campus Vivo"}
                      </div>
                      <small className="text-[11px] text-muted-foreground">{tagline || "Descubre tu siguiente paso"}</small>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className="rounded-full px-3 py-1 text-xs font-semibold text-white"
                      style={{ background: identity.primary }}
                    >
                      Botón principal
                    </span>
                    <span
                      className="rounded-full px-3 py-1 text-xs font-semibold"
                      style={{ background: `${identity.secondary}33`, color: identity.ink }}
                    >
                      Etiqueta
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-border bg-white p-4 shadow-soft">
                <p className="eyebrow mb-3 text-primary">Vista previa en certificados</p>
                <CertificateCanvas
                  design={{ ...DEFAULT_DESIGN, identity, useIdentityColors: true, institutionName: system }}
                  details={{ name: "Nombre del participante", course: "Título del curso", hours: 8, score: 100 }}
                  showSignatureGuides
                />
              </div>
            </div>
          </div>
        </TabsContent>

        {/* ==================== TAB 2: CAMPAIGNS WITH ICONS & LOGO LINKS ==================== */}
        <TabsContent value="campaigns" className="mt-0">
          <div className="space-y-5 rounded-2xl border border-border bg-card p-5 shadow-soft">
            <div>
              <h2 className="text-base font-semibold">Campañas de {tenant?.name}</h2>
              <p className="text-xs text-muted-foreground">
                Personaliza el nombre, el ícono o pega un enlace directo al logo oficial de cada campaña.
              </p>
            </div>

            <div className="space-y-3">
              {tenantCampaigns.map((c: any) => {
                const d = getCampDraft(c);
                const countryObj = camp?.countries.find((x) => x.code === c.country_code) as any;
                return (
                  <div key={c.id} className="rounded-xl border border-border bg-band/35 p-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <CampaignMark
                        mark={d.mark || c.mark}
                        bg={d.mark_bg}
                        fg={d.mark_fg}
                        logoUrl={d.logo_url}
                        icon={d.icon}
                      />
                      <Input
                        aria-label={`Nombre de ${c.name}`}
                        value={d.name}
                        onChange={(e) => patchCampDraft(c, { name: e.target.value })}
                        className="min-w-[200px] flex-1 bg-card"
                        disabled={!me?.isSuper}
                      />
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-card px-2.5 py-1 text-xs text-muted-foreground border border-border">
                        <Flag code={c.country_code} logoUrl={countryObj?.logo_url} icon={countryObj?.icon} />
                        {countryObj?.name ?? c.country_code}
                      </span>
                      {me?.isSuper && (
                        <Button size="sm" onClick={() => saveCampaignRow(c)}>
                          <Save className="h-3.5 w-3.5" /> Guardar
                        </Button>
                      )}
                      {me?.isSuper && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => setRemoving({ kind: "campaign", id: c.id, name: c.name, count: 0 })}
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Eliminar
                        </Button>
                      )}
                    </div>

                    {me?.isSuper && (
                      <div className="mt-3 grid gap-2.5 border-t border-border/60 pt-3 sm:grid-cols-[1fr_170px_90px_90px]">
                        <label className="text-[11px] font-semibold text-muted-foreground">
                          Enlace URL del logo (opcional)
                          <Input
                            value={d.logo_url}
                            onChange={(e) => patchCampDraft(c, { logo_url: e.target.value })}
                            placeholder="https://…/logo-campana.png"
                            className="mt-1 h-9 bg-card text-xs"
                          />
                        </label>
                        <label className="text-[11px] font-semibold text-muted-foreground">
                          O elegir ícono
                          <select
                            value={d.icon}
                            onChange={(e) => patchCampDraft(c, { icon: e.target.value })}
                            className="mt-1 h-9 w-full rounded-lg border border-input bg-card px-2 text-xs"
                          >
                            <option value="">Siglas ({d.mark || c.mark})</option>
                            {Object.entries(BRAND_ICONS).map(([key, item]) => (
                              <option key={key} value={key}>
                                {item.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="text-[11px] font-semibold text-muted-foreground">
                          Fondo
                          <input
                            type="color"
                            value={d.mark_bg}
                            onChange={(e) => patchCampDraft(c, { mark_bg: e.target.value })}
                            className="mt-1 block h-9 w-full cursor-pointer rounded-lg border border-input bg-card"
                          />
                        </label>
                        <label className="text-[11px] font-semibold text-muted-foreground">
                          Texto
                          <input
                            type="color"
                            value={d.mark_fg}
                            onChange={(e) => patchCampDraft(c, { mark_fg: e.target.value })}
                            className="mt-1 block h-9 w-full cursor-pointer rounded-lg border border-input bg-card"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {me?.isSuper && (
              <div className="space-y-3 rounded-xl border border-dashed border-primary/30 bg-mint/30 p-4">
                <p className="text-xs font-semibold text-deep">Agregar nueva campaña</p>
                <div className="grid gap-3 md:grid-cols-[1fr_160px_1fr_150px_auto]">
                  <Input
                    aria-label="Nombre de campaña"
                    value={newCamp.name}
                    onChange={(e) => setNewCamp({ ...newCamp, name: e.target.value })}
                    placeholder="Nombre de campaña"
                    className="bg-card"
                  />
                  <select
                    aria-label="País de campaña"
                    className="h-10 rounded-xl border border-input bg-card px-3 text-sm"
                    value={newCamp.country_code}
                    onChange={(e) => setNewCamp({ ...newCamp, country_code: e.target.value })}
                  >
                    <option value="">País…</option>
                    {camp?.countries.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <Input
                    value={newCamp.logo_url}
                    onChange={(e) => setNewCamp({ ...newCamp, logo_url: e.target.value })}
                    placeholder="Enlace del logo (opcional)"
                    className="bg-card"
                  />
                  <select
                    value={newCamp.icon}
                    onChange={(e) => setNewCamp({ ...newCamp, icon: e.target.value })}
                    className="h-10 rounded-xl border border-input bg-card px-2.5 text-xs"
                  >
                    <option value="">Ícono (siglas)</option>
                    {Object.entries(BRAND_ICONS).map(([key, item]) => (
                      <option key={key} value={key}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                  <Button disabled={!newCamp.name.trim() || !newCamp.country_code} onClick={createCampaign}>
                    <Plus className="h-4 w-4" /> Agregar
                  </Button>
                </div>
              </div>
            )}
          </div>
        </TabsContent>

        {/* ==================== TAB 3: COUNTRIES WITH FLAGS, ICONS & LOGO LINKS ==================== */}
        <TabsContent value="countries" className="mt-0">
          <div className="space-y-5 rounded-2xl border border-border bg-card p-5 shadow-soft">
            <div>
              <h2 className="text-base font-semibold">Países habilitados</h2>
              <p className="text-xs text-muted-foreground">
                Cada país muestra su bandera automática o el enlace de logo / ícono personalizado que elijas.
              </p>
            </div>

            <div className="divide-y divide-border">
              {camp?.countries.map((c: any) => {
                const count = (camp?.campaigns ?? []).filter((k) => k.country_code === c.code).length;
                return (
                  <div key={c.code} className="flex flex-wrap items-center gap-3 py-3 text-sm">
                    <Flag code={c.code} logoUrl={c.logo_url} icon={c.icon} />
                    <span className="w-10 font-mono-ui font-semibold text-muted-foreground">{c.code}</span>
                    <span className="font-semibold">{c.name}</span>
                    <span className="rounded-full bg-band px-2.5 py-0.5 text-xs text-muted-foreground">
                      {count} campaña{count === 1 ? "" : "s"}
                    </span>
                    {c.logo_url && (
                      <span className="rounded-full bg-mint px-2 py-0.5 text-[10px] font-semibold text-primary">
                        Logo personalizado
                      </span>
                    )}
                    {me?.isSuper && (
                      <div className="ml-auto flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setCountryForm({
                              code: c.code,
                              name: c.name,
                              logo_url: c.logo_url ?? "",
                              icon: c.icon ?? "",
                            })
                          }
                        >
                          Editar
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                          onClick={() => setRemoving({ kind: "country", id: c.code, name: c.name, count })}
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Eliminar
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {me?.isSuper && (
              <div className="space-y-3 rounded-xl border border-dashed border-primary/30 bg-mint/30 p-4">
                <div className="flex items-center gap-3">
                  <Flag code={countryForm.code || "CO"} logoUrl={countryForm.logo_url} icon={countryForm.icon} />
                  <p className="text-xs font-semibold text-deep">
                    {countryForm.code ? `Editando / agregando país (${countryForm.code})` : "Agregar o editar país"}
                  </p>
                </div>
                <div className="grid gap-3 md:grid-cols-[90px_1fr_1fr_160px_auto]">
                  <Input
                    aria-label="Código de país"
                    className="bg-card uppercase"
                    maxLength={2}
                    value={countryForm.code}
                    onChange={(e) => setCountryForm({ ...countryForm, code: e.target.value.toUpperCase() })}
                    placeholder="CO"
                  />
                  <Input
                    aria-label="Nombre de país"
                    className="bg-card"
                    value={countryForm.name}
                    onChange={(e) => setCountryForm({ ...countryForm, name: e.target.value })}
                    placeholder="Nombre del país"
                  />
                  <Input
                    aria-label="Enlace de logo o bandera"
                    className="bg-card"
                    value={countryForm.logo_url}
                    onChange={(e) => setCountryForm({ ...countryForm, logo_url: e.target.value })}
                    placeholder="Enlace URL de bandera/logo (opcional)"
                  />
                  <select
                    aria-label="Ícono de país"
                    value={countryForm.icon}
                    onChange={(e) => setCountryForm({ ...countryForm, icon: e.target.value })}
                    className="h-10 rounded-xl border border-input bg-card px-2.5 text-xs"
                  >
                    <option value="">Bandera automática</option>
                    {Object.entries(BRAND_ICONS).map(([key, item]) => (
                      <option key={key} value={key}>
                        Ícono: {item.label}
                      </option>
                    ))}
                  </select>
                  <Button
                    disabled={countryForm.code.trim().length !== 2 || !countryForm.name.trim()}
                    onClick={saveCountry}
                  >
                    <Save className="h-4 w-4" /> Guardar
                  </Button>
                </div>
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>

      {me?.isSuper && archived.length > 0 && (
        <section className="mt-6 rounded-2xl border border-border bg-card p-5 shadow-soft">
          <h2 className="text-base font-semibold">Campañas archivadas ({archived.length})</h2>
          <p className="text-xs text-muted-foreground">
            Tenían contenido al eliminarse, así que se conservan ocultas. Al restaurar una, también vuelve su país.
          </p>
          <ul className="mt-3 divide-y divide-border">
            {archived.map((c) => (
              <li key={c.id} className="flex items-center gap-3 py-2.5 text-sm">
                <Flag code={c.country_code} />
                <span className="flex-1 font-medium">{c.name}</span>
                <Button size="sm" variant="outline" onClick={() => restoreCampaign(c.id, c.name)}>
                  <RotateCcw className="h-3.5 w-3.5" /> Restaurar
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`¿Eliminar ${removing?.kind === "country" ? "el país" : "la campaña"} ${removing?.name ?? ""}?`}
        description={
          removing?.kind === "country" && removing.count > 0
            ? `Se eliminará con sus ${removing.count} campaña(s). Las que tengan cursos, documentos o rutas no se borran: quedan archivadas y ocultas, y puedes restaurarlas aquí.`
            : removing?.kind === "country"
              ? "No tiene campañas activas; se eliminará de la lista."
              : "Si está vacía se elimina de forma definitiva. Si tiene cursos, documentos o rutas queda archivada y oculta, y puedes restaurarla aquí."
        }
        confirmLabel="Eliminar"
        destructive
        busy={busy}
        onConfirm={confirmRemove}
      />
    </div>
  );
}
