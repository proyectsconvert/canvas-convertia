import { describe, expect, it } from "vitest";
import { courseProgress, csvCell } from "@/lib/progress";

const c = { id: "c", lessonIds: ["a", "b", "c"], questionCount: 2 };
describe("courseProgress", () => {
  it("cuenta lecciones únicas + quiz aprobado", () => {
    expect(courseProgress(c, new Set(["a", "b"]), new Set(["c"])).pct).toBe(75);
    expect(courseProgress(c, new Set(["a", "b", "c"]), new Set(["c"])).complete).toBe(true);
  });
  it("curso vacío nunca completo", () => {
    expect(courseProgress({ id: "x", lessonIds: [], questionCount: 0 }, new Set(), new Set(["x"])).complete).toBe(false);
  });
  it("sin quiz se completa con lecciones", () => {
    expect(courseProgress({ id: "y", lessonIds: ["a", "a"], questionCount: 0 }, new Set(["a"]), new Set()).complete).toBe(true);
  });
});
describe("csvCell", () => {
  it("neutraliza fórmulas", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe(`"'=HYPERLINK(1)"`);
    expect(csvCell("Ana")).toBe(`"Ana"`);
    expect(csvCell(-5)).toBe("-5");
  });
});
