import { Link, useLocation } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Layers, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { meQuery } from "@/lib/campus";
import { reminderDue, reminderPrefsQuery } from "@/lib/review-reminder";

/** Recordatorio dentro de la plataforma cuando hay tarjetas de repaso pendientes. Se puede ocultar por el día. */
export function ReviewReminder() {
  const { data: me } = useQuery(meQuery);
  const uid = me?.id ?? "";
  const path = useLocation({ select: (l) => l.pathname });
  const canLearn = !!me?.permissions.has("tab_aprendizaje");
  const { data } = useQuery({
    queryKey: ["review-summary", uid],
    enabled: !!uid && canLearn,
    queryFn: async () => {
      const r = await supabase.rpc("review_summary");
      if (r.error) throw r.error;
      return r.data as unknown as { pending: number };
    },
  });
  const prefs = useQuery(reminderPrefsQuery(uid));
  const key = `review-reminder-hidden:${uid}:${new Date().toDateString()}`;
  const [hidden, setHidden] = useState(true);
  useEffect(() => { setHidden(!!uid && localStorage.getItem(key) === "1"); }, [key, uid]);
  const pending = data?.pending ?? 0;
  if (!canLearn || !prefs.data || !reminderDue(prefs.data) || hidden || pending <= 0 || path.startsWith("/repaso")) return null;
  return (
    <div role="status" className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-primary/30 bg-mint px-4 py-3 text-sm text-primary">
      <Layers className="h-4 w-4 shrink-0" />
      <span className="flex-1">Tienes <b>{pending}</b> {pending === 1 ? "tarjeta pendiente" : "tarjetas pendientes"} de repaso. Unos minutos hoy te ayudan a mantener el ritmo.</span>
      <Link to="/repaso" className="rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground">Repasar ahora</Link>
      <button onClick={() => { localStorage.setItem(key, "1"); setHidden(true); }} aria-label="Ocultar recordatorio por hoy" title="Ocultar por hoy" className="grid h-7 w-7 place-items-center rounded-full hover:bg-card"><X className="h-3.5 w-3.5" /></button>
    </div>
  );
}
