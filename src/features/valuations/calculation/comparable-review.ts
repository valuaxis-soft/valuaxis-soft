/**
 * The review of the comparables of a valuation ("revisión de fichas de
 * mercado"): the state the appraiser gives each one after opening its listing,
 * the checklist, and the warnings the system raises. The appraiser's
 * judgement rules: nothing here blocks or changes a calculation.
 */
import { formatDay, hasAddress, type ComparableAddress, type ComparableListingDetails } from "./comparable-card";
import { missingExchangeRate } from "./comparable-currency";
import type { ComparableValidity } from "./comparable-validity";
import { COMPARABLE_TYPES, isBuiltComparableType, type ComparableType } from "./market-types";

/**
 * The states of the review. VERIFICADO, stored before the listing's link was
 * told apart, reads «Verificado y vigente»: the stored values stay the same,
 * so no review changes its meaning.
 */
export const REVIEW_STATUSES = ["POR_REVISAR", "VERIFICADO", "VERIFICADO_NO_VIGENTE", "CON_OBSERVACIONES", "RECHAZADO"] as const;
export type BuiltInReviewStatus = (typeof REVIEW_STATUSES)[number];
/**
 * A state of the review: a built-in one or one the firm added («custom-…»,
 * V8.12: «la lista de los estados de revisión… la pueden editar»). Its key
 * never changes, so a review keeps reading after the list is edited.
 */
export type ReviewStatus = string;
export const REVIEW_STATUS_LABELS: Record<BuiltInReviewStatus, string> = {
  POR_REVISAR: "Sin revisar",
  VERIFICADO: "Verificado y vigente",
  VERIFICADO_NO_VIGENTE: "Verificado y no vigente",
  CON_OBSERVACIONES: "Con observaciones",
  RECHAZADO: "Rechazado",
};

/**
 * The colours a state can take: the five the review always had, and five
 * more of the app's palette (V8.13, 12:32: «definir el color de la
 * etiqueta»), all from the theme's tokens (docs/DISENO.md).
 */
export const REVIEW_TONES = ["gris", "verde", "azul", "ocre", "rojo", "violeta", "naranja", "celeste", "azul-vivo", "marino"] as const;
export type ReviewTone = (typeof REVIEW_TONES)[number];
export const REVIEW_TONE_LABELS: Record<ReviewTone, string> = {
  gris: "Gris", verde: "Verde", azul: "Azul", ocre: "Ocre", rojo: "Rojo",
  violeta: "Violeta", naranja: "Naranja", celeste: "Celeste", "azul-vivo": "Azul vivo", marino: "Marino",
};
const BUILT_IN_TONES: Record<BuiltInReviewStatus, ReviewTone> = {
  POR_REVISAR: "gris", VERIFICADO: "verde", VERIFICADO_NO_VIGENTE: "azul", CON_OBSERVACIONES: "ocre", RECHAZADO: "rojo",
};

/** A state of the firm's list: its key, its name and its colour. */
export type ReviewStatusItem = { key: string; label: string; tone: ReviewTone };

/** The list every firm starts with: the five states of before, with their names and colours. */
export const DEFAULT_REVIEW_STATUS_LIST: ReviewStatusItem[] = REVIEW_STATUSES.map((key) => ({ key, label: REVIEW_STATUS_LABELS[key], tone: BUILT_IN_TONES[key] }));

export const isBuiltInStatus = (key: string | null | undefined): key is BuiltInReviewStatus => (REVIEW_STATUSES as readonly string[]).includes(key ?? "");

/**
 * How a state reads and looks: as the firm's list says it today, else as it
 * was saved with the review (a state the firm deleted keeps its name on the
 * comparables that have it), else the built-in one, else its key.
 */
export function reviewStatusOf(
  key: string | null | undefined,
  list: readonly ReviewStatusItem[] | null | undefined,
  saved?: { statusLabel?: string | null; statusTone?: ReviewTone | null } | null,
): ReviewStatusItem {
  const status = key || "POR_REVISAR";
  const listed = list?.find((item) => item.key === status);
  if (listed) return listed;
  const tone = saved?.statusTone && (REVIEW_TONES as readonly string[]).includes(saved.statusTone) ? saved.statusTone : null;
  if (isBuiltInStatus(status)) return { key: status, label: saved?.statusLabel || REVIEW_STATUS_LABELS[status], tone: tone ?? BUILT_IN_TONES[status] };
  return { key: status, label: saved?.statusLabel || status, tone: tone ?? "ocre" };
}

