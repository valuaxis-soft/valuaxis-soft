/**
 * What every system email shares: a complete HTML document (a mail with no
 * head, no identity and only a bare link scores as junk), the logo served from
 * our own domain with its text alternative, and a footer that says who sends
 * it, where to reply and where the privacy notice is. The dictamen does not
 * use it: it leaves in the firm's name.
 */
import { getPublicAppUrl } from "@/lib/public-url";
import { escapeHtml } from "./escape-html";

const EMAIL_LOGO = { path: "/brand/valuaxis-correo.png", width: 180, height: 57 } as const;

/** Our own address, or null where APP_URL is not set (the email still goes, without the logo). */
function appUrl() {
  try {
    return getPublicAppUrl();
  } catch {
    return null;
  }
}

const replyTo = () => process.env.EMAIL_REPLY_TO?.trim() || null;

/** Who sends the email, for the end of its plain-text part. */
export function emailTextFooter() {
  const url = appUrl();
  const contact = replyTo();
  return [
    "",
    "--",
    `Valuaxis Soft${url ? ` · ${new URL(url).host}` : ""}`,
    ...(contact ? [`¿Dudas? Escríbenos a ${contact} o responde a este correo.`] : []),
    ...(url ? [`Aviso de privacidad: ${url}/legal/privacidad-integral`] : []),
  ];
}

/** A link that looks like a button; plain HTML that Outlook also draws. */
export function emailButton(label: string, url: string) {
  return [
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0"><tr>',
    '<td bgcolor="#0b5bd3" style="border-radius:8px">',
    `<a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 24px;font-family:Arial,sans-serif;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none">${escapeHtml(label)}</a>`,
    "</td></tr></table>",
  ].join("");
}

/** The address of a button, in full, for the mail programs that hide links. */
export const emailPlainLink = (url: string) =>
  `<p style="font-size:13px;color:#6b7280">Si el botón no funciona, copia y pega este enlace en tu navegador:<br><span style="word-break:break-all">${escapeHtml(url)}</span></p>`;

/** `body` is HTML already escaped by each template. */
export function emailDocument(title: string, body: string[]) {
  const url = appUrl();
  const contact = replyTo();
  const site = url ? ` · <a href="${escapeHtml(url)}" style="color:#6b7280">${escapeHtml(new URL(url).host)}</a>` : "";
  const logo = url
    ? `<tr><td style="padding:28px 32px 8px"><img src="${escapeHtml(url + EMAIL_LOGO.path)}" width="${EMAIL_LOGO.width}" height="${EMAIL_LOGO.height}" alt="Valuaxis Soft" style="display:block;border:0;font-family:Arial,sans-serif;font-size:20px;font-weight:bold;color:#0b2545"></td></tr>`
    : "";
  return [
    "<!doctype html>",
    '<html lang="es">',
    `<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title></head>`,
    '<body style="margin:0;padding:0;background-color:#f4f6f8">',
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f6f8"><tr><td align="center" style="padding:24px 12px">',
    '<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="width:100%;max-width:560px;border-radius:12px">',
    logo,
    '<tr><td style="padding:8px 32px 24px;font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#1f2937">',
    ...body,
    "</td></tr>",
    '<tr><td style="padding:16px 32px 28px;border-top:1px solid #e5e7eb;font-family:Arial,sans-serif;font-size:12px;line-height:1.5;color:#6b7280">',
    `Valuaxis Soft${site}`,
    contact ? `<br>¿Dudas? Escríbenos a <a href="mailto:${escapeHtml(contact)}" style="color:#6b7280">${escapeHtml(contact)}</a> o responde a este correo.` : "",
    url ? `<br><a href="${escapeHtml(url)}/legal/privacidad-integral" style="color:#6b7280">Aviso de privacidad</a>` : "",
    "</td></tr></table>",
    "</td></tr></table>",
    "</body>",
    "</html>",
  ].join("");
}
