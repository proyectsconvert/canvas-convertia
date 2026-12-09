import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ROLE_LABEL, campaignsQuery, initials, meQuery } from "@/lib/campus";
import { PageHead } from "@/components/campus/AppShell";
import { setPasswordNotice, validateNewPassword } from "@/components/campus/PasswordGuard";

export const Route = createFileRoute("/_authenticated/perfil")({
  head: () => ({
    meta: [
      { title: "Mi perfil · Campus Vivo" },
      { name: "description", content: "Actualiza tu nombre, país y contraseña del campus." },
      { property: "og:title", content: "Mi perfil · Campus Vivo" },
      { property: "og:description", content: "Configuración personal de tu cuenta." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Profile,
});

const input = "h-11 w-full rounded-lg border border-border bg-card px-3";

function Profile() {
  const { data: me } = useQuery(meQuery);
  const { data: camp } = useQuery(campaignsQuery);
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [country, setCountry] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState<"" | "profile" | "pw">("");

  useEffect(() => {
    if (me) {
      setName(me.profile?.full_name ?? "");
      setCountry(me.profile?.country_code ?? "");
    }
  }, [me]);

  if (!me) return null;

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) {
      toast.error("Escribe tu nombre completo");
      return;
    }
    setBusy("profile");
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: name.trim().slice(0, 120), country_code: country || null })
      .eq("id", me!.id);
    setBusy("");
    if (error) {
      toast.error(error.message);
      return;
    }
    await qc.invalidateQueries({ queryKey: ["me"] });
    qc.invalidateQueries({ queryKey: ["people"] });
    toast.success("Perfil actualizado");
  }

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    const invalid = validateNewPassword(pw, pw2);
    if (invalid) {
      toast.error(invalid);
      return;
    }
    setBusy("pw");
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy("");
    if (error) {
      toast.error(
        /weak|easy to guess|pwned/i.test(error.message)
          ? "Contraseña muy común o filtrada; usa una más segura"
          : error.message,
      );
      return;
    }
    await supabase.rpc("complete_password_change");
    setPw("");
    setPw2("");
    toast.success("Contraseña actualizada");
    setPasswordNotice("saved");
  }

  const myCampaigns = camp?.campaigns ?? [];

  return (
    <div className="mx-auto max-w-3xl">
      <PageHead
        eyebrow="Configuración"
        title="Mi perfil"
        sub="Tus datos personales y seguridad de la cuenta."
      />
      <div className="mb-6 flex items-center gap-4 rounded-2xl border border-border bg-card p-6">
        <div className="grid h-16 w-16 place-items-center rounded-full bg-sage text-xl font-bold text-primary">
          {initials(name || me.email)}
        </div>
        <div>
          <div className="text-lg font-semibold">{me.profile?.full_name}</div>
          <div className="text-sm text-muted-foreground">{me.email}</div>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {me.roles.map((r) => (
              <span
                key={r}
                className="rounded-md bg-mint px-2 py-0.5 text-[11px] font-semibold text-primary"
              >
                {ROLE_LABEL[r]}
              </span>
            ))}
          </div>
        </div>
      </div>

      <form
        onSubmit={saveProfile}
        className="mb-6 space-y-4 rounded-2xl border border-border bg-card p-6"
      >
        <h2 className="text-lg font-semibold">Datos personales</h2>
        <label className="block text-sm font-semibold">
          Nombre completo
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            className={`${input} mt-1.5 font-normal`}
          />
        </label>
        <label className="block text-sm font-semibold">
          Correo
          <input value={me.email} disabled className={`${input} mt-1.5 font-normal opacity-70`} />
          <small className="font-normal text-muted-foreground">
            Para cambiar tu correo, pide ayuda a un administrador.
          </small>
        </label>
        <label className="block text-sm font-semibold">
          País
          <select
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className={`${input} mt-1.5 font-normal`}
          >
            <option value="">Sin definir</option>
            {camp?.countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={busy === "profile"}
          className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60"
        >
          {busy === "profile" ? "Guardando…" : "Guardar cambios"}
        </button>
      </form>

      <form
        id="contrasena"
        onSubmit={savePassword}
        className="mb-6 scroll-mt-40 space-y-4 rounded-2xl border border-border bg-card p-6"
      >
        <h2 className="text-lg font-semibold">Cambiar contraseña</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <input
            type="password"
            autoComplete="new-password"
            placeholder="Nueva contraseña (mín. 8)"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            className={input}
          />
          <input
            type="password"
            autoComplete="new-password"
            placeholder="Repite la contraseña"
            value={pw2}
            onChange={(e) => setPw2(e.target.value)}
            className={input}
          />
        </div>
        <button
          disabled={busy === "pw"}
          className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-60"
        >
          {busy === "pw" ? "Actualizando…" : "Actualizar contraseña"}
        </button>
      </form>

      <div className="rounded-2xl border border-border bg-card p-6">
        <h2 className="text-lg font-semibold">Mis campañas</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {myCampaigns.length
            ? myCampaigns.map((c) => c.name).join(" · ")
            : "Aún no tienes campañas asignadas."}
        </p>
      </div>
    </div>
  );
}
