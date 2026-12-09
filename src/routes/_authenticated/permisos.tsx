import { requirePerm, warm } from "@/lib/guard";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ACTIONS, MODULES, USER_ACTIONS, meQuery, rolesQuery } from "@/lib/campus";
import { tenantsQuery } from "@/lib/institution";
import { PageHead } from "@/components/campus/AppShell";

export const Route = createFileRoute("/_authenticated/permisos")({
  beforeLoad: requirePerm("tab_permisos"),
  loader: warm(() => [rolesQuery]),
  head: () => ({
    meta: [
      { title: "Permisos por rol · Campus Vivo" },
      { name: "description", content: "Crea roles y define a qué módulos y acciones accede cada uno." },
      { property: "og:title", content: "Permisos por rol · Campus Vivo" },
      { property: "og:description", content: "Configura qué puede hacer cada rol." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Permissions,
});

const permsQuery = {
  queryKey: ["role-permissions"],
  queryFn: async () => {
    const res = await supabase.from("role_permissions").select("*");
    if (res.error) throw new Error(res.error.message);
    return res.data;
  },
};

const tenantPermsQuery = (tenant: string) => ({
  queryKey: ["tenant-permissions", tenant],
  queryFn: async () => {
    const res = await supabase.from("tenant_role_permissions").select("role, action, allowed").eq("tenant_id", tenant);
    if (res.error) throw new Error(res.error.message);
    return res.data;
  },
});

const GROUPS = [
  { title: "Módulos (pestañas)", hint: "Sin este permiso la pestaña no aparece y su enlace queda bloqueado.", items: MODULES },
  { title: "Usuarios", hint: "Gestión de cuentas de otras personas.", items: USER_ACTIONS },
  { title: "Contenidos", hint: "Acciones sobre documentos y cursos.", items: ACTIONS },
] as const;

function Permissions() {
  const { data: roles = [] } = useQuery(rolesQuery);
  const { data: rows = [] } = useQuery(permsQuery);
  const { data: me } = useQuery(meQuery);
  const { data: tenants = [] } = useQuery({ ...tenantsQuery, enabled: !!me?.isSuper });
  const myTenant = me?.profile?.tenant_id ?? "";
  // Scope: "global" template (super only) or one account's overrides.
  const [scopePick, setScope] = useState<string | null>(null);
  const scope = scopePick ?? (me?.isSuper ? "global" : myTenant);
  const isGlobal = scope === "global";
  const { data: overrides = [] } = useQuery({ ...tenantPermsQuery(scope), enabled: !!scope && !isGlobal });
  const qc = useQueryClient();
  const [group, setGroup] = useState(0);
  const [newRole, setNewRole] = useState("");
  const [busy, setBusy] = useState(false);
  const g = GROUPS[group]!;

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["role-permissions"] });
    qc.invalidateQueries({ queryKey: ["roles"] });
    qc.invalidateQueries({ queryKey: ["me"] });
    qc.invalidateQueries({ queryKey: ["tenant-permissions"] });
  };
  const globalOn = (role: string, action: string) => !!rows.find((x) => x.role === role && x.action === action)?.allowed;
  const override = (role: string, action: string) => overrides.find((x) => x.role === role && x.action === action);
  const effective = (role: string, action: string) => isGlobal ? globalOn(role, action) : (override(role, action)?.allowed ?? globalOn(role, action));

  async function toggle(role: string, action: string, allowed: boolean) {
    if (!isGlobal) {
      // Back to the global value removes the override instead of storing a duplicate.
      const v = allowed === globalOn(role, action) ? null : allowed;
      const { error } = await supabase.rpc("set_tenant_permission", { _tenant: scope, _role: role as never, _action: action, _allowed: v as boolean });
      if (error) toast.error(error.message);
      refresh();
      return;
    }
    qc.setQueryData(["role-permissions"], (old: typeof rows | undefined) => {
      const rest = (old ?? []).filter((x) => !(x.role === role && x.action === action));
      return [...rest, { role, action, allowed }] as typeof rows;
    });
    const { error } = await supabase.from("role_permissions").upsert({ role: role as never, action, allowed });
    if (error) toast.error(error.message);
    refresh();
  }

  async function setAll(role: string, allowed: boolean) {
    if (!isGlobal) {
      for (const a of g.items) {
        const { error } = await supabase.rpc("set_tenant_permission", { _tenant: scope, _role: role as never, _action: a.key, _allowed: (allowed === globalOn(role, a.key) ? null : allowed) as boolean });
        if (error) { toast.error(`${a.label}: ${error.message}`); break; }
      }
      refresh();
      return;
    }
    const { error } = await supabase.from("role_permissions").upsert(g.items.map((a) => ({ role: role as never, action: a.key, allowed })));
    if (error) toast.error(error.message);
    refresh();
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.rpc("create_role", { _label: newRole });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success(`Rol "${newRole}" creado. Ahora marca sus permisos.`);
    setNewRole("");
    refresh();
  }

  async function remove(key: string, label: string) {
    if (!confirm(`¿Eliminar el rol "${label}"?`)) return;
    const { error } = await supabase.rpc("delete_role", { _key: key });
    if (error) { toast.error(error.message); return; }
    toast.success("Rol eliminado");
    refresh();
  }

  return (
    <div>
      <PageHead eyebrow="Roles y accesos" title="Permisos por rol" sub="Cada casilla se guarda al instante. El súper administrador siempre tiene todos los permisos.">
        <form onSubmit={create} className="flex gap-2">
          <input value={newRole} onChange={(e) => setNewRole(e.target.value)} maxLength={60} placeholder="Nombre del nuevo rol" className="h-11 w-56 rounded-lg border border-border bg-card px-3" />
          <button disabled={busy || newRole.trim().length < 2} className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-50">
            <Plus className="h-4 w-4" /> Crear rol
          </button>
        </form>
      </PageHead>

      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 text-sm">
        <label htmlFor="perm-scope" className="font-semibold">Ámbito</label>
        {me?.isSuper ? (
          <select id="perm-scope" value={scope} onChange={(e) => setScope(e.target.value)} className="h-10 w-full min-w-0 max-w-full rounded-lg sm:w-auto border border-border bg-background px-3">
            <option value="global">Plantilla global (todas las cuentas sin ajuste propio)</option>
            {tenants.map((t) => <option key={t.id} value={t.id}>Cuenta: {t.name}</option>)}
          </select>
        ) : <span>Solo tu cuenta</span>}
        <small className="text-muted-foreground">{isGlobal ? "Los cambios aplican a todas las cuentas que no tengan un ajuste propio." : "Los cambios solo afectan a esta cuenta. Las casillas marcadas con • difieren de la plantilla global. No puedes conceder permisos que no tienes ni cambiar tu propio rol."}</small>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {GROUPS.map((x, i) => (
          <button key={x.title} onClick={() => setGroup(i)} className={`rounded-full px-4 py-2 text-sm font-semibold transition ${i === group ? "bg-primary text-primary-foreground" : "border border-border bg-card text-primary"}`}>
            {x.title}
          </button>
        ))}
      </div>
      <p className="mb-3 text-sm text-muted-foreground">{g.hint}</p>

      <div className="overflow-auto rounded-2xl border border-border bg-card">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-band text-[11px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="sticky left-0 bg-band px-5 py-4">Rol</th>
              {g.items.map((a) => <th key={a.key} className="px-3 py-4 text-center">{a.label}</th>)}
              <th className="px-3 py-4 text-center">Todo</th>
              <th className="px-3 py-4" />
            </tr>
          </thead>
          <tbody>
            {roles.map((r) => {
              const isSuper = r.key === "super_admin";
              return (
                <tr key={r.key} className="border-t border-border">
                  <td className="sticky left-0 bg-card px-5 py-4 font-semibold">
                    {r.label}
                    {!r.is_system && <span className="ml-2 rounded bg-mint px-1.5 py-0.5 text-[10px] text-primary">personalizado</span>}
                  </td>
                  {g.items.map((a) => {
                    const on = isSuper || effective(r.key, a.key);
                    const custom = !isGlobal && !!override(r.key, a.key);
                    return (
                      <td key={a.key} className="px-3 py-4 text-center">
                        <input type="checkbox" aria-label={`${r.label}: ${a.label}`} className="h-4 w-4 accent-primary" checked={on} disabled={isSuper} onChange={(e) => toggle(r.key, a.key, e.target.checked)} />{custom && <span aria-label="ajuste propio de la cuenta" className="ml-1 text-primary">•</span>}
                      </td>
                    );
                  })}
                  <td className="px-3 py-4 text-center">
                    {!isSuper && (
                      <span className="flex justify-center gap-2 text-[11px] font-semibold text-primary">
                        <button onClick={() => setAll(r.key, true)}>sí</button>/<button onClick={() => setAll(r.key, false)}>no</button>
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-4">
                    {!r.is_system && (
                      <button onClick={() => remove(r.key, r.label)} aria-label={`Eliminar rol ${r.label}`} className="grid h-8 w-8 place-items-center rounded-full text-destructive hover:bg-destructive/10"><Trash2 className="h-4 w-4" /></button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
