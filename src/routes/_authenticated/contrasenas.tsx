import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, KeyRound, MailCheck, MailX, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHead } from "@/components/campus/AppShell";
import { requirePerm } from "@/lib/guard";
import { ROLE_LABEL, meQuery } from "@/lib/campus";
import { adminResetPasswords } from "@/lib/platform.functions";

export const Route = createFileRoute("/_authenticated/contrasenas")({
  beforeLoad: requirePerm("manage_passwords"),
  head: () => ({
    meta: [
      { title: "Contraseñas · Campus Vivo" },
      { name: "description", content: "Solicitudes de cambio y restablecimiento de contraseñas." },
    ],
  }),
  component: Passwords,
});

type Req = {
  id: string;
  user_id: string;
  email: string;
  status: string;
  email_status: string;
  email_error: string | null;
  created_at: string;
  resolved_at: string | null;
  source: string;
};

const requestsQuery = {
  queryKey: ["password-requests"],
  queryFn: async () => {
    const r = await supabase
      .from("password_reset_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(300);
    if (r.error) throw r.error;
    return r.data as Req[];
  },
};
const peopleLite = {
  queryKey: ["people-lite"],
  queryFn: async () => {
    const [p, r] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, full_name, email, must_change_password")
        .order("full_name"),
      supabase.from("user_roles").select("user_id, role"),
    ]);
    if (p.error) throw p.error;
    if (r.error) throw r.error;
    const roles = new Map<string, string[]>();
    for (const x of r.data) roles.set(x.user_id, [...(roles.get(x.user_id) ?? []), x.role]);
    return p.data.map((x) => ({ ...x, roles: roles.get(x.id) ?? [] }));
  },
};

