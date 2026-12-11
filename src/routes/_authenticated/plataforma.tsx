import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Activity,
  AlertOctagon,
  Award,
  BookOpen,
  CheckCircle2,
  Copy,
  Database,
  FileText,
  Globe2,
  HardDrive,
  KeyRound,
  Mail,
  RefreshCw,
  Settings2,
  Users,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHead } from "@/components/campus/AppShell";
import { ConfirmDialog, EmptyState, StatCard } from "@/components/campus/UiPrimitives";
import { Button } from "@/components/ui/button";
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

const input =
  "h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

function Platform() {
  const [tab, setTab] = useState("resumen");
  return (
    <div>
      <PageHead
        eyebrow="Administración global"
        title="Plataforma"
        sub="Salud del sistema, registros de acceso, errores, correo SMTP y configuración global."
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-6 h-auto flex-wrap gap-1 p-1">
          <TabsTrigger value="resumen" className="gap-1.5">
            <Database className="h-4 w-4" /> Resumen
          </TabsTrigger>
          <TabsTrigger value="accesos" className="gap-1.5">
            <Activity className="h-4 w-4" /> Accesos
          </TabsTrigger>
          <TabsTrigger value="usuarios" className="gap-1.5">
            <Users className="h-4 w-4" /> Usuarios
          </TabsTrigger>
          <TabsTrigger value="errores" className="gap-1.5">
            <AlertOctagon className="h-4 w-4" /> Errores
          </TabsTrigger>
          <TabsTrigger value="correo" className="gap-1.5">
            <Mail className="h-4 w-4" /> Correo
          </TabsTrigger>
          <TabsTrigger value="config" className="gap-1.5">
            <Settings2 className="h-4 w-4" /> Configuración
          </TabsTrigger>
        </TabsList>
        <TabsContent value="resumen">
          <Summary onGoTab={setTab} />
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

function Summary({ onGoTab }: { onGoTab: (t: string) => void }) {
  const navigate = useNavigate();
  const { data: s, refetch, isFetching } = useQuery({
    queryKey: ["owner-stats"],
    refetchInterval: 60_000,
    queryFn: async () => must(await supabase.rpc("owner_stats")) as Stats,
  });

  return (
    <div className="space-y-6">
      <div className="flex justify-end">
        <Button size="sm" variant="outline" onClick={() => refetch()}>
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} /> Actualizar indicadores
        </Button>
      </div>

      {/* Health & Alerts */}
      <div>
        <p className="eyebrow mb-3">Salud del sistema</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard
            label="Errores sin resolver (7d)"
            value={s?.errors_7d ?? 0}
            hint="Clic para inspeccionar registros"
            icon={AlertOctagon}
            tone={(s?.errors_7d ?? 0) > 0 ? "destructive" : "success"}
            onClick={() => onGoTab("errores")}
          />
          <StatCard
            label="Solicitudes de contraseña"
            value={s?.password_pending ?? 0}
            hint={
              s?.password_email_failed
                ? `${s.password_email_failed} sin correo entregado`
                : "Sin fallos de correo"
            }
            icon={KeyRound}
            tone={(s?.password_pending ?? 0) > 0 ? "warning" : "default"}
            onClick={() => navigate({ to: "/contrasenas" })}
          />
          <StatCard
            label="Almacenamiento"
            value={`${s?.storage_files ?? 0} archivos`}
            hint={bytes(s?.storage_bytes ?? 0)}
            icon={HardDrive}
            tone="info"
          />
        </div>
      </div>

      {/* Activity */}
      <div>
        <p className="eyebrow mb-3">Actividad y cuentas</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="Usuarios totales" value={s?.users ?? 0} icon={Users} tone="primary" onClick={() => onGoTab("usuarios")} />
          <StatCard label="Activos 7 días" value={s?.active_7d ?? 0} icon={Activity} tone="success" />
          <StatCard label="Inicios de sesión 24h" value={s?.logins_24h ?? 0} icon={Activity} onClick={() => onGoTab("accesos")} />
          <StatCard label="Cuentas / Campañas" value={`${s?.tenants ?? 0} / ${s?.campaigns ?? 0}`} icon={Globe2} />
        </div>
      </div>

      {/* Content */}
      <div>
        <p className="eyebrow mb-3">Contenido y evaluaciones</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            label="Cursos publicados"
            value={`${s?.courses_published ?? 0} / ${s?.courses ?? 0}`}
            icon={BookOpen}
          />
          <StatCard label="Documentos" value={s?.documents ?? 0} icon={FileText} />
          <StatCard label="Certificados emitidos" value={s?.certificates ?? 0} icon={Award} tone="warning" />
          <StatCard label="Intentos de examen" value={s?.attempts ?? 0} icon={CheckCircle2} />
        </div>
      </div>
    </div>
  );
}

function Logins() {
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [noise, setNoise] = useState(false);
  const [actionFilter, setActionFilter] = useState("");
  const { data = [], isLoading, refetch } = useQuery({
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
  const rows = data.filter(
    (e) => (noise || e.action !== "token_refreshed") && (!actionFilter || e.action === actionFilter),
  );
  return (
    <div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setQ(search.trim());
        }}
        className="mb-4 flex flex-wrap items-center gap-3"
      >
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por correo, IP o acción"
          aria-label="Buscar accesos"
          className={`${input} max-w-xs`}
        />
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="h-10 rounded-xl border border-border bg-card px-3 text-xs font-medium"
        >
          <option value="">Todos los eventos</option>
          {Object.entries(ACTION).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <Button size="sm">Buscar</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => refetch()}>
          Actualizar
        </Button>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" checked={noise} onChange={(e) => setNoise(e.target.checked)} />
          Incluir renovaciones de sesión
        </label>
      </form>
      <div className="overflow-auto rounded-2xl border border-border bg-card shadow-soft">
        <table className="w-full text-sm">
          <thead className="bg-band text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Fecha</th>
              <th className="px-4 py-3">Evento</th>
              <th className="px-4 py-3">Usuario</th>
              <th className="px-4 py-3">IP</th>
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
              <tr key={i} className="border-t border-border hover:bg-band/40">
                <td className="whitespace-nowrap px-4 py-2.5 text-xs">{fmt(e.created_at)}</td>
                <td className="px-4 py-2.5">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      e.action === "login"
                        ? "bg-success-soft text-success"
                        : /recovery|password/.test(e.action)
                          ? "bg-warning-soft text-warning-foreground"
                          : /deleted|revoked/.test(e.action)
                            ? "bg-destructive/10 text-destructive"
                            : "bg-muted"
                    }`}
                  >
                    {ACTION[e.action] ?? e.action}
                  </span>
                </td>
                <td className="px-4 py-2.5">{e.email}</td>
                <td className="px-4 py-2.5 font-mono-ui text-xs text-muted-foreground">{e.ip}</td>
              </tr>
            ))}
            {!isLoading && rows.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">
                  Sin eventos registrados.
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
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <input
          value={f}
          onChange={(e) => setF(e.target.value)}
          placeholder="Filtrar por nombre, correo, rol o cuenta…"
          aria-label="Filtrar usuarios"
          className={`${input} max-w-sm`}
        />
        <span className="text-xs text-muted-foreground">{rows.length} usuarios</span>
      </div>
      <div className="overflow-auto rounded-2xl border border-border bg-card shadow-soft">
        <table className="w-full text-sm">
          <thead className="bg-band text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Persona</th>
              <th className="px-4 py-3">Rol</th>
              <th className="px-4 py-3">Cuenta</th>
              <th className="px-4 py-3">Último ingreso</th>
              <th className="px-4 py-3">Estado</th>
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
              <tr key={u.id} className="border-t border-border hover:bg-band/40">
                <td className="px-4 py-2.5">
                  <b>{u.full_name || "—"}</b>
                  <small className="block text-muted-foreground">{u.email}</small>
                </td>
                <td className="px-4 py-2.5">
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
                <td className="px-4 py-2.5">{u.tenant || "—"}</td>
                <td className="whitespace-nowrap px-4 py-2.5 text-xs">{fmt(u.last_sign_in_at)}</td>
                <td className="px-4 py-2.5 text-xs">
                  {u.banned_until && new Date(u.banned_until) > new Date() ? (
                    <span className="rounded-full bg-destructive/10 px-2 py-0.5 font-semibold text-destructive">Desactivado</span>
                  ) : u.must_change_password ? (
                    <span className="rounded-full bg-warning-soft px-2 py-0.5 font-semibold text-warning-foreground">Debe cambiar clave</span>
                  ) : (
                    <span className="rounded-full bg-success-soft px-2 py-0.5 font-semibold text-success">Activo</span>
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
  const [sourceFilter, setSourceFilter] = useState("");
  const [confirmPurge, setConfirmPurge] = useState(false);
  const { data = [], isLoading } = useQuery({
    queryKey: ["owner-errors", all],
    queryFn: async () => {
      let q = supabase.from("app_errors").select("*").order("created_at", { ascending: false }).limit(300);
      if (!all) q = q.eq("resolved", false);
      return must(await q);
    },
  });
  const [open, setOpen] = useState<number | null>(null);
  const rows = data.filter((e) => !sourceFilter || e.source === sourceFilter);

  async function resolve(ids: number[]) {
    const r = await supabase.from("app_errors").update({ resolved: true }).in("id", ids);
    if (r.error) {
      toast.error(r.error.message);
      return;
    }
    qc.invalidateQueries({ queryKey: ["owner-errors"] });
    qc.invalidateQueries({ queryKey: ["owner-stats"] });
  }

  async function doPurge() {
    const r = await supabase.from("app_errors").delete().eq("resolved", true);
    if (r.error) {
      toast.error(r.error.message);
      setConfirmPurge(false);
      return;
    }
    toast.success("Errores resueltos eliminados");
    setConfirmPurge(false);
    qc.invalidateQueries({ queryKey: ["owner-errors"] });
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value)}
          className="h-9 rounded-xl border border-border bg-card px-3 text-xs font-medium"
        >
          <option value="">Todos los orígenes</option>
          <option value="server">Servidor</option>
          <option value="client">Navegador</option>
        </select>
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
          Incluir resueltos
        </label>
        {rows.some((e) => !e.resolved) && (
          <Button size="sm" variant="outline" onClick={() => resolve(rows.filter((e) => !e.resolved).map((e) => e.id))}>
            Marcar todos como resueltos
          </Button>
        )}
        <Button size="sm" variant="outline" onClick={() => setConfirmPurge(true)}>
          Limpiar resueltos
        </Button>
      </div>
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Cargando…</p>
      ) : rows.length === 0 ? (
        <EmptyState compact icon={CheckCircle2} title="Sin errores pendientes" description="La plataforma opera sin incidencias abiertas." />
      ) : (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card shadow-soft">
          {rows.map((e) => (
            <li key={e.id} className={`px-4 py-3 text-sm ${e.resolved ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-center gap-3">
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    e.source === "server" ? "bg-warning-soft text-warning-foreground" : "bg-destructive/10 text-destructive"
                  }`}
                >
                  {e.source === "server" ? "Servidor" : "Navegador"}
                </span>
                <button
                  onClick={() => setOpen(open === e.id ? null : e.id)}
                  className="min-w-0 flex-1 truncate text-left font-medium hover:text-primary"
                >
                  {e.message}
                </button>
                <small className="text-muted-foreground">
                  {fmt(e.created_at)} · {e.route || "—"}
                </small>
                {!e.resolved && (
                  <Button size="sm" variant="outline" onClick={() => resolve([e.id])}>
                    Resuelto
                  </Button>
                )}
              </div>
              {open === e.id && (
                <div className="relative mt-2">
                  <button
                    onClick={() => {
                      navigator.clipboard?.writeText(e.stack || e.message);
                      toast.success("Traza copiada");
                    }}
                    className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-[10px] font-semibold"
                  >
                    <Copy className="h-3 w-3" /> Copiar
                  </button>
                  <pre className="max-h-64 overflow-auto rounded-xl bg-band p-3 pr-20 font-mono-ui text-[11px] whitespace-pre-wrap">
                    {[
                      e.stack,
                      JSON.stringify(e.context, null, 2),
                      e.user_agent,
                      e.user_id ? `usuario: ${e.user_id}` : "",
                    ]
                      .filter(Boolean)
                      .join("\n\n")}
                  </pre>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={confirmPurge}
        onOpenChange={setConfirmPurge}
        title="¿Eliminar errores ya resueltos?"
        description="Se limpiará el historial de incidencias marcadas como resueltas."
        confirmLabel="Limpiar resueltos"
        destructive
        onConfirm={doPurge}
      />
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
      <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
        <h2 className="text-base font-semibold">Servidor SMTP</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Campos vacíos usan la configuración del servidor (.env). La contraseña nunca se muestra; déjala vacía para conservar la guardada.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-xs font-semibold">
            Servidor
            <input className={`${input} mt-1`} value={cfg.host ?? ""} onChange={(e) => set("host", e.target.value)} placeholder="email-smtp.us-east-1.amazonaws.com" />
          </label>
          <label className="text-xs font-semibold">
            Puerto
            <input className={`${input} mt-1`} value={cfg.port ?? ""} onChange={(e) => set("port", e.target.value)} placeholder="465 (TLS) o 587 (STARTTLS)" />
          </label>
          <label className="text-xs font-semibold">
            Usuario SMTP
            <input className={`${input} mt-1`} value={cfg.user ?? ""} onChange={(e) => set("user", e.target.value)} placeholder="(del servidor)" />
          </label>
          <label className="text-xs font-semibold">
            Contraseña SMTP
            <input
              type="password"
              className={`${input} mt-1`}
              value={cfg.pass ?? ""}
              onChange={(e) => set("pass", e.target.value)}
              placeholder={cfg.pass_set ? "•••••••• (guardada)" : "(del servidor)"}
            />
          </label>
          <label className="text-xs font-semibold">
            Remitente
            <input className={`${input} mt-1`} value={cfg.from ?? ""} onChange={(e) => set("from", e.target.value)} placeholder="no-reply@convertia.dev" />
          </label>
          <label className="text-xs font-semibold">
            Nombre del remitente
            <input className={`${input} mt-1`} value={cfg.fromName ?? ""} onChange={(e) => set("fromName", e.target.value)} placeholder="Campus Vivo · Convertia" />
          </label>
        </div>
        <label className="mt-4 flex items-center gap-2 text-xs font-medium">
          <input type="checkbox" checked={cfg.enabled !== false} onChange={(e) => set("enabled", e.target.checked)} />
          Envío de correos activo
        </label>
        <Button className="mt-4" disabled={busy} onClick={save}>
          Guardar SMTP
        </Button>
      </div>
      <div className="rounded-2xl border border-border bg-card p-5 shadow-soft">
        <h2 className="text-base font-semibold">Probar envío</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Envía un correo de verificación con la configuración guardada.
        </p>
        <input className={`${input} mt-4`} value={to} onChange={(e) => setTo(e.target.value)} aria-label="Destinatario de prueba" />
        <Button variant="outline" className="mt-3 w-full" disabled={busy || !to} onClick={sendTest}>
          {busy ? "Enviando…" : "Enviar correo de prueba"}
        </Button>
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
    if (temp.trim().length < 8) {
      toast.error("La contraseña temporal debe tener al menos 8 caracteres");
      return;
    }
    const r = await supabase.rpc("owner_set_setting", {
      _key: "passwords",
      _value: { temp_password: temp.trim() },
    });
    if (r.error) {
      toast.error(r.error.message);
      return;
    }
    toast.success("Contraseña temporal actualizada");
    qc.invalidateQueries({ queryKey: ["owner-settings"] });
  }
  return (
    <div className="max-w-xl rounded-2xl border border-border bg-card p-5 shadow-soft">
      <h2 className="flex items-center gap-2 text-base font-semibold">
        <KeyRound className="h-4 w-4 text-primary" /> Contraseña temporal por defecto
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Se propone al restablecer contraseñas desde «Contraseñas». Debe tener al menos 8 caracteres.
      </p>
      <div className="mt-4 flex gap-3">
        <input
          className={`${input} font-mono-ui`}
          value={temp}
          onChange={(e) => setTemp(e.target.value)}
          aria-label="Contraseña temporal"
        />
        <Button disabled={temp.trim().length < 8} onClick={save}>
          Guardar
        </Button>
      </div>
    </div>
  );
}
