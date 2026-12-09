// Email templates (table layout + inline styles for Gmail/Outlook compatibility).

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );

type Shell = { appUrl: string; preheader: string; title: string; body: string };

function shell({ appUrl, preheader, title, body }: Shell) {
  const year = new Date().getFullYear();
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#050b0a;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#050b0a;background-image:radial-gradient(circle at 20% 0%,#0f3a2c 0%,#050b0a 55%);padding:32px 12px;">
<tr><td align="center">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;">
    <tr><td style="padding:0 0 18px 0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        <td><span style="display:inline-block;background:#ffffff;border-radius:10px;padding:8px 14px;"><img src="${appUrl}/convertia-logo.png" alt="Convertia" height="26" style="display:block;height:26px;border:0;"></span></td>
        <td align="right" style="font-family:'SFMono-Regular',Consolas,'Liberation Mono',monospace;font-size:11px;letter-spacing:2px;color:#3ddc97;">● SECURE&nbsp;CHANNEL</td>
      </tr></table>
    </td></tr>
    <tr><td style="background:#0b1513;border:1px solid #1d3b32;border-radius:18px;overflow:hidden;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
        <tr><td style="height:4px;background:#3ddc97;background-image:linear-gradient(90deg,#245341,#3ddc97,#7cf5c4,#245341);font-size:0;line-height:0;">&nbsp;</td></tr>
        <tr><td style="padding:34px 36px 30px 36px;font-family:Inter,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#d7efe6;">
          ${body}
        </td></tr>
      </table>
    </td></tr>
    <tr><td style="padding:20px 8px 0 8px;font-family:'SFMono-Regular',Consolas,monospace;font-size:11px;line-height:17px;color:#5f8277;text-align:center;">
      Campus Vivo · Convertia · ${year}<br>
      Mensaje automático: no respondas a este correo.<br>
      Información propiedad de Convertia. Uso o publicación no permitidos sin autorización expresa.
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

const terminal = (lines: string[]) => `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0;background:#03110c;border:1px solid #1d3b32;border-radius:12px;">
  <tr><td style="padding:10px 14px;border-bottom:1px solid #12291f;font-family:'SFMono-Regular',Consolas,monospace;font-size:10px;color:#5f8277;letter-spacing:1px;">
    <span style="color:#ff5f57;">●</span> <span style="color:#febc2e;">●</span> <span style="color:#28c840;">●</span>&nbsp;&nbsp;campus-vivo://auth
  </td></tr>
  <tr><td style="padding:14px 16px;font-family:'SFMono-Regular',Consolas,'Liberation Mono',monospace;font-size:12.5px;line-height:21px;color:#9fe8c9;">
    ${lines.join("<br>")}
  </td></tr>
</table>`;

const button = (href: string, label: string) => `
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 8px 0;"><tr>
  <td style="border-radius:999px;background:#3ddc97;background-image:linear-gradient(90deg,#3ddc97,#7cf5c4);box-shadow:0 0 24px rgba(61,220,151,.45);">
    <a href="${href}" style="display:inline-block;padding:15px 30px;font-family:Inter,'Segoe UI',Arial,sans-serif;font-size:15px;font-weight:700;color:#03110c;text-decoration:none;border-radius:999px;">${label} &rarr;</a>
  </td>
</tr></table>`;

export function recoveryEmail(p: {
  appUrl: string;
  name: string;
  email: string;
  link: string;
  requestedAt: Date;
}) {
  const when = p.requestedAt.toLocaleString("es-CO", {
    timeZone: "America/Bogota",
    dateStyle: "medium",
    timeStyle: "short",
  });
  const body = `
    <div style="font-family:'SFMono-Regular',Consolas,monospace;font-size:11px;letter-spacing:3px;color:#3ddc97;text-transform:uppercase;">// Protocolo de recuperación</div>
    <h1 style="margin:10px 0 8px 0;font-size:28px;line-height:34px;color:#ffffff;font-weight:800;">Restablece tu acceso</h1>
    <p style="margin:0 0 6px 0;font-size:15px;line-height:24px;color:#b9d6cb;">Hola <strong style="color:#ffffff;">${esc(p.name)}</strong>, recibimos una solicitud para cambiar la contraseña de tu cuenta en Campus Vivo.</p>
    ${terminal([
    `<span style="color:#5f8277;">$</span> auth.recovery --user <span style="color:#ffffff;">${esc(p.email)}</span>`,
    `<span style="color:#5f8277;">&gt;</span> solicitud recibida&nbsp;&nbsp;<span style="color:#ffffff;">${esc(when)}</span>`,
    `<span style="color:#5f8277;">&gt;</span> token&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;<span style="color:#3ddc97;">emitido · un solo uso · caduca pronto</span>`,
    `<span style="color:#5f8277;">&gt;</span> estado&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;<span style="color:#febc2e;">esperando nueva contraseña_</span>`,
  ])}
    ${button(p.link, "Crear nueva contraseña")}
    <p style="margin:18px 0 0 0;font-size:12px;line-height:19px;color:#7fa497;">¿El botón no funciona? Copia y pega este enlace en tu navegador:<br>
      <a href="${p.link}" style="color:#3ddc97;word-break:break-all;font-family:'SFMono-Regular',Consolas,monospace;font-size:11px;">${esc(p.link)}</a></p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:24px;"><tr>
      <td style="padding:14px 16px;background:#1b1607;border:1px solid #4a3b10;border-radius:12px;font-size:13px;line-height:20px;color:#f3d98b;">
        <strong>⚠ ¿No fuiste tú?</strong> Ignora este correo: tu contraseña actual sigue funcionando. Nunca compartas este enlace; Convertia jamás te pedirá tu contraseña.
      </td></tr></table>`;
  return {
    subject: "🔐 Restablece tu contraseña · Campus Vivo",
    html: shell({
      appUrl: p.appUrl,
      preheader: "Enlace seguro de un solo uso para crear tu nueva contraseña.",
      title: "Restablece tu contraseña",
      body,
    }),
    text: `Hola ${p.name},\n\nRecibimos una solicitud para cambiar la contraseña de tu cuenta (${p.email}) en Campus Vivo.\n\nCrea tu nueva contraseña aquí (enlace de un solo uso, caduca pronto):\n${p.link}\n\nSi no fuiste tú, ignora este correo: tu contraseña actual sigue funcionando.\n\nCampus Vivo · Convertia`,
  };
}

export function testEmail(p: { appUrl: string; to: string }) {
  const body = `
    <div style="font-family:'SFMono-Regular',Consolas,monospace;font-size:11px;letter-spacing:3px;color:#3ddc97;text-transform:uppercase;">// Diagnóstico SMTP</div>
    <h1 style="margin:10px 0 8px 0;font-size:26px;line-height:32px;color:#ffffff;font-weight:800;">Canal de correo operativo</h1>
    <p style="margin:0;font-size:15px;line-height:24px;color:#b9d6cb;">Si lees esto, Campus Vivo puede enviar correos de recuperación de contraseña.</p>
    ${terminal([
    `<span style="color:#5f8277;">$</span> smtp.ping --to <span style="color:#ffffff;">${esc(p.to)}</span>`,
    `<span style="color:#5f8277;">&gt;</span> handshake TLS&nbsp;&nbsp;<span style="color:#3ddc97;">ok</span>`,
    `<span style="color:#5f8277;">&gt;</span> autenticación&nbsp;<span style="color:#3ddc97;">ok</span>`,
    `<span style="color:#5f8277;">&gt;</span> entrega&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;<span style="color:#3ddc97;">ok_</span>`,
  ])}`;
  return {
    subject: "✅ Prueba de correo · Campus Vivo",
    html: shell({
      appUrl: p.appUrl,
      preheader: "Prueba de configuración SMTP de Campus Vivo.",
      title: "Prueba de correo",
      body,
    }),
    text: `Prueba de correo de Campus Vivo enviada a ${p.to}. El canal SMTP funciona.`,
  };
}
