import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { campaignsQuery, meQuery } from "@/lib/campus";
import { useActiveCampaign } from "@/lib/active-campaign";

export const FONT_OPTIONS = {
  sans: "Inter, Arial, sans-serif",
  serif: "Georgia, serif",
  humanist: "Verdana, sans-serif",
  editorial: "Palatino, Georgia, serif",
};

export type InstitutionIdentity = {
  logo: string;
  primary: string;
  secondary: string;
  ink: string;
  font: keyof typeof FONT_OPTIONS;
};

export const DEFAULT_IDENTITY: InstitutionIdentity = {
  logo: "/convertia-logo.png",
  primary: "#245341",
  secondary: "#a2bfac",
  ink: "#233932",
  font: "serif",
};

export function readIdentity(value: unknown): InstitutionIdentity {
  const v = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const result = { ...DEFAULT_IDENTITY };
  for (const k of ["primary", "secondary", "ink"] as const) {
    if (typeof v[k] === "string" && /^#[0-9a-f]{6}$/i.test(v[k])) result[k] = v[k];
  }
  if (
    typeof v["logo"] === "string" &&
    (/^data:image\/(png|jpeg|webp|svg\+xml);base64,/.test(v["logo"]) ||
      /^https?:\/\//i.test(v["logo"].trim()) ||
      v["logo"] === DEFAULT_IDENTITY.logo)
  ) {
    result.logo = v["logo"].trim().slice(0, 1000000);
  }
  if (typeof v["font"] === "string" && v["font"] in FONT_OPTIONS) {
    result.font = v["font"] as InstitutionIdentity["font"];
  }
  return result;
}

/**
 * Applies the active account's visual identity directly to CSS custom properties so saving
 * colors in "Países y cuentas → Identidad visual" immediately themes the live platform.
 */
export function applyInstitutionTheme(identity: InstitutionIdentity) {
  if (typeof document === "undefined") return;
  const root = document.documentElement.style;
  const isDark = document.documentElement.classList.contains("dark");
  const isCustomPrimary = identity.primary.toLowerCase() !== DEFAULT_IDENTITY.primary.toLowerCase();
  const isCustomSecondary = identity.secondary.toLowerCase() !== DEFAULT_IDENTITY.secondary.toLowerCase();
  const isCustomInk = identity.ink.toLowerCase() !== DEFAULT_IDENTITY.ink.toLowerCase();

  if (isCustomPrimary) {
    if (isDark) {
      // Keep custom brand colors vibrant and WCAG-legible on dark surfaces
      root.setProperty("--primary", `color-mix(in srgb, ${identity.primary} 68%, white)`);
      root.setProperty("--ring", `color-mix(in srgb, ${identity.primary} 68%, white)`);
      root.setProperty("--accent-foreground", `color-mix(in srgb, ${identity.primary} 55%, white)`);
      root.setProperty("--mint", `color-mix(in srgb, ${identity.primary} 22%, #0e171a)`);
      root.setProperty("--accent", `color-mix(in srgb, ${identity.primary} 24%, #0e171a)`);
    } else {
      root.setProperty("--primary", identity.primary);
      root.setProperty("--ring", identity.primary);
      root.setProperty("--accent-foreground", identity.primary);
      root.setProperty("--mint", `color-mix(in srgb, ${identity.primary} 10%, white)`);
      root.setProperty("--accent", `color-mix(in srgb, ${identity.primary} 10%, white)`);
    }
  } else {
    root.removeProperty("--primary");
    root.removeProperty("--ring");
    root.removeProperty("--accent-foreground");
    root.removeProperty("--mint");
    root.removeProperty("--accent");
  }

  if (isCustomSecondary) {
    if (isDark) {
      root.setProperty("--leaf", `color-mix(in srgb, ${identity.secondary} 80%, white)`);
      root.setProperty("--sage", `color-mix(in srgb, ${identity.secondary} 20%, #0e171a)`);
    } else {
      root.setProperty("--leaf", identity.secondary);
      root.setProperty("--sage", `color-mix(in srgb, ${identity.secondary} 26%, white)`);
    }
  } else {
    root.removeProperty("--leaf");
    root.removeProperty("--sage");
  }

  if (isCustomInk && !isDark) {
    root.setProperty("--deep", identity.ink);
    root.setProperty("--foreground", identity.ink);
  } else {
    root.removeProperty("--deep");
    root.removeProperty("--foreground");
  }
}

export const tenantsQuery = queryOptions({
  queryKey: ["tenants"],
  queryFn: async () => {
    const r = await supabase.from("tenants").select("*").order("name");
    if (r.error) throw r.error;
    return r.data;
  },
});

export function useInstitution() {
  const active = useActiveCampaign();
  const { data: me } = useQuery(meQuery);
  const { data: camp } = useQuery(campaignsQuery);
  const { data: tenants = [] } = useQuery(tenantsQuery);
  const tenantId = camp?.campaigns.find((c) => c.id === active)?.tenant_id ?? me?.profile?.tenant_id;
  const tenant = tenants.find((t) => t.id === tenantId);
  return { tenant, tenantId, identity: readIdentity(tenant?.identity) };
}
