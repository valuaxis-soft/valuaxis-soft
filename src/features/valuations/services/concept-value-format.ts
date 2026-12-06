import type { Concept, ConceptDateFormat, ConceptValueFormat } from "@/features/valuations/model";
import { amountInWords } from "@/features/valuations/engine/amount-in-words";
import { formatMexicanPhone } from "@/features/valuations/services/caratula-validation";
import { DEFAULT_NUMBER_PRESENTATION, type NumberPresentation } from "@/features/valuations/services/number-presentation";

export const NUMERIC_VALUE_FORMAT_OPTIONS: Array<{ value: ConceptValueFormat; label: string; symbol?: string }> = [
  { value: "plain", label: "Sin formato" },
  // R2 (6 Dec 2026): «1,000.00 M.N.», what is used legally, first; «MXN» stays for the amounts that have it.
  { value: "mxn-mn", label: "M.N.", symbol: "M.N." },
  { value: "mxn", label: "MXN", symbol: "MXN" },
  { value: "m", label: "m", symbol: "m" },
  { value: "m2", label: "m²", symbol: "m²" },
  { value: "m3", label: "m³", symbol: "m³" },
  { value: "km", label: "km", symbol: "km" },
  { value: "km2", label: "km²", symbol: "km²" },
  { value: "cm", label: "cm", symbol: "cm" },
  { value: "mm", label: "mm", symbol: "mm" },
  { value: "ha", label: "ha", symbol: "ha" },
  { value: "in", label: "in", symbol: "in" },
  { value: "ft", label: "ft", symbol: "ft" },
  { value: "percent", label: "%", symbol: "%" },
  { value: "kg", label: "kg", symbol: "kg" },
  { value: "g", label: "g", symbol: "g" },
  { value: "l", label: "L", symbol: "L" },
  // Video 8.14, 49:30: «formato del valor… en letra», for any linked amount (the concluded value, the carátula's).
  { value: "words", label: "En letra" },
  { value: "custom", label: "Otra unidad" },
];

/**
 * The formats a concept's «Formato del valor» offers (video 9.8, 02:49:
 * «déjenme solo las oficiales»): the money of Mexico is «M.N.», as it is
 * written legally (R2 of 6 Dec 2026: «1,000.00 M.N.»); «MXN» only stays in
 * the list of the concept that already has it.
 */
export function conceptValueFormatOptions(current?: string) {
  return NUMERIC_VALUE_FORMAT_OPTIONS.filter((option) => option.value !== "mxn" || current === "mxn");
}

export function isBoundaryDistanceValueFormat(value: unknown): value is ConceptValueFormat {
  return value === "plain" || value === "m" || value === "km" || value === "cm" ||
    value === "mm" || value === "custom";
}

const FORMAT_SYMBOLS: Partial<Record<ConceptValueFormat, string>> = {
  mxn: "MXN",
  "mxn-mn": "M.N.",
  m: "m",
  m2: "m²",
  m3: "m³",
  km: "km",
  km2: "km²",
  cm: "cm",
  mm: "mm",
  ha: "ha",
  in: "in",
  ft: "ft",
  percent: "%",
  kg: "kg",
  g: "g",
  l: "L",
};

/* ------------------------------------------------------------------ */
/*  Unit Registry — physical unit families and conversion factors       */
/* ------------------------------------------------------------------ */

type UnitFamily = "length" | "area" | "volume" | "mass";

type UnitDefinition = {
  id: ConceptValueFormat;
  family: UnitFamily;
  factorToBase: number;
  symbol: string;
};

const UNIT_REGISTRY: Record<string, UnitDefinition> = {
  // LENGTH (base: m)
  mm: { id: "mm", family: "length", factorToBase: 0.001, symbol: "mm" },
  cm: { id: "cm", family: "length", factorToBase: 0.01, symbol: "cm" },
  m: { id: "m", family: "length", factorToBase: 1, symbol: "m" },
  km: { id: "km", family: "length", factorToBase: 1000, symbol: "km" },
  in: { id: "in", family: "length", factorToBase: 0.0254, symbol: "in" },
  ft: { id: "ft", family: "length", factorToBase: 0.3048, symbol: "ft" },
  // AREA (base: m²)
  m2: { id: "m2", family: "area", factorToBase: 1, symbol: "m²" },
  km2: { id: "km2", family: "area", factorToBase: 1000000, symbol: "km²" },
  ha: { id: "ha", family: "area", factorToBase: 10000, symbol: "ha" },
  // VOLUME (base: m³)
  m3: { id: "m3", family: "volume", factorToBase: 1, symbol: "m³" },
  l: { id: "l", family: "volume", factorToBase: 0.001, symbol: "L" },
  // MASS (base: kg)
  kg: { id: "kg", family: "mass", factorToBase: 1, symbol: "kg" },
  g: { id: "g", family: "mass", factorToBase: 0.001, symbol: "g" },
};

