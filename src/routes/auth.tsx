import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Lock, Mail, Sparkles } from "lucide-react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { BookArt } from "@/components/campus/BookArt";
import { useServerFn } from "@tanstack/react-start";
import { requestPasswordReset } from "@/lib/platform.functions";

export const Route = createFileRoute("/auth")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Ingresar · Campus Vivo Convertia" },
      {
        name: "description",
        content: "Inicia sesión en Campus Vivo, el campus de aprendizaje de Convertia.",
      },
      { property: "og:title", content: "Ingresar · Campus Vivo Convertia" },
      { property: "og:description", content: "Accede a tu ruta de aprendizaje en Convertia." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

const schema = z.object({
  email: z.string().trim().email("Correo no válido").max(255),
  password: z.string().min(6, "Mínimo 6 caracteres").max(100),
});

function AuthPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsed = schema.safeParse({ email, password });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Datos no válidos");
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword(parsed.data);
    setLoading(false);
    if (error) {
      toast.error("Correo o contraseña incorrectos");
      return;
    }
    navigate({ to: "/inicio", replace: true });
  }

  const requestReset = useServerFn(requestPasswordReset);
  async function forgot() {
    if (!z.string().email().safeParse(email).success) {
      toast.error("Escribe tu correo primero");
      return;
    }
    try {
      await requestReset({ data: { email } });
    } catch {
      /* respuesta genérica: no revela si el correo existe */
    }
    toast.success(
      "Si el correo está registrado, te llegará un enlace para restablecer tu contraseña. Tu equipo administrador también fue notificado.",
      { duration: 8000 },
    );
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <motion.section
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="relative hidden overflow-hidden bg-deep p-12 text-deep-foreground lg:flex lg:flex-col"
      >
        <div className="absolute -right-24 -top-24 h-[420px] w-[420px] rounded-full border border-leaf/30" />
        <div className="absolute -right-6 top-10 h-[260px] w-[260px] rounded-full border border-leaf/20" />
        <div className="self-start rounded-xl bg-white/95 px-4 py-2 shadow-xs">
          <img src="/convertia-logo.png" alt="Convertia" className="h-8" />
        </div>
        <div className="mt-auto max-w-lg">
          <p className="eyebrow !text-leaf">Campus Virtual</p>
          <h1 className="mt-4 text-5xl font-bold leading-[1.05]">
            Aprende algo.
            <br />
            <span className="font-display text-6xl text-leaf">Cambia algo.</span>
          </h1>
          <p className="mt-5 text-base leading-relaxed text-deep-foreground/75">
            Descubre, practica y lleva lo que aprendes a tus conversaciones de cada día.
          </p>
        </div>
        <div className="mt-10 w-[340px] opacity-90">
          <BookArt />
        </div>
      </motion.section>

      <section className="flex items-center justify-center px-6 py-12">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-[400px]"
        >
          <div className="mb-10 inline-block rounded-xl px-2 py-1 dark:bg-white/95 lg:hidden">
            <img src="/convertia-logo.png" alt="Convertia" className="h-9" />
          </div>
          <p className="eyebrow">Un pequeño paso, una nueva habilidad</p>
          <h2 className="mt-3 text-3xl font-bold">Qué bueno verte.</h2>
          <p className="mt-2 text-muted-foreground">
            Ingresa con tu cuenta para continuar tu ruta.
          </p>

          <form onSubmit={onSubmit} className="mt-8 space-y-4">
            <label className="block">
              <span className="text-xs font-semibold">Correo</span>
              <div className="mt-2 flex items-center gap-2 rounded-lg border border-border bg-card px-3 focus-within:ring-2 focus-within:ring-ring">
                <Mail className="h-4 w-4 text-muted-foreground" />
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-11 flex-1 bg-transparent outline-none"
                  placeholder="tu@correo.com"
                />
              </div>
            </label>
            <label className="block">
              <span className="text-xs font-semibold">Contraseña</span>
              <div className="mt-2 flex items-center gap-2 rounded-lg border border-border bg-card px-3 focus-within:ring-2 focus-within:ring-ring">
                <Lock className="h-4 w-4 text-muted-foreground" />
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-11 flex-1 bg-transparent outline-none"
                  placeholder="••••••••"
                />
              </div>
            </label>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={forgot}
                className="text-xs font-semibold text-primary hover:underline"
              >
                ¿Olvidaste tu contraseña?
              </button>
            </div>
            <motion.button
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              disabled={loading}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-primary font-semibold text-primary-foreground shadow-soft disabled:opacity-60"
            >
              {loading ? "Ingresando…" : "Ingresar al campus"} <ArrowRight className="h-4 w-4" />
            </motion.button>
          </form>
          <div className="mt-8 flex items-center gap-3 rounded-xl border border-border bg-mint/60 p-4 text-xs text-muted-foreground">
            <Sparkles className="h-4 w-4 text-primary" />
            Las cuentas las crea tu equipo de formación. Si no tienes acceso, pídelo a tu
            supervisor.
          </div>
        </motion.div>
      </section>
    </div>
  );
}