function Passwords() {
  const qc = useQueryClient();
  const { data: me } = useQuery(meQuery);
  const { data: reqs = [], isLoading } = useQuery({ ...requestsQuery, refetchInterval: 60_000 });
  const { data: people = [] } = useQuery(peopleLite);
  const reset = useServerFn(adminResetPasswords);
  const [tempPw, setTempPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState("");
  const [selReq, setSelReq] = useState<Set<string>>(new Set());

  useEffect(() => {
    supabase.rpc("default_temp_password").then((r) => {
      if (!r.error && r.data) setTempPw((p) => p || String(r.data));
    });
  }, []);

  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const pending = reqs.filter((r) => r.status === "pending");
  const history = reqs.filter((r) => r.status !== "pending").slice(0, 40);
  const candidates = people.filter(
    (p) =>
      p.id !== me?.id && `${p.full_name} ${p.email}`.toLowerCase().includes(filter.toLowerCase()),
  );

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["password-requests"] });
    qc.invalidateQueries({ queryKey: ["password-requests-pending"] });
    qc.invalidateQueries({ queryKey: ["people-lite"] });
  };

  async function run(userIds: string[]) {
    if (!userIds.length) return;
    if (tempPw.length < 8) {
      toast.error("La contraseña temporal necesita al menos 8 caracteres");
      return;
    }
    if (
      !confirm(
        `¿Asignar la contraseña temporal «${tempPw}» a ${userIds.length} ${userIds.length === 1 ? "persona" : "personas"}? Deberán cambiarla al ingresar.`,
      )
    )
      return;
    setBusy(true);
    try {
      const { results } = await reset({ data: { userIds, password: tempPw } });
      const ok = results.filter((r) => r.ok).length;
      const bad = results.filter((r) => !r.ok);
      if (ok)
        toast.success(
          `${ok} ${ok === 1 ? "contraseña restablecida" : "contraseñas restablecidas"}. Comparte la temporal por un canal seguro.`,
        );
      for (const b of bad.slice(0, 5))
        toast.error(`${byId.get(b.userId)?.email ?? b.userId}: ${b.error}`);
      setSel(new Set());
      setSelReq(new Set());
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo restablecer");
    } finally {
      setBusy(false);
    }
  }

  async function dismiss(ids: string[]) {
    const r = await supabase.rpc("resolve_password_requests", { _ids: ids, _status: "dismissed" });
    if (r.error) {
      toast.error(r.error.message);
      return;
    }
    toast.success("Solicitud descartada");
    setSelReq(new Set());
    refresh();
  }

  const fmt = (d: string) =>
    new Date(d).toLocaleString("es", { dateStyle: "medium", timeStyle: "short" });
  const mailBadge = (r: Req) =>
    r.email_status === "sent" ? (
      <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-primary">
        <MailCheck className="h-3 w-3" />
        Correo enviado
      </span>
    ) : r.email_status === "failed" ? (
      <span
        title={r.email_error ?? ""}
        className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-[11px] font-semibold text-destructive"
      >
        <MailX className="h-3 w-3" />
        Correo falló
      </span>
    ) : (
      <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
        {r.source === "admin" ? "Restablecida por admin" : "Enviando…"}
      </span>
    );

  const input = "h-10 rounded-lg border border-border bg-card px-3 text-sm";
  return (
    <div>
      <PageHead
        eyebrow="Seguridad de acceso"
        title="Contraseñas"
        sub="Atiende solicitudes de recuperación y asigna contraseñas temporales, una por una o de forma masiva. Quien la reciba deberá cambiarla en su primer ingreso."
      />

      <section className="mb-8 rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="mr-auto flex items-center gap-2 text-lg font-semibold">
            <AlertTriangle
              className={`h-5 w-5 ${pending.length ? "text-destructive" : "text-muted-foreground"}`}
            />
            Solicitudes pendientes{" "}
            <span className="rounded-full bg-muted px-2 text-sm">{pending.length}</span>
          </h2>
          {selReq.size > 0 && (
            <>
              <button
                disabled={busy}
                onClick={() => run(pending.filter((r) => selReq.has(r.id)).map((r) => r.user_id))}
                className="rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-50"
              >
                Restablecer {selReq.size} seleccionadas
              </button>
              <button
                onClick={() => dismiss([...selReq])}
                className="rounded-full border border-border px-4 py-2 text-xs font-semibold"
              >
                Descartar
              </button>
            </>
          )}
        </div>
        {isLoading ? (
          <p className="py-6 text-sm text-muted-foreground">Cargando…</p>
        ) : pending.length === 0 ? (
          <p className="mt-4 flex items-center gap-2 rounded-xl bg-muted/50 p-4 text-sm text-muted-foreground">
            <CheckCircle2 className="h-4 w-4 text-primary" />
            No hay solicitudes pendientes.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-border rounded-xl border border-border">
            <li className="flex items-center gap-3 bg-muted/40 px-4 py-2 text-xs text-muted-foreground">
              <input
                type="checkbox"
                aria-label="Seleccionar todas"
                checked={selReq.size === pending.length}
                onChange={(e) =>
                  setSelReq(e.target.checked ? new Set(pending.map((r) => r.id)) : new Set())
                }
              />
              Seleccionar todas
            </li>
            {pending.map((r) => {
              const p = byId.get(r.user_id);
              return (
                <li
                  key={r.id}
                  className={`flex flex-wrap items-center gap-3 px-4 py-3 ${r.email_status === "failed" ? "bg-destructive/5" : ""}`}
                >
                  <input
                    type="checkbox"
                    aria-label={`Seleccionar ${r.email}`}
                    checked={selReq.has(r.id)}
                    onChange={(e) => {
                      const n = new Set(selReq);
                      if (e.target.checked) n.add(r.id);
                      else n.delete(r.id);
                      setSelReq(n);
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{p?.full_name || r.email}</div>
                    <small className="text-muted-foreground">
                      {r.email} · {p?.roles.map((x) => ROLE_LABEL[x] ?? x).join(", ")} · solicitó{" "}
                      {fmt(r.created_at)}
                    </small>
                    {r.email_status === "failed" && (
                      <small className="block text-destructive">
                        El correo no llegó: {r.email_error}. Restablece la contraseña desde aquí.
                      </small>
                    )}
                  </div>
                  {mailBadge(r)}
                  <button
                    disabled={busy}
                    onClick={() => run([r.user_id])}
                    className="rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
                  >
                    Restablecer
                  </button>
                  <button
                    onClick={() => dismiss([r.id])}
                    className="rounded-full border border-border px-3 py-1.5 text-xs font-semibold"
                  >
                    Descartar
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="mb-8 rounded-2xl border border-border bg-card p-5">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <KeyRound className="h-5 w-5 text-primary" />
          Restablecer contraseñas
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Elige una o varias personas y asígnales la misma contraseña temporal.
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-[1fr_220px_auto]">
          <label className="relative">
            <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Buscar por nombre o correo"
              aria-label="Buscar personas"
              className={`${input} w-full pl-9`}
            />
          </label>
          <input
            value={tempPw}
            onChange={(e) => setTempPw(e.target.value)}
            aria-label="Contraseña temporal"
            placeholder="Contraseña temporal"
            className={`${input} font-mono`}
          />
          <button
            disabled={busy || sel.size === 0}
            onClick={() => run([...sel])}
            className="h-10 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {busy ? "Aplicando…" : `Asignar a ${sel.size}`}
          </button>
        </div>
        <div className="mt-3 max-h-[420px] overflow-auto rounded-xl border border-border">
          <label className="sticky top-0 flex items-center gap-3 border-b border-border bg-card px-4 py-2 text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={candidates.length > 0 && candidates.every((c) => sel.has(c.id))}
              onChange={(e) => {
                const n = new Set(sel);
                for (const c of candidates) {
                  if (e.target.checked) n.add(c.id);
                  else n.delete(c.id);
                }
                setSel(n);
              }}
            />
            Seleccionar {candidates.length} visibles
          </label>
          {candidates.map((p) => (
            <label
              key={p.id}
              className="flex cursor-pointer items-center gap-3 border-b border-border px-4 py-2.5 text-sm last:border-0 hover:bg-muted/40"
            >
              <input
                type="checkbox"
                checked={sel.has(p.id)}
                onChange={(e) => {
                  const n = new Set(sel);
                  if (e.target.checked) n.add(p.id);
                  else n.delete(p.id);
                  setSel(n);
                }}
              />
              <span className="min-w-0 flex-1">
                <b>{p.full_name}</b>{" "}
                <small className="text-muted-foreground">
                  {p.email} · {p.roles.map((x) => ROLE_LABEL[x] ?? x).join(", ")}
                </small>
              </span>
              {p.must_change_password && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                  Debe cambiarla
                </span>
              )}
            </label>
          ))}
          {candidates.length === 0 && (
            <p className="p-4 text-sm text-muted-foreground">Nadie coincide con la búsqueda.</p>
          )}
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="text-lg font-semibold">Historial reciente</h2>
        {history.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Sin movimientos todavía.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border text-sm">
            {history.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="min-w-0 flex-1">
                  {r.email} <small className="text-muted-foreground">· {fmt(r.created_at)}</small>
                </span>
                {mailBadge(r)}
                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">
                  {r.status === "resolved" ? "Resuelta" : "Descartada"}
                  {r.resolved_at ? ` ${fmt(r.resolved_at)}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
