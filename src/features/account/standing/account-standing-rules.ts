/**
 * The states of an account and the retention of its concluded valuations (the
 * lawyer's documents of 9 Dec 2026: Terms 14.1–14.5, commercial policies 3.2,
 * 6.4 and 6.5, license 17.10, privacy notice 7.3 and 8.3; docs/CUENTAS.md).
 * Pure rules, so each term is named once and tested without a database.
 *
 * Only an active account signs in. Inactive, suspended, blocked, closed and
 * terminated accounts have no access; they differ by their cause and by how
 * the access comes back. A terminated account keeps, for ten calendar days
 * from the notice, an access limited to downloading its concluded valuations.
 * No state touches the balance or deletes a valuation: valuations go only
 * when their retention expires.
 */

import { AUTH_PERMISSIONS } from "@/features/auth/model";

export const ACCOUNT_RESTRICTION_KINDS = {
  closure: "BAJA",
  inactivity: "INACTIVIDAD",
  other: "OTRA",
  termination: "TERMINACION",
} as const;

export type AccountRestrictionKind = (typeof ACCOUNT_RESTRICTION_KINDS)[keyof typeof ACCOUNT_RESTRICTION_KINDS];

/** The one name of each state in the Terms, the commercial policies and the platform (Terms 14.1). */
export const ACCOUNT_STATES = {
  ACTIVA: "Activa",
  INACTIVA: "Inactiva",
  SUSPENDIDA: "Suspendida",
  BLOQUEADA: "Bloqueada",
  DADA_DE_BAJA: "Dada de baja",
  TERMINADA: "Terminada",
} as const;

export type AccountState = keyof typeof ACCOUNT_STATES;

/** The causes of Terms 14.1 other than inactivity (points 2 to 5), as the operator picks them. */
export const SUSPENSION_CAUSES = {
  SUPLANTACION:
    "Suplantación de identidad: alguien usa la cuenta haciéndose pasar por su titular, o la cuenta se creó con la identidad de otra persona",
  PRESTAMO: "Préstamo de la cuenta a otra persona",
  USO_ILICITO: "Uso ilícito de la plataforma o incumplimiento grave de las obligaciones del usuario",
  CONTRACARGO: "Cancelación o contracargo de un pago ya cobrado",
} as const;

export type SuspensionCause = keyof typeof SUSPENSION_CAUSES;

/** The same causes in a few words, for the operator's list. */
export const SUSPENSION_CAUSE_LABELS: Record<SuspensionCause, string> = {
  SUPLANTACION: "Suplantación de identidad",
  PRESTAMO: "Préstamo de la cuenta",
  USO_ILICITO: "Uso ilícito o incumplimiento grave",
  CONTRACARGO: "Cancelación o contracargo de un pago",
};

export const isSuspensionCause = (value: unknown): value is SuspensionCause =>
  typeof value === "string" && Object.hasOwn(SUSPENSION_CAUSES, value);

/**
 * A possible identity theft makes the account «Bloqueada», not «Suspendida»
 * (Terms 14.1): no access while the holder's identity is checked, and it
 * starts at once, as an urgent security case (Terms 14.2).
 */
export const isIdentityCheck = (cause: string | null | undefined) => cause === "SUPLANTACION";

/** Why it ended. TERMINACION: the suspension gave way to the termination of the Terms (14.4). */
export type AccountRestrictionEnd = "REACTIVACION" | "ACLARADA" | "ACTIVIDAD" | "TERMINACION";

/** Three months without generating a valuation make the account inactive (Terms 14.1). */
export const INACTIVITY_MONTHS = 3;
/** The email to download the reports goes fifteen calendar days before (Terms 14.1). */
export const INACTIVITY_NOTICE_DAYS = 15;
/** Business days to clarify the cause of a suspension, and to deliver the reports asked for while suspended (Terms 14.2). */
export const CLARIFICATION_BUSINESS_DAYS = 5;
/** A terminated account may download its concluded valuations for ten calendar days from the notice (Terms 14.4). */
export const TERMINATION_DOWNLOAD_DAYS = 10;
/** Business days to answer a request of cancellation (a closure is one; privacy notice 7.3). */
export const ARCO_ANSWER_BUSINESS_DAYS = 20;
/**
 * Years the data of a closed account stay blocked before they would be
 * suppressed: the prescription of the actions of the relationship (privacy
 * notice 7.3 and 8.3, point 1). The notice does not name the term; ten years
 * is the one it uses for the payment records (8.3, point 2). To confirm with
 * the lawyer. Nothing deletes the account's data on its own: this date is a
 * scheduled state the operator reads.
 */
