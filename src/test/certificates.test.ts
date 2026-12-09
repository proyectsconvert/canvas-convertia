import { describe, it, expect } from "vitest";
import {
  readDesign,
  readDetails,
  resolveText,
  wrapCertificateText,
  designBlocks,
} from "@/lib/certificates";

describe("Certificate designs", () => {
  it("uses safe defaults for missing or invalid designs", () => {
    expect(readDesign(null).layout).toBe("classic");
    expect(readDesign({ layout: "unknown", palette: "unknown" }).palette).toBe("forest");
  });
  it("keeps issued details instead of newer course or recipient values", () => {
    const result = readDetails(
      { name: "Original", course: "Curso original", score: 90, design: { layout: "modern" } },
      { name: "Nuevo", course: "Editado", code: "CODE" },
    );
    expect(result.details.name).toBe("Original");
    expect(result.details.course).toBe("Curso original");
    expect(result.details.code).toBe("CODE");
    expect(result.design.layout).toBe("modern");
  });
  it("resolves dynamic fields and wraps long text", () => {
    expect(
      resolveText("{{nombre}} · {{curso}} · {{nota}}", {
        name: "Ana",
        course: "Ventas",
        score: 100,
      }),
    ).toBe("Ana · Ventas · 100%");
    expect(
      wrapCertificateText("Un curso de formación con un título largo", 40, 300).length,
    ).toBeGreaterThan(1);
    expect(designBlocks(readDesign({}))).toHaveLength(7);
  });
  it("limits positions and text sizes loaded from saved JSON", () => {
    const blocks = readDesign({
      blocks: [{ id: "a", text: "Texto", x: 5000, y: 5000, size: 1000 }],
    }).blocks;
    expect(blocks?.[0]?.x).toBe(1060);
    expect(blocks?.[0]?.y).toBe(670);
    expect(blocks?.[0]?.size).toBe(64);
  });
});
