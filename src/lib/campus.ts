import { queryOptions } from "@tanstack/react-query";
import { courseProgress, csvCell } from "@/lib/progress";
import { supabase } from "@/integrations/supabase/client";

export const ROLE_LABEL: Record<string, string> = {
  owner: "Owner",
  super_admin: "Súper administrador",
  admin: "Administrador",
  gerente: "Gerente",
  formador: "Formador",
  supervisor: "Supervisor",
  analista: "Analista",
  docente: "Docente",
  bo: "BO",
  asesor: "Asesor",
};
export const ROLES: string[] = Object.keys(ROLE_LABEL);

/** Roles are editable in the database; keep the shared label map and ordered list in sync. */
export function syncRoles(defs: { key: string; label: string }[]) {
  if (!defs.length) return;
  ROLES.splice(0, ROLES.length, ...defs.map((d) => d.key));
  for (const d of defs) ROLE_LABEL[d.key] = d.label;
}

export const rolesQuery = queryOptions({
  queryKey: ["roles"],
  queryFn: async () => {
    const res = await supabase.from("roles").select("*").order("sort").order("label");
    if (res.error) throw new Error(res.error.message);
    syncRoles(res.data);
    return res.data;
  },
});

/** Module (tab) access permissions. Página principal is always available. */
export const MODULES = [
  { key: "tab_aprendizaje", label: "Mi aprendizaje" },
  { key: "tab_campanas", label: "Campañas" },
  { key: "tab_recursos", label: "Mis recursos" },
  { key: "tab_contenidos", label: "Documentos" },
  { key: "tab_estudio", label: "Estudio de contenidos" },
  { key: "tab_creador", label: "Cursos y quizzes" },
  { key: "tab_certificaciones", label: "Certificaciones" },
  { key: "tab_reportes", label: "Reportes" },
  { key: "tab_dashboard", label: "Dashboard" },
  { key: "tab_usuarios", label: "Usuarios" },
  { key: "tab_permisos", label: "Permisos por rol" },
  { key: "tab_paises", label: "Países y cuentas" },
] as const;

export const USER_ACTIONS = [
  { key: "manage_users", label: "Crear y editar usuarios" },
  { key: "delete_users", label: "Eliminar usuarios" },
  { key: "manage_passwords", label: "Gestionar contraseñas (solicitudes y restablecer)" },
] as const;

export const ACTIONS = [
  { key: "upload", label: "Subir archivos" },
  { key: "generate", label: "Generar con IA" },
  { key: "create", label: "Crear" },
  { key: "edit", label: "Editar" },
  { key: "delete_content", label: "Eliminar contenidos" },
  { key: "publish", label: "Publicar / retirar" },
  { key: "assign", label: "Asignar" },
  { key: "sign_certificates", label: "Firmar certificados" },
  { key: "configure_campaign", label: "Configurar campañas y rutas" },
] as const;

export const COURSE_ASSIGNMENT_ACTIONS = [
  { key: "course_receive_assigned", label: "Recibir cursos asignados" },
  { key: "course_receive_institutional", label: "Recibir cursos institucionales" },
  { key: "course_receive_catalog", label: "Ver cursos en Mi aprendizaje y Repaso" },
  { key: "course_assign_roles", label: "Asignar cursos a múltiples roles" },
] as const;

export type CourseReceiveScope = "assigned" | "institutional" | "catalog";

/**
 * Determines whether a user's role should receive/view courses as a learner in
 * Página principal, Mi aprendizaje, and Repaso.
 * - Owner and Súper administrador default to FALSE (management/authoring only) unless
 *   explicitly enabled in Permisos por rol -> Asignación de cursos.
 * - Other roles default to TRUE unless explicitly turned off in Permisos por rol.
 */
export function canReceiveCourses(
  me: { isOwner: boolean; isSuper: boolean; permissions: Set<string>; hasCoursePermMatrix?: boolean } | undefined,
  scope: CourseReceiveScope = "catalog",
): boolean {
  if (!me) return false;
  const action = `course_receive_${scope}`;
  if (me.hasCoursePermMatrix) {
    return me.permissions.has(action);
  }
  // Pre-migration fallback: if the key is explicitly in permissions, respect it;
  // otherwise Owner and Super Admin are management-only and all other roles receive courses.
  if (me.permissions.has(action)) return true;
  return !(me.isOwner || me.isSuper);
}

export const KIND_LABEL: Record<string, string> = {
  course: "Curso",
  quiz: "Quiz",
  test: "Test",
  certification: "Certificación",
};

/** Unwrap a database response, surfacing failures to the page's error boundary instead of showing empty data. */
function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return (res.data ?? []) as T;
}

