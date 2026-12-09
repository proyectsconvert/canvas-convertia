import { useQueryErrorResetBoundary } from "@tanstack/react-query";
import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { AlertTriangle, RotateCw } from "lucide-react";
import { useEffect } from "react";
import { logClientError } from "@/lib/error-log";

/** Per-page error boundary: keeps the header/menu visible and lets the person retry just this page. */
export function RouteError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  const queryReset = useQueryErrorResetBoundary();
  useEffect(() => {
    console.error(error);
    logClientError(error, { kind: "route" });
  }, [error]);
  const message = error instanceof Error ? error.message : String(error);

  return (
    <div
      role="alert"
      className="mx-auto my-10 max-w-lg rounded-2xl border border-border bg-card p-8 text-center"
    >
      <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-mint text-primary">
        <AlertTriangle className="h-5 w-5" />
      </div>
      <h2 className="mt-4 text-xl font-semibold">Esta sección no cargó</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Puede ser un problema de conexión. El resto del campus sigue disponible.
      </p>
      <p className="mt-3 break-words rounded-lg bg-band px-3 py-2 text-xs text-muted-foreground">
        {message}
      </p>
      <div className="mt-6 flex justify-center gap-3">
        <button
          onClick={() => {
            queryReset.reset();
            router.invalidate();
            reset();
          }}
          className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
        >
          <RotateCw className="h-4 w-4" /> Reintentar
        </button>
        <Link
          to="/inicio"
          className="rounded-full border border-border px-5 py-2.5 text-sm font-semibold text-primary"
        >
          Ir al inicio
        </Link>
      </div>
    </div>
  );
}

export function RoutePending() {
  return (
    <div className="space-y-4 py-4" aria-busy="true">
      <div className="h-4 w-32 animate-pulse rounded bg-mint" />
      <div className="h-8 w-72 animate-pulse rounded bg-mint" />
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-32 animate-pulse rounded-2xl bg-mint/60" />
        ))}
      </div>
    </div>
  );
}