/**
 * Convert a numeric value between two compatible physical units.
 * Returns null when units are not registered, not in the same family,
 * or either is a non-physical format (plain, mxn, percent, custom).
 */
export function convertUnitValue(
  value: number,
  fromUnit: ConceptValueFormat,
  toUnit: ConceptValueFormat,
): number | null {
  const from = UNIT_REGISTRY[fromUnit];
  const to = UNIT_REGISTRY[toUnit];
  if (!from || !to) return null;
  if (from.family !== to.family) return null;
  const baseValue = value * from.factorToBase;
  return baseValue / to.factorToBase;
}

/** Resolve the effective sourceUnit for a concept.
 *  Falls back to valueFormat when sourceUnit is not set (backward compat). */
export function resolveEffectiveSourceUnit(
  concept: Pick<Concept, "valueFormat" | "sourceUnit">,
): ConceptValueFormat {
  return concept.sourceUnit ?? concept.valueFormat ?? "plain";
}

/**
 * A concept whose value is a number with a format. A text concept becomes one
 * when the appraiser gives it a unit (m², $, %…): there is a single "Texto"
 * to create, and the unit says how its value reads.
 */
export function isNumericConcept(concept: Pick<Concept, "type"> & Partial<Pick<Concept, "valueFormat">>) {
  if (concept.type === "number" || concept.type === "currency" || concept.type === "measurement") return true;
  return isTextConcept(concept) && concept.valueFormat !== undefined && concept.valueFormat !== "plain";
}

const isTextConcept = (concept: Pick<Concept, "type">) => concept.type === undefined || concept.type === "text";

/** Concepts that offer the "Formato del valor" control. */
export function supportsValueFormat(concept: Pick<Concept, "type">) {
  return isTextConcept(concept) || concept.type === "number" || concept.type === "currency" || concept.type === "measurement";
}

export function resolveConceptValueFormat(
  concept: Pick<Concept, "type" | "valueFormat">,
): ConceptValueFormat {
  if (concept.valueFormat) return concept.valueFormat;
  if (concept.type === "currency") return "mxn";
  if (concept.type === "measurement") return "m2";
  return "plain";
}

export function conceptValueFormatLabel(concept: Pick<Concept, "type" | "valueFormat" | "customUnit">) {
  const format = resolveConceptValueFormat(concept);
  if (format === "custom") return concept.customUnit?.trim() || "Otra";
  if (format === "words") return "Letra";
  return FORMAT_SYMBOLS[format] ?? "Sin";
}

/** Parse a date string (YYYY-MM-DD or full ISO timestamp) to a Date. */
function parseDateInput(value: string): Date | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;

  // Try YYYY-MM-DD first (local time, no timezone shift)
  const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (ymdMatch) {
    const date = new Date(Number(ymdMatch[1]), Number(ymdMatch[2]) - 1, Number(ymdMatch[3]));
    return Number.isNaN(date.getTime()) ? undefined : date;
  }

  // Try full ISO timestamp — extract date parts to avoid timezone shift
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})T/.exec(trimmed);
  if (isoMatch) {
    const date = new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
    return Number.isNaN(date.getTime()) ? undefined : date;
  }

  return undefined;
}

/** Capitalize the month name in a Spanish date string like "12 de febrero de 2024". */
function capitalizeMonth(str: string): string {
  // Match pattern: "DD de MONTH de YYYY" — capitalize the month word
  return str.replace(/(\d+ de )([a-záéíóú]+)( de )/, (_, pre, month, post) => {
    return pre + month.charAt(0).toUpperCase() + month.slice(1) + post;
  });
}

/**
 * Format a date value according to the given format.
 * Input: "2024-02-12" (YYYY-MM-DD)
 * Output depends on format:
 *   - "short":  "12/02/2024"
 *   - "long":   "12 de febrero de 2024"
 *   - "normal": "12 de Febrero de 2024" (capitalized month)
 * Returns "—" for empty/invalid input.
 */
