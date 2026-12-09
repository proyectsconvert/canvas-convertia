import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Activity,
  AlertOctagon,
  Database,
  KeyRound,
  Mail,
  RefreshCw,
  Server,
  Settings2,
  Users,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHead } from "@/components/campus/AppShell";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { requirePerm } from "@/lib/guard";
import { ROLE_LABEL, meQuery } from "@/lib/campus";
import { sendTestEmail } from "@/lib/platform.functions";

export const Route = createFileRoute("/_authenticated/plataforma")({
  beforeLoad: requirePerm("owner_platform"),
  head: () => ({
    meta: [
      { title: "Plataforma · Campus Vivo" },
      { name: "description", content: "Administración global de la plataforma." },
    ],
  }),
  component: Platform,
});

const must = <T,>(r: { data: T | null; error: { message: string } | null }) => {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
};
const fmt = (d: string | null) =>
  d ? new Date(d).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" }) : "—";
const bytes = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e3)} KB`);
const ACTION: Record<string, string> = {
  login: "Inicio de sesión",
  logout: "Cierre de sesión",
  token_refreshed: "Sesión renovada",
  token_revoked: "Sesión revocada",
  user_recovery_requested: "Recuperación solicitada",
  user_updated_password: "Contraseña cambiada",
  user_modified: "Usuario modificado",
  user_signedup: "Usuario creado",
  user_deleted: "Usuario eliminado",
  user_invited: "Usuario invitado",
  user_confirmation_requested: "Confirmación solicitada",
  user_repeated_signup: "Registro repetido",
  verify: "Verificación de enlace",
};
type Stats = Partial<
  Record<
    | "users"
    | "active_7d"
    | "logins_24h"
    | "tenants"
    | "campaigns"
    | "courses"
    | "courses_published"
    | "documents"
    | "certificates"
    | "attempts"
    | "storage_files"
    | "storage_bytes"
    | "errors_7d"
    | "password_pending"
    | "password_email_failed",
    number
  >
>;
const input = "h-10 w-full rounded-lg border border-border bg-card px-3 text-sm";

function Platform() {
  return (
    <div>
      <PageHead
        eyebrow="Owner · acceso total"
        title="Plataforma"
        sub="Visibilidad completa: accesos, errores, usuarios, correo y configuración global. Este módulo solo lo ves tú."
      >
        <Server className="h-7 w-7 text-primary" />
      </PageHead>
      <Tabs defaultValue="resumen">
        <TabsList className="mb-6 flex-wrap">
          <TabsTrigger value="resumen">
            <Database className="mr-1.5 h-4 w-4" />
            Resumen
          </TabsTrigger>
          <TabsTrigger value="accesos">
            <Activity className="mr-1.5 h-4 w-4" />
            Accesos
          </TabsTrigger>
          <TabsTrigger value="usuarios">
            <Users className="mr-1.5 h-4 w-4" />
            Usuarios
          </TabsTrigger>
          <TabsTrigger value="errores">
            <AlertOctagon className="mr-1.5 h-4 w-4" />
            Errores
          </TabsTrigger>
          <TabsTrigger value="correo">
            <Mail className="mr-1.5 h-4 w-4" />
            Correo
          </TabsTrigger>
          <TabsTrigger value="config">
            <Settings2 className="mr-1.5 h-4 w-4" />
            Configuración
          </TabsTrigger>
        </TabsList>
        <TabsContent value="resumen">
          <Summary />
        </TabsContent>
        <TabsContent value="accesos">
          <Logins />
        </TabsContent>
        <TabsContent value="usuarios">
          <AllUsers />
        </TabsContent>
        <TabsContent value="errores">
          <Errors />
        </TabsContent>
        <TabsContent value="correo">
          <EmailSettings />
        </TabsContent>
        <TabsContent value="config">
          <GeneralSettings />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Summary() {
  const {
    data: s,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ["owner-stats"],
    refetchInterval: 60_000,
    queryFn: async () => must(await supabase.rpc("owner_stats")) as Stats,
  });
  const cards: [string, string | number][] = s
    ? [
        ["Usuarios", s.users ?? 0],
        ["Activos 7 días", s.active_7d ?? 0],
        ["Inicios de sesión 24 h", s.logins_24h ?? 0],
        ["Cuentas (países)", s.tenants ?? 0],
        ["Campañas", s.campaigns ?? 0],
        ["Cursos publicados", `${s.courses_published ?? 0} / ${s.courses ?? 0}`],
        ["Documentos", s.documents ?? 0],
        ["Certificados", s.certificates ?? 0],
        ["Intentos de examen", s.attempts ?? 0],
        ["Archivos", `${s.storage_files ?? 0} · ${bytes(s.storage_bytes ?? 0)}`],
        ["Errores sin resolver (7 d)", s.errors_7d ?? 0],
        [
          "Solicitudes de contraseña",
          `${s.password_pending ?? 0}${s.password_email_failed ? ` (${s.password_email_failed} sin correo)` : ""}`,
        ],
      ]
    : [];
  return (
    <div>
      <button
        onClick={() => refetch()}
        className="mb-4 inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-xs font-semibold"
      >
        <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
        Actualizar
      </button>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(([k, v]) => (
          <div key={k} className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">{k}</p>
            <p className="mt-1 text-2xl font-bold">{v}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function Logins() {
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [noise, setNoise] = useState(false);
  const {
    data = [],
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["owner-auth-events", q],
    queryFn: async () =>
      must(await supabase.rpc("owner_auth_events", { _limit: 500, _search: q })) as {
        created_at: string;
        action: string;
        email: string;
        ip: string;
        log_type: string;
      }[],
  });
  const rows = data.filter((e) => noise || e.action !== "token_refreshed");
  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setQ(search.trim());
        }}
        className="mb-4 flex flex-wrap gap-3"
      >
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por correo, IP o acción"
          aria-label="Buscar accesos"
          className={`${input} max-w-sm`}
        />
        <button className="rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground">
          Buscar
        </button>
        <button
          type="button"
          onClick={() => refetch()}
          className="rounded-full border border-border px-4 text-sm"
        >
          Actualizar
        </button>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={noise} onChange={(e) => setNoise(e.target.checked)} />
          Incluir renovaciones de sesión
        </label>
      </form>
      <div className="overflow-auto rounded-xl border border-border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2">Fecha</th>
              <th className="px-4 py-2">Evento</th>
              <th className="px-4 py-2">Usuario</th>
              <th className="px-4 py-2">IP</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-muted-foreground">
                  Cargando…
                </td>
              </tr>
            )}
            {rows.map((e, i) => (
              <tr key={i} className="border-t border-border">
                <td className="whitespace-nowrap px-4 py-2">{fmt(e.created_at)}</td>
                <td className="px-4 py-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-semibold ${e.action === "login" ? "bg-accent text-primary" : /recovery|password/.test(e.action) ? "bg-amber-100 text-amber-800" : /deleted|revoked/.test(e.action) ? "bg-destructive/10 text-destructive" : "bg-muted"}`}
                  >
                    {ACTION[e.action] ?? e.action}
                  </span>
                </td>
                <td className="px-4 py-2">{e.email}</td>
                <td className="px-4 py-2 font-mono text-xs">{e.ip}</td>
              </tr>
            ))}
            {!isLoading && rows.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-muted-foreground">
                  Sin eventos.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AllUsers() {
  const [f, setF] = useState("");
  const { data = [], isLoading } = useQuery({
    queryKey: ["owner-users"],
    queryFn: async () =>
      must(await supabase.rpc("owner_users")) as {
        id: string;
        email: string;
        full_name: string;
        roles: string;
        tenant: string;
        created_at: string;
        last_sign_in_at: string | null;
        banned_until: string | null;
        must_change_password: boolean;
      }[],
  });
  const rows = data.filter((u) =>
    `${u.email} ${u.full_name} ${u.roles} ${u.tenant}`.toLowerCase().includes(f.toLowerCase()),
  );
  return (
    <div>
      <input
        value={f}
        onChange={(e) => setF(e.target.value)}
        placeholder="Filtrar usuarios"
        aria-label="Filtrar usuarios"
        className={`${input} mb-4 max-w-sm`}
      />
      <div className="overflow-auto rounded-xl border border-border bg-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2">Persona</th>
              <th className="px-4 py-2">Rol</th>
              <th className="px-4 py-2">Cuenta</th>
              <th className="px-4 py-2">Último ingreso</th>
              <th className="px-4 py-2">Estado</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-muted-foreground">
                  Cargando…
                </td>
              </tr>
            )}
            {rows.map((u) => (
              <tr key={u.id} className="border-t border-border">
                <td className="px-4 py-2">
                  <b>{u.full_name || "—"}</b>
                  <small className="block text-muted-foreground">{u.email}</small>
                </td>
                <td className="px-4 py-2">
                  {u.roles
                    .split(", ")
                    .map((r) => ROLE_LABEL[r] ?? r)
                    .join(", ")}
                  {u.roles.includes("owner") && (
                    <span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-[10px] font-bold text-primary-foreground">
                      OCULTO
                    </span>
                  )}
                </td>
                <td className="px-4 py-2">{u.tenant || "—"}</td>
                <td className="whitespace-nowrap px-4 py-2">{fmt(u.last_sign_in_at)}</td>
                <td className="px-4 py-2 text-xs">
                  {u.banned_until && new Date(u.banned_until) > new Date() ? (
                    <span className="text-destructive">Desactivado</span>
                  ) : u.must_change_password ? (
                    <span className="text-amber-700">Debe cambiar contraseña</span>
                  ) : (
                    "Activo"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Errors() {
  const qc = useQueryClient();
  const [all, setAll] = useState(false);
  const { data = [], isLoading } = useQuery({
    queryKey: ["owner-errors", all],
    queryFn: async () => {
      let q = supabase
        .from("app_errors")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(300);
      if (!all) q = q.eq("resolved", false);
      return must(await q);
    },
  });
  const [open, setOpen] = useState<number | null>(null);
  async function resolve(ids: number[]) {
    const r = await supabase.from("app_errors").update({ resolved: true }).in("id", ids);
    if (r.error) {
      toast.error(r.error.message);
      return;
    }
    qc.invalidateQueries({ queryKey: ["owner-errors"] });
    qc.invalidateQueries({ queryKey: ["owner-stats"] });
  }
  async function purge() {
    if (!confirm("¿Eliminar todos los errores ya resueltos?")) return;
    const r = await supabase.from("app_errors").delete().eq("resolved", true);
    if (r.error) {
      toast.error(r.error.message);
      return;
    }
    toast.success("Errores resueltos eliminados");
    qc.invalidateQueries({ queryKey: ["owner-errors"] });
  }
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
          Incluir resueltos
        </label>
        {data.some((e) => !e.resolved) && (
          <button
            onClick={() => resolve(data.filter((e) => !e.resolved).map((e) => e.id))}
            className="rounded-full border border-border px-4 py-2 text-xs font-semibold"
          >
            Marcar todos como resueltos
          </button>
        )}
        <button
          onClick={purge}
          className="rounded-full border border-border px-4 py-2 text-xs font-semibold"
        >
          Limpiar resueltos
        </button>
      </div>
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      ) : data.length === 0 ? (
        <p className="rounded-xl bg-muted/50 p-5 text-sm text-muted-foreground">
          Sin errores registrados. 🎉
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {data.map((e) => (
            <li key={e.id} className={`px-4 py-3 text-sm ${e.resolved ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-center gap-3">
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${e.source === "server" ? "bg-amber-100 text-amber-800" : "bg-destructive/10 text-destructive"}`}
                >
                  {e.source === "server" ? "Servidor" : "Navegador"}
                </span>
                <button
                  onClick={() => setOpen(open === e.id ? null : e.id)}
                  className="min-w-0 flex-1 truncate text-left font-medium"
                >
                  {e.message}
                </button>
                <small className="text-muted-foreground">
                  {fmt(e.created_at)} · {e.route || "—"}
                </small>
                {!e.resolved && (
                  <button
                    onClick={() => resolve([e.id])}
                    className="rounded-full border border-border px-3 py-1 text-xs"
                  >
                    Resuelto
                  </button>
                )}
              </div>
              {open === e.id && (
                <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-muted p-3 text-[11px] whitespace-pre-wrap">
                  {[
                    e.stack,
                    JSON.stringify(e.context, null, 2),
                    e.user_agent,
                    e.user_id ? `usuario: ${e.user_id}` : "",
                  ]
                    .filter(Boolean)
                    .join("\n\n")}
                </pre>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type EmailCfg = {
  host?: string;
  port?: number | string;
  user?: string;
  pass?: string;
  pass_set?: boolean;
  from?: string;
  fromName?: string;
  enabled?: boolean;
};
const settingsQuery = {
  queryKey: ["owner-settings"],
  queryFn: async () =>
    must(await supabase.rpc("owner_get_settings")) as Record<string, Record<string, unknown>>,
};

function EmailSettings() {
  const qc = useQueryClient();
  const { data: me } = useQuery(meQuery);
  const { data } = useQuery(settingsQuery);
  const test = useServerFn(sendTestEmail);
  const [cfg, setCfg] = useState<EmailCfg>({});
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (data) setCfg({ enabled: true, ...(data["email"] as EmailCfg), pass: "" });
  }, [data]);
  useEffect(() => {
    if (me?.email && !to) setTo(me.email);
  }, [me, to]);
  const set = (k: keyof EmailCfg, v: unknown) => setCfg((c) => ({ ...c, [k]: v }));
  async function save() {
    setBusy(true);
    const r = await supabase.rpc("owner_set_setting", {
      _key: "email",
      _value: { ...cfg, port: cfg.port ? Number(cfg.port) : undefined },
    });
    setBusy(false);
    if (r.error) {
      toast.error(r.error.message);
      return;
    }
    toast.success("Configuración de correo guardada");
    qc.invalidateQueries({ queryKey: ["owner-settings"] });
  }
  async function sendTest() {
    setBusy(true);
    try {
      await test({ data: { to } });
      toast.success(`Correo de prueba enviado a ${to}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo enviar");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="rounded-2xl border border-border bg-card p-5">
        <h2 className="text-lg font-semibold">Servidor SMTP</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Campos vacíos usan la configuración del servidor (.env). Actualmente: AWS SES us-east-1.
          La contraseña nunca se muestra; déjala vacía para conservar la guardada.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold">
            Servidor
            <input
              className={input}
              value={cfg.host ?? ""}
              onChange={(e) => set("host", e.target.value)}
              placeholder="email-smtp.us-east-1.amazonaws.com"
            />
          </label>
          <label className="text-xs font-semibold">
            Puerto
            <input
              className={input}
              value={cfg.port ?? ""}
              onChange={(e) => set("port", e.target.value)}
              placeholder="465 (TLS) o 587 (STARTTLS)"
            />
          </label>
          <label className="text-xs font-semibold">
            Usuario SMTP
            <input
              className={input}
              value={cfg.user ?? ""}
              onChange={(e) => set("user", e.target.value)}
              placeholder="(del servidor)"
            />
          </label>
          <label className="text-xs font-semibold">
            Contraseña SMTP
            <input
              type="password"
              className={input}
              value={cfg.pass ?? ""}
              onChange={(e) => set("pass", e.target.value)}
              placeholder={cfg.pass_set ? "•••••••• (guardada)" : "(del servidor)"}
            />
          </label>
          <label className="text-xs font-semibold">
            Remitente
            <input
              className={input}
              value={cfg.from ?? ""}
              onChange={(e) => set("from", e.target.value)}
              placeholder="no-reply@convertia.dev"
            />
          </label>
          <label className="text-xs font-semibold">
            Nombre del remitente
            <input
              className={input}
              value={cfg.fromName ?? ""}
              onChange={(e) => set("fromName", e.target.value)}
              placeholder="Campus Vivo · Convertia"
            />
          </label>
        </div>
        <label className="mt-4 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={cfg.enabled !== false}
            onChange={(e) => set("enabled", e.target.checked)}
          />
          Envío de correos activo
        </label>
        <button
          disabled={busy}
          onClick={save}
          className="mt-4 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          Guardar
        </button>
      </div>
      <div className="rounded-2xl border border-border bg-card p-5">
        <h2 className="text-lg font-semibold">Probar envío</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Envía un correo de prueba con la configuración guardada.
        </p>
        <input
          className={`${input} mt-4`}
          value={to}
          onChange={(e) => setTo(e.target.value)}
          aria-label="Destinatario de prueba"
        />
        <button
          disabled={busy || !to}
          onClick={sendTest}
          className="mt-3 w-full rounded-full border border-primary px-5 py-2.5 text-sm font-semibold text-primary disabled:opacity-50"
        >
          {busy ? "Enviando…" : "Enviar correo de prueba"}
        </button>
      </div>
    </div>
  );
}

function GeneralSettings() {
  const qc = useQueryClient();
  const { data } = useQuery(settingsQuery);
  const [temp, setTemp] = useState("");
  useEffect(() => {
    const v = (data?.["passwords"] as { temp_password?: string } | undefined)?.temp_password;
    if (v) setTemp(v);
  }, [data]);
  async function save() {
    const r = await supabase.rpc("owner_set_setting", {
      _key: "passwords",
      _value: { temp_password: temp },
    });
    if (r.error) {
      toast.error(r.error.message);
      return;
    }
    toast.success("Contraseña temporal actualizada");
    qc.invalidateQueries({ queryKey: ["owner-settings"] });
  }
  return (
    <div className="max-w-xl rounded-2xl border border-border bg-card p-5">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <KeyRound className="h-5 w-5 text-primary" />
        Contraseña temporal por defecto
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Se propone al restablecer contraseñas desde «Contraseñas». Quien la reciba debe cambiarla en
        su primer ingreso.
      </p>
      <div className="mt-4 flex gap-3">
        <input
          className={`${input} font-mono`}
          value={temp}
          onChange={(e) => setTemp(e.target.value)}
          aria-label="Contraseña temporal"
        />
        <button
          onClick={save}
          className="rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground"
        >
          Guardar
        </button>
      </div>
    </div>
  );
}
