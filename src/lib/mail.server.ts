// Minimal SMTP sender (AWS SES compatible) over Node TLS, no extra dependencies.
// Config: platform_settings.email (owner, editable in Plataforma) with .env SMTP_* as fallback.
import tls from "node:tls";
import net from "node:net";
import { randomUUID } from "node:crypto";

export type MailConfig = {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  fromName: string;
};
export type Mail = { to: string; subject: string; html: string; text: string };

export async function loadMailConfig(): Promise<MailConfig> {
  const env = {
    host: process.env["SMTP_HOST"] ?? "",
    port: Number(process.env["SMTP_PORT"] ?? 465),
    user: process.env["SMTP_USER"] ?? "",
    pass: process.env["SMTP_PASS"] ?? "",
    from: process.env["SMTP_FROM"] ?? "",
    fromName: process.env["SMTP_FROM_NAME"] ?? "Campus Vivo · Convertia",
  };
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("platform_settings")
      .select("value")
      .eq("key", "email")
      .maybeSingle();
    const v = (data?.value ?? {}) as Partial<Record<keyof MailConfig, string | number>> & {
      enabled?: boolean;
    };
    if (v.enabled === false) throw new Error("El envío de correos está desactivado en Plataforma");
    return {
      host: String(v.host || env.host),
      port: Number(v.port || env.port),
      user: String(v.user || env.user),
      pass: String(v.pass || env.pass),
      from: String(v.from || env.from),
      fromName: String(v.fromName || env.fromName),
    };
  } catch (e) {
    if (e instanceof Error && /desactivado/.test(e.message)) throw e;
    return env;
  }
}

const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const wrap76 = (s: string) => s.replace(/.{1,76}/g, (m) => m + "\r\n");
const encodeHeader = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);

function buildMessage(cfg: MailConfig, mail: Mail) {
  const boundary = `cv-${randomUUID()}`;
  const domain = cfg.from.split("@")[1] ?? "localhost";
  return [
    `From: ${encodeHeader(cfg.fromName)} <${cfg.from}>`,
    `To: <${mail.to}>`,
    `Subject: ${encodeHeader(mail.subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${randomUUID()}@${domain}>`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrap76(b64(mail.text)),
    `--${boundary}`,
    "Content-Type: text/html; charset=utf-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrap76(b64(mail.html)),
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

/** Sends one message; throws with the SMTP server's reply when it fails. */
export async function sendMail(mail: Mail, cfg?: MailConfig): Promise<string> {
  const c = cfg ?? (await loadMailConfig());
  if (!c.host || !c.user || !c.pass || !c.from)
    throw new Error("El correo (SMTP) no está configurado");
  if (!/^[^\s@<>]+@[^\s@<>]+$/.test(mail.to)) throw new Error("Destinatario inválido");

  let socket: tls.TLSSocket | net.Socket =
    c.port === 465
      ? tls.connect({ host: c.host, port: c.port, servername: c.host })
      : net.connect({ host: c.host, port: c.port });
  socket.setTimeout(20000);

  let buffer = "";
  let waiter: ((line: string) => void) | null = null;
  let failure: Error | null = null;
  const attach = (s: net.Socket) => {
    s.on("data", (d) => {
      buffer += d.toString("utf8");
      // A full reply ends with "NNN text\r\n" (no dash after the code).
      const lines = buffer.split("\r\n");
      const last = (lines.length > 1 ? lines[lines.length - 2] : "") ?? "";
      if (/^\d{3} /.test(last) && buffer.endsWith("\r\n")) {
        const w = waiter;
        waiter = null;
        buffer = "";
        w?.(last);
      }
    });
    s.on("error", (e) => {
      failure = e;
      const w = waiter;
      waiter = null;
      w?.("ERR " + e.message);
    });
    s.on("timeout", () => {
      failure = new Error("Tiempo de espera agotado con el servidor SMTP");
      s.destroy();
      const w = waiter;
      waiter = null;
      w?.("ERR timeout");
    });
  };
  attach(socket);
  const reply = () =>
    new Promise<string>((res) => {
      waiter = res;
    });
  const expect = async (code: string, send?: string) => {
    const r = reply();
    if (send !== undefined) socket.write(send + "\r\n");
    const line = await r;
    if (failure || !line.startsWith(code)) throw new Error(`SMTP: ${line.replace(/^ERR /, "")}`);
    return line;
  };

  try {
    await expect("220");
    await expect("250", "EHLO campus-vivo");
    if (c.port !== 465) {
      await expect("220", "STARTTLS");
      socket.removeAllListeners("data");
      socket = tls.connect({ socket: socket as net.Socket, servername: c.host });
      attach(socket);
      await new Promise<void>((res, rej) => {
        (socket as tls.TLSSocket).once("secureConnect", () => res());
        socket.once("error", rej);
      });
      await expect("250", "EHLO campus-vivo");
    }
    await expect("334", "AUTH LOGIN");
    await expect("334", b64(c.user));
    await expect("235", b64(c.pass));
    await expect("250", `MAIL FROM:<${c.from}>`);
    await expect("250", `RCPT TO:<${mail.to}>`);
    await expect("354", "DATA");
    // Dot-stuffing: lines starting with "." get an extra dot.
    const body = buildMessage(c, mail).replace(/\r\n\./g, "\r\n..");
    const id = await expect("250", body + "\r\n.");
    socket.write("QUIT\r\n");
    return id;
  } finally {
    socket.end();
  }
}