/** Verified against its listing, whether the listing is still published or not. */
export const isVerifiedStatus = (status: ReviewStatus | null | undefined) => status === "VERIFICADO" || status === "VERIFICADO_NO_VIGENTE";

/**
 * The state after the appraiser marks or unmarks «El enlace sigue vigente»:
 * unmarked, the comparable was verified but its listing is gone («Verificado
 * y no vigente»); marked again, a verified comparable is «Verificado y
 * vigente». Marking the link alone does not verify a comparable nobody
 * reviewed yet (video 5.4: it jumped from «Sin revisar» to «vigente»). A
 * comparable with observations or rejected keeps its state: the link does
 * not undo that.
 */
export function statusAfterLinkCheck(status: ReviewStatus, linkValid: boolean): ReviewStatus {
  // A state of the firm's own is the appraiser's word: the link does not move it.
  if (status === "CON_OBSERVACIONES" || status === "RECHAZADO" || !isBuiltInStatus(status)) return status;
  if (!linkValid) return "VERIFICADO_NO_VIGENTE";
  return isVerifiedStatus(status) ? "VERIFICADO" : status;
}

/**
 * What the appraiser checks against the listing, in the order of the
 * competitor's review: the firm's checklist until its administrator changes it
 * in Despacho (comparable-review-checklist.ts). These keys keep their meaning:
 * «link» moves the state and «builtArea» is not shown for land.
 */
export const REVIEW_CHECKS = ["photo", "price", "landArea", "builtArea", "contact", "address", "link"] as const;
export type ReviewCheck = (typeof REVIEW_CHECKS)[number];
export const REVIEW_CHECK_LABELS: Record<ReviewCheck, string> = {
  photo: "La foto coincide con el anuncio",
  price: "El precio coincide",
  landArea: "Superficie de terreno",
  builtArea: "Superficie construida",
  contact: "Contacto del anunciante",
  address: "Dirección completa",
  link: "El enlace sigue vigente",
};
/** What a check means when its label alone is ambiguous, shown beside it in the review. */
export const REVIEW_CHECK_HINTS: Partial<Record<ReviewCheck, string>> = {
  link: "desmárcalo si el anuncio ya caducó",
};

/**
 * «Marcar todas»: every check shown, marked. With the link among them the
 * comparable is verified and its listing alive («Verificado y vigente»),
 * also when it was «Sin revisar»; observations and rejections stay.
 */
export function markAllChecks(
  checks: readonly string[], status: ReviewStatus,
): { checks: ReviewChecks; status: ReviewStatus } {
  const linkMarked = checks.includes("link") && isBuiltInStatus(status) && status !== "CON_OBSERVACIONES" && status !== "RECHAZADO";
  return {
    checks: Object.fromEntries(checks.map((check) => [check, true])),
    status: linkMarked ? "VERIFICADO" : status,
  };
}

/**
 * The comparables of the review grouped by type, in the order of the types
 * («Terrenos en venta», then «Inmuebles en venta»…), each group in the order
 * it came: land and buildings are not mixed in one list.
 */
export function groupByComparableType<T extends { type: ComparableType }>(rows: readonly T[], order: readonly ComparableType[]): Array<{ type: ComparableType; rows: T[] }> {
  return order
    .map((type) => ({ type, rows: rows.filter((row) => row.type === type) }))
    .filter((group) => group.rows.length > 0);
}

/**
 * The order of the markets in the review opened from one of them (V8.13,
 * 13:04: «lo primero que me debe de aparecer es lo que estoy abriendo…
 * después tendrán que venir estos otros»): that market, then the rest in
 * their usual order. Without one, the usual order.
 */
export function reviewMarketOrder(first?: ComparableType | null): ComparableType[] {
  return first ? [first, ...COMPARABLE_TYPES.filter((type) => type !== first)] : [...COMPARABLE_TYPES];
}

/** Each check of the firm's checklist by its key (a built-in one or one the firm added), marked or not. */
export type ReviewChecks = Partial<Record<string, boolean>>;

