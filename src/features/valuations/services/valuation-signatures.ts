/**
 * Who signs a valuation and for how long it is valid.
 *
 * Signatures: as many as the appraiser needs, each from someone with a cédula
 * profesional. Validity: whole months chosen by the appraiser, 12 at most,
 * counted from the valuation date.
 */
import { addMonthsToIsoDate } from "@/features/firm/firm-rules";

/** Who realizes, who reviews and who authorizes: the appraiser asked for three at most (15 Oct 2026). */
export const MAX_SIGNATURES = 3;

export const MIN_VALIDITY_MONTHS = 1;
export const MAX_VALIDITY_MONTHS = 12;

const NAME_MAX = 180;
const CEDULA_MAX = 60;
const ROLE_MAX = 120;
const SPECIALTY_MAX = 300;
const CEDULA_LABEL_MAX = 60;
const EXTRA_LABEL_MAX = 80;
const EXTRA_VALUE_MAX = 200;

/** The data a signer adds under his line besides the usual ones (video 9.6, 22:19): a registry, a membership. */
export const MAX_SIGNATURE_EXTRAS = 4;

/** What the cédula prints as when the appraiser named it nothing else. */
export const DEFAULT_CEDULA_LABEL = "Cédula profesional";

/** A datum of his own a signer prints under the line: «Registro ante el INDAABIN: 123». */
export type SignatureExtra = { id: string; label: string; value: string };

/** A line printed under the line where he signs: the name, a datum, or one of his own (`extra:<id>`). */
export type SignatureLineKey = "name" | "cedula" | "specialty" | "role" | `extra:${string}`;

export type ValuationSignature = {
  name: string;
  /** Cédula profesional. */
  cedula: string;
  /** Optional title shown under the name ("Perito valuador"); empty when none. */
  role: string;
  /**
   * The specialty the report prints with the name and the cédula (matrix 1.7):
   * «Maestría en Valuación Inmobiliaria». Taken from the signer's accreditation
   * when it is verified, and editable; empty or absent when none.
   */
  specialty?: string;
  /**
   * What a concept of the document linked to this signer names him by
   * («Agregar → Firma», 30 Nov 2026), so it follows him when the list is
   * reordered. Absent until then: his place (`withSignatureIds`).
   */
  id?: string;
  /**
   * What the cédula is called under the line (video 9.7, 05:03): «Cédula
   * federal», «Cédula estatal», «Registro catastral»; absent, «Cédula profesional».
   */
  cedulaLabel?: string;
  /** Data of his own printed under the line, each with its name (video 9.6, 22:19). */
  extras?: SignatureExtra[];
  /**
   * The order the lines after the name print in (video 9.6, 22:19: «primero
   * el valuador y luego la especialidad, su cédula…»); absent, cédula,
   * specialty, role and his own data. The name always goes first.
   */
  lines?: SignatureLineKey[];
  /** The lines printed in bold (video 9.6, 23:19); absent, only the name. */
  bold?: SignatureLineKey[];
};

export type SignatureErrors = Partial<Record<Exclude<keyof ValuationSignature, "extras" | "lines" | "bold">, string>> & { extras?: string };

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

export const emptySignature = (): ValuationSignature => ({ name: "", cedula: "", role: "" });

/** A new datum of his own, with an id unique in the signature. */
export function newSignatureExtra(signature: Pick<ValuationSignature, "extras">): SignatureExtra {
  const used = new Set((signature.extras ?? []).map((extra) => extra.id));
  let place = 1;
  while (used.has(`d${place}`)) place += 1;
  return { id: `d${place}`, label: "", value: "" };
}

const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

/**
 * `draft` accepts a signature that still lacks its cédula: a valuation in
 * progress can be saved with it, but it cannot be concluded.
 */
type SignatureRules = { draft?: boolean };