export const meQuery = queryOptions({
  queryKey: ["me"],
  // Revoked permissions reach open sessions within a minute or on returning to the tab; the server already denies them immediately.
  staleTime: 30_000,
  refetchInterval: 60_000,
  refetchOnWindowFocus: true,
  queryFn: async () => {
    const { data: s } = await supabase.auth.getSession();
    const user = s.session?.user;
    if (!user) throw new Error("Sesión expirada");
    const id = user.id;
    const [{ data: profile }, { data: roles }, { data: perms }, { data: roleDefs }, { data: coursePermProbe }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", id).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", id),
      supabase.rpc("my_permissions"),
      supabase.from("roles").select("*").order("sort").order("label"),
      supabase.from("role_permissions").select("action").eq("action", "course_receive_catalog").limit(1),
    ]);
    syncRoles(roleDefs ?? []);
    const roleList = (roles ?? []).map((r) => r.role as string);
    roleList.sort((a, b) => ROLES.indexOf(a) - ROLES.indexOf(b));
    const permissions = new Set<string>((perms as string[] | null) ?? []);
    const hasCoursePermMatrix = (coursePermProbe?.length ?? 0) > 0;
    const isOwner = roleList.includes("owner");
    const isSuper = isOwner || roleList.includes("super_admin");
    const isAdmin = permissions.has("manage_users");
    const isStaff = permissions.has("tab_reportes") || permissions.has("tab_dashboard") || isAdmin;
    return {
      id,
      email: user.email ?? "",
      profile,
      roles: roleList,
      permissions,
      hasCoursePermMatrix,
      isOwner,
      isSuper,
      isAdmin,
      isStaff,
      mustChangePassword: !!profile?.must_change_password,
    };
  },
});
export type Me = Awaited<ReturnType<NonNullable<typeof meQuery.queryFn>>>;

export const campaignsQuery = queryOptions({
  queryKey: ["campaigns"],
  queryFn: async () => {
    const [countries, campaigns] = await Promise.all([
      supabase.from("countries").select("*").eq("active", true).order("sort"),
      supabase.from("campaigns").select("*").eq("active", true).order("name"),
    ]);
    return { countries: must(countries), campaigns: must(campaigns) };
  },
});

export const modulesQuery = queryOptions({
  queryKey: ["campaign-modules"],
  queryFn: async () => must(await supabase.from("campaign_modules").select("*").order("position")),
});

/** The current person's own activity (staff can see more via RLS, but these pages only need their own). */
export const eventsQuery = queryOptions({
  queryKey: ["events"],
  queryFn: async () => {
    const { data: s } = await supabase.auth.getSession();
    const id = s.session?.user.id;
    if (!id) return [];
    return must(await supabase.from("learning_events").select("id, user_id, activity_key, points, created_at").eq("user_id", id).order("created_at", { ascending: false }));
  },
});

/** Courses the current user can see (RLS decides), with structure counts. */
export const coursesQuery = queryOptions({
  queryKey: ["courses"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("courses")
      .select("*, campaigns(name, active), course_modules(id, lessons(id)), quiz_questions(id)")
      .eq("is_template", false)
      .order("sort")
      .order("updated_at");
    if (error) throw error;
    // Archived campaigns are hidden everywhere, also for the super admin who can still read them.
    return (data ?? []).filter((c) => c.campaigns?.active !== false).map((c) => ({
      ...c,
      lessonIds: c.course_modules.flatMap((m) => m.lessons.map((l) => l.id)),
      questionCount: c.quiz_questions.length,
    }));
  },
});
/** Fixed-structure course templates of the visible accounts (editors only via RLS). */
export const courseTemplatesQuery = queryOptions({
  queryKey: ["courses", "templates"],
  queryFn: async () =>
    must(await supabase.from("courses").select("id, title, description, status, tenant_id, course_modules(id, lessons(id, video_url, title)), quiz_questions(id)").eq("is_template", true).order("title")),
});
export type CourseRow = Awaited<ReturnType<NonNullable<typeof coursesQuery.queryFn>>>[number];

export const myLearningQuery = (userId: string) =>
  queryOptions({
    queryKey: ["my-learning", userId],
    queryFn: async () => {
      const [progress, attempts, certs, assignments] = await Promise.all([
        supabase.from("lesson_progress").select("*").eq("user_id", userId),
        supabase.from("quiz_attempts").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
        supabase.from("certificates").select("*").eq("user_id", userId),
        supabase.from("course_assignments").select("*"),
      ]);
      return {
        progress: must(progress),
        attempts: must(attempts),
        certificates: must(certs),
        assignments: must(assignments),
      };
    },
  });

export const documentsQuery = queryOptions({
  queryKey: ["documents"],
  queryFn: async () =>
    must(
      await supabase.from("documents").select("*, campaigns(name, active)").order("created_at", { ascending: false }),
    ).filter((d) => d.campaigns?.active !== false),
});

