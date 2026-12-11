import { useActiveCampaign } from "@/lib/active-campaign";
import { requirePerm, warm } from "@/lib/guard";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { Download, Search, Upload, UserPlus, Users as UsersIcon, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ROLES, ROLE_LABEL, campaignsQuery, downloadCsv, initials, meQuery, peopleQuery } from "@/lib/campus";
import { createUsers, deleteUser, listUserStatus, updateUser } from "@/lib/users.functions";
import { Flag } from "@/components/campus/Marks";
import { NoAccess, PageHead } from "@/components/campus/AppShell";
import { ConfirmDialog, EmptyState } from "@/components/campus/UiPrimitives";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

export const Route = createFileRoute("/_authenticated/usuarios")({
  beforeLoad: requirePerm("tab_usuarios"),
  loader: warm(() => [peopleQuery]),
  head: () => ({
    meta: [
      { title: "Usuarios y permisos · Campus Vivo" },
      { name: "description", content: "Crea, edita y asigna roles y campañas a las personas del campus." },
      { property: "og:title", content: "Usuarios y permisos · Campus Vivo" },
      { property: "og:description", content: "Gestión de accesos del campus." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Users,
});

type Campaign = { id: string; name: string; slug: string; country_code: string; tenant_id?: string | null };
const input = "h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

function Users() {
  const { data: me } = useQuery(meQuery);
  const { data: people } = useQuery(peopleQuery);
  const { data: camp } = useQuery(campaignsQuery);
  const fetchStatus = useServerFn(listUserStatus);
  const { data: status } = useQuery({
    queryKey: ["user-status"],
    queryFn: () => fetchStatus(),
    enabled: !!me?.isAdmin,
    throwOnError: false,
  });
  const [editing, setEditing] = useState<string | null>(null);
  const [panel, setPanel] = useState<"" | "new" | "bulk">("");
  const [q, setQ] = useState("");
  const [roleF, setRoleF] = useState("");
  const [statusF, setStatusF] = useState<"all" | "active" | "banned" | "never">("all");
  const campF = useActiveCampaign();

  if (me && !me.isAdmin) return <NoAccess />;

  const allProfiles = people?.profiles ?? [];
  const list = allProfiles.filter((p) => {
    const roles = (people?.roles ?? []).filter((r) => r.user_id === p.id).map((r) => r.role);
    const camps = (people?.members ?? []).filter((m) => m.user_id === p.id).map((m) => m.campaign_id);
    const st = status?.[p.id];
    const matchesStatus =
      statusF === "all" ||
      (statusF === "active" && !st?.banned) ||
      (statusF === "banned" && !!st?.banned) ||
      (statusF === "never" && !st?.lastSignIn);
    return (
      matchesStatus &&
      `${p.full_name} ${p.email ?? ""}`.toLowerCase().includes(q.toLowerCase()) &&
      (!roleF || roles.includes(roleF as never)) &&
      (!campF || camps.includes(campF))
    );
  });

  const editTarget = editing ? allProfiles.find((p) => p.id === editing) : null;
  const editRole = editTarget ? (people?.roles.find((r) => r.user_id === editTarget.id)?.role ?? "asesor") : "asesor";
  const editCamps = editTarget ? (people?.members ?? []).filter((m) => m.user_id === editTarget.id).map((m) => m.campaign_id) : [];

  return (
    <div>
      <PageHead
        eyebrow="Accesos reales"
        title="Usuarios y permisos"
        sub={`${allProfiles.length} personas registradas · Mostrando ${list.length} en esta vista.`}
      >
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setPanel("bulk")}>
            <Upload className="h-4 w-4" /> Carga masiva CSV
          </Button>
          <Button onClick={() => setPanel("new")}>
            <UserPlus className="h-4 w-4" /> Nuevo usuario
          </Button>
        </div>
      </PageHead>

      {/* Filters */}
      <div className="mb-4 space-y-3">
        <div className="grid gap-3 md:grid-cols-[1fr_220px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar por nombre o correo…"
              className="h-10 w-full rounded-xl border border-border bg-card pl-9 pr-8 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
            />
            {q && (
              <button
                onClick={() => setQ("")}
                className="absolute right-2.5 top-2.5 grid h-5 w-5 place-items-center rounded-full text-muted-foreground hover:bg-muted"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <select
            value={roleF}
            onChange={(e) => setRoleF(e.target.value)}
            aria-label="Filtrar por rol"
            className="h-10 rounded-xl border border-border bg-card px-3 text-sm"
          >
            <option value="">Todos los roles</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: "Todos" },
              { id: "active", label: "Activos" },
              { id: "banned", label: "Desactivados" },
              { id: "never", label: "Nunca ha ingresado" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              onClick={() => setStatusF(f.id)}
              className={`rounded-full px-3.5 py-1 text-xs font-semibold transition-colors ${
                statusF === f.id
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* User Directory */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-soft">
        {list.map((p) => {
          const role = people?.roles.find((r) => r.user_id === p.id)?.role ?? "asesor";
          const mine = (people?.members ?? []).filter((m) => m.user_id === p.id).map((m) => m.campaign_id);
          const st = status?.[p.id];
          return (
            <div
              key={p.id}
              className="flex flex-wrap items-center gap-4 border-b border-border px-5 py-3.5 transition-colors last:border-0 hover:bg-band/50"
            >
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-sage text-xs font-bold text-primary">
                {initials(p.full_name)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 font-semibold">
                  <span className="truncate">{p.full_name}</span>
                  <span className="rounded-full bg-mint px-2.5 py-0.5 text-[10px] font-semibold text-primary">
                    {ROLE_LABEL[role] ?? role}
                  </span>
                  {st?.banned && (
                    <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-semibold text-destructive">
                      Desactivado
                    </span>
                  )}
                </div>
                <small className="text-muted-foreground">
                  {p.email} · {mine.length} campaña{mine.length === 1 ? "" : "s"}
                  {st &&
                    ` · ${st.lastSignIn ? `último ingreso ${new Date(st.lastSignIn).toLocaleDateString("es")}` : "nunca ha ingresado"}`}
                </small>
              </div>
              <Button size="sm" variant="outline" onClick={() => setEditing(p.id)}>
                Editar
              </Button>
            </div>
          );
        })}
        {people && list.length === 0 && (
          <EmptyState compact icon={UsersIcon} title="No hay personas con esos filtros" className="m-4" />
        )}
      </div>

      {/* New User Dialog */}
      <Dialog open={panel === "new"} onOpenChange={(o) => !o && setPanel("")}>
        <DialogContent className="max-h-[90vh] w-[96vw] max-w-3xl overflow-auto">
          <DialogTitle>Nuevo usuario</DialogTitle>
          <DialogDescription>La persona podrá ingresar de inmediato con este correo y contraseña.</DialogDescription>
          {camp && me && <NewUser canSuper={me.isSuper} countries={camp.countries} all={camp.campaigns} onDone={() => setPanel("")} />}
        </DialogContent>
      </Dialog>

      {/* Bulk Upload Dialog */}
      <Dialog open={panel === "bulk"} onOpenChange={(o) => !o && setPanel("")}>
        <DialogContent className="max-h-[90vh] w-[96vw] max-w-4xl overflow-auto">
          <DialogTitle>Carga masiva de usuarios</DialogTitle>
          <DialogDescription>Descarga la plantilla CSV, llénala en Excel y súbela aquí para crear hasta 200 usuarios.</DialogDescription>
          {camp && me && <BulkUsers canSuper={me.isSuper} all={camp.campaigns} onDone={() => setPanel("")} />}
        </DialogContent>
      </Dialog>

      {/* Edit User Sheet */}
      <Sheet open={!!editTarget} onOpenChange={(o) => !o && setEditing(null)}>
        <SheetContent className="w-full overflow-auto sm:max-w-xl">
          {editTarget && camp && me && (
            <>
              <SheetHeader>
                <SheetTitle>{editTarget.full_name}</SheetTitle>
                <SheetDescription>{editTarget.email}</SheetDescription>
              </SheetHeader>
              <div className="mt-5">
                <UserEditor
                  key={editTarget.id}
                  user={{ id: editTarget.id, full_name: editTarget.full_name, email: editTarget.email ?? "", banned: !!status?.[editTarget.id]?.banned }}
                  isSelf={editTarget.id === me.id}
                  role={editRole}
                  campaigns={editCamps}
                  canSuper={me.isSuper}
                  canDelete={me.permissions.has("delete_users") && editTarget.id !== me.id && (me.isSuper || editRole !== "super_admin")}
                  countries={camp.countries}
                  all={camp.campaigns}
                  onDone={() => setEditing(null)}
                />
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function CampaignPicker({
  countries,
  all,
  sel,
  onChange,
}: {
  countries: { code: string; name: string }[];
  all: Campaign[];
  sel: Set<string>;
  onChange: (s: Set<string>) => void;
}) {
  const toggle = (id: string) => {
    const n = new Set(sel);
    n.has(id) ? n.delete(id) : n.add(id);
    onChange(n);
  };
  return (
    <div className="mt-4 grid gap-4 sm:grid-cols-2">
      {countries.map((c) => {
        const list = all.filter((k) => k.country_code === c.code);
        if (!list.length) return null;
        const allOn = list.every((k) => sel.has(k.id));
        return (
          <div key={c.code} className="rounded-xl border border-border bg-band/40 p-3">
            <button
              type="button"
              onClick={() => {
                const n = new Set(sel);
                list.forEach((k) => (allOn ? n.delete(k.id) : n.add(k.id)));
                onChange(n);
              }}
              className="mb-2 flex w-full items-center gap-2 text-xs font-semibold"
            >
              <Flag code={c.code} /> {c.name}
              <small className="ml-auto font-normal text-primary">{allOn ? "quitar todas" : "todas"}</small>
            </button>
            <div className="space-y-1">
              {list.map((k) => (
                <label key={k.id} className="flex cursor-pointer items-center gap-2 py-0.5 text-xs">
                  <input type="checkbox" className="accent-primary" checked={sel.has(k.id)} onChange={() => toggle(k.id)} />
                  {k.name}
                </label>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RoleSelect({ value, onChange, canSuper }: { value: string; onChange: (v: string) => void; canSuper: boolean }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={input}>
      {ROLES.filter((r) => r !== "super_admin" || canSuper).map((r) => (
        <option key={r} value={r}>
          {ROLE_LABEL[r]}
        </option>
      ))}
    </select>
  );
}

function refresh(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ["people"] });
  qc.invalidateQueries({ queryKey: ["user-status"] });
  qc.invalidateQueries({ queryKey: ["me"] });
}

function UserEditor(props: {
  user: { id: string; full_name: string; email: string; banned: boolean };
  isSelf: boolean;
  role: string;
  campaigns: string[];
  canSuper: boolean;
  canDelete: boolean;
  countries: { code: string; name: string }[];
  all: Campaign[];
  onDone: () => void;
}) {
  const [name, setName] = useState(props.user.full_name);
  const [email, setEmail] = useState(props.user.email);
  const [password, setPassword] = useState("");
  const [banned, setBanned] = useState(props.user.banned);
  const [role, setRole] = useState(props.role);
  const [sel, setSel] = useState(new Set(props.campaigns));
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const qc = useQueryClient();
  const update = useServerFn(updateUser);
  const del = useServerFn(deleteUser);

  async function removeUser() {
    setBusy(true);
    try {
      await del({ data: { userId: props.user.id } });
      toast.success("Usuario eliminado");
      refresh(qc);
      setConfirmDel(false);
      props.onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo eliminar");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (password && password.length < 8) {
      toast.error("La contraseña debe tener al menos 8 caracteres");
      return;
    }
    setBusy(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const allowed = await supabase.rpc("role_within", { _actor: session?.user.id ?? "", _role: role as never });
      if (allowed.error || !allowed.data) throw new Error("No puedes asignar ese rol; no se modificó ningún dato");
      const { error } = await supabase.rpc("set_user_access", {
        _target: props.user.id,
        _role: role as never,
        _campaigns: [...sel],
      });
      if (error) throw new Error(`Acceso no guardado (no se modificó ningún dato): ${error.message}`);
      try {
        await update({
          data: {
            userId: props.user.id,
            full_name: name,
            email,
            password: password || undefined,
            banned: props.isSelf ? undefined : banned,
          },
        });
      } catch (e) {
        refresh(qc);
        throw new Error(`Rol y campañas guardados, pero los datos personales no: ${e instanceof Error ? e.message : "error"}`);
      }
      toast.success("Usuario actualizado");
      refresh(qc);
      props.onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold">
          Nombre
          <input value={name} onChange={(e) => setName(e.target.value)} className={`${input} mt-1 font-normal`} />
        </label>
        <label className="text-xs font-semibold">
          Correo
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={`${input} mt-1 font-normal`} />
        </label>
        <label className="text-xs font-semibold">
          Nueva contraseña
          <input
            type="password"
            placeholder="Dejar vacío para no cambiar"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={`${input} mt-1 font-normal`}
          />
        </label>
        <label className="text-xs font-semibold">
          Rol
          <div className="mt-1 font-normal">
            <RoleSelect value={role} onChange={setRole} canSuper={props.canSuper} />
          </div>
        </label>
      </div>
      {!props.isSelf && (
        <label className="flex items-center gap-2 rounded-xl border border-border bg-band/50 px-3.5 py-2.5 text-xs font-medium">
          <input type="checkbox" className="accent-primary" checked={banned} onChange={(e) => setBanned(e.target.checked)} />
          Cuenta desactivada (bloquea el ingreso sin borrar historial)
        </label>
      )}
      <CampaignPicker countries={props.countries} all={props.all} sel={sel} onChange={setSel} />
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4">
        <Button disabled={busy} onClick={save}>
          {busy ? "Guardando…" : "Guardar cambios"}
        </Button>
        {props.canDelete && (
          <Button variant="destructive" disabled={busy} onClick={() => setConfirmDel(true)} className="ml-auto">
            Eliminar usuario
          </Button>
        )}
      </div>
      <ConfirmDialog
        open={confirmDel}
        onOpenChange={setConfirmDel}
        title="¿Eliminar definitivamente a esta persona?"
        description={`Se eliminará el acceso de ${props.user.full_name} (${props.user.email}). Esta acción no se puede deshacer.`}
        confirmLabel="Eliminar definitivamente"
        destructive
        busy={busy}
        onConfirm={removeUser}
      />
    </div>
  );
}

function NewUser({
  canSuper,
  countries,
  all,
  onDone,
}: {
  canSuper: boolean;
  countries: { code: string; name: string }[];
  all: Campaign[];
  onDone: () => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("asesor");
  const [sel, setSel] = useState(new Set<string>());
  const [busy, setBusy] = useState(false);
  const qc = useQueryClient();
  const create = useServerFn(createUsers);
  const { data: tenants = [] } = useQuery({
    queryKey: ["tenants-bulk"],
    queryFn: async () => {
      const r = await supabase.from("tenants").select("id, name").order("name");
      if (r.error) throw new Error(r.error.message);
      return r.data;
    },
  });
  const tenantIds = useMemo(() => [...new Set(all.map((c) => c.tenant_id).filter(Boolean))] as string[], [all]);
  const [tenant, setTenant] = useState("");
  const scoped = useMemo(() => (tenant ? all.filter((c) => c.tenant_id === tenant) : all), [all, tenant]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) {
      toast.error("La contraseña debe tener al menos 8 caracteres");
      return;
    }
    if (tenantIds.length > 1 && !tenant) {
      toast.error("Elige la cuenta de la persona");
      return;
    }
    setBusy(true);
    try {
      const { results } = await create({
        data: {
          users: [
            {
              full_name: name,
              email,
              password,
              role: role as never,
              campaigns: [...sel].filter((id) => scoped.some((c) => c.id === id)),
              tenantId: tenant || tenantIds[0],
            },
          ],
        },
      });
      const r = results[0];
      if (!r?.ok) throw new Error(r?.error ?? "No se pudo crear");
      toast.success(`Usuario ${email} creado`);
      refresh(qc);
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo crear");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <input required minLength={2} placeholder="Nombre completo" value={name} onChange={(e) => setName(e.target.value)} className={input} />
        <input required type="email" placeholder="correo@empresa.com" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
        <input required type="password" placeholder="Contraseña (mín. 8 caracteres)" value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
        <RoleSelect value={role} onChange={setRole} canSuper={canSuper} />
      </div>
      {tenantIds.length > 1 && (
        <label className="block text-xs font-semibold">
          Cuenta de la persona (obligatoria)
          <select
            required
            value={tenant}
            onChange={(e) => {
              setTenant(e.target.value);
              setSel(new Set());
            }}
            className={`${input} mt-1 font-normal`}
          >
            <option value="">Elige una cuenta…</option>
            {tenantIds.map((id) => (
              <option key={id} value={id}>
                {tenants.find((t) => t.id === id)?.name ?? id}
              </option>
            ))}
          </select>
        </label>
      )}
      {tenantIds.length > 1 && !tenant ? (
        <p className="text-xs text-muted-foreground">Elige la cuenta para ver sus campañas.</p>
      ) : (
        <CampaignPicker countries={countries} all={scoped} sel={sel} onChange={setSel} />
      )}
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <Button disabled={busy}>{busy ? "Creando…" : "Crear usuario"}</Button>
      </div>
    </form>
  );
}

type Row = { full_name: string; email: string; password: string; role: string; campaigns: string[]; errors: string[] };

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const first = text.split("\n")[0] ?? "";
  const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ";" : ",";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] ?? "";
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (quoted) throw new Error("El archivo tiene comillas sin cerrar; revísalo en Excel y vuelve a guardarlo como CSV.");
  row.push(cell);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

function BulkUsers({ canSuper, all, onDone }: { canSuper: boolean; all: Campaign[]; onDone: () => void }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<{ email: string; ok: boolean; error?: string }[] | null>(null);
  const qc = useQueryClient();
  const create = useServerFn(createUsers);
  const { data: tenants = [] } = useQuery({
    queryKey: ["tenants-bulk"],
    queryFn: async () => {
      const r = await supabase.from("tenants").select("id, name").order("name");
      if (r.error) throw new Error(r.error.message);
      return r.data;
    },
  });
  const tenantIds = useMemo(() => [...new Set(all.map((c) => c.tenant_id).filter((x): x is string => !!x))], [all]);
  const [tenant, setTenant] = useState("");
  const scoped = useMemo(() => (tenant ? all.filter((c) => c.tenant_id === tenant) : all), [all, tenant]);
  const bySlug = useMemo(() => new Map(scoped.map((c) => [c.slug.toLowerCase(), c.id])), [scoped]);
  const byName = useMemo(() => new Map(scoped.map((c) => [c.name.toLowerCase(), c.id])), [scoped]);
  const roleKey = (v: string) => {
    const t = v.trim().toLowerCase();
    return ROLES.find((r) => r === t || (ROLE_LABEL[r] ?? "").toLowerCase() === t) ?? "";
  };

  function template() {
    downloadCsv("plantilla_usuarios_campus.csv", [
      ["nombre", "correo", "contrasena", "rol", "campanas"],
      ["Ana Pérez", "ana.perez@empresa.com", "Campus#Vivo2026", "asesor", "directv-co|tigo"],
      ["Luis Gómez", "luis.gomez@empresa.com", "Ventas!Peru2026", "supervisor", "movistar-pe"],
    ]);
  }
  function codes() {
    downloadCsv("codigos_campanas_y_roles.csv", [
      ["tipo", "codigo", "nombre"],
      ...all.map((c) => ["campaña", c.slug, c.name]),
      ...ROLES.filter((r) => r !== "super_admin" || canSuper).map((r) => ["rol", r, ROLE_LABEL[r] ?? r]),
    ]);
  }

  async function load(file: File | undefined) {
    if (!file) return;
    if (tenantIds.length > 1 && !tenant) {
      toast.error("Elige primero la cuenta del lote");
      return;
    }
    setReport(null);
    let data: string[][];
    try {
      data = parseCsv((await file.text()).replace(/^\ufeff/, ""));
    } catch (err) {
      setRows([]);
      toast.error(err instanceof Error ? err.message : "Archivo inválido");
      return;
    }
    const body = data[0]?.[1]?.includes("@") ? data : data.slice(1);
    if (body.length > 200) {
      setRows([]);
      toast.error(`El archivo tiene ${body.length} filas; el máximo es 200.`);
      return;
    }
    const badCols = body.findIndex((r) => r.length < 4 || r.length > 5);
    if (badCols >= 0) {
      setRows([]);
      toast.error(`La fila ${badCols + 2} no tiene las columnas esperadas.`);
      return;
    }
    const seen = new Set<string>();
    const parsed = body.map(([n = "", e = "", p = "", r = "", c = ""]) => {
      const errors: string[] = [];
      const email = e.trim().toLowerCase();
      if (n.trim().length < 2) errors.push("nombre");
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errors.push("correo inválido");
      if (seen.has(email)) errors.push("correo repetido");
      seen.add(email);
      if (p.length < 8) errors.push("contraseña < 8");
      const role = roleKey(r || "asesor");
      if (!role || (role === "super_admin" && !canSuper)) errors.push("rol");
      const campaigns: string[] = [];
      c.split(/[|]/)
        .map((x) => x.trim().toLowerCase())
        .filter(Boolean)
        .forEach((x) => {
          const id = bySlug.get(x) ?? byName.get(x);
          if (id) {
            if (!campaigns.includes(id)) campaigns.push(id);
          } else {
            errors.push(
              all.some((k) => k.slug.toLowerCase() === x || k.name.toLowerCase() === x)
                ? `campaña "${x}" es de otra cuenta`
                : `campaña "${x}"`,
            );
          }
        });
      return { full_name: n.trim(), email, password: p, role, campaigns, errors };
    });
    setRows(parsed);
  }

  const valid = rows.filter((r) => !r.errors.length);
  const shownRows = onlyErrors ? rows.filter((r) => r.errors.length) : rows;

  async function submit() {
    setBusy(true);
    try {
      const { results } = await create({ data: { users: valid.map(({ errors: _e, ...u }) => ({ ...u, role: u.role as never })) } });
      setReport([
        ...results,
        ...rows
          .filter((r) => r.errors.length)
          .map((r) => ({ email: r.email || r.full_name || "(fila vacía)", ok: false, error: `Rechazada: ${r.errors.join(", ")}` })),
      ]);
      const ok = results.filter((r) => r.ok).length;
      toast.success(`${ok} de ${results.length} usuarios creados`);
      refresh(qc);
      setRows([]);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo completar la carga");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={template}>
          <Download className="h-3.5 w-3.5" /> Descargar plantilla CSV
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={codes}>
          <Download className="h-3.5 w-3.5" /> Códigos de campañas y roles
        </Button>
      </div>
      {tenantIds.length > 1 && (
        <label className="block text-xs font-semibold">
          Cuenta del lote
          <select
            value={tenant}
            onChange={(e) => {
              setTenant(e.target.value);
              setRows([]);
            }}
            className={`${input} mt-1 font-normal`}
          >
            <option value="">Elige una cuenta…</option>
            {tenantIds.map((id) => (
              <option key={id} value={id}>
                {tenants.find((t) => t.id === id)?.name ?? id}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-border bg-band/50 p-6 text-sm font-semibold text-primary hover:border-primary/40">
        <Upload className="h-5 w-5" />
        <span>Seleccionar archivo CSV</span>
        <small className="text-xs font-normal text-muted-foreground">Varias campañas se separan con “|”. Rol vacío = Asesor.</small>
        <input
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => {
            void load(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>

      {rows.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span>
              <b>{valid.length}</b> válidas · <b className="text-destructive">{rows.length - valid.length}</b> con errores
            </span>
            {rows.length > valid.length && (
              <label className="flex items-center gap-1.5">
                <input type="checkbox" checked={onlyErrors} onChange={(e) => setOnlyErrors(e.target.checked)} /> Solo ver errores
              </label>
            )}
          </div>
          <div className="max-h-64 overflow-auto rounded-xl border border-border">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-band">
                <tr>
                  <th className="p-2">Nombre</th>
                  <th className="p-2">Correo</th>
                  <th className="p-2">Rol</th>
                  <th className="p-2">Campañas</th>
                  <th className="p-2">Estado</th>
                </tr>
              </thead>
              <tbody>
                {shownRows.map((r, i) => (
                  <tr key={i} className="border-t border-border">
                    <td className="p-2">{r.full_name}</td>
                    <td className="p-2">{r.email}</td>
                    <td className="p-2">{ROLE_LABEL[r.role] ?? "—"}</td>
                    <td className="p-2">{r.campaigns.length}</td>
                    <td className="p-2">
                      {r.errors.length ? (
                        <span className="text-destructive">Revisar: {r.errors.join(", ")}</span>
                      ) : (
                        <span className="font-semibold text-success">Lista</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={busy || !valid.length} onClick={submit}>
              {busy ? "Creando usuarios…" : `Crear ${valid.length} usuarios válidos`}
            </Button>
            {rows.length > valid.length && (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  downloadCsv("filas_con_errores.csv", [
                    ["nombre", "correo", "problema"],
                    ...rows.filter((r) => r.errors.length).map((r) => [r.full_name, r.email, r.errors.join(", ")]),
                  ])
                }
              >
                Descargar filas con errores
              </Button>
            )}
          </div>
        </div>
      )}

      {report && (
        <div className="rounded-xl border border-border bg-band/50 p-4 text-xs">
          <div className="font-semibold">
            Resultado: {report.filter((r) => r.ok).length} creados, {report.filter((r) => !r.ok).length} con error
          </div>
          {report
            .filter((r) => !r.ok)
            .map((r) => (
              <div key={r.email} className="mt-1 text-destructive">
                {r.email}: {r.error}
              </div>
            ))}
          <div className="mt-3 flex gap-3">
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                downloadCsv("resultado_carga_usuarios.csv", [
                  ["correo", "estado", "detalle"],
                  ...report.map((r) => [r.email, r.ok ? "creado" : "rechazado", r.error ?? ""]),
                ])
              }
            >
              Descargar resultado
            </Button>
            <Button size="sm" onClick={onDone}>
              Cerrar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
