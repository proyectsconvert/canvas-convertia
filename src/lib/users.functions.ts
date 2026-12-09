import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Roles are configurable; the database (set_user_access) validates the role exists.
const ROLE = z.string().regex(/^[a-z0-9_]{2,60}$/);

const newUser = z.object({
  full_name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(8).max(72),
  role: ROLE,
  campaigns: z.array(z.string().uuid()).max(50),
  tenantId: z.string().uuid().optional(),
});

function friendly(msg: string) {
  if (/already|registered|exists/i.test(msg)) return "El correo ya existe";
  if (/weak|easy to guess|pwned/i.test(msg)) return "Contraseña muy común o filtrada; usa una más segura";
  return msg;
}

type Ctx = { supabase: any; userId: string };

async function assertAdmin(ctx: Ctx) {
  const { data, error } = await ctx.supabase.rpc("is_org_admin", { _user_id: ctx.userId });
  if (error || !data) throw new Error("No autorizado");
  const { data: sup } = await ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "super_admin" });
  return { isSuper: !!sup };
}

/** Caller may only touch a person whose every role is within the caller's own powers (F01/F05). */
async function assertOutranks(ctx: Ctx, target: string) {
  const vis = await ctx.supabase.rpc("can_view_user", { _viewer: ctx.userId, _target: target });
  if (!vis.data) throw new Error("Usuario de otra cuenta");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const roles = await supabaseAdmin.from("user_roles").select("role").eq("user_id", target);
  if (roles.error) throw new Error(roles.error.message);
  for (const r of roles.data) {
    const ok = await ctx.supabase.rpc("role_within", { _actor: ctx.userId, _role: r.role });
    if (ok.error || !ok.data) throw new Error("No puedes modificar a una persona con permisos superiores a los tuyos");
  }
  return roles.data.map((r: { role: string }) => r.role);
}

async function assertNotLastSuper(target: string, roles: string[]) {
  if (!roles.includes("super_admin")) return;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const r = await supabaseAdmin.from("user_roles").select("user_id").eq("role", "super_admin").neq("user_id", target);
  if (r.error) throw new Error(r.error.message);
  if (!r.data.length) throw new Error("Es el último súper administrador; asigna primero un relevo");
}

export const createUsers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ users: z.array(newUser).min(1).max(200) }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const { isSuper } = await assertAdmin(ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const results: { email: string; ok: boolean; error?: string }[] = [];
    for (const u of data.users) {
      if (u.role === "super_admin" && !isSuper) {
        results.push({ email: u.email, ok: false, error: "Solo el súper administrador asigna ese rol" });
        continue;
      }
      const campaigns = await ctx.supabase.from("campaigns").select("id,tenant_id").in("id",u.campaigns);
      if(campaigns.error || campaigns.data.length !== u.campaigns.length || new Set(campaigns.data.map((c: {tenant_id:string})=>c.tenant_id)).size > 1){results.push({email:u.email,ok:false,error:"Campañas no autorizadas o de distintas cuentas"});continue;}
      const callerProfile = await ctx.supabase.from("profiles").select("tenant_id").eq("id",ctx.userId).single();
      const campTenant = campaigns.data[0]?.tenant_id as string | undefined;
      // The account is chosen explicitly; admins are fixed to their own account, super can pick any.
      const tenantId = isSuper ? (u.tenantId ?? campTenant ?? callerProfile.data?.tenant_id) : callerProfile.data?.tenant_id;
      if (!tenantId) { results.push({ email: u.email, ok: false, error: "Elige la cuenta de la persona" }); continue; }
      if (campTenant && campTenant !== tenantId) { results.push({ email: u.email, ok: false, error: "Las campañas no pertenecen a la cuenta elegida" }); continue; }
      const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
        email: u.email,
        password: u.password,
        email_confirm: true,
        user_metadata: { full_name: u.full_name },
      });
      if (error || !created.user) {
        const msg = error?.message ?? "Error";
        results.push({ email: u.email, ok: false, error: friendly(msg) });
        continue;
      }
      const profileSave = await supabaseAdmin.from("profiles").update({tenant_id:tenantId, must_change_password:true}).eq("id",created.user.id);
      if(profileSave.error) { await supabaseAdmin.auth.admin.deleteUser(created.user.id); results.push({email:u.email,ok:false,error:profileSave.error.message}); continue; }
      const { error: accErr } = await ctx.supabase.rpc("set_user_access", { _target: created.user.id, _role: u.role, _campaigns: u.campaigns });
      if(accErr) await supabaseAdmin.auth.admin.deleteUser(created.user.id);
      results.push({ email: u.email, ok: !accErr, error: accErr?.message });
    }
    return { results };
  });