export const certificateTemplatesQuery = queryOptions({
  queryKey: ["certificate-templates"],
  queryFn: async () => must(await supabase.from("certificate_templates").select("*").order("is_default", { ascending: false }).order("created_at")),
});

/** People visible to the current viewer, plus their learning data (RLS scopes everything). */
export const peopleQuery = queryOptions({
  queryKey: ["people"],
  queryFn: async () => {
    const [profiles, roles, members, progress, attempts, events, assignments] = await Promise.all([
      supabase.from("profiles").select("*").order("full_name"),
      supabase.from("user_roles").select("*"),
      supabase.from("campaign_members").select("*"),
      supabase.from("lesson_progress").select("*"),
      supabase.from("quiz_attempts").select("*").order("created_at", { ascending: false }),
      supabase.from("learning_events").select("user_id, points, activity_key"),
      supabase.from("course_assignments").select("*"),
    ]);
    return {
      profiles: must(profiles),
      roles: must(roles),
      members: must(members),
      progress: must(progress),
      attempts: must(attempts),
      events: must(events),
      assignments: must(assignments),
    };
  },
});

export async function recordActivity(userId: string, key: string, points: number) {
  const { error } = await supabase.from("learning_events").insert({ user_id: userId, activity_key: key, points });
  if (error && error.code !== "23505") throw error;
  return !error;
}

export function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "CV";
}

/** Is the course assigned to this person (directly, by role, or by campaign)? */
export function isAssignedTo(
  a: { user_id: string | null; role: string | null; campaign_id: string | null },
  userId: string,
  roles: string[],
  campaignIds: string[],
) {
  if (a.user_id) return a.user_id === userId;
  if (a.role) return roles.includes(a.role) && (!a.campaign_id || campaignIds.includes(a.campaign_id));
  return !!a.campaign_id && campaignIds.includes(a.campaign_id);
}

export function downloadCsv(name: string, rows: (string | number)[][]) {
  const csv = rows.map((r) => r.map(csvCell).join(",")).join("\n");
  const url = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

type People = Awaited<ReturnType<NonNullable<typeof peopleQuery.queryFn>>>;

/** One place for per-person learning metrics (used by Dashboard and Reportes). */
export function personStats(people: People, courses: CourseRow[]) {
  const published = courses.filter((c) => c.status === "published");
  return people.profiles.map((p) => {
    const roles = people.roles.filter((r) => r.user_id === p.id).map((r) => r.role as string);
    const campaignIds = people.members.filter((m) => m.user_id === p.id).map((m) => m.campaign_id);
    // Institutional courses only count for people of the same account (F19).
    const assigned = published.filter((c) => (c.is_institutional && (!c.tenant_id || c.tenant_id === p.tenant_id)) || people.assignments.some((a) => a.course_id === c.id && isAssignedTo(a, p.id, roles, campaignIds)));
    const done = new Set(people.progress.filter((x) => x.user_id === p.id).map((x) => x.lesson_id));
    const courseIds = new Set(courses.map(c => c.id));
    const attempts = people.attempts.filter((a) => a.user_id === p.id && courseIds.has(a.course_id));
    const passedIds = new Set(attempts.filter((a) => a.passed).map((a) => a.course_id));
    const failedIds = new Set(attempts.filter((a) => !a.passed && !passedIds.has(a.course_id)).map((a) => a.course_id));
    const units = assigned.reduce((t, c) => t + courseProgress(c, done, passedIds).units, 0);
    const doneUnits = assigned.reduce((t, c) => t + courseProgress(c, done, passedIds).done, 0);
    const now = Date.now();
    // One obligation per person-course; earliest due date wins; completed courses are never overdue (F20).
    const dueBy = new Map<string, number>();
    for (const a of people.assignments) {
      if (!courseIds.has(a.course_id) || !a.due_at || !isAssignedTo(a, p.id, roles, campaignIds)) continue;
      const t = new Date(a.due_at).getTime();
      dueBy.set(a.course_id, Math.min(dueBy.get(a.course_id) ?? t, t));
    }
    const overdue = [...dueBy].filter(([cid, t]) => {
      const c = courses.find((x) => x.id === cid);
      return t < now && !(c && courseProgress(c, done, passedIds).complete);
    }).length;
    return {
      profile: p,
      roles,
      campaignIds,
      assigned,
      attempts,
      progress: units ? Math.round((doneUnits / units) * 100) : 0,
      avg: attempts.length ? Math.round(attempts.reduce((s, a) => s + a.score, 0) / attempts.length) : null,
      passed: passedIds.size,
      failed: failedIds.size,
      overdue,
      xp: people.events.filter((e) => e.user_id === p.id && (!e.activity_key.startsWith("course:") || courseIds.has(e.activity_key.slice(7)))).reduce((s, e) => s + e.points, 0),
    };
  });
}
