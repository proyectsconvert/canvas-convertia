import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ctx = { supabase: any; userId: string };

function appUrl() {
  const fromEnv = process.env["APP_URL"]?.trim().replace(/\/+$/, "");
  if (fromEnv) return fromEnv;
  try {
    return new URL(getRequest().url).origin;
  } catch {
    return "";
  }
}

async function logServerError(message: string, context: Record<string, unknown>) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("app_errors").insert({
      source: "server",
      message: message.slice(0, 1000),
      context: context as never,
      route: String(context["route"] ?? ""),
    });
  } catch {
    /* logging must never break the request */
  }
}

/**
 * Public: "forgot password". Always answers the same way (no account enumeration).
 * Records the request so admins see it in Contraseñas, and emails a one-time recovery link.
 */
export const requestPasswordReset = createServerFn({ method: "POST" })
  .validator((d: unknown) =>
    z.object({ email: z.string().trim().toLowerCase().email().max(200) }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: person } = await supabaseAdmin
      .from("profiles")
      .select("id, full_name, email, tenant_id")
      .eq("email", data.email)
      .maybeSingle();
    if (!person) return { ok: true };

    // At most 3 emails per person per hour; later requests still notify admins through the open request.
    const since = new Date(Date.now() - 3600_000).toISOString();
    const recent = await supabaseAdmin
      .from("password_reset_requests")
      .select("id", { count: "exact", head: true })
      .eq("user_id", person.id)
      .eq("source", "forgot")
      .gte("created_at", since);
    if ((recent.count ?? 0) >= 3) return { ok: true };

    const { data: req, error: reqErr } = await supabaseAdmin
      .from("password_reset_requests")
      .insert({
        user_id: person.id,
        email: data.email,
        tenant_id: person.tenant_id,
        source: "forgot",
      })
      .select("id")
      .single();
    if (reqErr) {
      await logServerError(`password request insert: ${reqErr.message}`, {
        route: "requestPasswordReset",
      });
      return { ok: true };
    }

    let emailError: string | null = null;
    try {
      const base = appUrl();
      if (!base) throw new Error("No se pudo determinar la URL pública (APP_URL)");
      const link = await supabaseAdmin.auth.admin.generateLink({
        type: "recovery",
        email: data.email,
      });
      const hashed = link.data?.properties?.hashed_token;
      if (link.error || !hashed) throw new Error(link.error?.message ?? "No se generó el enlace");
      const { recoveryEmail } = await import("@/lib/email-templates");
      const { sendMail } = await import("@/lib/mail.server");
      const mail = recoveryEmail({
        appUrl: base,
        name: person.full_name || data.email,
        email: data.email,
        link: `${base}/reset-password?token_hash=${encodeURIComponent(hashed)}&type=recovery`,
        requestedAt: new Date(),
      });
      await sendMail({ to: data.email, ...mail });
    } catch (e) {
      emailError = e instanceof Error ? e.message : String(e);
      await logServerError(`Correo de recuperación falló: ${emailError}`, {
        route: "requestPasswordReset",
        email: data.email,
      });
    }
    await supabaseAdmin
      .from("password_reset_requests")
      .update({
        email_status: emailError ? "failed" : "sent",
        email_error: emailError?.slice(0, 500) ?? null,
      })
      .eq("id", req.id);
    return { ok: true };
  });

/** Admins with "manage_passwords": set one temporary password for one or many people; they must change it on next login. */
export const adminResetPasswords = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z
      .object({
        userIds: z.array(z.string().uuid()).min(1).max(500),
        password: z.string().min(8).max(72).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const perm = await ctx.supabase.rpc("has_permission", {
      _user_id: ctx.userId,
      _action: "manage_passwords",
    });
    if (perm.error || !perm.data) throw new Error("No autorizado");
    let password = data.password;
    if (!password) {
      const d = await ctx.supabase.rpc("default_temp_password");
      if (d.error || !d.data) throw new Error("No se encontró la contraseña temporal");
      password = String(d.data);
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const results: { userId: string; ok: boolean; error?: string }[] = [];
    for (const id of [...new Set(data.userIds)]) {
      try {
        if (id === ctx.userId) throw new Error("Cambia tu propia contraseña desde tu perfil");
        const vis = await ctx.supabase.rpc("can_view_user", { _viewer: ctx.userId, _target: id });
        if (!vis.data) throw new Error("Usuario de otra cuenta");
        const roles = await supabaseAdmin.from("user_roles").select("role").eq("user_id", id);
        if (roles.error) throw new Error(roles.error.message);
        for (const r of roles.data) {
          const ok = await ctx.supabase.rpc("role_within", { _actor: ctx.userId, _role: r.role });
          if (ok.error || !ok.data) throw new Error("Tiene permisos superiores a los tuyos");
        }
        const upd = await supabaseAdmin.auth.admin.updateUserById(id, { password });
        if (upd.error)
          throw new Error(
            /weak|pwned|easy/i.test(upd.error.message)
              ? "Contraseña demasiado débil para el servidor"
              : upd.error.message,
          );
        await supabaseAdmin.from("profiles").update({ must_change_password: true }).eq("id", id);
        await supabaseAdmin
          .from("password_reset_requests")
          .update({
            status: "resolved",
            resolved_at: new Date().toISOString(),
            resolved_by: ctx.userId,
          })
          .eq("user_id", id)
          .eq("status", "pending");
        results.push({ userId: id, ok: true });
      } catch (e) {
        results.push({ userId: id, ok: false, error: e instanceof Error ? e.message : "Error" });
      }
    }
    return { results, password };
  });

/** Owner only: send a test email with the current SMTP configuration. */
export const sendTestEmail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) =>
    z.object({ to: z.string().trim().toLowerCase().email().max(200) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const ctx = context as unknown as Ctx;
    const own = await ctx.supabase.rpc("is_owner", { _user: ctx.userId });
    if (own.error || !own.data) throw new Error("No autorizado");
    const { testEmail } = await import("@/lib/email-templates");
    const { sendMail } = await import("@/lib/mail.server");
    try {
      const id = await sendMail({ to: data.to, ...testEmail({ appUrl: appUrl(), to: data.to }) });
      return { ok: true, reply: id };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await logServerError(`Prueba SMTP falló: ${msg}`, { route: "sendTestEmail" });
      throw new Error(msg);
    }
  });
