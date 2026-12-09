import { supabase } from "@/integrations/supabase/client";

// Client errors go to app_errors (owner-only "Plataforma › Errores"). Deduplicated per tab and
// capped so a render loop can't flood the table; the database also throttles per user.
const seen = new Set<string>();
let sent = 0;

export function logClientError(err: unknown, context: Record<string, unknown> = {}) {
  if (typeof window === "undefined" || sent >= 20) return;
  const e =
    err instanceof Error
      ? err
      : new Error(typeof err === "string" ? err : JSON.stringify(err ?? "Error desconocido"));
  const message = e.message || "Error desconocido";
  // Network blips and aborted navigations are noise, not bugs.
  if (
    /AbortError|Failed to fetch|NetworkError|Load failed|ResizeObserver loop/i.test(
      `${e.name} ${message}`,
    )
  )
    return;
  const key = `${message}|${window.location.pathname}`;
  if (seen.has(key)) return;
  seen.add(key);
  sent++;
  void supabase
    .rpc("log_client_error", {
      _message: message.slice(0, 1000),
      _stack: (e.stack ?? "").slice(0, 4000),
      _route: window.location.pathname,
      _user_agent: navigator.userAgent.slice(0, 300),
      _context: context as never,
    })
    .then(
      () => undefined,
      () => undefined,
    );
}

export function installGlobalErrorLogging() {
  if (typeof window === "undefined") return () => {};
  const onError = (ev: ErrorEvent) =>
    logClientError(ev.error ?? ev.message, {
      kind: "window.error",
      file: ev.filename,
      line: ev.lineno,
    });
  const onRejection = (ev: PromiseRejectionEvent) =>
    logClientError(ev.reason, { kind: "unhandledrejection" });
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}