export const ACCOUNT_DATA_BLOCKING_YEARS = 10;

/** A concluded valuation is kept during its validity, at most twelve months from its conclusion (Terms 14.5). */
export const RETENTION_MAX_MONTHS = 12;
/** The email to download or back up the report goes thirty calendar days before the retention expires. */
export const RETENTION_WARNING_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY_MS);

/** Calendar months, keeping the day when it exists (31 Jan + 1 month = 28/29 Feb). */
export function addMonths(date: Date, months: number) {
  const result = new Date(date.getTime());
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

export const addYears = (date: Date, years: number) => addMonths(date, years * 12);

/** Mexico City has kept UTC−6 all year since 2022. */
const MEXICO_OFFSET_MS = -6 * 60 * 60 * 1000;

/** The calendar day in Mexico City of an instant, as a UTC midnight. */
function mexicoDay(date: Date) {
  const local = new Date(date.getTime() + MEXICO_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
}

function nthMonday(year: number, month: number, n: number) {
  const first = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const offset = (8 - first) % 7;
  return 1 + offset + (n - 1) * 7;
}

/**
 * The fixed days of rest of the Ley Federal del Trabajo, article 74. Election
 * days are also of rest but are not known in advance: an operator who counts
 * across one adds it by hand.
 */
export function isMexicanHoliday(day: Date) {
  const year = day.getUTCFullYear();
  const month = day.getUTCMonth();
  const date = day.getUTCDate();
  if (month === 0 && date === 1) return true;
  if (month === 1 && date === nthMonday(year, 1, 1)) return true;
  if (month === 2 && date === nthMonday(year, 2, 3)) return true;
  if (month === 4 && date === 1) return true;
  if (month === 8 && date === 16) return true;
  // The change of the federal executive, every six years (2024, 2030…).
  if (month === 9 && date === 1 && (year - 2024) % 6 === 0) return true;
  if (month === 10 && date === nthMonday(year, 10, 3)) return true;
  if (month === 11 && date === 25) return true;
  return false;
}

/** A Día hábil of the Terms: Monday to Friday, except the days of rest of LFT article 74. */
export function isBusinessDay(day: Date) {
  const weekday = day.getUTCDay();
  return weekday !== 0 && weekday !== 6 && !isMexicanHoliday(day);
}

/**
 * The end (23:59:59.999 in Mexico City) of the n-th business day after the
 * day of `from`: the day of the notice does not count.
 */
export function businessDaysDeadline(from: Date, days: number) {
  let day = mexicoDay(from);
  let counted = 0;
  while (counted < days) {
    day = addDays(day, 1);
    if (isBusinessDay(day)) counted += 1;
  }
  return new Date(day.getTime() + DAY_MS - 1 - MEXICO_OFFSET_MS);
}

/** What a restriction row says, whatever its storage. */
export type AccountRestriction = {
  kind: AccountRestrictionKind;
  /** For OTRA: the cause (SUPLANTACION makes it «Bloqueada»). */
  cause?: string | null;
  noticedAt?: Date | null;
  startedAt: Date | null;
  endedAt: Date | null;
};

/** A restriction row as the database keeps it (devpware_suspensiones_cuentas). */
export const restrictionFromRow = (row: {
  STipo: string;
  SCausa: string | null;
  DFechaAviso: Date | null;
  DFechaInicio: Date | null;
  DFechaFin: Date | null;
}): AccountRestriction => ({
  kind: row.STipo as AccountRestrictionKind,
  cause: row.SCausa,
  noticedAt: row.DFechaAviso,
  startedAt: row.DFechaInicio,
  endedAt: row.DFechaFin,
});

/** What a terminated account keeps during its ten days: consulting and downloading (Terms 14.4). */
export const DOWNLOAD_ONLY_PERMISSIONS = [AUTH_PERMISSIONS.viewValuations, AUTH_PERMISSIONS.exportValuations, AUTH_PERMISSIONS.printValuations] as const;

export const downloadOnlyPermissions = (permissions: readonly string[]) =>
  permissions.filter((permission) => (DOWNLOAD_ONLY_PERMISSIONS as readonly string[]).includes(permission));

export const restrictionInEffect = (restriction: AccountRestriction, now = new Date()) =>
  Boolean(restriction.startedAt && restriction.startedAt.getTime() <= now.getTime() && !restriction.endedAt);

/** The end of the ten days a terminated account may still download, counted from the notice. */
export const terminationDownloadEnds = (restriction: Pick<AccountRestriction, "noticedAt" | "startedAt">) =>
  addDays((restriction.noticedAt ?? restriction.startedAt) as Date, TERMINATION_DOWNLOAD_DAYS);

export type AccountStanding = {
  /** The state of Terms 14.1. */
  state: AccountState;
  /** The person may sign in at all. */
  access: boolean;
  /** Signed in only to consult and download the concluded valuations (a terminated account, during its ten days). */
  downloadOnly: boolean;
  /** The person may create, duplicate and conclude valuations. */
  canProduce: boolean;
  /** The restriction in effect that decides it, the strictest first. */
  restriction: AccountRestrictionKind | null;
  /** For a terminated account: until when it may download. */
  downloadUntil: Date | null;
};

const ACTIVE: AccountStanding = { state: "ACTIVA", access: true, downloadOnly: false, canProduce: true, restriction: null, downloadUntil: null };

/**
 * The account's state from its restriction rows. Only «Activa» signs in; a
 * terminated account downloads for its ten days. When several are in effect,
 * the strictest decides: terminated, closed, blocked, suspended, inactive.
 */
export function accountStanding(restrictions: readonly AccountRestriction[], now = new Date()): AccountStanding {
  const inEffect = restrictions.filter((restriction) => restrictionInEffect(restriction, now));
  if (!inEffect.length) return ACTIVE;
  const closed = (state: AccountState, restriction: AccountRestrictionKind): AccountStanding => ({
    state, access: false, downloadOnly: false, canProduce: false, restriction, downloadUntil: null,
  });
  const termination = inEffect.find((restriction) => restriction.kind === ACCOUNT_RESTRICTION_KINDS.termination);
  if (termination) {
    const until = terminationDownloadEnds(termination);
    const open = now.getTime() < until.getTime();
    return { state: "TERMINADA", access: open, downloadOnly: open, canProduce: false, restriction: termination.kind, downloadUntil: until };
  }
  if (inEffect.some((restriction) => restriction.kind === ACCOUNT_RESTRICTION_KINDS.closure)) return closed("DADA_DE_BAJA", "BAJA");
  const other = inEffect.filter((restriction) => restriction.kind === ACCOUNT_RESTRICTION_KINDS.other);
  if (other.some((restriction) => isIdentityCheck(restriction.cause))) return closed("BLOQUEADA", "OTRA");
  if (other.length) return closed("SUSPENDIDA", "OTRA");
  return closed("INACTIVA", "INACTIVIDAD");
}

/** Where a person lands after reactivating their closed account; with Google, it also carries the intent across the sign-in. */
export const REACTIVATION_RETURN_PATH = "/cuenta/reactivada";

/** Why a sign-in is refused, by the account's state (the closed one may reactivate). */
export const SIGN_IN_REFUSAL = {
  INACTIVA: "ACCOUNT_STATE_INACTIVE",
  SUSPENDIDA: "ACCOUNT_SUSPENDED",
  BLOQUEADA: "ACCOUNT_IDENTITY_CHECK",
  DADA_DE_BAJA: "ACCOUNT_CLOSED",
  TERMINADA: "ACCOUNT_TERMINATED",
} as const satisfies Record<Exclude<AccountState, "ACTIVA">, string>;

export type SignInRefusal = (typeof SIGN_IN_REFUSAL)[keyof typeof SIGN_IN_REFUSAL];

/** What creating or concluding answers while the account may not produce. */
export const ACCOUNT_SUSPENDED_CODE = "ACCOUNT_SUSPENDED";

export function suspendedMessage(standing: Pick<AccountStanding, "state" | "downloadUntil">) {
  if (standing.state === "TERMINADA") {
    return "Tu cuenta está terminada: solo puedes descargar el Reporte y la Memoria de cálculo de tus avalúos concluidos durante los diez días naturales siguientes al aviso. No puedes elaborar ni concluir avalúos.";
  }
  return `Tu cuenta está ${ACCOUNT_STATES[standing.state].toLowerCase()}: no puedes elaborar ni concluir avalúos. Tu saldo se conserva.`;
}

/** The last day the person generated something: the newest valuation they created, their sign-up or their last reactivation. */
export function lastActivity(input: { accountCreatedAt: Date; lastValuationCreatedAt: Date | null; lastReactivatedAt: Date | null }) {
  return [input.accountCreatedAt, input.lastValuationCreatedAt, input.lastReactivatedAt]
    .filter((date): date is Date => date instanceof Date)
    .reduce((latest, date) => (date.getTime() > latest.getTime() ? date : latest));
}

/** When the account becomes inactive if nothing changes: three months after the last activity. */
export const inactivityDate = (activity: Date) => addMonths(activity, INACTIVITY_MONTHS);

/** The email goes fifteen calendar days before the three months. */
export const inactivityNoticeDue = (activity: Date, now = new Date()) =>
  addDays(inactivityDate(activity), -INACTIVITY_NOTICE_DAYS).getTime() <= now.getTime();

/**
 * The account becomes inactive at the three months, and never less than
 * fifteen days after the email: a person always gets the fifteen days the
 * Terms promise, even when the daily task was turned on late.
 */
export function inactivityDisableDue(activity: Date, noticedAt: Date, now = new Date()) {
  const due = Math.max(inactivityDate(activity).getTime(), addDays(noticedAt, INACTIVITY_NOTICE_DAYS).getTime());
  return due <= now.getTime();
}

/** The day the account becomes inactive, as the email states it. */
export const inactivityDisableDate = (activity: Date, noticedAt: Date) =>
  new Date(Math.max(inactivityDate(activity).getTime(), addDays(noticedAt, INACTIVITY_NOTICE_DAYS).getTime()));

/**
 * When the retention of a concluded valuation expires: its validity (the
 * carátula's «vigencia»), never later than twelve months from the conclusion
 * (Terms 14.5). A validity on or before the conclusion is not a validity: the
 * twelve months apply.
 */
export function retentionExpiry(input: { concludedAt: Date; validUntil: Date | null }) {
  const cap = addMonths(input.concludedAt, RETENTION_MAX_MONTHS);
  const { validUntil } = input;
  if (validUntil && validUntil.getTime() > input.concludedAt.getTime() && validUntil.getTime() < cap.getTime()) return validUntil;
  return cap;
}

export const retentionWarningDue = (expiry: Date, now = new Date()) => addDays(expiry, -RETENTION_WARNING_DAYS).getTime() <= now.getTime();

/**
 * Suppression waits for the expiry and for thirty days after the warning was
 * sent: never without the warning, and a person always gets the thirty days
 * the Terms promise, even when the daily task was turned on late.
 */
export function retentionSuppressionDue(expiry: Date, warnedAt: Date | null, now = new Date()) {
  if (!warnedAt) return false;
  const due = Math.max(expiry.getTime(), addDays(warnedAt, RETENTION_WARNING_DAYS).getTime());
  return due <= now.getTime();
}

/** The day a valuation is suppressed, as the warning states it. */
export const retentionSuppressionDate = (expiry: Date, warnedAt: Date) =>
  new Date(Math.max(expiry.getTime(), addDays(warnedAt, RETENTION_WARNING_DAYS).getTime()));
