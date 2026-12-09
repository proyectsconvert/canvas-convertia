import { z } from "zod";
export const questionSchema = z.object({ prompt: z.string(), qtype: z.enum(["single", "multiple", "truefalse"]), options: z.array(z.string()), correct: z.array(z.number().int()), explanation: z.string() });
export const draftSchema = z.object({ title: z.string(), description: z.string(), modules: z.array(z.object({ title: z.string(), lessons: z.array(z.object({ title: z.string(), content: z.string() })) })), questions: z.array(questionSchema) });
export const compositionSchema = z.object({ name: z.string(), layout: z.enum(["classic", "modern", "elegant", "geometric", "minimal"]), palette: z.enum(["forest", "teal", "gold", "coral", "ink"]), font: z.enum(["sans", "serif"]), heading: z.string(), body: z.string(), signer: z.string(), role: z.string(), blocks: z.array(z.object({ id: z.string(), text: z.string(), x: z.number(), y: z.number(), size: z.number(), bold: z.boolean(), italic: z.boolean(), align: z.enum(["start", "middle", "end"]) })) });
export function normalizeComposition(value: z.infer<typeof compositionSchema>) {
  const blocks = value.blocks.slice(0,9).sort((a,b)=>a.y-b.y);
  const topCount = Math.max(1,blocks.length-2);
  return {...value, blocks:blocks.map((b,i)=>({...b,id:`block-${i}`,x:560,align:"middle" as const,y:i<topCount ? 215+i*(280/Math.max(1,topCount-1)) : 610+(i-topCount)*40,size:Math.min(b.size,i<topCount ? 40 : 22),text:b.text.replace(/\{\{([^}]+)\}\}/g,(match,key:string)=>["nombre","curso","fecha","horas","nota","campana","codigo"].includes(key.trim()) ? match : value.signer.replace(/\{\{[^}]+\}\}/g,"Equipo de formación"))}))};
}
export function validateQuestions(questions: z.infer<typeof questionSchema>[]) {
  if (questions.some(q => !q.prompt.trim() || q.options.length < 2 || q.options.some(o => !o.trim()) || !q.correct.length || q.correct.some(i => i < 0 || i >= q.options.length) || (q.qtype !== "multiple" && q.correct.length !== 1))) throw new Error("Cada pregunta necesita opciones y respuestas correctas válidas");
  return questions;
}