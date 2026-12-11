import { useState } from "react";
import { motion } from "framer-motion";
import {
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Cpu,
  MessageSquare,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  Zap,
} from "lucide-react";
import type { StudyIllustrationSpec } from "@/lib/ai.schemas";

const ACCENTS: Record<
  StudyIllustrationSpec["accent"],
  { bg: string; glow: string; stroke: string; pill: string; iconBg: string; border: string; activeBorder: string }
> = {
  teal: {
    bg: "from-[#0a2329] via-[#0e3942] to-[#115e59]",
    glow: "#2dd4bf",
    stroke: "#5eead4",
    pill: "bg-teal-400/20 text-teal-100 border-teal-300/35",
    iconBg: "bg-teal-400/25 text-teal-100",
    border: "border-teal-300/25",
    activeBorder: "border-teal-300 bg-teal-400/20 shadow-[0_0_24px_rgba(45,212,191,0.28)]",
  },
  emerald: {
    bg: "from-[#08221a] via-[#0f3d2e] to-[#166534]",
    glow: "#34d399",
    stroke: "#6ee7b7",
    pill: "bg-emerald-400/20 text-emerald-100 border-emerald-300/35",
    iconBg: "bg-emerald-400/25 text-emerald-100",
    border: "border-emerald-300/25",
    activeBorder: "border-emerald-300 bg-emerald-400/20 shadow-[0_0_24px_rgba(52,211,153,0.28)]",
  },
  sky: {
    bg: "from-[#091c34] via-[#0f325c] to-[#0369a1]",
    glow: "#38bdf8",
    stroke: "#7dd3fc",
    pill: "bg-sky-400/20 text-sky-100 border-sky-300/35",
    iconBg: "bg-sky-400/25 text-sky-100",
    border: "border-sky-300/25",
    activeBorder: "border-sky-300 bg-sky-400/20 shadow-[0_0_24px_rgba(56,189,248,0.28)]",
  },
  amber: {
    bg: "from-[#271708] via-[#45280d] to-[#78350f]",
    glow: "#fbbf24",
    stroke: "#fcd34d",
    pill: "bg-amber-400/20 text-amber-100 border-amber-300/35",
    iconBg: "bg-amber-400/25 text-amber-100",
    border: "border-amber-300/25",
    activeBorder: "border-amber-300 bg-amber-400/20 shadow-[0_0_24px_rgba(251,191,36,0.28)]",
  },
  violet: {
    bg: "from-[#181236] via-[#2b1f63] to-[#4c1d95]",
    glow: "#a78bfa",
    stroke: "#c4b5fd",
    pill: "bg-violet-400/20 text-violet-100 border-violet-300/35",
    iconBg: "bg-violet-400/25 text-violet-100",
    border: "border-violet-300/25",
    activeBorder: "border-violet-300 bg-violet-400/20 shadow-[0_0_24px_rgba(167,139,250,0.3)]",
  },
};

const ACCENT_ALIASES: Record<string, StudyIllustrationSpec["accent"]> = {
  teal: "teal",
  emerald: "emerald",
  sky: "sky",
  cyan: "sky",
  amber: "amber",
  violet: "violet",
  indigo: "violet",
};

const THEME_ALIASES: Record<string, StudyIllustrationSpec["theme"]> = {
  flow: "flow",
  steps: "flow",
  radar: "radar",
  shield: "shield",
  layers: "layers",
  pillars: "layers",
  network: "network",
  metrics: "metrics",
  comparison: "metrics",
  compass: "compass",
  spark: "spark",
};

const NODE_ICONS = {
  check: CheckCircle2,
  bolt: Zap,
  shield: ShieldCheck,
  target: Target,
  cpu: Cpu,
  users: Users,
  book: BookOpen,
  award: Award,
  clock: Clock,
  message: MessageSquare,
};

const FALLBACK_ICON_CYCLE: (keyof typeof NODE_ICONS)[] = ["target", "bolt", "shield", "users", "award", "message"];

