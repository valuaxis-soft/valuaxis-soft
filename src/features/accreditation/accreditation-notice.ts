import { printsWith } from "@/features/valuations/services/print-version";
import { gradeProblem, type AcademicGrade, type AccreditationStatus } from "./accreditation-rules";

/**
 * The notice every document of an unaccredited issuer prints, word for word
 * as the Terms (4.2) and the lawyer's matrix (1.7) of 9 Dec 2026 write it:
 * «Aviso: Documento sin validez oficial.» and the text after it. Not stored
 * with the valuation: it is added when the document is drawn, so nobody can
 * edit or hide it.
 */
export const UNACCREDITED_NOTICE_TITLE = "Aviso: Documento sin validez oficial.";
export const UNACCREDITED_NOTICE_BODY =
  "El presente documento constituye únicamente una estimación u opinión de valor, debido a que no se ha acreditado ante la plataforma una cédula profesional de especialidad, maestría o doctorado en valuación que respalde la facultad de su emisor para realizar avalúos. Por lo tanto, carece de validez oficial y no deberá considerarse como un avalúo certificado ni como una determinación acreditada del valor de mercado del bien sujeto.";

/** The notice as documents concluded before print rule 8 print it (Álvaro and his lawyer, Oct 2026). */
const ISSUED_NOTICE = {
  title: "AVISO: DOCUMENTO SIN VALIDEZ OFICIAL",
  body: "El presente documento constituye únicamente una estimación u opinión de valor, debido a que no se ha acreditado una cédula profesional o registro oficial vigente que respalde la facultad de su emisor para realizar avalúos. Por lo tanto, carece de validez oficial y no deberá considerarse como un avalúo certificado ni como una determinación acreditada del valor de mercado del bien sujeto.",
};

/** The notice a document with the print rules of `version` prints: the current one, or the one it was concluded with. */
export function unaccreditedNoticeText(version: number): { title: string; body: string } {
  return printsWith(version, 8) ? { title: UNACCREDITED_NOTICE_TITLE, body: UNACCREDITED_NOTICE_BODY } : ISSUED_NOTICE;
}

/**
 * Who issues a valuation: its responsible user (the appraiser in charge) or,
 * when it has none, the user who created it. The signatures typed in the
 * carátula are free text, not accounts, so they do not count.
 */
export function valuationIssuerUserId(valuation: { IdUsuarioResponsable: number | null; IdUsuarioCreador: number }) {
  return valuation.IdUsuarioResponsable ?? valuation.IdUsuarioCreador;
}

/**
 * The notice prints whenever the issuer is not ACREDITADO (no row, in review,
 * rejected or revoked), and for an accredited issuer whose recorded grade is
 * not a specialty, master's or doctorate in valuation. An account accredited
 * before the grade was recorded (no grade: «pendiente de confirmar nivel»)
 * keeps printing as it did until the reviewer confirms it; what to do with
 * them is the client's decision (WA-03).
 */
export function requiresUnaccreditedNotice(issuerStatus: AccreditationStatus | null | undefined, grade: AcademicGrade | null = null) {
  if (issuerStatus !== "ACREDITADO") return true;
  return grade !== null && gradeProblem(grade) !== null;
}

/** The sections, besides the carátula, that always carry the notice. */
export const NOTICE_SECTION_KEYS = ["CONSIDERACIONES", "CONCLUSIONES"] as const;
