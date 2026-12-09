import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { campaignsQuery, meQuery } from "@/lib/campus";
import { useActiveCampaign } from "@/lib/active-campaign";

export const FONT_OPTIONS = { sans: "Arial, sans-serif", serif: "Georgia, serif", humanist: "Verdana, sans-serif", editorial: "Palatino, Georgia, serif" };
export type InstitutionIdentity = { logo: string; primary: string; secondary: string; ink: string; font: keyof typeof FONT_OPTIONS };
export const DEFAULT_IDENTITY: InstitutionIdentity = { logo: "/convertia-logo.png", primary: "#245341", secondary: "#a2bfac", ink: "#233932", font: "serif" };
export function readIdentity(value: unknown): InstitutionIdentity {
  const v = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const result = { ...DEFAULT_IDENTITY };
  for (const k of ["primary", "secondary", "ink"] as const) if (typeof v[k] === "string" && /^#[0-9a-f]{6}$/i.test(v[k])) result[k] = v[k];
  if (typeof v["logo"] === "string" && (/^data:image\/(png|jpeg|webp);base64,/.test(v["logo"]) || v["logo"] === DEFAULT_IDENTITY.logo)) result.logo = v["logo"].slice(0, 1000000);
  if (typeof v["font"] === "string" && v["font"] in FONT_OPTIONS) result.font = v["font"] as InstitutionIdentity["font"];
  return result;
}
export const tenantsQuery = queryOptions({ queryKey: ["tenants"], queryFn: async () => { const r = await supabase.from("tenants").select("*").order("name"); if (r.error) throw r.error; return r.data; } });
export function useInstitution() {
  const active = useActiveCampaign();
  const { data: me } = useQuery(meQuery);
  const { data: camp } = useQuery(campaignsQuery);
  const { data: tenants = [] } = useQuery(tenantsQuery);
  const tenantId = camp?.campaigns.find(c => c.id === active)?.tenant_id ?? me?.profile?.tenant_id;
  const tenant = tenants.find(t => t.id === tenantId);
  return { tenant, tenantId, identity: readIdentity(tenant?.identity) };
}