export type ComparableReviewDto = {
  status: ReviewStatus;
  /** The name and colour the state had when the review was saved: a state the firm renames or deletes keeps reading. */
  statusLabel?: string | null;
  statusTone?: ReviewTone | null;
  /** Each check marked; a check left out is not reviewed yet. */
  checks: ReviewChecks;
  /**
   * The name each check had when the review was saved, so a review stays
   * readable after the firm renames or removes a check. Reviews saved before
   * the checklist was the firm's have none: their keys are the built-in ones.
   */
  labels?: Record<string, string>;
  notes: string | null;
  reviewedBy: string | null;
  /** ISO timestamp of the last change of the review. */
  reviewedAt: string | null;
};

export const PENDING_REVIEW: ComparableReviewDto = { status: "POR_REVISAR", checks: {}, notes: null, reviewedBy: null, reviewedAt: null };

/**
 * ±20 %: a building comparable whose built surface differs more than this
 * from the subject's is usually not comparable (the competitor's rule of
 * thumb). The default: each firm sets its own in Despacho → Revisión de
 * comparables (comparable-review-checklist.ts).
 */
export const BUILT_AREA_TOLERANCE = 0.2;
/** An offer older than this many months is flagged as possibly stale, unless the firm or the comparable sets its own validity. */
export const OFFER_MAX_AGE_MONTHS = 6;

/** Names of listing portals: a contact that is only one of them is not the advertiser. */
const PORTALS = [
  "inmuebles24", "lamudi", "vivanuncios", "mercado libre", "mercadolibre", "propiedades", "mitula", "icasas", "segundamano",
  "metros cubicos", "metroscubicos", "trovit", "facebook", "facebook marketplace", "marketplace", "easybroker", "nocnok",
];

