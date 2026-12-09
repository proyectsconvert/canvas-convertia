import { describe, expect, it } from "vitest";
import { compositionSchema, normalizeComposition, validateQuestions } from "@/lib/ai.schemas";

describe("Course authoring", () => {
  it("rejects invalid answer indexes and empty choices", () => {
    expect(()=>validateQuestions([{prompt:"Pregunta",qtype:"single",options:["A","B"],correct:[2],explanation:""}])).toThrow();
    expect(()=>validateQuestions([{prompt:"Pregunta",qtype:"single",options:["A",""],correct:[0],explanation:""}])).toThrow();
  });
  it("keeps generated certificate blocks outside the fixed details band", () => {
    const parsed=compositionSchema.parse({name:"Diseño",layout:"classic",palette:"forest",font:"serif",heading:"Certificado",body:"Formación",signer:"Equipo de formación",role:"Formador",blocks:Array.from({length:9},(_,i)=>({id:String(i),text:i===7?"{{formador}}":"{{nombre}}",x:560,y:540+i,size:40,bold:false,italic:false,align:"middle"}))});
    const result=normalizeComposition(parsed);
    expect(result.blocks.every(b=>b.y<530 || b.y>=610)).toBe(true);
    expect(result.blocks[7]?.text).toBe("Equipo de formación");
    expect(new Set(result.blocks.map(b=>b.id)).size).toBe(9);
  });
});