/** What is wrong with one signature; an empty object when it is complete. */
export function signatureErrors(signature: ValuationSignature, rules: SignatureRules = {}): SignatureErrors {
  const errors: SignatureErrors = {};
  const name = signature.name.trim();
  const cedula = signature.cedula.trim();
  if (!name) errors.name = "Escribe el nombre de quien firma.";
  else if (name.length > NAME_MAX) errors.name = `Máximo ${NAME_MAX} caracteres.`;
  if (!cedula) {
    if (!rules.draft) errors.cedula = "Escribe la cédula profesional de quien firma.";
  } else if (cedula.length > CEDULA_MAX) errors.cedula = `Máximo ${CEDULA_MAX} caracteres.`;
  if (signature.role.trim().length > ROLE_MAX) errors.role = `Máximo ${ROLE_MAX} caracteres.`;
  if ((signature.specialty ?? "").trim().length > SPECIALTY_MAX) errors.specialty = `Máximo ${SPECIALTY_MAX} caracteres.`;
  if ((signature.cedulaLabel ?? "").trim().length > CEDULA_LABEL_MAX) errors.cedulaLabel = `Máximo ${CEDULA_LABEL_MAX} caracteres.`;
  const extras = signature.extras ?? [];
  if (extras.length > MAX_SIGNATURE_EXTRAS) errors.extras = `Máximo ${MAX_SIGNATURE_EXTRAS} datos adicionales por firma.`;
  else if (extras.some((extra) => extra.label.trim().length > EXTRA_LABEL_MAX)) errors.extras = `El nombre de un dato adicional admite máximo ${EXTRA_LABEL_MAX} caracteres.`;
  else if (extras.some((extra) => extra.value.trim().length > EXTRA_VALUE_MAX)) errors.extras = `Un dato adicional admite máximo ${EXTRA_VALUE_MAX} caracteres.`;
  return errors;
}

/** The first problem of a list of signatures, or null when all of them are complete. */
export function signatureListError(signatures: ValuationSignature[], rules: SignatureRules = {}): string | null {
  if (signatures.length > MAX_SIGNATURES) return `Un avalúo admite máximo ${MAX_SIGNATURES} firmas.`;
  for (const [index, signature] of signatures.entries()) {
    const [message] = Object.values(signatureErrors(signature, rules));
    if (message) return `Firma ${index + 1}: ${message}`;
  }
  return null;
}

/**
 * Only the name, the cédula, the role and the specialty: there is no electronic signature,
 * and the software neither takes nor keeps an image of one (the lawyer's
 * review, 25 Nov 2026). The dictamen prints the line; the appraiser prints,
 * signs by hand and scans. An image saved with a signature before 27 Oct 2026
 * is ignored here (never sent nor printed) and its file stays where it is.
 */
const signatureOf = (row: Record<string, unknown>): ValuationSignature => {
  const specialty = text(row.specialty);
  const id = text(row.id);
  const cedulaLabel = text(row.cedulaLabel);
  const extras = extrasOf(row.extras);
  const lines = lineKeysOf(row.lines, extras);
  const bold = lineKeysOf(row.bold, extras, true);
  return {
    name: text(row.name),
    cedula: text(row.cedula),
    role: text(row.role),
    ...(specialty ? { specialty } : {}),
    ...(SIGNATURE_ID.test(id) ? { id } : {}),
    ...(cedulaLabel ? { cedulaLabel } : {}),
    ...(extras.length ? { extras } : {}),
    ...(lines ? { lines } : {}),
    ...(bold ? { bold } : {}),
  };
};

const SIGNATURE_ID = /^[a-z0-9-]{1,40}$/i;

/** His own data as sent: each with an id, its name and its value. */
function extrasOf(value: unknown): SignatureExtra[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    const id = text(row.id);
    if (!SIGNATURE_ID.test(id)) return [];
    return [{ id, label: text(row.label), value: text(row.value) }];
  });
}

const FIXED_LINES: readonly SignatureLineKey[] = ["name", "cedula", "specialty", "role"];

