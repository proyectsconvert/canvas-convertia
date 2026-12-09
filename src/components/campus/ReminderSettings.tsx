import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { reminderPrefsQuery, TIMEZONES, WEEKDAYS, type ReminderPrefs } from "@/lib/review-reminder";

export function ReminderSettings({ uid }: { uid: string }) {
  const qc = useQueryClient();
  const q = useQuery(reminderPrefsQuery(uid));
  const [p, setP] = useState<ReminderPrefs | null>(null);
  const [saving, setSaving] = useState(false);
  const [deviceTz, setDeviceTz] = useState("");
  useEffect(() => { try { setDeviceTz(Intl.DateTimeFormat().resolvedOptions().timeZone); } catch { /* sin zona */ } }, []);
  useEffect(() => { if (q.data) setP(q.data); }, [q.data]);
  if (q.isError) return <p role="alert" className="text-sm text-destructive">No se cargaron tus preferencias. <button className="underline" onClick={() => q.refetch()}>Reintentar</button></p>;
  if (!p) return <p className="text-sm text-muted-foreground">Cargando preferencias…</p>;
  const dirty = JSON.stringify(p) !== JSON.stringify(q.data);
  async function save() {
    if (!p || saving) return;
    setSaving(true);
    try {
      const r = await supabase.from("review_reminder_prefs").upsert({ user_id: uid, ...p, updated_at: new Date().toISOString() });
      if (r.error) throw r.error;
      await qc.invalidateQueries({ queryKey: ["review-reminder-prefs", uid] });
      toast.success("Recordatorio guardado");
    } catch (e) { toast.error(e instanceof Error ? e.message : "No se pudo guardar"); }
    finally { setSaving(false); }
  }
  const sel = "h-10 rounded-lg border border-border bg-card px-3 text-sm";
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="text-xs font-semibold">Frecuencia
        <select className={`${sel} mt-1 block`} value={p.frequency} onChange={(e) => setP({ ...p, frequency: e.target.value as ReminderPrefs["frequency"] })}>
          <option value="daily">Todos los días</option><option value="weekdays">De lunes a viernes</option><option value="weekly">Una vez por semana</option><option value="off">Desactivado</option>
        </select>
      </label>
      {p.frequency === "weekly" && (
        <label className="text-xs font-semibold">Día
          <select className={`${sel} mt-1 block`} value={p.weekday} onChange={(e) => setP({ ...p, weekday: Number(e.target.value) })}>
            {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
          </select>
        </label>
      )}
      {p.frequency !== "off" && (
        <label className="text-xs font-semibold">Desde las
          <select className={`${sel} mt-1 block`} value={p.hour} onChange={(e) => setP({ ...p, hour: Number(e.target.value) })}>
            {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>)}
          </select>
        </label>
      )}
      {p.frequency !== "off" && (
        <label className="text-xs font-semibold">Zona horaria
          <select className={`${sel} mt-1 block`} value={p.timezone} onChange={(e) => setP({ ...p, timezone: e.target.value })}>
            <option value="">La de cada dispositivo</option>
            {[...new Set([...(deviceTz ? [deviceTz] : []), ...TIMEZONES, ...(p.timezone ? [p.timezone] : [])])].map((z) => <option key={z} value={z}>{z.replace(/_/g, " ")}{z === deviceTz ? " (este dispositivo)" : ""}</option>)}
          </select>
        </label>
      )}
      <button onClick={save} disabled={!dirty || saving} className="h-10 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-50">{saving ? "Guardando…" : "Guardar"}</button>
      <small className="w-full text-muted-foreground">El aviso aparece dentro del campus (no se envían correos), solo si tienes tarjetas pendientes. Con una zona horaria elegida, se usa la misma hora aunque cambies de dispositivo.</small>
    </div>
  );
}
