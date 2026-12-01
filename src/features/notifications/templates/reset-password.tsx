import { emailButton, emailDocument, emailPlainLink, emailTextFooter } from "./email-layout";
import { escapeHtml } from "./escape-html";

export function buildPasswordResetEmailText(input: { name: string; resetUrl: string }) {
  return [
    `Hola ${input.name || "usuario"},`,
    "",
    "Recibimos una solicitud para restablecer tu contraseña de Valuaxis Soft. Para hacerlo, abre este enlace:",
    input.resetUrl,
    "",
    "El enlace vence en una hora. Si no solicitaste este cambio, puedes ignorar este mensaje.",
    ...emailTextFooter(),
  ].join("\n");
}

export function buildPasswordResetEmailHtml(input: { name: string; resetUrl: string }) {
  return emailDocument("Restablece tu contraseña de Valuaxis Soft", [
    `<p>Hola ${escapeHtml(input.name || "usuario")},</p>`,
    "<p>Recibimos una solicitud para restablecer tu contraseña de Valuaxis Soft.</p>",
    emailButton("Restablecer contraseña", input.resetUrl),
    emailPlainLink(input.resetUrl),
    "<p>El enlace vence en una hora. Si no solicitaste este cambio, puedes ignorar este mensaje.</p>",
  ]);
}
