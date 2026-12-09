import { describe, expect, it } from "vitest";
import { reminderDue } from "@/lib/review-reminder";

const at = (y: number, m: number, d: number, h: number) => new Date(y, m, d, h);
describe("reminderDue", () => {
  it("respeta la hora", () => {
    expect(reminderDue({ frequency: "daily", hour: 9, weekday: 1, timezone: "" }, at(2026, 9, 14, 8))).toBe(false);
    expect(reminderDue({ frequency: "daily", hour: 9, weekday: 1, timezone: "" }, at(2026, 9, 14, 9))).toBe(true);
  });
  it("días hábiles y semanal", () => {
    expect(reminderDue({ frequency: "weekdays", hour: 0, weekday: 1, timezone: "" }, at(2026, 9, 18, 10))).toBe(false); // domingo
    expect(reminderDue({ frequency: "weekly", hour: 0, weekday: 3, timezone: "" }, at(2026, 9, 14, 10))).toBe(true); // miércoles
    expect(reminderDue({ frequency: "weekly", hour: 0, weekday: 1, timezone: "" }, at(2026, 9, 14, 10))).toBe(false);
  });
  it("desactivado", () => expect(reminderDue({ frequency: "off", hour: 0, weekday: 1, timezone: "" })).toBe(false));
});
describe("zona horaria de la cuenta", () => {
  it("usa la hora de la zona elegida", () => {
    const utc = new Date(Date.UTC(2026, 9, 16, 2)); // 21:00 jueves en Bogotá
    expect(reminderDue({ frequency: "daily", hour: 20, weekday: 1, timezone: "America/Bogota" }, utc)).toBe(true);
    expect(reminderDue({ frequency: "daily", hour: 22, weekday: 1, timezone: "America/Bogota" }, utc)).toBe(false);
    expect(reminderDue({ frequency: "weekly", hour: 0, weekday: 4, timezone: "America/Bogota" }, utc)).toBe(true);
  });
});
