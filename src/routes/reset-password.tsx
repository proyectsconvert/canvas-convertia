import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Eye, EyeOff, Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { setPasswordNotice, validateNewPassword } from "@/components/campus/PasswordGuard";

export const Route = createFileRoute("/reset-password")({
  validateSearch: (s: Record<string, unknown>) => ({
    token_hash: typeof s["token_hash"] === "string" ? s["token_hash"] : undefined,
    type: typeof s["type"] === "string" ? s["type"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Restablecer contraseña · Campus Vivo" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ResetPassword,
});

type Phase = "verifying" | "ready" | "invalid" | "saving";

function ResetPassword() {
  const navigate = useNavigate();
  const { token_hash, type } = Route.useSearch();
  const [phase, setPhase] = useState<Phase>("verifying");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [show, setShow] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (token_hash) {
        const { data, error } = await supabase.auth.verifyOtp({
          token_hash,
          type: type === "recovery" || !type ? "recovery" : (type as "recovery"),
        });
        if (cancelled) return;
        if (error || !data.session) {
          setPhase("invalid");
          return;
        }
        setEmail(data.user?.email ?? "");
        window.history.replaceState(null, "", "/reset-password"); // the token is single-use; keep it out of history
        setPhase("ready");
        return;
      }
      // Legacy links (#access_token=…) or an existing recovery session.
      const { data } = await supabase.auth.getSession();
      if (cancelled) return;
      if (data.session) {
        setEmail(data.session.user.email ?? "");
        setPhase("ready");
      } else setPhase("invalid");
    })();
    return () => {
      cancelled = true;
    };
  }, [token_hash, type]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const invalid = validateNewPassword(pw, pw2);
    if (invalid) {
      toast.error(invalid);
      return;
    }
    setPhase("saving");
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) {
      setPhase("ready");
      toast.error(
        /weak|easy to guess|pwned/i.test(error.message)
          ? "Contraseña muy común o filtrada; usa una más segura"
          : /same|different/i.test(error.message)
            ? "Usa una contraseña distinta a la anterior"
            : error.message,
      );
      return;
    }
    await supabase.rpc("complete_password_change");
    setPasswordNotice("recovered");
    toast.success("Acceso restablecido");
    navigate({ to: "/inicio" });
  }

  const strength = Math.min(
    4,
    [
      pw.length >= 8,
      pw.length >= 12,
      /[A-Z]/.test(pw) && /[a-z]/.test(pw),
      /\d/.test(pw) && /[^A-Za-z0-9]/.test(pw),
    ].filter(Boolean).length,
  );

  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden bg-[#05080d] px-4 py-10 font-sans text-slate-200">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.18]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(57,255,170,.25) 1px, transparent 1px), linear-gradient(90deg, rgba(57,255,170,.25) 1px, transparent 1px)",
          backgroundSize: "44px 44px",
          maskImage: "radial-gradient(ellipse at center, #000 30%, transparent 75%)",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/2 h-96 w-[48rem] -translate-x-1/2 rounded-full bg-emerald-500/20 blur-3xl"
      />

      <div className="relative w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-3">
          <span className="rounded-xl bg-white px-4 py-2.5 shadow-[0_0_30px_-8px_rgba(52,211,153,.6)]">
            <img src="/convertia-logo.png" alt="Convertia" className="h-6 w-auto" />
          </span>
        </div>
        <div className="rounded-2xl border border-emerald-400/25 bg-[#0a1018]/90 shadow-[0_0_60px_-15px_rgba(52,211,153,.45)] backdrop-blur">
          <div className="flex items-center gap-2 border-b border-emerald-400/15 px-5 py-3 font-mono text-[11px] text-emerald-300/80">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-400/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-300/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
            <span className="ml-2">campus://seguridad/restablecer-acceso</span>
          </div>

          <div className="p-6 sm:p-8">
            {phase === "verifying" && (
              <div className="py-8 text-center font-mono text-sm text-emerald-300">
                <Loader2 className="mx-auto mb-4 h-8 w-8 animate-spin" />
                &gt; verificando enlace seguro…
              </div>
            )}

            {phase === "invalid" && (
              <div className="py-4 text-center">
                <ShieldAlert className="mx-auto h-10 w-10 text-rose-400" />
                <h1 className="mt-4 text-xl font-semibold text-white">Enlace vencido o ya usado</h1>
                <p className="mt-2 text-sm text-slate-400">
                  Por seguridad cada enlace funciona una sola vez y por tiempo limitado. Solicita
                  uno nuevo desde «¿Olvidaste tu contraseña?» o pide a tu administrador que
                  restablezca tu acceso.
                </p>
                <Link
                  to="/auth"
                  className="mt-6 inline-flex rounded-full bg-emerald-400 px-5 py-2.5 text-sm font-semibold text-[#05080d] hover:bg-emerald-300"
                >
                  Volver al inicio de sesión
                </Link>
              </div>
            )}

            {(phase === "ready" || phase === "saving") && (
              <form onSubmit={submit}>
                <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-emerald-300/80">
                  &gt; identidad verificada
                </p>
                <h1 className="mt-2 text-2xl font-semibold text-white">Crea tu nueva contraseña</h1>
                {email && <p className="mt-1 font-mono text-xs text-slate-400">{email}</p>}

                <label className="mt-6 block text-xs font-semibold text-slate-300">
                  Nueva contraseña
                  <div className="relative mt-1.5">
                    <input
                      type={show ? "text" : "password"}
                      value={pw}
                      onChange={(e) => setPw(e.target.value)}
                      autoComplete="new-password"
                      autoFocus
                      required
                      minLength={8}
                      className="h-11 w-full rounded-lg border border-slate-700 bg-[#05080d] px-3 pr-10 font-mono text-sm text-white outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/30"
                    />
                    <button
                      type="button"
                      onClick={() => setShow(!show)}
                      aria-label={show ? "Ocultar" : "Mostrar"}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-emerald-300"
                    >
                      {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </label>
                <div className="mt-2 flex gap-1" aria-hidden>
                  {[0, 1, 2, 3].map((i) => (
                    <span
                      key={i}
                      className={`h-1 flex-1 rounded-full ${i < strength ? (strength >= 3 ? "bg-emerald-400" : "bg-amber-300") : "bg-slate-700"}`}
                    />
                  ))}
                </div>

                <label className="mt-4 block text-xs font-semibold text-slate-300">
                  Confirmar contraseña
                  <input
                    type={show ? "text" : "password"}
                    value={pw2}
                    onChange={(e) => setPw2(e.target.value)}
                    autoComplete="new-password"
                    required
                    className="mt-1.5 h-11 w-full rounded-lg border border-slate-700 bg-[#05080d] px-3 font-mono text-sm text-white outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/30"
                  />
                </label>
                <ul className="mt-3 space-y-0.5 font-mono text-[11px] text-slate-500">
                  <li className={pw.length >= 8 ? "text-emerald-300" : ""}>
                    {pw.length >= 8 ? "✓" : "·"} mínimo 8 caracteres
                  </li>
                  <li className={pw && pw === pw2 ? "text-emerald-300" : ""}>
                    {pw && pw === pw2 ? "✓" : "·"} ambas coinciden
                  </li>
                </ul>

                <button
                  disabled={phase === "saving"}
                  className="mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-emerald-400 text-sm font-semibold text-[#05080d] transition hover:bg-emerald-300 disabled:opacity-60"
                >
                  {phase === "saving" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" />
                  )}
                  {phase === "saving" ? "Guardando…" : "Restablecer y entrar"}
                </button>
              </form>
            )}
          </div>
        </div>
        <p className="mt-6 text-center text-[11px] text-slate-500">
          Convertia nunca te pedirá tu contraseña por correo, chat o teléfono.
        </p>
      </div>
    </div>
  );
}
