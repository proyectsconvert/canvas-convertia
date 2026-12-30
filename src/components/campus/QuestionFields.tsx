import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export type EditableQuestion = {
  id?: string;
  prompt: string;
  qtype: "single" | "multiple" | "truefalse";
  options: string[];
  correct: number[];
  explanation: string;
};

export const emptyQuestion = (): EditableQuestion => ({
  prompt: "",
  qtype: "single",
  options: ["", "", ""],
  correct: [],
  explanation: "",
});

const input =
  "h-10 w-full rounded-xl border border-border bg-card px-3 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

/** Question list editor shared by the final exam and the per-lesson quizzes. */
export function QuestionList({
  questions,
  onChange,
}: {
  questions: EditableQuestion[];
  onChange: (next: EditableQuestion[]) => void;
}) {
  const move = (idx: number, dir: -1 | 1) => {
    const next = [...questions];
    const [item] = next.splice(idx, 1);
    if (!item) return;
    next.splice(idx + dir, 0, item);
    onChange(next);
  };
  return (
    <div className="space-y-3">
      {questions.map((q, qi) => {
        const upd = (patch: Partial<EditableQuestion>) =>
          onChange(questions.map((x, i) => (i === qi ? { ...x, ...patch } : x)));
        return (
          <div key={qi} className="rounded-xl border border-border bg-band/50 p-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="rounded-full bg-primary/10 px-2.5 py-0.5 font-mono-ui text-[11px] font-semibold text-primary">
                Pregunta #{qi + 1}
              </span>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  disabled={qi === 0}
                  onClick={() => move(qi, -1)}
                  aria-label="Subir pregunta"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  disabled={qi === questions.length - 1}
                  onClick={() => move(qi, 1)}
                  aria-label="Bajar pregunta"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 text-destructive hover:bg-destructive/10"
                  onClick={() => onChange(questions.filter((_, i) => i !== qi))}
                  aria-label="Eliminar pregunta"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                className={`${input} flex-1`}
                value={q.prompt}
                onChange={(e) => upd({ prompt: e.target.value })}
                placeholder="Escribe el enunciado de la pregunta…"
              />
              <select
                aria-label="Tipo de pregunta"
                className="h-10 rounded-xl border border-border bg-card px-3 text-xs font-medium"
                value={q.qtype}
                onChange={(e) => {
                  const t = e.target.value as EditableQuestion["qtype"];
                  upd(
                    t === "truefalse"
                      ? { qtype: t, options: ["Verdadero", "Falso"], correct: [] }
                      : { qtype: t, correct: [] },
                  );
                }}
              >
                <option value="single">Opción única</option>
                <option value="multiple">Opción múltiple</option>
                <option value="truefalse">Verdadero/Falso</option>
              </select>
            </div>
            <div className="mt-2.5 space-y-2">
              {q.options.map((o, oi) => (
                <div key={oi} className="flex items-center gap-2">
                  <input
                    type={q.qtype === "multiple" ? "checkbox" : "radio"}
                    aria-label={`Marcar opción ${oi + 1} como correcta`}
                    className="h-4 w-4 accent-primary"
                    checked={q.correct.includes(oi)}
                    onChange={() =>
                      upd({
                        correct:
                          q.qtype === "multiple"
                            ? q.correct.includes(oi)
                              ? q.correct.filter((c) => c !== oi)
                              : [...q.correct, oi]
                            : [oi],
                      })
                    }
                  />
                  <input
                    className={input}
                    value={o}
                    disabled={q.qtype === "truefalse"}
                    onChange={(e) => upd({ options: q.options.map((x, i) => (i === oi ? e.target.value : x)) })}
                    placeholder={`Opción ${oi + 1}`}
                  />
                  {q.qtype !== "truefalse" && q.options.length > 2 && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Quitar opción ${oi + 1}`}
                      onClick={() =>
                        upd({
                          options: q.options.filter((_, i) => i !== oi),
                          correct: q.correct.filter((c) => c !== oi).map((c) => (c > oi ? c - 1 : c)),
                        })
                      }
                      className="h-8 w-8 text-destructive"
                    >
                      ×
                    </Button>
                  )}
                </div>
              ))}
            </div>
            {q.qtype !== "truefalse" && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => upd({ options: [...q.options, ""] })}
                className="mt-2 text-xs text-primary"
              >
                + Agregar opción
              </Button>
            )}
            <input
              className={`${input} mt-2`}
              value={q.explanation}
              onChange={(e) => upd({ explanation: e.target.value })}
              placeholder="Explicación de la respuesta correcta…"
            />
          </div>
        );
      })}
    </div>
  );
}
