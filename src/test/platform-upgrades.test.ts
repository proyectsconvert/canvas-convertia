import { describe, expect, it } from "vitest";
import {
  PRESET_TEMPLATES,
  computeSignatureLayout,
  sanitizeSignerRole,
} from "@/lib/certificates";
import { parseCsvToSheet, renderRichTextToHtml } from "@/lib/document-render";
import { inferMime, isPresentation, isSpreadsheet } from "@/lib/extract";
import { pickNextVariantForUser } from "@/lib/study-rotation";
import { canReceiveCourses } from "@/lib/campus";
import { readIdentity } from "@/lib/institution";
import { safeImageUrl } from "@/components/campus/Marks";
import { applyTheme, getStoredTheme, toggleTheme } from "@/lib/theme";

describe("Platform upgrades — Certificates, Signatures & Rich Documents", () => {
  it("provides at least 5 ready-to-use professional certificate templates", () => {
    expect(PRESET_TEMPLATES.length).toBeGreaterThanOrEqual(5);
    const layouts = new Set(PRESET_TEMPLATES.map((t) => t.design.layout));
    expect(layouts.size).toBe(5);
  });

  it("never exposes technical roles like Owner or Super Admin on certificates", () => {
    expect(sanitizeSignerRole("Owner")).toBe("Responsable de formación");
    expect(sanitizeSignerRole("super_admin")).toBe("Responsable de formación");
    expect(sanitizeSignerRole("Súper administrador")).toBe("Responsable de formación");
    expect(sanitizeSignerRole("Supervisor de operaciones")).toBe("Supervisor de operaciones");
    expect(sanitizeSignerRole("Gerente de operaciones")).toBe("Gerente de operaciones");
    expect(sanitizeSignerRole("Formador")).toBe("Formador");
  });

  it("lays out 1, 2, 3 and 4 signatures cleanly without horizontal overlaps", () => {
    const mkSig = (i: number, kind: "participante" | "responsable" = "responsable") => ({
      name: `Firmante ${i}`,
      role: "Gerente de operaciones",
      kind,
      image: "data:image/png;base64,AAAA",
    });

    for (const count of [1, 2, 3] as const) {
      const slots = computeSignatureLayout(
        Array.from({ length: count }, (_, i) => mkSig(i)),
        count,
      );
      expect(slots).toHaveLength(count);
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i]!;
        expect(s.x).toBeGreaterThanOrEqual(50);
        expect(s.x + s.width).toBeLessThanOrEqual(1070);
        if (i > 0) {
          const prev = slots[i - 1]!;
          expect(s.x).toBeGreaterThan(prev.x + prev.width);
        }
      }
    }

    // 1 participant + 3 responsables = 4 clean non-overlapping slots
    const four = computeSignatureLayout([mkSig(0, "participante"), mkSig(1), mkSig(2), mkSig(3)], 3);
    expect(four).toHaveLength(4);
    for (let i = 1; i < four.length; i++) {
      expect(four[i]!.x).toBeGreaterThan(four[i - 1]!.x + four[i - 1]!.width);
    }
  });

  it("formats plain text documents into editorial HTML and strips unsafe scripts", () => {
    const html = renderRichTextToHtml(
      "Manual de atención Convertia México\n\nProtocolo de servicio: saludo, verificación y cierre.\n\n<script>alert(1)</script>",
      { title: "Manual de atención Convertia México" },
    );
    expect(html).toContain("<h1>");
    expect(html).toContain("<strong>Protocolo de servicio:</strong>");
    expect(html).not.toContain("<script");
  });

  it("parses CSV into structured rows and detects PPTX/XLSX/media formats", () => {
    const parsed = parseCsvToSheet("Nombre,Campaña,Nota\nAna,DIRECTV,95\nLuis,Tigo,88");
    expect(parsed.sheets[0]?.rows).toHaveLength(3);
    expect(parsed.sheets[0]?.rows[1]).toEqual(["Ana", "DIRECTV", "95"]);

    expect(isPresentation("induccion.pptx")).toBe(true);
    expect(isSpreadsheet("metricas.xlsx")).toBe(true);
    const fakePptx = new File(["abc"], "presentacion.pptx", { type: "" });
    expect(inferMime(fakePptx)).toBe(
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    );
  });

  it("distributes study variants across agents and rotates to a different variant on return", () => {
    const variants = [1, 2, 3, 4];
    const courseId = "course-123";
    const assigned = new Set(
      Array.from({ length: 12 }, (_, i) => pickNextVariantForUser(`agent-${i}`, courseId, variants, [])),
    );
    // Across 12 agents and 4 variants, multiple distinct variants are assigned
    expect(assigned.size).toBeGreaterThanOrEqual(3);

    // Same user completing variant A gets a different variant next time, cycling through all 4
    const v1 = pickNextVariantForUser("agent-alpha", courseId, variants, []);
    const v2 = pickNextVariantForUser("agent-alpha", courseId, variants, [v1]);
    const v3 = pickNextVariantForUser("agent-alpha", courseId, variants, [v2, v1]);
    const v4 = pickNextVariantForUser("agent-alpha", courseId, variants, [v3, v2, v1]);
    expect(new Set([v1, v2, v3, v4]).size).toBe(4);

    // After finishing all 4, returning picks a variant different from the last one played (v4)
    const v5 = pickNextVariantForUser("agent-alpha", courseId, variants, [v4, v3, v2, v1]);
    expect(v5).not.toBe(v4);
  });

  it("keeps owner and super_admin out of personal course lists by default while honoring explicit grants", () => {
    const ownerDefault = { isOwner: true, isSuper: true, permissions: new Set<string>(), hasCoursePermMatrix: false };
    const superDefault = { isOwner: false, isSuper: true, permissions: new Set<string>(), hasCoursePermMatrix: true };
    const superOptIn = {
      isOwner: false,
      isSuper: true,
      permissions: new Set(["course_receive_catalog", "course_receive_assigned"]),
      hasCoursePermMatrix: true,
    };
    const agentPreMig = { isOwner: false, isSuper: false, permissions: new Set<string>(), hasCoursePermMatrix: false };
    const agentOptOut = { isOwner: false, isSuper: false, permissions: new Set<string>(), hasCoursePermMatrix: true };

    expect(canReceiveCourses(ownerDefault, "catalog")).toBe(false);
    expect(canReceiveCourses(superDefault, "catalog")).toBe(false);
    expect(canReceiveCourses(superOptIn, "catalog")).toBe(true);
    expect(canReceiveCourses(superOptIn, "institutional")).toBe(false);
    expect(canReceiveCourses(agentPreMig, "catalog")).toBe(true);
    expect(canReceiveCourses(agentOptOut, "catalog")).toBe(false);
  });

  it("validates institution logos (data URLs & https) and campaign/country image URLs safely", () => {
    const id = readIdentity({
      primary: "#2563EB",
      secondary: "#93C5FD",
      ink: "#0F172A",
      logo: "https://cdn.example.com/logo.png",
    });
    expect(id.primary).toBe("#2563EB");
    expect(id.secondary).toBe("#93C5FD");
    expect(id.ink).toBe("#0F172A");
    expect(id.logo).toBe("https://cdn.example.com/logo.png");

    const unsafe = readIdentity({ logo: "javascript:alert(1)" });
    expect(unsafe.logo).toBe("/convertia-logo.png");

    expect(safeImageUrl("https://cdn.example.com/mark.webp")).toBe("https://cdn.example.com/mark.webp");
    expect(safeImageUrl("data:image/png;base64,AAAA")).toBe("data:image/png;base64,AAAA");
    expect(safeImageUrl("javascript:alert(1)")).toBeNull();
    expect(safeImageUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
  });

  it("switches light and dark mode cleanly and persists the selection", () => {
    applyTheme("light");
    expect(getStoredTheme()).toBe("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    const toggled = toggleTheme();
    expect(toggled).toBe("dark");
    expect(getStoredTheme()).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);

    applyTheme("light");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });
});