function ThemeBackdropSvg({ theme, stroke, glow }: { theme: StudyIllustrationSpec["theme"]; stroke: string; glow: string }) {
  return (
    <svg
      viewBox="0 0 640 260"
      className="pointer-events-none absolute inset-0 h-full w-full opacity-45"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <pattern id={`grid-${theme}-${glow.slice(1)}`} width="26" height="26" patternUnits="userSpaceOnUse">
          <path d="M 26 0 L 0 0 0 26" fill="none" stroke={stroke} strokeOpacity="0.16" strokeWidth="0.7" />
        </pattern>
        <radialGradient id={`glow-${theme}-${glow.slice(1)}`} cx="82%" cy="18%" r="58%">
          <stop offset="0%" stopColor={glow} stopOpacity="0.52" />
          <stop offset="100%" stopColor={glow} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`glow2-${theme}-${glow.slice(1)}`} cx="12%" cy="92%" r="48%">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="640" height="260" fill={`url(#grid-${theme}-${glow.slice(1)})`} />
      <rect width="640" height="260" fill={`url(#glow-${theme}-${glow.slice(1)})`} />
      <rect width="640" height="260" fill={`url(#glow2-${theme}-${glow.slice(1)})`} />

      {theme === "flow" && (
        <g fill="none" stroke={stroke} strokeWidth="1.6" strokeOpacity="0.6">
          <path d="M40 205 C 160 205, 190 65, 320 65 S 475 200, 600 110" strokeDasharray="6 6" />
          <circle cx="155" cy="158" r="7" fill={glow} />
          <circle cx="320" cy="65" r="8" fill={glow} />
          <circle cx="485" cy="148" r="7" fill={glow} />
        </g>
      )}
      {theme === "radar" && (
        <g fill="none" stroke={stroke} strokeOpacity="0.5">
          <circle cx="520" cy="130" r="36" />
          <circle cx="520" cy="130" r="72" strokeDasharray="4 4" />
          <circle cx="520" cy="130" r="108" />
          <line x1="520" y1="22" x2="520" y2="238" />
          <line x1="412" y1="130" x2="628" y2="130" />
          <circle cx="554" cy="96" r="5" fill={glow} />
        </g>
      )}
      {theme === "shield" && (
        <g fill="none" stroke={stroke} strokeOpacity="0.5" strokeWidth="1.8">
          <path d="M525 32 L595 58 V126 C595 178 562 214 525 232 C488 214 455 178 455 126 V58 Z" fill={glow} fillOpacity="0.08" />
          <path d="M525 56 L576 75 V125 C576 164 552 191 525 206 C498 191 474 164 474 125 V75 Z" strokeDasharray="4 4" />
        </g>
      )}
      {theme === "layers" && (
        <g fill="none" stroke={stroke} strokeOpacity="0.52" strokeWidth="1.5">
          <polygon points="520,42 615,86 520,130 425,86" fill={glow} fillOpacity="0.12" />
          <polygon points="520,88 615,132 520,176 425,132" strokeDasharray="5 4" />
          <polygon points="520,134 615,178 520,222 425,178" fill={glow} fillOpacity="0.08" />
        </g>
      )}
      {theme === "network" && (
        <g stroke={stroke} strokeOpacity="0.5" strokeWidth="1.3">
          <line x1="440" y1="68" x2="535" y2="122" />
          <line x1="535" y1="122" x2="600" y2="62" />
          <line x1="535" y1="122" x2="585" y2="200" />
          <line x1="440" y1="68" x2="462" y2="195" />
          <line x1="462" y1="195" x2="585" y2="200" />
          <circle cx="440" cy="68" r="7" fill={glow} />
          <circle cx="535" cy="122" r="10" fill={glow} />
          <circle cx="600" cy="62" r="6" fill={glow} />
          <circle cx="585" cy="200" r="7" fill={glow} />
          <circle cx="462" cy="195" r="6" fill={glow} />
        </g>
      )}
      {theme === "metrics" && (
        <g fill={glow} fillOpacity="0.24" stroke={stroke} strokeOpacity="0.58">
          <rect x="440" y="152" width="28" height="72" rx="6" />
          <rect x="484" y="116" width="28" height="108" rx="6" />
          <rect x="528" y="84" width="28" height="140" rx="6" />
          <rect x="572" y="48" width="28" height="176" rx="6" />
        </g>
      )}
      {theme === "compass" && (
        <g fill="none" stroke={stroke} strokeOpacity="0.55" strokeWidth="1.5">
          <circle cx="525" cy="130" r="82" />
          <circle cx="525" cy="130" r="62" strokeDasharray="3 5" />
          <polygon points="525,62 542,130 525,198 508,130" fill={glow} fillOpacity="0.24" />
        </g>
      )}
      {theme === "spark" && (
        <g fill="none" stroke={stroke} strokeOpacity="0.55" strokeWidth="1.6">
          <path d="M525 36 L544 106 L612 126 L544 146 L525 216 L506 146 L438 126 L506 106 Z" fill={glow} fillOpacity="0.18" />
          <circle cx="445" cy="62" r="5" fill={glow} />
          <circle cx="598" cy="196" r="4" fill={glow} />
        </g>
      )}
    </svg>
  );
}

