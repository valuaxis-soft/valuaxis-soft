import { emailButton, emailDocument, emailPlainLink, emailTextFooter } from "./email-layout";
import { escapeHtml } from "./escape-html";

export type VerificationEmailContent = {
  name: string;
  verificationUrl: string;
  /** The firm the person joins on confirming, when the account came from an invitation. */
  joinsTeam?: string | null;
};

const joins = (team: string | null | undefined) => (team ? `Al confirmarlo entras al equipo de ${team}.` : null);

export function buildVerificationEmailText(input: VerificationEmailContent) {
  const team = joins(input.joinsTeam);
  return [
    `Hola ${input.name || "usuario"},`,
    "",
    "Confirma tu correo en Valuaxis Soft para terminar la configuración de tu cuenta, abriendo este enlace:",
    input.verificationUrl,
    "",
    ...(team ? [team, ""] : []),
    "El enlace vence en 24 horas. Si no creaste esta cuenta, puedes ignorar este mensaje.",
    ...emailTextFooter(),
  ].join("\n");
}

export function buildVerificationEmailHtml(input: VerificationEmailContent) {
  const team = joins(input.joinsTeam);
  return emailDocument("Verifica tu correo en Valuaxis Soft", [
    `<p>Hola ${escapeHtml(input.name || "usuario")},</p>`,
    "<p>Confirma tu correo en Valuaxis Soft para terminar la configuración de tu cuenta.</p>",
    team ? `<p>${escapeHtml(team)}</p>` : "",
    emailButton("Verificar correo", input.verificationUrl),
    emailPlainLink(input.verificationUrl),
    "<p>El enlace vence en 24 horas. Si no creaste esta cuenta, puedes ignorar este mensaje.</p>",
  ]);
}
