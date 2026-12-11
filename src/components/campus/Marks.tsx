import {
  Award,
  Briefcase,
  Building2,
  Globe2,
  GraduationCap,
  Headphones,
  HeartHandshake,
  Landmark,
  Megaphone,
  PhoneCall,
  Rocket,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Tv,
  Wifi,
  Zap,
  type LucideIcon,
} from "lucide-react";

export const BRAND_ICONS: Record<string, { label: string; icon: LucideIcon }> = {
  headset: { label: "Atención", icon: Headphones },
  phone: { label: "Telefonía", icon: PhoneCall },
  tv: { label: "TV / Media", icon: Tv },
  wifi: { label: "Conectividad", icon: Wifi },
  briefcase: { label: "Negocios", icon: Briefcase },
  building: { label: "Corporativo", icon: Building2 },
  shield: { label: "Seguridad", icon: ShieldCheck },
  sparkles: { label: "Innovación", icon: Sparkles },
  zap: { label: "Energía", icon: Zap },
  rocket: { label: "Crecimiento", icon: Rocket },
  handshake: { label: "Alianzas", icon: HeartHandshake },
  shop: { label: "Comercio", icon: ShoppingBag },
  bank: { label: "Finanzas", icon: Landmark },
  megaphone: { label: "Ventas", icon: Megaphone },
  graduation: { label: "Formación", icon: GraduationCap },
  award: { label: "Calidad", icon: Award },
  globe: { label: "Global", icon: Globe2 },
};

export function safeImageUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (/^https?:\/\//i.test(trimmed) || /^data:image\/(png|jpeg|webp|svg\+xml);base64,/i.test(trimmed) || trimmed.startsWith("/")) {
    return trimmed;
  }
  return null;
}

/** Renders a campaign brand mark: custom logo URL, chosen icon, or styled acronym fallback. */
export function CampaignMark({
  mark,
  bg,
  fg,
  logoUrl,
  icon,
}: {
  mark: string;
  bg: string;
  fg: string;
  logoUrl?: string | null | undefined;
  icon?: string | null | undefined;
}) {
  const img = safeImageUrl(logoUrl);
  if (img) {
    return (
      <span
        className="grid h-9 w-[59px] flex-none place-items-center overflow-hidden rounded-lg border border-border bg-white p-1 shadow-2xs"
      >
        <img src={img} alt={mark} className="max-h-full max-w-full object-contain" />
      </span>
    );
  }
  const Icon = icon && icon in BRAND_ICONS ? BRAND_ICONS[icon]!.icon : null;
  return (
    <span
      className="grid h-9 w-[59px] flex-none place-items-center rounded-lg text-[13px] font-extrabold tracking-tight shadow-2xs"
      style={{ background: bg || "#1b4332", color: fg || "#ffffff" }}
    >
      {Icon ? <Icon className="h-4 w-4" /> : mark}
    </span>
  );
}

const FLAGS: Record<string, string> = {
  CO: "linear-gradient(#ffcf00 0 50%,#003893 50% 75%,#ce1126 75%)",
  PE: "linear-gradient(90deg,#d91023 0 33.3%,#fff 33.3% 66.6%,#d91023 66.6%)",
  CL: "linear-gradient(#fff 0 50%,#d52b1e 50%)",
  CR: "linear-gradient(#002b7f 0 17%,#fff 17% 33%,#ce1126 33% 67%,#fff 67% 83%,#002b7f 83%)",
  MX: "linear-gradient(90deg,#006847 0 33.3%,#fff 33.3% 66.6%,#ce1126 66.6%)",
  AR: "linear-gradient(#74acdf 0 33%,#fff 33% 67%,#74acdf 67%)",
  EC: "linear-gradient(#ffdd00 0 50%,#034ea2 50% 75%,#ed1c24 75%)",
  UY: "repeating-linear-gradient(#fff 0 11%,#0038a8 11% 22%)",
  PY: "linear-gradient(#d52b1e 0 33%,#fff 33% 67%,#0038a8 67%)",
  BO: "linear-gradient(#d52b1e 0 33%,#f9e300 33% 67%,#007934 67%)",
  PA: "linear-gradient(90deg,#fff 0 50%,#d21034 50%)",
  DO: "linear-gradient(#002d62 0 42%,#fff 42% 58%,#ce1126 58%)",
  GT: "linear-gradient(90deg,#4997d0 0 33.3%,#fff 33.3% 66.6%,#4997d0 66.6%)",
  SV: "linear-gradient(#0f47af 0 33%,#fff 33% 67%,#0f47af 67%)",
  HN: "linear-gradient(#0073cf 0 33%,#fff 33% 67%,#0073cf 67%)",
  ES: "linear-gradient(#aa151b 0 25%,#f1bf00 25% 75%,#aa151b 75%)",
  US: "repeating-linear-gradient(#b22234 0 14%,#fff 14% 28%)",
  BR: "linear-gradient(#009c3b 0 100%)",
};

export function Flag({
  code,
  logoUrl,
  icon,
}: {
  code: string;
  logoUrl?: string | null | undefined;
  icon?: string | null | undefined;
}) {
  const img = safeImageUrl(logoUrl);
  if (img) {
    return (
      <span className="inline-grid h-[22px] w-7 flex-none place-items-center overflow-hidden rounded-sm border border-border bg-white">
        <img src={img} alt={code} className="h-full w-full object-cover" />
      </span>
    );
  }
  const Icon = icon && icon in BRAND_ICONS ? BRAND_ICONS[icon]!.icon : null;
  if (Icon) {
    return (
      <span className="inline-grid h-[22px] w-7 flex-none place-items-center rounded-sm border border-border bg-mint text-primary">
        <Icon className="h-3.5 w-3.5" />
      </span>
    );
  }
  const bg = FLAGS[code.toUpperCase()];
  if (!bg) {
    return (
      <span className="inline-grid h-[22px] w-7 flex-none place-items-center rounded-sm border border-border bg-band font-mono-ui text-[9px] font-bold text-muted-foreground">
        {code.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return (
    <span
      className="relative inline-block h-[19px] w-7 flex-none overflow-hidden rounded-sm border border-border"
      style={{ background: bg }}
    >
      {code.toUpperCase() === "CL" && (
        <span className="absolute left-0 top-0 h-[9px] w-[10px]" style={{ background: "#0039a6" }} />
      )}
      {code.toUpperCase() === "US" && (
        <span className="absolute left-0 top-0 h-[10px] w-[12px]" style={{ background: "#3c3b6e" }} />
      )}
    </span>
  );
}
