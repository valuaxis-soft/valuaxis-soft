/**
 * The firm's defaults: the validity a new valuation gets and its folio prefix.
 */

export const DEFAULT_FOLIO_PREFIX = "VLO";

const FOLIO_PADDING = 4;

/** VLO + 12 = VLO-0012. */
export function formatValuationFolio(prefix: string, consecutive: number) {
  return `${prefix}-${String(consecutive).padStart(FOLIO_PADDING, "0")}`;
}

/** Letters and digits only, uppercase: it becomes part of every folio (VLO-0001). */
export const normalizeFolioPrefix = (value: string) => value.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");

/**
 * Adds calendar months to a YYYY-MM-DD date, clamping to the month's last day
 * (31 Aug + 6 months = 28 or 29 Feb). Returns YYYY-MM-DD.
 */
export function addMonthsToIsoDate(isoDate: string, months: number) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, 10);
}

/** Today in Mexico City as YYYY-MM-DD, whatever the server's time zone. */
export const todayInMexico = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(now);

/**
 * The RFC as kept: capitals, without the spaces, dashes and dots it is often
 * written with («ABC-010101-XY1»). Optional (video 10.1): empty is none.
 */
export const normalizeRfc = (value: string) => value.toUpperCase().replace(/[\s.-]/g, "");

/**
 * Whether it has the form of an RFC: 3 letters (moral) or 4 (física), 6
 * digits and 3 of homoclave; the generic ones (XAXX010101000, XEXX010101000)
 * too. Only a warning: a firm may write the one it prints, or none.
 */
export const looksLikeRfc = (value: string) => /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(normalizeRfc(value));
