import { emailButton, emailDocument, emailPlainLink, emailTextFooter } from "./email-layout";
import { escapeHtml } from "./escape-html";

/**
 * «Nueva solicitud de acreditación»: for the operator (OPERATOR_EMAILS), each
 * time a constancia goes to review (docs/ACREDITACION.md). Only who asked and
 * where to resolve it: never the CURP nor the SEP link, which the operator
 * opens from the person's page.
 */
export type AccreditationRequestNoticeContent = {
  requesterName: string;
  requesterEmail: string;
  requestedAt: Date;
  reviewUrl: string;
};

const dayAndTime = (date: Date) =>
  new Intl.DateTimeFormat("es-MX", { dateStyle: "long", timeStyle: "short", timeZone: "America/Mexico_City" }).format(date);

export const buildAccreditationRequestNoticeSubject = (input: AccreditationRequestNoticeContent) =>
  `Nueva solicitud de acreditación de ${input.requesterName || input.requesterEmail} · Valuaxis Soft`;

const lines = (input: AccreditationRequestNoticeContent) => [
  `${input.requesterName || "Una persona"} (${input.requesterEmail}) subió su Constancia de Situación Profesional el ${dayAndTime(input.requestedAt)} y quedó en revisión.`,
  "Le dijimos que la revisión toma normalmente unas horas y como máximo 24 horas hábiles. Ábrela, verifica la constancia en la SEP y apruébala o recházala desde su página.",
];

export function buildAccreditationRequestNoticeText(input: AccreditationRequestNoticeContent) {
  return ["Hola,", "", ...lines(input).flatMap((line) => [line, ""]), "Revisar la solicitud:", input.reviewUrl, ...emailTextFooter()].join("\n");
}

export function buildAccreditationRequestNoticeHtml(input: AccreditationRequestNoticeContent) {
  return emailDocument(buildAccreditationRequestNoticeSubject(input), [
    "<p>Hola,</p>",
    ...lines(input).map((line) => `<p>${escapeHtml(line)}</p>`),
    emailButton("Revisar la solicitud", input.reviewUrl),
    emailPlainLink(input.reviewUrl),
  ]);
}