const plain = (value: string | null | undefined) =>
  (value ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** "Inmuebles24.com", "www.lamudi.com.mx", "Mercado Libre" → a portal; a person or an agency → not. */
export function isPortalName(value: string | null | undefined) {
  const name = plain(value).replace(/^www\./, "").replace(/\.(com|mx|net)\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  return Boolean(name) && PORTALS.includes(name);
}

export type ComparableWarningKey = "BUILT_AREA" | "NO_NUMBER" | "PORTAL_CONTACT" | "NO_SCREENSHOT" | "OLD_OFFER" | "EXPIRED" | "DUPLICATE" | "NO_EXCHANGE_RATE";
export type ComparableWarning = { key: ComparableWarningKey; message: string };

/** What each warning means and what to do about it, for the help next to it. None blocks anything. */
export const WARNING_HELP: Record<ComparableWarningKey, string> = {
  BUILT_AREA: `La superficie construida difiere de la del sujeto más del porcentaje que fijó el despacho en «Revisión de comparables» (±${Math.round(BUILT_AREA_TOLERANCE * 100)} % si no lo cambió). Un inmueble mucho más grande o más chico suele no ser comparable; consérvalo solo si lo justificas.`,
  NO_NUMBER: "La dirección no trae número exterior: sin él no se puede ubicar ni verificar el inmueble. Captura el número o anota en las notas por qué falta.",
  PORTAL_CONTACT: "El contacto es sólo por portal: el anunciante quedó como el nombre del portal (Inmuebles24, Lamudi…) o igual que la fuente, y no hay teléfono. Los datos del anunciante son opcionales y la IA nunca los propone: si los necesitas para confirmar la oferta, captura a mano el nombre o el teléfono de quien anuncia.",
  NO_SCREENSHOT: "Falta pantalla de referencia: es la captura del anuncio como estaba el día de la consulta, la evidencia si el anuncio cambia o se borra. Pégala con Ctrl+V o súbela en la ficha del comparable.",
  OLD_OFFER: "La fecha de la oferta (o la de consulta) tiene más meses que la vigencia: el precio puede ya no ser el de mercado. Confirma la oferta o actualiza la fecha de consulta.",
  EXPIRED: "Pasó la vigencia desde la fecha de alta o actualización de sus datos. Revisa el anuncio y actualiza el comparable para renovarla.",
  NO_EXCHANGE_RATE: "El precio está en dólares y falta el tipo de cambio: sin él no hay precio en pesos y el comparable no entra al cálculo. Escribe el tipo de cambio, su fecha y su fuente en la ficha (por omisión, el FIX que publica el DOF).",
  DUPLICATE: "Coincide con otro comparable de la base del despacho (misma liga, dirección, teléfono, número o lugar y superficie). Revisa si es el mismo inmueble antes de usarlo dos veces.",
};

export type WarningInput = {
  location: string;
  address?: ComparableAddress | null;
  area: number | null;
  sourceName: string | null;
  contactName: string | null;
  contactPhone: string | null;
  offerDate: string | null;
  consultedOn?: string | null;
  hasScreenshot: boolean;
  /** Its validity in the firm's base, from the date of its data (comparableValidity). */
  validity?: ComparableValidity | null;
  /** Its currency and exchange rate: an offer in dollars without a rate is warned. */
  listingDetails?: ComparableListingDetails | null;
};

/** Built area difference against the subject's, as a fraction (0.25 = 25 %); null when either is missing. */
export function builtAreaDifference(area: number | null, subjectArea: number | null) {
  if (!area || !subjectArea || area <= 0 || subjectArea <= 0) return null;
  return (area - subjectArea) / subjectArea;
}

/** Whole months from `from` to `to`, both YYYY-MM-DD. */
export function monthsBetween(from: string, to: string) {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  return (ty - fy) * 12 + (tm - fm) - (td < fd ? 1 : 0);
}

const percent = (value: number) => `${Math.round(Math.abs(value) * 100)} %`;

/**
 * What the appraiser should look at in a comparable before trusting it.
 * `subjectArea` is the subject's built area of the market (buildings only).
 */
export function comparableWarnings(
  comparable: WarningInput,
  context: {
    type: ComparableType;
    subjectArea: number | null;
    today: string;
    /** The firm's or the comparable's months of validity; six by default. */
    offerMaxAgeMonths?: number;
    /** The firm's tolerance of the built area, as a fraction (0.2 = ±20 %); ±20 % by default. */
    builtAreaTolerance?: number;
  },
): ComparableWarning[] {
  const warnings: ComparableWarning[] = [];
  const tolerance = context.builtAreaTolerance ?? BUILT_AREA_TOLERANCE;
  const difference = isBuiltComparableType(context.type) ? builtAreaDifference(comparable.area, context.subjectArea) : null;
  if (difference !== null && Math.abs(difference) > tolerance + 1e-9) {
    warnings.push({
      key: "BUILT_AREA",
      message: `La superficie construida es ${percent(difference)} ${difference > 0 ? "mayor" : "menor"} que la del sujeto (más de ±${percent(tolerance)}): puede no ser comparable.`,
    });
  }
  // A structured address needs its number; a single text, a digit somewhere in it.
  const numbered = hasAddress(comparable.address)
    ? Boolean(comparable.address?.number?.trim()) || /\d/.test(comparable.address?.street ?? "")
    : /\d/.test(comparable.location);
  if (!numbered) warnings.push({ key: "NO_NUMBER", message: "La dirección no tiene número." });
  const contact = comparable.contactName?.trim() ?? "";
  const onlyPortal = !contact || isPortalName(contact) || plain(contact) === plain(comparable.sourceName);
  if (onlyPortal && !comparable.contactPhone?.trim()) {
    warnings.push({ key: "PORTAL_CONTACT", message: "El contacto es solo el portal: si necesitas confirmar la oferta, captura a mano el nombre o el teléfono del anunciante (es opcional)." });
  }
  if (!comparable.hasScreenshot) warnings.push({ key: "NO_SCREENSHOT", message: "Sin pantalla de referencia." });
  if (missingExchangeRate(comparable)) {
    warnings.push({ key: "NO_EXCHANGE_RATE", message: "Precio en dólares sin tipo de cambio: no entra al cálculo hasta capturarlo." });
  }
  const date = comparable.offerDate ?? comparable.consultedOn ?? null;
  const maxAge = context.offerMaxAgeMonths ?? OFFER_MAX_AGE_MONTHS;
  if (date && monthsBetween(date, context.today) >= maxAge) {
    warnings.push({ key: "OLD_OFFER", message: `La oferta tiene más de ${maxAge} ${maxAge === 1 ? "mes" : "meses"}.` });
  }
  // Its months from its capture or last update (comparable-validity); only a warning, as every one of these.
  if (comparable.validity?.expired) {
    warnings.push({
      key: "EXPIRED",
      message: `Vencido: sus datos son del ${formatDay(comparable.validity.updatedOn)} y su vigencia terminó el ${formatDay(comparable.validity.validUntil)}. Actualízalo si lo vas a usar.`,
    });
  }
  return warnings;
}