export const updateUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        userId: z.string().uuid(),
        full_name: z.string().trim().min(2).max(120),
        email: z.string().trim().toLowerCase().email().max(200),
        password: z.string().min(8).max(72).optional(),
        banned: z.boolean().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const { isSuper } = await assertAdmin(ctx);
    const targetRoles = data.userId === ctx.userId ? [] : await assertOutranks(ctx, data.userId);
    if (targetRoles.includes("super_admin") && !isSuper) throw new Error("No autorizado");
    if (data.banned) await assertNotLastSuper(data.userId, targetRoles);
    if (data.banned && data.userId === ctx.userId) throw new Error("No puedes desactivar tu propia cuenta");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const attrs: Record<string, unknown> = { email: data.email, email_confirm: true, user_metadata: { full_name: data.full_name } };
    if (data.password) attrs["password"] = data.password;
    if (data.banned !== undefined) attrs["ban_duration"] = data.banned ? "876000h" : "none";
    const { error } = await supabaseAdmin.auth.admin.updateUserById(data.userId, attrs);
    if (error) throw new Error(friendly(error.message));
    const { error: pErr } = await supabaseAdmin.from("profiles").update({ full_name: data.full_name, email: data.email }).eq("id", data.userId);
    if (pErr) throw new Error(pErr.message);
    return { ok: true };
  });

export const listUserStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as unknown as Ctx);
    const visible=await context.supabase.from("profiles").select("id");
    if(visible.error)throw visible.error;
    const visibleIds=new Set(visible.data.map(p=>p.id));
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const out: Record<string, { banned: boolean; lastSignIn: string | null }> = {};
    for (let page = 1; page <= 20; page++) {
      const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw new Error(error.message);
      for (const u of data.users) {
        if(!visibleIds.has(u.id))continue;
        const b = (u as { banned_until?: string | null }).banned_until;
        out[u.id] = { banned: !!b && new Date(b).getTime() > Date.now(), lastSignIn: u.last_sign_in_at ?? null };
      }
      if (data.users.length < 1000) break;
    }
    return out;
  });

export const deleteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const { data: can } = await ctx.supabase.rpc("has_permission", { _user_id: ctx.userId, _action: "delete_users" });
    const visibility = await ctx.supabase.rpc("can_view_user",{_viewer:ctx.userId,_target:data.userId});
    if(!visibility.data) throw new Error("Usuario de otra cuenta");
    if (!can) throw new Error("No tienes permiso para eliminar usuarios");
    if (data.userId === ctx.userId) throw new Error("No puedes eliminar tu propia cuenta");
    const [{ data: isSuper }, { data: targetSuper }] = await Promise.all([
      ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "super_admin" }),
      ctx.supabase.rpc("has_role", { _user_id: data.userId, _role: "super_admin" }),
    ]);
    if (targetSuper && !isSuper) throw new Error("Solo un súper administrador puede eliminar a otro súper administrador");
    const targetRoles = await assertOutranks(ctx, data.userId);
    await assertNotLastSuper(data.userId, targetRoles);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("campaign_members").delete().eq("user_id", data.userId);
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