const extraLine = (extra: Pick<SignatureExtra, "id">): SignatureLineKey => `extra:${extra.id}`;

/** The lines named, each once and only those that exist; undefined when none was sent (`bold` keeps an empty list: nothing in bold). */
function lineKeysOf(value: unknown, extras: readonly SignatureExtra[], keepEmpty = false): SignatureLineKey[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const known = new Set<string>([...FIXED_LINES, ...extras.map(extraLine)]);
  const keys = [...new Set(value.filter((key): key is SignatureLineKey => typeof key === "string" && known.has(key)))];
  return keys.length || keepEmpty ? keys : undefined;
}

/** What the cédula prints as: the name he gave it, or «Cédula profesional». */
export const cedulaLabelOf = (signature: Pick<ValuationSignature, "cedulaLabel">) => signature.cedulaLabel?.trim() || DEFAULT_CEDULA_LABEL;

/** The lines after the name in the order they print: his order, then any line it leaves out in the usual one. */
export function signatureLineOrder(signature: Pick<ValuationSignature, "lines" | "extras">): SignatureLineKey[] {
  const usual: SignatureLineKey[] = ["cedula", "specialty", "role", ...(signature.extras ?? []).map(extraLine)];
  const chosen = (signature.lines ?? []).filter((key) => usual.includes(key));
  return [...chosen, ...usual.filter((key) => !chosen.includes(key))];
}

/** Whether a line prints in bold: as he chose, or only the name. */
export const isBoldLine = (signature: Pick<ValuationSignature, "bold">, key: SignatureLineKey) =>
  signature.bold ? signature.bold.includes(key) : key === "name";

/** A line of a signature as it prints. */
export type PrintedSignatureLine = { key: SignatureLineKey; kind: "name" | "cedula" | "specialty" | "role" | "extra"; text: string; bold: boolean };

/**
 * What prints under the line where he signs, in order: the name, then his
 * order of the cédula («Cédula federal: 123», with its colon: video 9.7,
 * 03:30), the specialty, the role and his own data. A datum left empty prints
 * nothing; the name and the cédula print as pending.
 */
export function printedSignatureLines(signature: ValuationSignature): PrintedSignatureLine[] {
  const line = (key: SignatureLineKey, kind: PrintedSignatureLine["kind"], value: string): PrintedSignatureLine[] =>
    value ? [{ key, kind, text: value, bold: isBoldLine(signature, key) }] : [];
  const cedula = signature.cedula.trim();
  const label = cedulaLabelOf(signature);
  const rest = signatureLineOrder(signature).flatMap((key): PrintedSignatureLine[] => {
    if (key === "cedula") return line(key, "cedula", cedula ? `${label}: ${cedula}` : `${label} pendiente`);
    if (key === "specialty") return line(key, "specialty", signature.specialty?.trim() ?? "");
    if (key === "role") return line(key, "role", signature.role.trim());
    const extra = signature.extras?.find((item) => extraLine(item) === key);
    const value = extra?.value.trim() ?? "";
    const name = extra?.label.trim() ?? "";
    return line(key, "extra", value && name ? `${name}: ${value}` : value);
  });
  return [...line("name", "name", signature.name.trim() || "Firma pendiente"), ...rest];
}

/**
 * The signatures with an id each: their own, or the first free place («f1»,
 * «f2»). A list saved before they had one reads the same every time, and a
 * template's signature concept finds the signer of the same place.
 */
export function withSignatureIds(signatures: readonly ValuationSignature[]): Array<ValuationSignature & { id: string }> {
  const used = new Set(signatures.flatMap((signature) => (signature.id ? [signature.id] : [])));
  const taken = new Set<string>();
  return signatures.map((signature) => {
    let id = signature.id && !taken.has(signature.id) ? signature.id : "";
    for (let place = 1; !id; place += 1) if (!used.has(`f${place}`) && !taken.has(`f${place}`)) id = `f${place}`;
    taken.add(id);
    return { ...signature, id };
  });
}

