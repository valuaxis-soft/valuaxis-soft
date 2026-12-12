/**
 * Paying one Avalúo Disponible at the moment it is needed (commercial
 * policies v2, section 4): «Generar nuevo avalúo» without balance, and the
 * conclusion of a trial valuation whose trial expired (2.3). Stripe sends the
 * browser back to the billing page, which credits the payment and returns to
 * where the user was. Pure: the client and the server share it.
 */

/** The code of the 409 that offers to pay now; `price` and `canPay` go with it. */
export const PAY_NOW_CODES = { create: "NO_CREDITS", expiredTrial: "EXPIRED_TRIAL_CHARGE" } as const;

/** The query parameter the billing page adds when it sends the browser back. */
export const PAY_RESULT_PARAM = "pago";

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const RETURN_PATHS = [new RegExp(`^/workspace\\?action=new(&plantilla=${UUID})?$`), new RegExp(`^/workspace\\?id=${UUID}$`)];

/** Only the two pages that pay now are a place to come back to: never an address from outside. */
export function safePayReturnPath(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 120) return null;
  return RETURN_PATHS.some((pattern) => pattern.test(value)) ? value : null;
}

export function withPayResult(path: string, result: "exito" | "pendiente" | "cancelado") {
  return `${path}${path.includes("?") ? "&" : "?"}${PAY_RESULT_PARAM}=${result}`;
}

/** What the 409 that offers to pay now carries besides its message. */
export type PayNowTerms = {
  /** One Avalúo Disponible with IVA (and the buyer's discount), in MXN; null when no price is published. */
  price: number | null;
  /** Whoever pressed can pay here (SUSCRIPCION_ADMINISTRAR and Stripe configured). */
  canPay: boolean;
};

export const formatPrice = (amount: number) =>
  amount.toLocaleString("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 2 });
