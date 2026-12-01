import { emailButton, emailDocument, emailPlainLink, emailTextFooter } from "./email-layout";
import { escapeHtml } from "./escape-html";

export type TeamInvitationEmailContent = {
  organizationName: string;
  inviterName: string;
  roleLabel: string;
  inviteUrl: string;
  expiresAt: Date;
};

const formatDate = (date: Date) =>
  date.toLocaleDateString("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Mexico_City" });

/** Says who invites and to which firm, as the firm wrote its name; the sender already says «Valuaxis Soft». */
export function buildTeamInvitationEmailSubject(input: Pick<TeamInvitationEmailContent, "organizationName" | "inviterName">) {
  return `${input.inviterName} te invitó al equipo de ${input.organizationName}`;
}

const HOW_TO_JOIN =
  "Si todavía no tienes cuenta, el enlace te lleva a crearla con este correo; al verificarlo entras al equipo, sin más pasos. Si ya la tienes, inicia sesión y acepta la invitación.";

export function buildTeamInvitationEmailText(input: TeamInvitationEmailContent) {
  return [
    "Hola,",
    "",
    `${input.inviterName} te invitó a trabajar en el equipo de ${input.organizationName}, en Valuaxis Soft, con el rol de ${input.roleLabel}.`,
    "",
    "Acepta la invitación abriendo este enlace:",
    input.inviteUrl,
    "",
    HOW_TO_JOIN,
    `La invitación vence el ${formatDate(input.expiresAt)}. Si no la esperabas, puedes ignorar este mensaje.`,
    ...emailTextFooter(),
  ].join("\n");
}

export function buildTeamInvitationEmailHtml(input: TeamInvitationEmailContent) {
  const inviter = escapeHtml(input.inviterName);
  const organization = escapeHtml(input.organizationName);
  const role = escapeHtml(input.roleLabel);

  return emailDocument(buildTeamInvitationEmailSubject(input), [
    "<p>Hola,</p>",
    `<p>${inviter} te invitó a trabajar en el equipo de <strong>${organization}</strong>, en Valuaxis Soft, con el rol de <strong>${role}</strong>.</p>`,
    emailButton("Aceptar la invitación", input.inviteUrl),
    emailPlainLink(input.inviteUrl),
    `<p>${HOW_TO_JOIN}</p>`,
    `<p>La invitación vence el ${escapeHtml(formatDate(input.expiresAt))}. Si no la esperabas, puedes ignorar este mensaje.</p>`,
  ]);
}