/** Validates what a client sent and returns the trimmed signatures in the same order. */
export function parseSignatures(input: unknown, rules: SignatureRules = {}): Parsed<ValuationSignature[]> {
  if (!Array.isArray(input)) return { ok: false, error: "Las firmas no son válidas." };
  const signatures = input.map((item): ValuationSignature => {
    const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    return signatureOf(row);
  });
  const error = signatureListError(signatures, rules);
  return error ? { ok: false, error } : { ok: true, value: signatures };
}

/**
 * The signatures to show. A row saved before signatures were a list has none
 * stored: its single signer (name and registration) is the first signature.
 */
export function resolveSignatures(
  stored: unknown,
  legacy: { name?: string | null; registration?: string | null },
): ValuationSignature[] {
  if (Array.isArray(stored)) {
    return stored.slice(0, MAX_SIGNATURES).map((item) => {
      const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
      return signatureOf(row);
    });
  }
  const name = text(legacy.name);
  return name ? [{ name, cedula: text(legacy.registration), role: "" }] : [];
}

/**
 * The specialty of a verified accreditation, as the report prints it: the
 * program of the constancia («Maestría en Valuación Inmobiliaria»). Null for
 * an accreditation that is not ACREDITADO or recorded no program.
 */
export function accreditedSpecialty(row: { SEstado: string; SProgramaAcademico: string | null }): string | null {
  if (row.SEstado !== "ACREDITADO") return null;
  return row.SProgramaAcademico?.trim().slice(0, SPECIALTY_MAX) || null;
}

const cedulaKey = (cedula: string) => cedula.replace(/\s+/g, "").toUpperCase();

/**
 * Signatures with the specialty of the verified accreditation of the same
 * cédula filled in where they have none; what the appraiser wrote is kept.
 */
export function withAccreditedSpecialties(
  signatures: ValuationSignature[],
  accredited: ReadonlyArray<{ cedula: string; specialty: string }>,
): ValuationSignature[] {
  const byCedula = new Map(accredited.map((row) => [cedulaKey(row.cedula), row.specialty]));
  return signatures.map((signature) => {
    if (signature.specialty?.trim() || !signature.cedula.trim()) return signature;
    const specialty = byCedula.get(cedulaKey(signature.cedula));
    return specialty ? { ...signature, specialty } : signature;
  });
}

export const isValidityMonths =(value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= MIN_VALIDITY_MONTHS && value <= MAX_VALIDITY_MONTHS;

export const VALIDITY_MONTHS_ERROR = `La vigencia debe ser de ${MIN_VALIDITY_MONTHS} a ${MAX_VALIDITY_MONTHS} meses completos.`;

/** 1 mes, 6 meses. */
export const formatValidityMonths = (months: number) => (months === 1 ? "1 mes" : `${months} meses`);

const isoDate = (value: string | null | undefined) => /^\d{4}-\d{2}-\d{2}/.exec(value ?? "")?.[0] ?? null;

/** The last day the valuation is valid: its date plus the months. Null without a YYYY-MM-DD date. */
export function validUntilDate(valuationDate: string | null | undefined, months: number | null) {
  const from = isoDate(valuationDate);
  return from && months !== null ? addMonthsToIsoDate(from, months) : null;
}

/**
 * The months between a valuation date and the validity date stored before the
 * validity was captured in months; null when they are not 1 to 12 whole months apart.
 */
export function validityMonthsBetween(valuationDate: string | null | undefined, validUntil: string | null | undefined) {
  const from = isoDate(valuationDate);
  const until = isoDate(validUntil);
  if (!from || !until) return null;
  for (let months = MIN_VALIDITY_MONTHS; months <= MAX_VALIDITY_MONTHS; months += 1) {
    if (addMonthsToIsoDate(from, months) === until) return months;
  }
  return null;
}
