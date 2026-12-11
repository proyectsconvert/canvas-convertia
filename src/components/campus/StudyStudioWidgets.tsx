import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  GitBranch,
  Headphones,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
  Zap,
} from "lucide-react";
import type { StudyCardDraft } from "@/lib/ai.schemas";
import { StudyIllustration } from "@/components/campus/StudyIllustration";

export type StudioCard = StudyCardDraft & { id: string; position: number };

const ACCENT_GRADIENTS: Record<string, string> = {
  teal: "from-[#0a2329] via-[#0e3942] to-[#115e59]",
  emerald: "from-[#08221a] via-[#0f3d2e] to-[#166534]",
  sky: "from-[#091c34] via-[#0f325c] to-[#0369a1]",
  amber: "from-[#271708] via-[#45280d] to-[#78350f]",
  violet: "from-[#181236] via-[#2b1f63] to-[#4c1d95]",
};

const ACCENT_DOT: Record<string, string> = {
  teal: "bg-teal-400",
  emerald: "bg-emerald-400",
  sky: "bg-sky-400",
  amber: "bg-amber-400",
  violet: "bg-violet-400",
};

/* ==================== 1) NOTEBOOKLM AUDIO OVERVIEW BAR (Browser SpeechSynthesis) ==================== */
export function AudioOverviewBar({ card }: { card: StudioCard }) {
  const [speaking, setSpeaking] = useState(false);
  const [rate, setRate] = useState<1 | 1.2>(1);
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;

  useEffect(() => {
    // Stop audio whenever card changes or unmounts
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [card.id]);

  function toggleSpeak() {
    if (!supported) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    window.speechSynthesis.cancel();
    const text = [
      card.title,
      card.summary,
      card.key_points.length ? `Puntos clave: ${card.key_points.join(". ")}` : "",
    ]
      .filter(Boolean)
      .join(". ");
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "es-ES";
    utter.rate = rate;
    const voices = window.speechSynthesis.getVoices();
    const esVoice = voices.find((v) => v.lang.toLowerCase().startsWith("es"));
    if (esVoice) utter.voice = esVoice;
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-3.5 shadow-soft">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-mint text-primary">
            <Headphones className="h-4 w-4" />
          </span>
          <div className="min-w-0 leading-tight">
            <div className="text-xs font-bold text-foreground">Audio-resumen</div>
            <div className="text-[10px] text-muted-foreground">Escucha esta tarjeta</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setRate((r) => (r === 1 ? 1.2 : 1))}
          className="rounded-md border border-border bg-band px-1.5 py-0.5 font-mono-ui text-[10px] font-semibold text-muted-foreground hover:text-foreground"
          title="Velocidad de lectura"
        >
          {rate}x
        </button>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          disabled={!supported}
          onClick={toggleSpeak}
          className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition ${
            speaking
              ? "bg-primary text-primary-foreground shadow-xs"
              : "border border-border bg-band/70 text-foreground hover:border-primary/40 hover:bg-mint/40 disabled:opacity-50"
          }`}
        >
          {speaking ? (
            <>
              <Square className="h-3.5 w-3.5 fill-current" /> Detener audio
            </>
          ) : (
            <>
              <Volume2 className="h-3.5 w-3.5 text-primary" /> Escuchar concepto
            </>
          )}
        </button>
      </div>

      {speaking && (
        <div className="mt-2.5 flex h-5 items-end justify-center gap-1" aria-hidden>
          {[0.4, 0.85, 0.6, 1, 0.5, 0.9, 0.45, 0.75, 0.55].map((h, i) => (
            <motion.span
              key={i}
              animate={{ scaleY: [0.35, h, 0.35] }}
              transition={{ duration: 0.7 + (i % 3) * 0.15, repeat: Infinity, ease: "easeInOut", delay: i * 0.06 }}
              className="h-4 w-1 origin-bottom rounded-full bg-primary"
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ==================== 2) NOTEBOOKLM 3D FLIP FLASHCARD DECK ==================== */
export function Flashcard3DDeck({
  cards,
  variantTitle,
  masteredIds,
  onMarkMastered,
  onPracticeCard,
}: {
  cards: StudioCard[];
  variantTitle: string;
  masteredIds: Set<string>;
  onMarkMastered: (card: StudioCard, mastered: boolean) => void;
  onPracticeCard: (card: StudioCard) => void;
}) {
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);

  const safeIndex = Math.max(0, Math.min(cards.length - 1, index));
  const card = cards[safeIndex];

  useEffect(() => {
    setFlipped(false);
  }, [safeIndex, card?.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
      if (e.code === "Space") {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === "ArrowRight") {
        setIndex((i) => (i + 1) % cards.length);
      } else if (e.key === "ArrowLeft") {
        setIndex((i) => (i - 1 + cards.length) % cards.length);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cards.length]);

  if (!card) return null;

  const grad = ACCENT_GRADIENTS[card.illustration?.accent ?? "teal"] ?? ACCENT_GRADIENTS["teal"];
  const isMastered = masteredIds.has(card.id);
  const correctAnswer = card.options[card.correct_index] ?? "";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
          <Sparkles className="h-3.5 w-3.5 text-primary" /> Tarjetas 3D interactivas · {variantTitle}
        </span>
        <span className="font-mono-ui">
          Tarjeta <b className="text-foreground">{safeIndex + 1}</b> de {cards.length}
        </span>
      </div>

      {/* 3D Perspective Stage */}
      <div className="relative" style={{ perspective: "1400px" }}>
        <motion.div
          animate={{ rotateY: flipped ? 180 : 0 }}
          transition={{ type: "spring", stiffness: 220, damping: 24 }}
          style={{ transformStyle: "preserve-3d" }}
          onClick={() => setFlipped((f) => !f)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter") setFlipped((f) => !f);
          }}
          aria-label={flipped ? "Mostrar frente de la tarjeta" : "Girar tarjeta para ver respuesta y claves"}
          className="relative min-h-[370px] w-full cursor-pointer select-none"
        >
          {/* FRONT FACE */}
          <div
            style={{ backfaceVisibility: "hidden" }}
            className={`absolute inset-0 flex flex-col justify-between overflow-hidden rounded-3xl border border-white/15 bg-gradient-to-br p-7 text-white shadow-soft sm:p-9 ${grad}`}
          >
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 opacity-25"
              style={{
                backgroundImage:
                  "linear-gradient(rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.08) 1px, transparent 1px)",
                backgroundSize: "28px 28px",
              }}
            />
            <div className="relative z-10 flex items-center justify-between gap-2">
              <span className="rounded-full border border-white/25 bg-white/15 px-3 py-1 font-mono-ui text-[10px] font-bold uppercase tracking-wider">
                {card.illustration?.badge || "Concepto clave"}
              </span>
              {isMastered && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/25 px-2.5 py-0.5 text-[11px] font-bold text-emerald-100">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Dominada
                </span>
              )}
            </div>

            <div className="relative z-10 my-auto py-4">
              <p className="text-xs font-semibold uppercase tracking-widest text-white/65">{card.title}</p>
              <h2 className="mt-2 text-2xl font-bold leading-snug text-white sm:text-3xl">{card.question_prompt}</h2>
              {Array.isArray(card.illustration?.nodes) && card.illustration.nodes.length > 0 && (
                <div className="mt-5 flex flex-wrap gap-2">
                  {card.illustration.nodes.slice(0, 3).map((n, i) => (
                    <span
                      key={i}
                      className="rounded-full border border-white/20 bg-black/20 px-3 py-1 text-xs font-medium text-white/90 backdrop-blur-xs"
                    >
                      {n.label}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="relative z-10 flex items-center justify-between border-t border-white/15 pt-4 text-xs text-white/75">
              <span className="inline-flex items-center gap-1.5">
                <RotateCcw className="h-3.5 w-3.5" /> Toca la tarjeta o pulsa <kbd className="rounded bg-white/15 px-1.5 py-0.5 font-mono-ui text-[10px]">Espacio</kbd> para girar
              </span>
              <span className="font-mono-ui text-[11px] uppercase tracking-wider">Frente</span>
            </div>
          </div>

          {/* BACK FACE */}
          <div
            style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}
            className="absolute inset-0 flex flex-col justify-between overflow-y-auto rounded-3xl border-2 border-primary/35 bg-card p-7 text-foreground shadow-soft sm:p-9"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-mint px-3 py-1 text-[11px] font-bold text-primary">
                  Respuesta y explicación
                </span>
                <span className="font-mono-ui text-[11px] uppercase tracking-wider text-muted-foreground">Reverso</span>
              </div>

              {correctAnswer && (
                <div className="mt-4 rounded-2xl border border-success/35 bg-success-soft/70 p-4">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-success">Respuesta recomendada</div>
                  <p className="mt-1 text-base font-bold text-foreground">{correctAnswer}</p>
                </div>
              )}

              <p className="mt-4 text-sm leading-relaxed text-foreground/90">{card.explanation || card.summary}</p>

              {card.key_points.length > 0 && (
                <ul className="mt-4 space-y-1.5 rounded-2xl border border-border bg-band/60 p-4">
                  {card.key_points.map((kp, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs text-foreground">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                      <span>{kp}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div
              className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onMarkMastered(card, false);
                    setIndex((i) => (i + 1) % cards.length);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-warning/40 bg-warning-soft px-3.5 py-2 text-xs font-semibold text-warning-foreground transition hover:opacity-90"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Repasar después
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onMarkMastered(card, true);
                    setIndex((i) => (i + 1) % cards.length);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-success px-4 py-2 text-xs font-bold text-success-foreground transition hover:opacity-95"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> ¡Ya la domino!
                </button>
              </div>
              <button
                type="button"
                onClick={() => onPracticeCard(card)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
              >
                <Zap className="h-3.5 w-3.5" /> Probar en modo reto →
              </button>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Navigation Carousel Controls */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setIndex((i) => (i - 1 + cards.length) % cards.length)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground transition hover:border-primary/40 hover:bg-mint/30"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Anterior
        </button>
        <div className="flex items-center gap-1.5">
          {cards.map((c, i) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Ir a tarjeta ${i + 1}`}
              className={`h-2.5 rounded-full transition-all ${
                i === safeIndex
                  ? "w-7 bg-primary"
                  : masteredIds.has(c.id)
                    ? "w-2.5 bg-success"
                    : "w-2.5 bg-muted-foreground/30 hover:bg-muted-foreground/60"
              }`}
            />
          ))}
        </div>
        <button
          type="button"
          onClick={() => setIndex((i) => (i + 1) % cards.length)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground transition hover:border-primary/40 hover:bg-mint/30"
        >
          Siguiente <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

/* ==================== 3) NOTEBOOKLM INTERACTIVE MIND MAP ==================== */
export function ConceptMindMap({
  courseTitle,
  variantTitle,
  cards,
  masteredIds,
  onJumpToCard,
}: {
  courseTitle: string;
  variantTitle: string;
  cards: StudioCard[];
  masteredIds: Set<string>;
  onJumpToCard: (card: StudioCard) => void;
}) {
  const [selectedId, setSelectedId] = useState<string>(cards[0]?.id ?? "");
  const selected = cards.find((c) => c.id === selectedId) ?? cards[0];

  if (!cards.length) return null;

  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-3xl border border-border bg-card p-6 shadow-soft">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-mint px-3 py-0.5 text-[11px] font-bold text-primary">
              <GitBranch className="h-3.5 w-3.5" /> Mapa mental interactivo
            </span>
            <h2 className="mt-1.5 text-lg font-bold text-foreground">{courseTitle}</h2>
            <p className="text-xs text-muted-foreground">
              Explora cómo se conectan los conceptos de «{variantTitle}». Toca cualquier nodo para profundizar.
            </p>
          </div>
          <span className="rounded-full border border-border bg-band px-3 py-1 font-mono-ui text-[11px] font-semibold text-muted-foreground">
            {cards.length} nodos conectados
          </span>
        </div>

        {/* Visual Mind Map Graph */}
        <div className="grid items-center gap-4 md:grid-cols-[200px_1fr]">
          {/* Central Hub */}
          <div className="relative flex flex-col items-center justify-center rounded-2xl border-2 border-primary/40 bg-gradient-to-br from-deep via-deep to-primary p-5 text-center text-white shadow-soft">
            <span className="rounded-full bg-white/15 px-2.5 py-0.5 font-mono-ui text-[10px] font-bold uppercase tracking-wider text-leaf">
              Núcleo
            </span>
            <div className="mt-2 text-sm font-bold leading-snug">{variantTitle}</div>
            <div className="mt-1 text-[11px] text-white/70">
              {cards.filter((c) => masteredIds.has(c.id)).length}/{cards.length} dominados
            </div>
          </div>

          {/* Connected Branches */}
          <div className="relative space-y-2.5 border-l-2 border-dashed border-primary/35 pl-4">
            {cards.map((c, idx) => {
              const isSelected = selected?.id === c.id;
              const isDone = masteredIds.has(c.id);
              const dot = ACCENT_DOT[c.illustration?.accent ?? "teal"] ?? "bg-primary";
              return (
                <motion.button
                  key={c.id}
                  type="button"
                  whileHover={{ x: 3 }}
                  onClick={() => setSelectedId(c.id)}
                  className={`relative flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition-all ${
                    isSelected
                      ? "border-primary bg-mint/70 shadow-xs ring-1 ring-primary/30"
                      : "border-border bg-band/50 hover:border-primary/40 hover:bg-card"
                  }`}
                >
                  <span className="absolute -left-[22px] h-0.5 w-4 bg-primary/40" aria-hidden />
                  <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl text-xs font-bold text-white ${dot}`}>
                    {isDone ? <CheckCircle2 className="h-4 w-4" /> : idx + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-bold text-foreground">{c.title}</span>
                      {c.is_rephrased_concept && (
                        <span className="shrink-0 rounded-full bg-info-soft px-2 py-0.5 text-[10px] font-semibold text-info">
                          Clave
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{c.summary}</p>
                  </div>
                  <ArrowRight className={`h-4 w-4 shrink-0 ${isSelected ? "text-primary" : "text-muted-foreground"}`} />
                </motion.button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Selected Node Deep-Dive Card */}
      {selected && (
        <motion.div
          key={selected.id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-4 rounded-3xl border border-border bg-card p-6 shadow-soft"
        >
          <StudyIllustration spec={selected.illustration} />
          <div className="flex flex-wrap items-start justify-between gap-4 pt-1">
            <div className="min-w-0 flex-1">
              <h3 className="text-lg font-bold text-foreground">{selected.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{selected.summary}</p>
              {selected.key_points.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {selected.key_points.map((kp, i) => (
                    <li key={i} className="flex items-start gap-2 text-xs text-foreground">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                      <span>{kp}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <button
              type="button"
              onClick={() => onJumpToCard(selected)}
              className="duo-cta inline-flex shrink-0 items-center gap-2 rounded-2xl bg-primary px-5 py-3 text-xs font-bold text-primary-foreground"
            >
              <Play className="h-3.5 w-3.5 fill-current" /> Practicar este concepto →
            </button>
          </div>
        </motion.div>
      )}
    </div>
  );
}
