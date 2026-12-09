import { describe, expect, it } from "vitest";
import { isRouteConflict, moveItem, stagesEqual } from "@/lib/route-editor";
import type { StageDraft } from "@/lib/campaign-route";

const st = (p: Partial<StageDraft> = {}): StageDraft => ({ id: "a", title: "T", description: "", kind: "course", required: true, archived: false, declaration_text: "", declaration_version: 1, courses: ["c1", "c2"], ...p });

describe("editor de ruta", () => {
  it("reordena sin mutar y respeta límites", () => {
    const l = ["a", "b", "c"];
    expect(moveItem(l, 0, 1)).toEqual(["b", "a", "c"]);
    expect(moveItem(l, 0, -1)).toBe(l);
    expect(moveItem(l, 2, 3)).toBe(l);
    expect(l).toEqual(["a", "b", "c"]);
  });
  it("detecta cambios sin guardar, incluido el orden de cursos", () => {
    expect(stagesEqual([st()], [st()])).toBe(true);
    expect(stagesEqual([st()], [st({ courses: ["c2", "c1"] })])).toBe(false);
    expect(stagesEqual([st()], [st({ archived: true })])).toBe(false);
    expect(stagesEqual([st()], [])).toBe(false);
  });
  it("reconoce el error de concurrencia del servidor", () => {
    expect(isRouteConflict("Otra persona guardó cambios en esta ruta; recarga para ver la versión actual")).toBe(true);
    expect(isRouteConflict("permission denied")).toBe(false);
  });
});
