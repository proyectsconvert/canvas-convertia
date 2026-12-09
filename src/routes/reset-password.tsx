import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/reset-password")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Nueva contraseña · Campus Vivo" },
      { name: "description", content: "Define una nueva contraseña para tu cuenta de Campus Vivo." },
      { property: "og:title", content: "Nueva contraseña · Campus Vivo" },
      { property: "og:description", content: "Restablece tu acceso a Campus Vivo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Reset,
});

function Reset() {
  const [pw, setPw] = useState("");
  const navigate = useNavigate();
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 6) { toast.error("Mínimo 6 caracteres"); return; }
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) { toast.error(error.message); return; }
    toast.success("Contraseña actualizada");
    navigate({ to: "/inicio" });
  }
  return (
    <div className="flex min-h-screen items-center justify-center px-6">
      <form onSubmit={save} className="w-full max-w-sm rounded-2xl border border-border bg-card p-8">
        <img src="/convertia-logo.png" alt="Convertia" className="mb-6 h-9" />
        <h1 className="text-2xl font-bold">Nueva contraseña</h1>
        <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} className="mt-6 h-11 w-full rounded-lg border border-border bg-card px-3" placeholder="Nueva contraseña" />
        <button className="mt-4 h-11 w-full rounded-full bg-primary font-semibold text-primary-foreground">Guardar</button>
      </form>
    </div>
  );
}
