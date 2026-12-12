/**
 * The support channels the platform shows (matrix 1.9; Términos y
 * condiciones 1.1, 9.2 and 16.1): the email, the WhatsApp number and the
 * hours of personal attention. The email and the hours are the ones the
 * Terms publish. The WhatsApp number comes from SUPPORT_WHATSAPP (server
 * env, read by the caller): while it is empty, the WhatsApp link is not shown
 * instead of a made-up number. Client-safe: no env access here.
 */
export const SUPPORT_EMAIL = "contacto@valuaxissoft.com";

/** Términos y condiciones 9.2: when a person answers. Literal. */
export const SUPPORT_HOURS = "Días hábiles, de las 10:00 a las 18:00 horas";

export type SupportContact = { email: string; whatsapp: { number: string; href: string } | null };

/** The channels to show, with the WhatsApp number only when it makes a valid link. */
export function supportContact(whatsapp: string | null | undefined): SupportContact {
  const number = whatsapp?.trim() ?? "";
  const href = number ? whatsappLink(number) : null;
  return { email: SUPPORT_EMAIL, whatsapp: href ? { number, href } : null };
}

/** wa.me wants the number with its country code and digits only: 10 Mexican digits take 52 in front. */
export function whatsappLink(number: string): string | null {
  const digits = number.replace(/\D/g, "");
  if (digits.length === 10) return `https://wa.me/52${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return `https://wa.me/${digits}`;
  return null;
}

export const SUPPORT_HREF = "/soporte";
export const OPERATOR_FAILURE_REPORTS_HREF = "/operador/fallas";
