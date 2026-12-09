import { describe, expect, it } from "vitest";
import { assessmentState } from "@/lib/assessment-state";

describe("fases de evaluación y práctica", () => {
  it("la práctica de un aprobado permite responder antes de calificar", () => {
    expect(assessmentState(true, true, 1, false).canStartPractice).toBe(true);
    expect(assessmentState(true, true, 1, true).canAnswer).toBe(true);
  });
  it("la práctica está disponible al agotar intentos sin reabrir el examen", () => {
    expect(assessmentState(true, false, 0, false).canAnswer).toBe(false);
    expect(assessmentState(true, false, 0, true).canAnswer).toBe(true);
  });
  it("no habilita acciones mientras el acceso es desconocido o denegado", () => {
    expect(assessmentState(undefined, false, 3, false).allowed).toBe(false);
    expect(assessmentState(false, true, 1, true).canAnswer).toBe(false);
  });
});