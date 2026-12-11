import { requirePerm, warm } from "@/lib/guard";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { BookOpenCheck, Info, Loader2, Plus, RotateCcw, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { ACTIONS, COURSE_ASSIGNMENT_ACTIONS, MODULES, USER_ACTIONS, coursesQuery, meQuery, rolesQuery } from "@/lib/campus";
import { tenantsQuery, useInstitution } from "@/lib/institution";
import { PageHead } from "@/components/campus/AppShell";
import { ConfirmDialog } from "@/components/campus/UiPrimitives";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/permisos")({
  beforeLoad: requirePerm("tab_permisos"),
  loader: warm(() => [rolesQuery, coursesQuery]),
  head: () => ({
    meta: [
      { title: "Permisos por rol · Campus Vivo" },
      { name: "description", content: "Crea roles y define a qué módulos, acciones y cursos accede cada uno." },
      { property: "og:title", content: "Permisos por rol · Campus Vivo" },
      { property: "og:description", content: "Configura qué puede hacer y qué cursos recibe cada rol." },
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
  { id: "modules", title: "Módulos (pestañas)", hint: "Sin este permiso la pestaña no aparece y su enlace queda bloqueado.", items: MODULES },
  { id: "users", title: "Usuarios", hint: "Gestión de cuentas de otras personas.", items: USER_ACTIONS },
  { id: "content", title: "Contenidos", hint: "Acciones sobre documentos, cursos y certificados.", items: ACTIONS },
  {
    id: "course_assignment",
    title: "Asignación de cursos",
    hint: "Define qué roles reciben cursos en Página principal, Mi aprendizaje y Repaso. Owner y Súper administrador vienen desactivados por defecto para no mezclar gestión con formación personal, pero conservan acceso total para crear, ver y administrar.",
    items: COURSE_ASSIGNMENT_ACTIONS,
  },
] as const;

const isReceiveAction = (action: string) => action.startsWith("course_receive_");

function Permissions() {
  const { data: roles = [] } = useQuery(rolesQuery);
  const { data: rows = [] } = useQuery(permsQuery);
  const { data: me } = useQuery(meQuery);
  const { data: allCourses = [] } = useQuery(coursesQuery);
  const { tenantId: activeTenantId } = useInstitution();
  const { data: tenants = [] } = useQuery({ ...tenantsQuery, enabled: !!me?.isSuper });
  const myTenant = me?.profile?.tenant_id ?? "";
  const [scopePick, setScope] = useState<string | null>(null);
  const scope = scopePick ?? (me?.isSuper ? "global" : myTenant);
  const isGlobal = scope === "global";
  const { data: overrides = [] } = useQuery({ ...tenantPermsQuery(scope), enabled: !!scope && !isGlobal });
  const qc = useQueryClient();
  const [group, setGroup] = useState(0);
  const [newRole, setNewRole] = useState("");
  const [busy, setBusy] = useState(false);
  const [bulkRole, setBulkRole] = useState<string | null>(null);
  const [assigningRole, setAssigningRole] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ key: string; label: string } | null>(null);
  const g = GROUPS[group]!;
  const isCourseTab = g.id === "course_assignment";

  // Check if migration 0040 has already seeded course_receive_* rows in role_permissions
  const hasCourseMatrixInDb = rows.some((x) => isReceiveAction(x.action));

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["role-permissions"] });
    qc.invalidateQueries({ queryKey: ["roles"] });
    qc.invalidateQueries({ queryKey: ["me"] });
    qc.invalidateQueries({ queryKey: ["tenant-permissions"] });
  };

  const globalOn = (role: string, action: string) => {
    const found = rows.find((x) => x.role === role && x.action === action);
    if (found) return !!found.allowed;
    if (isReceiveAction(action) && !hasCourseMatrixInDb) {
      return role !== "super_admin" && role !== "owner";
    }
    if (action === "course_assign_roles" && !hasCourseMatrixInDb) {
      return ["owner", "super_admin", "admin", "gerente", "formador", "supervisor"].includes(role);
    }
    return false;
  };
  const override = (role: string, action: string) => overrides.find((x) => x.role === role && x.action === action);
  const effective = (role: string, action: string) =>
    isGlobal ? globalOn(role, action) : (override(role, action)?.allowed ?? globalOn(role, action));

  async function toggle(role: string, action: string, allowed: boolean) {
    if (!isGlobal) {
      const v = allowed === globalOn(role, action) ? null : allowed;
      const { error } = await supabase.rpc("set_tenant_permission", {
        _tenant: scope,
        _role: role as never,
        _action: action,
        _allowed: v as boolean,
      });
      if (error) toast.error(error.message);
      refresh();
      return;
    }
    qc.setQueryData(["role-permissions"], (old: typeof rows | undefined) => {
      const rest = (old ?? []).filter((x) => !(x.role === role && x.action === action));
      return [...rest, { role, action, allowed }] as typeof rows;
    });
    const { error } = await supabase.from("role_permissions").upsert({ role: role as never, action, allowed });
    if (error) {
      toast.error(error.message);
    } else if (isReceiveAction(action)) {
      toast.success(allowed ? "Rol habilitado para recibir cursos" : "Rol excluido de recibir cursos personales");
    }
    refresh();
  }

  async function setAll(role: string, allowed: boolean) {
    setBulkRole(role);
    const isExecRole = role === "super_admin" || role === "owner";
    const targets = isExecRole ? g.items.filter((a) => isReceiveAction(a.key)) : [...g.items];
    if (!targets.length) {
      setBulkRole(null);
      return;
    }
    try {
      if (!isGlobal) {
        for (const a of targets) {
          const { error } = await supabase.rpc("set_tenant_permission", {
            _tenant: scope,
            _role: role as never,
            _action: a.key,
            _allowed: (allowed === globalOn(role, a.key) ? null : allowed) as boolean,
          });
          if (error) {
            toast.error(`${a.label}: ${error.message}`);
            break;
          }
        }
        refresh();
        return;
      }
      const { error } = await supabase
        .from("role_permissions")
        .upsert(targets.map((a) => ({ role: role as never, action: a.key, allowed })));
      if (error) toast.error(error.message);
      refresh();
    } finally {
      setBulkRole(null);
    }
  }

  async function bulkAssignAllCoursesToRole(roleKey: string, roleLabel: string) {
    setAssigningRole(roleKey);
    try {
      const targetTenant = !isGlobal ? scope : activeTenantId || myTenant;
      const published = allCourses.filter(
        (c) => c.status === "published" && (!targetTenant || c.tenant_id === targetTenant),
      );
      if (!published.length) {
        toast.info("No hay cursos publicados disponibles en esta cuenta para asignar.");
        return;
      }
      const courseIds = published.map((c) => c.id);
      const { data: existing, error: exErr } = await supabase
        .from("course_assignments")
        .select("course_id, campaign_id, role")
        .in("course_id", courseIds)
        .eq("role", roleKey as never);
      if (exErr) {
        toast.error(exErr.message);
        return;
      }
      const existingSet = new Set((existing ?? []).map((e) => `${e.course_id}:${e.campaign_id ?? ""}`));
      const toInsert = published
        .filter((c) => !existingSet.has(`${c.id}:${c.campaign_id ?? ""}`))
        .map((c) => ({
          course_id: c.id,
          role: roleKey as never,
          campaign_id: c.campaign_id ?? null,
          user_id: null,
          due_at: null,
        }));

      if (!toInsert.length) {
        toast.info(`El rol «${roleLabel}» ya tiene asignados todos los ${published.length} cursos publicados.`);
        return;
      }

      const { error } = await supabase.from("course_assignments").insert(toInsert);
      if (error) {
        toast.error(error.message);
        return;
      }
      qc.invalidateQueries({ queryKey: ["assignments"] });
      qc.invalidateQueries({ queryKey: ["people"] });
      qc.invalidateQueries({ queryKey: ["my-learning"] });
      toast.success(`Se asignaron ${toInsert.length} curso${toInsert.length === 1 ? "" : "s"} al rol «${roleLabel}».`);
    } finally {
      setAssigningRole(null);
    }
  }

  async function restoreRoleToGlobal(role: string) {
    if (isGlobal) return;
    setBulkRole(role);
    try {
      const customKeys = g.items.filter((a) => !!override(role, a.key));
      for (const a of customKeys) {
        const { error } = await supabase.rpc("set_tenant_permission", {
          _tenant: scope,
          _role: role as never,
          _action: a.key,
          _allowed: null as unknown as boolean,
        });
        if (error) {
          toast.error(`${a.label}: ${error.message}`);
          break;
        }
      }
      toast.success("Permisos restaurados a la plantilla global");
      refresh();
    } finally {
      setBulkRole(null);
    }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.rpc("create_role", { _label: newRole });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Rol "${newRole}" creado. Ahora marca sus permisos.`);
    setNewRole("");
    refresh();
  }

  async function confirmRemove() {
    if (!deleteTarget) return;
    const { error } = await supabase.rpc("delete_role", { _key: deleteTarget.key });
    if (error) {
      toast.error(error.message);
      setDeleteTarget(null);
      return;
    }
    toast.success("Rol eliminado");
    setDeleteTarget(null);
    refresh();
  }

  const visibleRoles = roles.filter((r) => r.key !== "owner" || me?.isOwner);

  return (
    <div>
      <PageHead
        eyebrow="Roles y accesos"
        title="Permisos por rol"
        sub="Cada casilla se guarda al instante. El súper administrador conserva permisos de gestión, pero puedes definir qué roles reciben cursos."
      >
        <form onSubmit={create} className="flex flex-wrap gap-2">
          <input
            value={newRole}
            onChange={(e) => setNewRole(e.target.value)}
            maxLength={60}
            placeholder="Nombre del nuevo rol"
            className="h-10 w-52 rounded-xl border border-border bg-card px-3 text-sm"
          />
          <Button disabled={busy || newRole.trim().length < 2}>
            <Plus className="h-4 w-4" /> Crear rol
          </Button>
        </form>
      </PageHead>

      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-card p-4 text-sm shadow-soft">
        <label htmlFor="perm-scope" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Ámbito
        </label>
        {me?.isSuper ? (
          <select
            id="perm-scope"
            value={scope}
            onChange={(e) => setScope(e.target.value)}
            className="h-10 rounded-xl border border-border bg-background px-3 text-xs font-medium"
          >
            <option value="global">Plantilla global (todas las cuentas sin ajuste propio)</option>
            {tenants.map((t) => (
              <option key={t.id} value={t.id}>
                Cuenta: {t.name}
              </option>
            ))}
          </select>
        ) : (
          <span className="rounded-full bg-mint px-3 py-1 text-xs font-semibold text-primary">Solo tu cuenta</span>
        )}
        <small className="text-xs text-muted-foreground">
          {isGlobal
            ? "Aplica a todas las cuentas que no tengan ajuste propio."
            : "Las celdas resaltadas tienen personalización propia de esta cuenta."}
        </small>
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        {GROUPS.map((x, i) => (
          <button
            key={x.id}
            onClick={() => setGroup(i)}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold transition ${
              i === group
                ? "bg-primary text-primary-foreground shadow-xs"
                : "border border-border bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            {x.id === "course_assignment" && <BookOpenCheck className="h-3.5 w-3.5" />}
            {x.title}
          </button>
        ))}
      </div>
      <p className="mb-4 text-xs text-muted-foreground">{g.hint}</p>

      {isCourseTab && (
        <div className="mb-4 flex flex-wrap items-start gap-3 rounded-2xl border border-primary/20 bg-mint/45 p-4 text-xs text-foreground">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="font-semibold text-deep">
              Separación entre gestión y formación personal
            </p>
            <p className="text-muted-foreground">
              Cuando un rol tiene desactivadas las casillas de recepción, los cursos nuevos <b>no aparecen</b> en su
              bandeja de <i>Página principal</i>, <i>Mi aprendizaje</i> ni <i>Repaso</i>, pero sigue pudiendo crearlos,
              revisarlos y administrarlos en <i>Cursos y quizzes</i>. Usa el botón <b>Asignar todos</b> para asignar
              masivamente los cursos publicados de la cuenta a cualquier rol operativo.
            </p>
            {!hasCourseMatrixInDb && (
              <p className="mt-1 flex items-center gap-1.5 text-[11px] font-medium text-warning-foreground">
                <Info className="h-3.5 w-3.5 shrink-0" />
                Mostrando valores recomendados. Aplica la migración <code>0040_brand_marks_and_course_assignment_perms.sql</code> para persistir cambios en esta pestaña.
              </p>
            )}
          </div>
        </div>
      )}

      <div className="max-h-[68vh] overflow-auto rounded-2xl border border-border bg-card shadow-soft">
        <table className="w-full text-left text-[13px]">
          <thead className="sticky top-0 z-20 bg-band text-[11px] uppercase tracking-wider text-muted-foreground shadow-xs">
            <tr>
              <th className="sticky left-0 z-30 bg-band px-5 py-3.5">Rol</th>
              {g.items.map((a) => (
                <th key={a.key} className="min-w-[100px] px-2.5 py-3.5 text-center leading-tight">
                  {a.label}
                </th>
              ))}
              <th className="px-3 py-3.5 text-center">Acciones</th>
              <th className="px-3 py-3.5" />
            </tr>
          </thead>
          <tbody>
            {visibleRoles.map((r) => {
              const isExecRole = r.key === "super_admin" || r.key === "owner";
              const isRowBusy = bulkRole === r.key || assigningRole === r.key;
              const hasCustom = !isGlobal && g.items.some((a) => !!override(r.key, a.key));
              const canEditExecReceive = isCourseTab && !!me?.isSuper;
              return (
                <tr key={r.key} className="border-t border-border transition-colors hover:bg-band/45">
                  <td className="sticky left-0 z-10 bg-card px-5 py-3.5 font-semibold">
                    <div className="flex flex-wrap items-center gap-2">
                      <span>{r.label}</span>
                      {isExecRole && isCourseTab && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                          solo gestión por defecto
                        </span>
                      )}
                      {!r.is_system && (
                        <span className="rounded-full bg-mint px-2 py-0.5 text-[10px] font-semibold text-primary">
                          custom
                        </span>
                      )}
                    </div>
                  </td>
                  {g.items.map((a) => {
                    const receiveAct = isReceiveAction(a.key);
                    const lockedForExec = isExecRole && !receiveAct;
                    const on = lockedForExec ? true : effective(r.key, a.key);
                    const custom = !isGlobal && !!override(r.key, a.key);
                    const disabled = isRowBusy || lockedForExec || (isExecRole && receiveAct && !me?.isSuper);
                    return (
                      <td
                        key={a.key}
                        title={custom ? "Personalizado en esta cuenta" : undefined}
                        className={`px-2.5 py-3.5 text-center ${custom ? "bg-mint/55" : ""}`}
                      >
                        <input
                          type="checkbox"
                          aria-label={`${r.label}: ${a.label}`}
                          className="h-4 w-4 cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-60"
                          checked={on}
                          disabled={disabled}
                          onChange={(e) => toggle(r.key, a.key, e.target.checked)}
                        />
                      </td>
                    );
                  })}
                  <td className="whitespace-nowrap px-3 py-3.5 text-center">
                    {(!isExecRole || canEditExecReceive) &&
                      (isRowBusy ? (
                        <Loader2 className="mx-auto h-4 w-4 animate-spin text-primary" />
                      ) : (
                        <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold">
                          <button
                            onClick={() => setAll(r.key, true)}
                            className="rounded-md bg-mint px-2 py-0.5 text-primary hover:bg-primary hover:text-white"
                          >
                            sí
                          </button>
                          <button
                            onClick={() => setAll(r.key, false)}
                            className="rounded-md bg-muted px-2 py-0.5 text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
                          >
                            no
                          </button>
                          {isCourseTab && !isExecRole && (
                            <button
                              onClick={() => bulkAssignAllCoursesToRole(r.key, r.label)}
                              title="Asignar todos los cursos publicados de esta cuenta a este rol"
                              className="inline-flex items-center gap-1 rounded-md border border-primary/25 bg-card px-2 py-0.5 text-primary hover:bg-mint"
                            >
                              <BookOpenCheck className="h-3 w-3" /> Asignar todos
                            </button>
                          )}
                          {hasCustom && (
                            <button
                              onClick={() => restoreRoleToGlobal(r.key)}
                              title="Restaurar a plantilla global"
                              className="grid h-6 w-6 place-items-center rounded-md border border-border text-muted-foreground hover:text-primary"
                            >
                              <RotateCcw className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      ))}
                  </td>
                  <td className="px-3 py-3.5">
                    {!r.is_system && (
                      <button
                        onClick={() => setDeleteTarget({ key: r.key, label: r.label })}
                        aria-label={`Eliminar rol ${r.label}`}
                        className="grid h-8 w-8 place-items-center rounded-full text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="¿Eliminar rol personalizado?"
        description={deleteTarget ? `Se eliminará el rol «${deleteTarget.label}».` : undefined}
        confirmLabel="Eliminar rol"
        destructive
        onConfirm={confirmRemove}
      />
    </div>
  );
}
