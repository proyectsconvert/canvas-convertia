import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** timezone vacío = hora del dispositivo; si no, zona IANA guardada en la cuenta (sigue a la persona entre dispositivos). */
export type ReminderPrefs = { frequency: "daily" | "weekdays" | "weekly" | "off"; hour: number; weekday: number; timezone: string };
export const DEFAULT_PREFS: ReminderPrefs = { frequency: "daily", hour: 8, weekday: 1, timezone: "" };
export const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
export const TIMEZONES = [
  "America/Bogota", "America/Lima", "America/Santiago", "America/Costa_Rica", "America/Guayaquil",
  "America/Mexico_City", "America/Caracas", "America/Argentina/Buenos_Aires", "America/Sao_Paulo",
  "America/New_York", "Europe/Madrid", "UTC",
];

export const reminderPrefsQuery = (uid: string) =>
  queryOptions({
    queryKey: ["review-reminder-prefs", uid],
    enabled: !!uid,
    queryFn: async (): Promise<ReminderPrefs> => {
      const r = await supabase.from("review_reminder_prefs").select("frequency, hour, weekday, timezone").eq("user_id", uid).maybeSingle();
      if (r.error) throw r.error;
      return (r.data as ReminderPrefs | null) ?? DEFAULT_PREFS;
    },
  });

/** Día de la semana (0=domingo) y hora en la zona indicada; zona vacía o inválida = hora local. */
export function zonedParts(now: Date, tz: string): { day: number; hour: number } {
  if (!tz) return { day: now.getDay(), hour: now.getHours() };
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "numeric", hourCycle: "h23" }).formatToParts(now);
    const wd = parts.find((p) => p.type === "weekday")?.value ?? "";
    const h = Number(parts.find((p) => p.type === "hour")?.value ?? now.getHours());
    return { day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(wd), hour: h % 24 };
  } catch { return { day: now.getDay(), hour: now.getHours() }; }
}

/** ¿Toca mostrar el recordatorio ahora (en la zona horaria de la cuenta)? */
export function reminderDue(p: ReminderPrefs, now = new Date()): boolean {
  if (p.frequency === "off") return false;
  const { day, hour } = zonedParts(now, p.timezone ?? "");
  if (p.frequency === "weekdays" && (day === 0 || day === 6)) return false;
  if (p.frequency === "weekly" && day !== p.weekday) return false;
  return hour >= p.hour;
}
