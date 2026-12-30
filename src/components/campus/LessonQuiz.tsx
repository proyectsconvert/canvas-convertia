import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/errors";

type LessonResult = {
  score: number;
  passed: boolean;
  pass_score: number;
  results: { question_id: string; correct: boolean; answer?: number[]; explanation?: string }[];
};

/** Quiz inside a lesson: unlimited tries, graded in the database; passing completes the lesson. */
export function LessonQuiz({
  lessonId,
  passScore,
  questions,
  completed,
}: {
  lessonId: string;
  passScore: number;
  questions: Tables<"lesson_quiz_questions">[];
  completed: boolean;
}) {
  const qc = useQueryClient();
  const [answers, setAnswers] = useState<Record<string, number[]>>({});
  const [result, setResult] = useState<LessonResult | null>(null);
  const [sending, setSending] = useState(false);
  const [retake, setRetake] = useState(false);

  async function submit() {
    if (questions.some((q) => !answers[q.id]?.length)) {
      toast.error("Responde todas las preguntas del quiz");
      return;
    }
    setSending(true);
    try {
      const { data, error } = await supabase.rpc("submit_lesson_quiz", { _lesson: lessonId, _answers: answers });
      if (error) throw error;
      const r = data as unknown as LessonResult;
      setResult(r);
      if (r.passed) {
        toast.success(`¡Quiz aprobado con ${r.score}%! Lección completada`);
        void qc.invalidateQueries({ queryKey: ["my-learning"] });
      } else {
        toast.error(`Obtuviste ${r.score}%. Necesitas ${r.pass_score}%; puedes intentarlo de nuevo.`);
      }
    } catch (e) {
      toast.error(errorMessage(e, "No se pudo enviar el quiz. Revisa tu conexión."));
    } finally {
      setSending(false);
    }
  }

  function reset() {
    setAnswers({});
    setResult(null);
    setRetake(true);
  }

  const collapsed = completed && !result && !retake;
  return (
    <div className="mt-6 rounded-2xl border border-primary/20 bg-mint/30 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <ClipboardCheck className="h-4 w-4 text-primary" /> Quiz de la lección ({questions.length})
        </h3>
        <span className="text-xs text-muted-foreground">Aprobación {passScore}% · intentos ilimitados</span>
      </div>
      {collapsed ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          Ya completaste esta lección.
          <Button size="sm" variant="outline" onClick={reset}>
            Resolver el quiz
          </Button>
        </div>
      ) : (
        <>
          <div className="mt-4 space-y-4">
            {questions.map((q, i) => {
              const r = result?.results.find((x) => x.question_id === q.id);
              const sel = answers[q.id] ?? [];
              return (
                <fieldset key={q.id} className="rounded-xl border border-border bg-card p-4">
                  <legend className="sr-only">Pregunta {i + 1}</legend>
                  <div className="text-sm font-semibold">
                    <span className="mr-1.5 text-primary">{i + 1}.</span>
                    {q.prompt}
                    {q.qtype === "multiple" && (
                      <small className="ml-2 font-normal text-muted-foreground">(varias respuestas)</small>
                    )}
                  </div>
                  <div className="mt-3 space-y-2">
                    {((q.options as string[]) ?? []).map((o, oi) => {
                      const chosen = sel.includes(oi);
                      const tone = !r
                        ? chosen
                          ? "border-primary bg-mint/60"
                          : "border-border hover:border-primary/40"
                        : r.answer?.includes(oi)
                          ? "border-success bg-success-soft"
                          : chosen && !r.correct
                            ? "border-destructive bg-destructive/10"
                            : "border-border";
                      return (
                        <label
                          key={oi}
                          className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm transition-colors ${tone}`}
                        >
                          <input
                            type={q.qtype === "multiple" ? "checkbox" : "radio"}
                            name={q.id}
                            className="accent-primary"
                            disabled={!!result || sending}
                            checked={chosen}
                            onChange={() =>
                              setAnswers({
                                ...answers,
                                [q.id]:
                                  q.qtype === "multiple"
                                    ? chosen
                                      ? sel.filter((x) => x !== oi)
                                      : [...sel, oi]
                                    : [oi],
                              })
                            }
                          />
                          <span>{o}</span>
                        </label>
                      );
                    })}
                  </div>
                  {r && (
                    <p className={`mt-2.5 text-xs font-medium ${r.correct ? "text-success" : "text-destructive"}`}>
                      {r.correct ? "✓ Correcta. " : "✗ Incorrecta. "}
                      {r.explanation ?? ""}
                    </p>
                  )}
                </fieldset>
              );
            })}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {!result && (
              <Button onClick={submit} disabled={sending}>
                {sending ? "Enviando…" : "Enviar quiz"}
              </Button>
            )}
            {result && (
              <>
                <span className={`text-sm font-semibold ${result.passed ? "text-success" : "text-destructive"}`}>
                  Resultado: {result.score}%
                </span>
                {!result.passed && (
                  <Button variant="outline" onClick={reset}>
                    Intentar de nuevo
                  </Button>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
