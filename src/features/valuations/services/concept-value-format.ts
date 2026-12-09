import type { Concept, ConceptDateFormat, ConceptValueFormat } from "@/features/valuations/model";
import { amountInWords } from "@/features/valuations/engine/amount-in-words";
import { formatMexicanPhone } from "@/features/valuations/services/caratula-validation";
import { DEFAULT_NUMBER_PRESENTATION, type NumberPresentation } from "@/features/valuations/services/number-presentation";

export const NUMERIC_VALUE_FORMAT_OPTIONS: Array<{ value: ConceptValueFormat; label: string; symbol?: string }> = [
  { value: "plain", label: "Sin formato" },
  // R2 (6 Dec 2026): «1,000.00 M.N.», what is used legally, first; «MXN» stays for the amounts that have it.
  { value: "mxn-mn", label: "M.N.", symbol: "M.N." },
  { value: "mxn", label: "MXN", symbol: "MXN" },
  // Video 10.3 (rural land, 8 Dec 2026): unit values per m² and per hectare, one converted into the other.
  { value: "mxn-m2", label: "$/m²", symbol: "$/m²" },
  { value: "mxn-ha", label: "$/ha", symbol: "$/ha" },
  { value: "m", label: "m", symbol: "m" },
  { value: "m2", label: "m²", symbol: "m²" },
  { value: "m3", label: "m³", symbol: "m³" },
  { value: "km", label: "km", symbol: "km" },
  { value: "km2", label: "km²", symbol: "km²" },
  { value: "cm", label: "cm", symbol: "cm" },
  { value: "mm", label: "mm", symbol: "mm" },
  { value: "ha", label: "ha", symbol: "ha" },
  // As the agrarian surveys and the firm's Excel write it: «00-38-57.50 ha» (hectáreas-áreas-centiáreas).
  { value: "ha-a-ca", label: "ha (00-00-00.00)", symbol: "ha" },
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
  "mxn-m2": "$/m²",
  "mxn-ha": "$/ha",
  m: "m",
  m2: "m²",
  m3: "m³",
  km: "km",
  km2: "km²",
  cm: "cm",
  mm: "mm",
  ha: "ha",
  "ha-a-ca": "ha",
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

/** "unitPrice": pesos per unit of surface, base $/m² ($7,000,000/ha is $700/m²). */
type UnitFamily = "length" | "area" | "volume" | "mass" | "unitPrice";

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
  "ha-a-ca": { id: "ha-a-ca", family: "area", factorToBase: 10000, symbol: "ha" },
  // UNIT PRICE (base: $/m²)
  "mxn-m2": { id: "mxn-m2", family: "unitPrice", factorToBase: 1, symbol: "$/m²" },
  "mxn-ha": { id: "mxn-ha", family: "unitPrice", factorToBase: 0.0001, symbol: "$/ha" },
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

/**
 * The unit a formula carries for a figure shown in `format`: a surface (m²,
 * ha, km²) or a unit value per surface ($/m², $/ha). Hectares written as
 * the agrarian surveys do are hectares. Any other format carries none.
 */
export function quantityUnit(format: ConceptValueFormat | undefined): ConceptValueFormat | undefined {
  const unit = format ? UNIT_REGISTRY[format] : undefined;
  if (!unit || (unit.family !== "area" && unit.family !== "unitPrice")) return undefined;
  return unit.id === "ha-a-ca" ? "ha" : unit.id;
}

/** Whether two units measure the same thing (a surface and a surface; $/m² and $/ha). */
export function sameUnitFamily(left: ConceptValueFormat, right: ConceptValueFormat) {
  const a = UNIT_REGISTRY[left];
  const b = UNIT_REGISTRY[right];
  return Boolean(a && b && a.family === b.family);
}

export const isAreaUnit = (unit: ConceptValueFormat | undefined) => Boolean(unit && UNIT_REGISTRY[unit]?.family === "area");
export const isUnitPriceUnit = (unit: ConceptValueFormat | undefined) => Boolean(unit && UNIT_REGISTRY[unit]?.family === "unitPrice");

/** The surface a unit value is quoted on: m² for $/m², ha for $/ha. */
export const areaOfUnitPrice = (unit: ConceptValueFormat): ConceptValueFormat => (unit === "mxn-ha" ? "ha" : "m2");

/** The unit value of an amount divided by a surface: $/ha by hectares, $/m² by anything else (km² is read in m²). */
export const unitPriceOfArea = (unit: ConceptValueFormat): { unit: ConceptValueFormat; area: ConceptValueFormat } =>
  unit === "ha" || unit === "ha-a-ca" ? { unit: "mxn-ha", area: "ha" } : { unit: "mxn-m2", area: "m2" };

/**
 * Hectares as the agrarian surveys write them, hectáreas-áreas-centiáreas:
 * 0.38575 ha (3,857.50 m²) is "00-38-57.50"; 12.5 ha is "12-50-00.00".
 */
export function formatAgrarianHectares(hectares: number): string {
  if (!Number.isFinite(hectares)) return "";
  // In hundredths of a m², so no float is left over between the three parts.
  const hundredths = Math.round(Math.abs(hectares) * 1_000_000);
  const whole = Math.floor(hundredths / 1_000_000);
  const ares = Math.floor((hundredths % 1_000_000) / 10_000);
  const centiares = (hundredths % 10_000) / 100;
  const sign = hectares < 0 && hundredths > 0 ? "-" : "";
  return `${sign}${String(whole).padStart(2, "0")}-${String(ares).padStart(2, "0")}-${centiares.toFixed(2).padStart(5, "0")}`;
}

/** "00-38-57.50" (or "0-38-57.5 ha") as hectares, 0.38575; null when it is not written that way. */
export function parseAgrarianHectares(text: string): number | null {
  // «2026-12-08» is a day, not 2,026 hectares.
  if (/^\d{4}-\d{2}-\d{2}$/.test(text.trim())) return null;
  const match = /^(-?)\s*(\d+)-(\d{1,2})-(\d{1,2}(?:\.\d*)?)\s*(?:ha|has|hect[aá]reas?)?\.?$/i.exec(text.trim());
  if (!match) return null;
  const [, sign, whole, ares, centiares] = match;
  if (Number(ares) >= 100 || Number(centiares) >= 100) return null;
  const hectares = Number(whole) + Number(ares) / 100 + Number(centiares) / 10_000;
  return Number.isFinite(hectares) ? Number(`${sign}${roundTo(hectares, 8)}`) : null;
}

const roundTo = (value: number, decimals: number) => Math.round(value * 10 ** decimals) / 10 ** decimals;

/** Whether a concept's value is kept in one unit and shown in another of the same kind (m² shown in ha). */
function convertsBetween(source: ConceptValueFormat, shown: ConceptValueFormat) {
  return source !== shown && !NON_CONVERTIBLE_FORMATS.has(source) && !NON_CONVERTIBLE_FORMATS.has(shown) && convertUnitValue(1, source, shown) !== null;
}

/** Whether a numeric concept is written in a unit other than the one it keeps its value in (or as agrarian hectares). */
export function editsInShownUnit(concept: Pick<Concept, "type" | "valueFormat" | "sourceUnit">) {
  if (!isNumericConcept(concept)) return false;
  const shown = resolveConceptValueFormat(concept);
  return shown === "ha-a-ca" || convertsBetween(resolveEffectiveSourceUnit(concept), shown);
}

/**
 * What a concept stores for what was typed in its value field: `normalize`
 * reads a figure as the concept always did; hectares typed as the agrarian
 * surveys write them («00-38-57.50») are read as such where the concept
 * shows hectares; and the figure goes to the unit the concept keeps.
 */
export function conceptValueFromInput(concept: Pick<Concept, "type" | "valueFormat" | "sourceUnit">, text: string, normalize: (text: string) => string) {
  const shown = resolveConceptValueFormat(concept);
  const agrarian = (shown === "ha" || shown === "ha-a-ca") && parseAgrarianHectares(text) !== null;
  return conceptValueFromTyped(concept, agrarian ? text.trim() : normalize(text));
}

/**
 * What the value field of a numeric concept shows while it is written: the
 * figure in the unit the concept shows (video 10.3: a surface captured in m²
 * shown in hectares is written in hectares), and the agrarian «00-38-57.50»
 * when it shows them that way. Otherwise the value as stored.
 */
export function conceptEditText(concept: Pick<Concept, "type" | "value" | "valueFormat" | "sourceUnit">): string {
  if (!editsInShownUnit(concept)) return concept.value;
  const shown = resolveConceptValueFormat(concept);
  const source = resolveEffectiveSourceUnit(concept);
  const stored = storedNumber(concept.value, source);
  if (stored === null) return concept.value;
  const inShown = convertsBetween(source, shown) ? convertUnitValue(stored, source, shown) ?? stored : stored;
  return shown === "ha-a-ca" ? formatAgrarianHectares(inShown) : formatConvertedNumber(inShown);
}

/**
 * What a numeric concept stores for a figure typed in the unit it shows: the
 * same figure in the unit it keeps its value in (0.5 typed in hectares of a
 * surface kept in m² is 5000), and the agrarian «00-38-57.50» as hectares.
 * Anything else is stored as given, so a concept without conversion behaves
 * as it always did.
 */
function conceptValueFromTyped(concept: Pick<Concept, "type" | "valueFormat" | "sourceUnit">, typed: string): string {
  if (!isNumericConcept(concept)) return typed;
  const shown = resolveConceptValueFormat(concept);
  const source = resolveEffectiveSourceUnit(concept);
  const agrarian = shown === "ha" || shown === "ha-a-ca" ? parseAgrarianHectares(typed) : null;
  if (!convertsBetween(source, shown)) return agrarian === null ? typed : formatConvertedNumber(agrarian);
  const number = agrarian ?? (parseDocumentNumber(typed) ? Number(parseDocumentNumber(typed)) : null);
  if (number === null) return typed;
  return formatConvertedNumber(convertUnitValue(number, shown, source) ?? number);
}

/** The number a stored value stands for in its unit: hectares written as the agrarian surveys do are read as such. */
function storedNumber(value: string, unit: ConceptValueFormat): number | null {
  const plain = parseDocumentNumber(value);
  if (plain) return Number(plain);
  const agrarian = isAreaUnit(unit) || unit === "plain" ? parseAgrarianHectares(value) : null;
  return agrarian === null ? null : unit === "plain" ? agrarian : convertUnitValue(agrarian, "ha", unit);
}

/**
 * The unit a concept keeps its value in once its «Formato del valor»
 * changes, or undefined to keep the one it has: the value is the figure it
 * shows now, in the unit it shows it in, unless that figure is already a
 * conversion. So 3,857.50 typed in m² and then shown in hectares reads
 * 0.38575 ha, whatever unit (or none) the concept had before m².
 */
export function sourceUnitOnFormatChange(concept: Pick<Concept, "type" | "valueFormat" | "sourceUnit">): ConceptValueFormat | undefined {
  const current = resolveConceptValueFormat(concept);
  const source = resolveEffectiveSourceUnit(concept);
  if (concept.sourceUnit === undefined && source === current) return current;
  if (source !== current && UNIT_REGISTRY[current] && !convertsBetween(source, current)) return current;
  return undefined;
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
  // Hectares written as the agrarian surveys do («00-38-57.50») in a concept that shows them so.
  // In any other format such a text prints as written, as it always did.
  const agrarian = format === "ha-a-ca" ? parseAgrarianHectares(rawValue) : null;
  if (agrarian !== null) return `${formatAgrarianHectares(agrarian)} ha`;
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

  if (format === "ha-a-ca") return `${formatAgrarianHectares(Number(displayValue))} ha`;
  // A unit value: «$700.00/m²», «$7,000,000.00/ha».
  if (format === "mxn-m2" || format === "mxn-ha") {
    const num = Number(displayValue);
    return Number.isFinite(num) ? `${formatMoneyForDocument(num)}${format === "mxn-ha" ? "/ha" : "/m²"}` : rawValue;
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
  if (/^-?(?:\d{1,3}(?:,\d{3})*|\d+),?$/.test(normalized) || /^-?(?:\d{1,3}(?:,\d{3})*|\d+)\.$/.test(normalized)) {
    return normalized.replace(/,/g, "");
  }

  // Final valid numeric: strip commas for the semantic string
  if (/^-?(?:\d{1,3}(?:,\d{3})*|\d+)(?:\.\d+)?$/.test(normalized)) {
    return normalized.replace(/,/g, "");
  }

  // Invalid — return last known good or empty
  return "";
}

/** The units a figure is written with, as typed or pasted from Excel («m2», «mts²», «has», «M.N.»), by the format that shows them. */
const WRITTEN_UNITS: Record<string, ConceptValueFormat> = {
  m: "m", mt: "m", mts: "m", ml: "m", metro: "m", metros: "m",
  m2: "m2", mt2: "m2", mts2: "m2", metros2: "m2", metroscuadrados: "m2",
  m3: "m3", mts3: "m3",
  km: "km", km2: "km2", cm: "cm", mm: "mm",
  ha: "ha", has: "ha", hectarea: "ha", hectareas: "ha",
  "%": "percent",
  kg: "kg", kgs: "kg", g: "g", gr: "g", l: "l", lt: "l", lts: "l", litro: "l", litros: "l",
  in: "in", ft: "ft",
  mn: "mxn-mn", mxn: "mxn-mn", pesos: "mxn-mn",
  "$/m2": "mxn-m2", "$/ha": "mxn-ha",
};

/** The format of a unit written after a figure, or null when it is not one (2 «niveles»). `money`: the figure had a «$». */
function writtenUnit(suffix: string, money: boolean): ConceptValueFormat | null {
  const key = suffix.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "").replace(/\./g, "").replace(/\^/g, "").replace(/²/g, "2").replace(/³/g, "3");
  if (!key) return money ? "mxn-mn" : null;
  const unit = WRITTEN_UNITS[money && key.startsWith("/") ? `$${key}` : key];
  if (!unit) return null;
  // «$1,000 m²» is not a surface: a «$» goes with money or a unit value only.
  if (money && unit !== "mxn-mn" && unit !== "mxn-m2" && unit !== "mxn-ha") return null;
  return unit;
}

/**
 * A figure as it is written with its unit (video 10.4: «3,857.50 m²»,
 * «00-38-57.50 ha», «$700.00/m²», «15%»): the number, as a concept keeps it,
 * and the format of its unit (null without one). Null when the text is not
 * a figure («Agrícola», «2 niveles», a phone, a date).
 */
export function readWrittenFigure(text: string): { number: string; unit: ConceptValueFormat | null } | null {
  const written = text.trim();
  const agrarian = parseAgrarianHectares(written);
  if (agrarian !== null) return { number: formatConvertedNumber(agrarian), unit: "ha-a-ca" };
  const match = /^(-?)\s*(\$)?\s*(\d[\d,]*(?:\.\d+)?)\s*(.*)$/.exec(written);
  if (!match) return null;
  const [, sign, dollar, digits, suffix] = match;
  if (!/^(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(digits)) return null;
  const number = `${sign}${digits.replace(/,/g, "")}`;
  if (!suffix.trim()) return { number, unit: dollar ? "mxn-mn" : null };
  const unit = writtenUnit(suffix, Boolean(dollar));
  return unit ? { number, unit } : null;
}

/** Whether a unit written after a figure is the one a concept shown in `shown` prints. */
function showsWrittenUnit(shown: ConceptValueFormat, unit: ConceptValueFormat) {
  if (unit === shown) return true;
  if (unit === "ha" || unit === "ha-a-ca") return shown === "ha" || shown === "ha-a-ca";
  // An amount in pesos: «M.N.», «MXN», or in words.
  return unit === "mxn-mn" && (shown === "mxn" || shown === "words");
}

/**
 * What a numeric concept stores for what is typed in its value field (video
 * 10.4, 00:25: with «3,857.50 m2» written, erasing the «2» erased the whole
 * value). A figure is stored as a number, also with the unit the concept
 * shows written after it; anything else is kept as it is written, never
 * emptied, so the field loses one character at a time.
 */
export function numericConceptInput(concept: Pick<Concept, "type" | "valueFormat">, text: string): string {
  const normalized = normalizeNumericConceptInput(text, concept);
  if (normalized !== "" || text.trim() === "") return normalized;
  const figure = readWrittenFigure(text);
  if (figure?.unit && showsWrittenUnit(resolveConceptValueFormat(concept), figure.unit)) return figure.number;
  return text;
}

/**
 * What a concept takes from a value pasted in it from Excel (video 10.4,
 * 01:00): a figure with the unit the concept shows is stored as its number;
 * one with another unit («00-38-57.50 ha» where it showed m²) brings its
 * unit; a text («Agrícola») in a text concept that showed a unit shows none.
 * A figure without a unit keeps the unit the concept has.
 */
export function pastedConceptValue(concept: Concept, text: string): Partial<Concept> {
  const written = text.trim();
  if (!written || !supportsValueFormat(concept)) return { value: written };
  const numeric = isNumericConcept(concept);
  const figure = readWrittenFigure(written);
  const asTyped = () => ({ value: numeric ? conceptValueFromInput(concept, written, (typed) => numericConceptInput(concept, typed)) : written });
  if (!figure) {
    return numeric && isTextConcept(concept) ? { value: written, valueFormat: undefined, sourceUnit: undefined, customUnit: undefined } : { value: written };
  }
  if (!figure.unit || showsWrittenUnit(resolveConceptValueFormat(concept), figure.unit)) return asTyped();
  return { value: figure.number, valueFormat: figure.unit, sourceUnit: undefined, customUnit: undefined };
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