export function formatDateValue(
  value: string,
  format: ConceptDateFormat = "normal",
): string {
  const trimmed = value.trim();
  if (!trimmed) return "—";

  const date = parseDateInput(trimmed);
  if (!date) return trimmed;

  if (format === "short") {
    return date.toLocaleDateString("es-MX", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  }

  // "long" and "normal" use the same Intl options
  const formatted = date.toLocaleDateString("es-MX", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  // "normal" capitalizes the month first letter
  return format === "normal" ? capitalizeMonth(formatted) : formatted;
}

/**
 * A phone as the editor shows it, "+52 (348) 559 5955". Anything that is not a
 * ten-digit Mexican number (an extension, a foreign number) prints as written.
 */
function formatPhoneForDocument(value: string) {
  const written = value.trim();
  const digits = written.replace(/\D/g, "");
  const national = digits.length === 12 && digits.startsWith("52") ? digits.slice(2) : digits;
  // Letters mean the value says more than a number ("ext. 12").
  if (national.length !== 10 || /[a-z]/i.test(written)) return written;
  return formatMexicanPhone(national);
}

/** `presentation`: how the document writes its numbers; the thousands separator is shown unless it says otherwise. */
export function formatConceptValueForDocument(
  concept: Pick<Concept, "type" | "value" | "valueFormat" | "customUnit" | "sourceUnit" | "dateFormat">,
  presentation: NumberPresentation = DEFAULT_NUMBER_PRESENTATION,
) {
  if (concept.type === "date") {
    return formatDateValue(concept.value, concept.dateFormat);
  }
  if (concept.type === "phone") {
    return formatPhoneForDocument(concept.value);
  }
  return formatNumericConceptValue(concept, presentation);
}

/**
 * An amount in pesos («MXN») as a concept prints it in the dictamen: with
 * its unit, «$4,660,990.00 MXN» (video 9.8, 04:18). «M.N.» already carries
 * it; a figure that is not an amount prints as it is. With `legalTender`
 * (print rule 6, R2 of 6 Dec 2026) an amount that never chose its unit (a
 * «Moneda» concept) prints «M.N.», the legal mark, instead of «MXN».
 */
export function withPrintedCurrency(
  concept: Pick<Concept, "type" | "value" | "valueFormat" | "customUnit" | "sourceUnit">,
  formatted: string,
  { legalTender = false }: { legalTender?: boolean } = {},
): string {
  if (!formatted || !isNumericConcept(concept) || resolveConceptValueFormat(concept) !== "mxn") return formatted;
  if (!formatted.startsWith("$") && !formatted.startsWith("-$")) return formatted;
  return `${formatted} ${legalTender && concept.valueFormat === undefined ? "M.N." : "MXN"}`;
}

export function formatNumericConceptValue(
  concept: Pick<Concept, "type" | "value" | "valueFormat" | "customUnit" | "sourceUnit">,
  presentation: NumberPresentation = DEFAULT_NUMBER_PRESENTATION,
) {
  if (!isNumericConcept(concept)) return concept.value.trim();
  return formatNumericValue(concept.value, {
    valueFormat: resolveConceptValueFormat(concept),
    customUnit: concept.customUnit,
    sourceUnit: resolveEffectiveSourceUnit(concept),
  }, presentation);
}

/** Formats that represent non-physical or non-convertible dimensions. */
const NON_CONVERTIBLE_FORMATS = new Set<ConceptValueFormat>(["plain", "mxn", "mxn-mn", "percent", "words", "custom"]);

/** Money as the dictamen prints it: "$2,200,000.00", with the legal tender mark when asked ("$2,200,000.00 M.N."). */
export function formatMoneyForDocument(value: number, options: { legalTender?: boolean } = {}) {
  const money = new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
  return options.legalTender ? `${money} M.N.` : money;
}

export function formatNumericValue(
  value: string,
  formatMetadata: Pick<Concept, "valueFormat" | "customUnit" | "sourceUnit"> = {},
  presentation: NumberPresentation = DEFAULT_NUMBER_PRESENTATION,
) {
  const rawValue = value.trim();
  if (!rawValue) return rawValue;

  const format = formatMetadata.valueFormat ?? "plain";
  const sourceUnit = formatMetadata.sourceUnit ?? formatMetadata.valueFormat ?? "plain";
  const numericValue = parseDocumentNumber(rawValue);
  if (!numericValue) return rawValue;

  let displayValue = numericValue;
  if (
    sourceUnit !== format
    && !NON_CONVERTIBLE_FORMATS.has(sourceUnit)
    && !NON_CONVERTIBLE_FORMATS.has(format)
  ) {
    const converted = convertUnitValue(Number(numericValue), sourceUnit, format);
    if (converted !== null) {
      displayValue = formatConvertedNumber(converted);
    }
  }

  const formattedNumber = formatPlainNumber(displayValue, presentation.thousandsSeparator);

  if (format === "plain") return formattedNumber;

  // In words, as the firm's Excel: «(OCHO MILLONES QUINIENTOS MIL PESOS 00/100 M.N.)».
  if (format === "words") {
    const num = Number(numericValue);
    return Number.isFinite(num) && num >= 0 ? amountInWords(num) : rawValue;
  }

  // Money keeps its separators whatever the document chose (number-presentation.ts).
  if (format === "mxn" || format === "mxn-mn") {
    const num = Number(numericValue);
    if (!Number.isFinite(num)) return rawValue;
    return formatMoneyForDocument(num, { legalTender: format === "mxn-mn" });
  }

  const unit = format === "custom" ? formatMetadata.customUnit?.trim() : FORMAT_SYMBOLS[format];
  return unit ? `${formattedNumber} ${unit}` : rawValue;
}

/**
 * What a numeric concept stores for what was typed. "10%" typed in a concept
 * shown as a percentage is "10" (it prints "10 %"); typed in any other
 * numeric concept it is the fraction, "0.1", as a spreadsheet reads it.
 */
export function normalizeNumericConceptInput(value: string, concept?: Pick<Concept, "type" | "valueFormat">) {
  return normalizeNumericInput(value, { percentUnit: concept !== undefined && resolveConceptValueFormat(concept) === "percent" });
}

/**
 * A percentage typed with its sign, as a number: "10%" and "10 %" are "0.1",
 * "-5%" is "-0.05"; with `percentUnit` the field itself shows "%", so "10%"
 * is "10". Null when the text is not a percentage.
 */
function percentInput(value: string, percentUnit: boolean): string | null {
  const match = /^(-?)\s*(\d[\d,]*\.?\d*|\.\d+)\s*%$/.exec(value.trim());
  if (!match) return null;
  const [, sign, digits] = match;
  const magnitude = Number(digits.replace(/,/g, ""));
  if (!Number.isFinite(magnitude)) return null;
  if (percentUnit) return `${sign}${digits.replace(/,/g, "")}`;
  // Divided as written in decimal, so 10% is 0.1 and not 0.1000000000000001.
  const fraction = Number(`${magnitude}e-2`);
  return `${sign}${String(fraction)}`;
}

export function normalizeNumericInput(value: string, options: { percentUnit?: boolean } = {}) {
  let normalized = value.trim();
  // Remove optional $ currency prefix (MXN canonical)
  normalized = normalized.replace(/^\$\s*/, "");
  const percent = percentInput(normalized, options.percentUnit === true);
  if (percent !== null) return percent;

  // Allow intermediate editing states that are prefixes of valid numbers:
  // "" "-" "-12" "12" "12." "12.5" "1,234" "1,234." "1,234.5"
  // Reject clearly invalid strings (double minus, trailing dot after dot, etc.)

  // Empty or just minus sign — preserve for editing
  if (normalized === "" || normalized === "-") return normalized;

  // Allow trailing minus followed by nothing useful: reject
  // Allow trailing dot: this is a valid intermediate (user is typing decimals)
  // The final regex below handles the full set of valid intermediates

  // Broader intermediate regex: accepts optional trailing dot, optional trailing comma,
  // and incomplete comma groups — all things a user might be mid-typing
  if (/^-?(?:\d{1,3}(?:,\d{3})*|\d+),?$/.test(normalized) || /^-?\d+\.$/.test(normalized)) {
    return normalized.replace(/,/g, "");
  }

  // Final valid numeric: strip commas for the semantic string
  if (/^-?(?:\d{1,3}(?:,\d{3})*|\d+)(?:\.\d+)?$/.test(normalized)) {
    return normalized.replace(/,/g, "");
  }

  // Invalid — return last known good or empty
  return "";
}

function parseDocumentNumber(value: string) {
  const normalized = value.trim().replace(/,/g, "");
  return /^-?\d+(?:\.\d+)?$/.test(normalized) ? normalized : "";
}

/** Format a converted number: up to 6 decimals, no trailing zeros. */
function formatConvertedNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round(value * 1_000_000) / 1_000_000;
  const str = String(rounded);
  return str.includes(".") ? str.replace(/\.?0+$/, "") : str;
}

function formatPlainNumber(value: string, useGrouping: boolean) {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) return value;
  // The decimals written are the decimals printed: "7.50" stays "7.50", not "7.5".
  const decimals = Math.min(value.includes(".") ? value.split(".")[1]?.length ?? 0 : 0, 20);
  return new Intl.NumberFormat("es-MX", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    useGrouping,
  }).format(numericValue);
}

export function getConceptUrlHref(concept: Pick<Concept, "type" | "value">) {
  if (concept.type !== "url") return null;

  const rawValue = concept.value.trim();
  if (!rawValue || /\s/.test(rawValue)) return null;

  const candidate = /^https?:\/\//i.test(rawValue) ? rawValue : `https://${rawValue}`;

  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.href;
  } catch {
    return null;
  }
}
