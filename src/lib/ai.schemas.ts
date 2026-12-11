import { z } from "zod";

export const questionSchema = z.object({
  prompt: z.string(),
  qtype: z.enum(["single", "multiple", "truefalse"]),
  options: z.array(z.string()),
  correct: z.array(z.number().int()),
  explanation: z.string(),
});

export const draftSchema = z.object({
  title: z.string(),
  description: z.string(),
  modules: z.array(
    z.object({
      title: z.string(),
      lessons: z.array(z.object({ title: z.string(), content: z.string() })),
    }),
  ),
  questions: z.array(questionSchema),
});

export const compositionSchema = z.object({
  name: z.string(),
  layout: z.enum(["classic", "modern", "elegant", "geometric", "minimal"]),
  palette: z.enum(["forest", "teal", "gold", "coral", "ink"]),
  font: z.enum(["sans", "serif"]),
  heading: z.string(),
  body: z.string(),
  signer: z.string(),
  role: z.string(),
  signatureSlots: z.number().int().min(1).max(3).optional(),
  blocks: z.array(
    z.object({
      id: z.string(),
      text: z.string(),
      x: z.number(),
      y: z.number(),
      size: z.number(),
      bold: z.boolean(),
      italic: z.boolean(),
      align: z.enum(["start", "middle", "end"]),
    }),
  ),
});

const ALLOWED_CERT_FIELDS = new Set(["nombre", "curso", "fecha", "horas", "nota", "campana", "codigo"]);

/**
 * Normalizes AI-generated certificate compositions into safe content & signature bands
 * while preserving the layout style (centered, left-editorial, etc.) proposed by the AI.
 */
export function normalizeComposition(value: z.infer<typeof compositionSchema>) {
  const blocks = value.blocks.slice(0, 9).sort((a, b) => a.y - b.y);
  const topCount = Math.max(1, blocks.length - 2);
  const isLeftEditorial =
    value.layout === "modern" && blocks.slice(0, topCount).some((b) => b.align === "start" && b.x < 360);

  return {
    ...value,
    signatureSlots: value.signatureSlots === 1 || value.signatureSlots === 2 || value.signatureSlots === 3 ? value.signatureSlots : 2,
    blocks: blocks.map((b, i) => {
      const inTop = i < topCount;
      const align = inTop ? (isLeftEditorial ? ("start" as const) : ("middle" as const)) : ("middle" as const);
      const x = inTop ? (align === "start" ? Math.max(96, Math.min(220, Math.round(b.x))) : 560) : 560;
      const y = inTop
        ? Math.round(215 + i * (280 / Math.max(1, topCount - 1)))
        : Math.round(610 + (i - topCount) * 40);
      return {
        ...b,
        id: `block-${i}`,
        x,
        y,
        align,
        size: Math.max(14, Math.min(b.size, inTop ? 44 : 22)),
        text: b.text.replace(/\{\{([^}]+)\}\}/g, (match, key: string) =>
          ALLOWED_CERT_FIELDS.has(key.trim())
            ? match
            : value.signer.replace(/\{\{[^}]+\}\}/g, "Equipo de formación"),
        ),
      };
    }),
  };
}

export function validateQuestions(questions: z.infer<typeof questionSchema>[]) {
  if (
    questions.some(
      (q) =>
        !q.prompt.trim() ||
        q.options.length < 2 ||
        q.options.some((o) => !o.trim()) ||
        !q.correct.length ||
        q.correct.some((i) => i < 0 || i >= q.options.length) ||
        (q.qtype !== "multiple" && q.correct.length !== 1),
    )
  )
    throw new Error("Cada pregunta necesita opciones y respuestas correctas válidas");
  return questions;
}

/* ---------- AI Study Deck (Duolingo-style Review) Schema ---------- */
export const illustrationSpecSchema = z.object({
  theme: z.enum(["flow", "shield", "radar", "layers", "network", "metrics", "compass", "spark"]),
  headline: z.string(),
  badge: z.string(),
  nodes: z.array(
    z.object({
      label: z.string(),
      detail: z.string(),
      icon: z.enum(["check", "bolt", "shield", "target", "cpu", "users", "book", "award", "clock", "message"]),
    }),
  ),
  accent: z.enum(["teal", "emerald", "sky", "amber", "violet"]),
});

export const studyCardSchema = z.object({
  variant_index: z.number().int().min(1).max(6).default(1),
  variant_title: z.string().default(""),
  title: z.string(),
  summary: z.string(),
  key_points: z.array(z.string()),
  illustration: illustrationSpecSchema,
  question_prompt: z.string(),
  question_kind: z.enum(["single", "truefalse", "scenario"]),
  options: z.array(z.string()),
  correct_index: z.number().int(),
  explanation: z.string(),
  is_rephrased_concept: z.boolean(),
});

export const studyVariantSchema = z.object({
  variant_index: z.number().int().min(1).max(6),
  variant_title: z.string(),
  cards: z.array(
    z.object({
      title: z.string(),
      summary: z.string(),
      key_points: z.array(z.string()),
      illustration: illustrationSpecSchema,
      question_prompt: z.string(),
      question_kind: z.enum(["single", "truefalse", "scenario"]),
      options: z.array(z.string()),
      correct_index: z.number().int(),
      explanation: z.string(),
      is_rephrased_concept: z.boolean(),
    }),
  ),
});

export const studyDeckSchema = z.object({
  tagline: z.string(),
  variants: z.array(studyVariantSchema),
});

export type StudyIllustrationSpec = z.infer<typeof illustrationSpecSchema>;
export type StudyCardDraft = z.infer<typeof studyCardSchema>;
export type StudyDeckDraft = {
  tagline: string;
  variants_count: number;
  cards: StudyCardDraft[];
};