type FlexibleIllustrationSpec = Partial<StudyIllustrationSpec> & {
  palette?: string;
  template?: string;
  center_label?: string;
};

/**
 * Deterministic, interactive educational-tech visual illustration rendered from AI-generated structured specs.
 */
export function StudyIllustration({
  spec,
  compact = false,
}: {
  spec?: FlexibleIllustrationSpec | null;
  compact?: boolean;
}) {
  const [focusedIdx, setFocusedIdx] = useState<number>(0);
  const [explored, setExplored] = useState<Set<number>>(() => new Set([0]));

  const rawAccent = spec?.accent ?? spec?.palette ?? "teal";
  const safeAccent: StudyIllustrationSpec["accent"] = ACCENT_ALIASES[rawAccent] ?? "teal";
  const rawTheme = spec?.theme ?? spec?.template ?? "flow";
  const safeTheme: StudyIllustrationSpec["theme"] = THEME_ALIASES[rawTheme] ?? "flow";
  const palette = ACCENTS[safeAccent];
  const headline = spec?.headline || spec?.center_label || "Mapa conceptual interactivo";
  const nodes = Array.isArray(spec?.nodes) && spec.nodes.length > 0 ? spec.nodes.slice(0, 3) : [];

  function handleInspect(i: number) {
    if (compact) return;
    setFocusedIdx(i);
    setExplored((prev) => new Set(prev).add(i));
  }

  return (
    <div
      className={`relative overflow-hidden rounded-2xl bg-gradient-to-br text-white shadow-soft ${palette.bg} ${
        compact ? "p-4" : "p-5 sm:p-6"
      }`}
    >
      <ThemeBackdropSvg theme={safeTheme} stroke={palette.stroke} glow={palette.glow} />

      <div className="relative z-10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono-ui text-[10px] font-semibold uppercase tracking-wider ${palette.pill}`}
          >
            <Sparkles className="h-3 w-3" />
            {spec?.badge || "Concepto visual IA"}
          </span>
          {!compact && nodes.length > 0 ? (
            <span className="rounded-full bg-black/25 px-2.5 py-0.5 font-mono-ui text-[10px] text-white/80">
              Toca cada pilar · {explored.size}/{nodes.length} explorados
            </span>
          ) : (
            <span className="font-mono-ui text-[10px] uppercase tracking-widest text-white/55">
              Campus Vivo · Visual IA
            </span>
          )}
        </div>

        <h3 className={`mt-3 font-bold leading-snug text-white ${compact ? "text-base" : "text-xl sm:text-2xl"}`}>
          {headline}
        </h3>

        {nodes.length > 0 && (
          <div className={`mt-4 grid gap-2.5 ${nodes.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
            {nodes.map((node, i) => {
              const iconKey =
                node.icon && node.icon in NODE_ICONS
                  ? (node.icon as keyof typeof NODE_ICONS)
                  : FALLBACK_ICON_CYCLE[i % FALLBACK_ICON_CYCLE.length]!;
              const Icon = NODE_ICONS[iconKey] ?? Zap;
              const isFocused = !compact && focusedIdx === i;
              const isExplored = !compact && explored.has(i);
              return (
                <motion.button
                  key={i}
                  type="button"
                  disabled={compact}
                  {...(compact ? {} : { whileHover: { y: -2, scale: 1.01 }, whileTap: { scale: 0.99 } })}
                  onClick={() => handleInspect(i)}
                  className={`rounded-xl border p-3 text-left backdrop-blur-xs transition-all ${
                    isFocused
                      ? palette.activeBorder
                      : `bg-white/[0.07] ${palette.border} ${compact ? "cursor-default" : "hover:bg-white/[0.13]"}`
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg ${palette.iconBg}`}>
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="flex-1 text-xs font-bold leading-tight text-white">{node.label}</span>
                    {!compact && isExplored && <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-white/75" />}
                  </div>
                  {!compact && node.detail && (
                    <p
                      className={`mt-1.5 text-[11px] leading-relaxed transition-colors ${
                        isFocused ? "text-white" : "text-white/75"
                      }`}
                    >
                      {node.detail}
                    </p>
                  )}
                </motion.button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
