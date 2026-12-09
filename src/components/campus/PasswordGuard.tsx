import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, EyeOff, KeyRound, ShieldCheck, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { meQuery } from "@/lib/campus";

const KEY = "cv-password-notice";
type Notice = "saved" | "recovered";

/** Queue a floating reminder shown on the next screen (survives the navigation, not the tab). */
export function setPasswordNotice(kind: Notice) {
  try {
    sessionStorage.setItem(KEY, kind);
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new Event(KEY));
}

const COPY: Record<Notice, { title: string; body: string }> = {
  saved: {
    title: "🔐 Guarda tus credenciales",
    body: "Tu nueva contraseña quedó activa. Guárdala en un lugar seguro (idealmente un gestor de contraseñas) y no la compartas con nadie.",
  },
  recovered: {
    title: "👀 Ojo, que no se te vuelva a perder",
    body: "Recuperaste tu acceso. Anota tu contraseña en un gestor seguro para no tener que restablecerla otra vez. Nadie de Convertia te la pedirá.",
  },
};

export function PasswordNotice() {
  const [kind, setKind] = useState<Notice | null>(null);
  useEffect(() => {
    const read = () => {
      try {
        const v = sessionStorage.getItem(KEY);
        setKind(v === "saved" || v === "recovered" ? v : null);
      } catch {
        setKind(null);
      }
    };
    read();
    window.addEventListener(KEY, read);
    return () => window.removeEventListener(KEY, read);
  }, []);
  if (!kind) return null;
  const c = COPY[kind];
  const close = () => {
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
    setKind(null);
  };
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-[60] w-[min(92vw,380px)] rounded-2xl border border-primary/30 bg-card p-5 shadow-2xl ring-1 ring-primary/10"
    >
      <button
        onClick={close}
        aria-label="Cerrar aviso"
        className="absolute right-3 top-3 grid h-7 w-7 place-items-center rounded-full text-muted-foreground hover:bg-muted"
      >
        <X className="h-4 w-4" />
      </button>
      <p className="pr-6 text-sm font-semibold">{c.title}</p>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">{c.body}</p>
      <button
        onClick={close}
        className="mt-3 rounded-full bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground"
      >
        Entendido, ya la guardé
      </button>
    </div>
  );
}

export function validateNewPassword(pw: string, pw2: string) {
  if (pw.length < 8) return "La contraseña necesita al menos 8 caracteres";
  if (pw !== pw2) return "Las contraseñas no coinciden";
  if (/^(12345678|123456789|password|contraseña|convertia)$/i.test(pw))
    return "Esa contraseña es la temporal o muy común; elige otra";
  return null;
}

/** Shown instead of the app until the person replaces a temporary password. */
export function ForcePasswordChange({ email }: { email: string }) {
  const qc = useQueryClient();
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    const err = validateNewPassword(pw, pw2);
    if (err) {
      toast.error(err);
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: pw });
      if (error)
        throw new Error(
          /different/i.test(error.message)
            ? "La nueva contraseña debe ser distinta de la temporal"
            : error.message,
        );
      const done = await supabase.rpc("complete_password_change");
      if (done.error) throw done.error;
      setPasswordNotice("saved");
      await qc.invalidateQueries({ queryKey: meQuery.queryKey });
      toast.success("Contraseña actualizada");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo cambiar la contraseña");
    } finally {
      setBusy(false);
    }
  }
  const input = "h-11 w-full rounded-lg border border-border bg-card px-3 pr-10";
  return (
    <div className="mx-auto max-w-md py-10">
      <div className="rounded-2xl border border-border bg-card p-8 shadow-sm">
        <div className="mb-5 grid h-12 w-12 place-items-center rounded-xl bg-accent text-primary">
          <KeyRound className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-bold">Crea tu contraseña personal</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Ingresaste con una contraseña temporal para <b>{email}</b>. Por seguridad, cámbiala ahora
          para continuar.
        </p>
        <form onSubmit={save} className="mt-6 space-y-3">
          <div className="relative">
            <input
              type={show ? "text" : "password"}
              autoComplete="new-password"
              placeholder="Nueva contraseña (mín. 8)"
              aria-label="Nueva contraseña"
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              className={input}
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              aria-label={show ? "Ocultar" : "Mostrar"}
              className="absolute right-3 top-3 text-muted-foreground"
            >
              {show ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          </div>
          <input
            type={show ? "text" : "password"}
            autoComplete="new-password"
            placeholder="Repite la contraseña"
            aria-label="Repite la contraseña"
            value={pw2}
            onChange={(e) => setPw2(e.target.value)}
            className={input}
          />
          <p className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            Usa al menos 8 caracteres, distinta de la temporal. Guárdala en un lugar seguro.
          </p>
          <button
            disabled={busy}
            className="h-11 w-full rounded-full bg-primary font-semibold text-primary-foreground disabled:opacity-60"
          >
            {busy ? "Guardando…" : "Guardar y continuar"}
          </button>
        </form>
        <button
          onClick={() => supabase.auth.signOut()}
          className="mt-4 w-full text-center text-xs text-muted-foreground underline"
        >
          Cerrar sesión
        </button>
      </div>
    </div>
  );
}
