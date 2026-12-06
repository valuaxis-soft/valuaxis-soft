/**
 * The lawyer's blanks («______») and the provider's data that fills them
 * (docs/LEGAL.md, «Publicar»). Only the blanks change: every other character
 * of the text stays as the lawyer wrote it. Each blank is told apart by the
 * words right before it, so a value lands in its place in every document.
 */
import { LEGAL_BLANK } from "./legal-documents";

/** What a blank asks for, as the documents name it. */
export const LEGAL_BLANK_FIELDS = {
  domicilio: "Domicilio",
  correoAtencion: "Correo electrónico de atención",
  correoPrivacidad: "Correo electrónico para privacidad y derechos ARCO",
  telefono: "Teléfono y WhatsApp de atención",
  sitio: "Sitio web",
  banco: "Banco (pago por transferencia o depósito)",
  clabe: "Cuenta CLABE",
  titular: "Titular de la cuenta",
  plazoAbono: "Plazo de abono de un pago por transferencia o depósito",
} as const;
export type LegalBlankField = keyof typeof LEGAL_BLANK_FIELDS;
export type LegalBlankValues = Partial<Record<LegalBlankField, string>>;

/**
 * The data file `pnpm legal:fill --datos` reads: a JSON object with the data
 * of LEGAL_BLANK_FIELDS. It lives outside the repository (the provider's data
 * is not kept in code, docs/LEGAL.md); a datum left out keeps its blank.
 */
export function parseLegalBlankValues(json: string): LegalBlankValues {
  const data: unknown = JSON.parse(json);
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("El archivo de datos es un objeto JSON.");
  const values: LegalBlankValues = {};
  for (const [field, value] of Object.entries(data)) {
    if (!(field in LEGAL_BLANK_FIELDS)) throw new Error(`Dato desconocido: «${field}». Van: ${Object.keys(LEGAL_BLANK_FIELDS).join(", ")}.`);
    if (value === null || value === "") continue;
    if (typeof value !== "string") throw new Error(`«${field}» va como texto.`);
    values[field as LegalBlankField] = value;
  }
  return values;
}

/** The words before a blank and the datum it asks for, in the order they are tried. */
const CONTEXTS: Array<[RegExp, LegalBlankField]> = [
  [/domicilio(?: en|:)\s*$/i, "domicilio"],
  [/notificaciones relacionadas con este aviso:\s*$/i, "domicilio"],
  [/correo electrónico de atención:\s*$/i, "correoAtencion"],
  [/derechos ARCO,\s*$/i, "correoPrivacidad"],
  [/teléfono y WhatsApp de atención:\s*$/i, "telefono"],
  [/sitio web(?: de la Plataforma)?[,:]\s*$/i, "sitio"],
  [/\bbanco\s*$/i, "banco"],
  [/\bCLABE\s*$/i, "clabe"],
  [/\btitular\s*$/i, "titular"],
  [/se abonan a su saldo dentro de\s*$/i, "plazoAbono"],
];
const CONTEXT_CHARS = 80;

/** Each blank of a text, in order, with the datum it asks for (null when its words are not known). */
export function legalBlanks(text: string): Array<{ index: number; field: LegalBlankField | null; before: string }> {
  const blanks: Array<{ index: number; field: LegalBlankField | null; before: string }> = [];
  for (let index = text.indexOf(LEGAL_BLANK); index >= 0; index = text.indexOf(LEGAL_BLANK, index + LEGAL_BLANK.length)) {
    const before = text.slice(Math.max(0, index - CONTEXT_CHARS), index);
    blanks.push({ index, field: CONTEXTS.find(([words]) => words.test(before))?.[1] ?? null, before });
  }
  return blanks;
}

/** Why a value cannot go in its blank, or null. */
function invalidValue(field: LegalBlankField, value: string): string | null {
  if (!value.trim() || value !== value.trim()) return "va sin espacios al inicio ni al final";
  if (/[\r\n]/.test(value) || value.includes("_")) return "va en un solo renglón y sin «_»";
  if ((field === "correoAtencion" || field === "correoPrivacidad") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return "no es un correo";
  if (field === "clabe" && !/^\d{18}$/.test(value)) return "la CLABE son 18 dígitos";
  return null;
}

export type LegalFill = {
  text: string;
  /** The blanks filled and the ones still empty, by datum, in order of appearance. */
  filled: LegalBlankField[];
  missing: LegalBlankField[];
  /** Blanks whose words are not known: they stay as they are. */
  unknown: string[];
};

/** The text with each blank whose datum is known replaced by it; nothing else changes. */
export function fillLegalBlanks(text: string, values: LegalBlankValues): LegalFill {
  for (const [field, value] of Object.entries(values) as Array<[LegalBlankField, string | undefined]>) {
    const problem = value === undefined ? null : invalidValue(field, value);
    if (problem) throw new Error(`${LEGAL_BLANK_FIELDS[field]}: ${problem}.`);
  }
  const result: LegalFill = { text: "", filled: [], missing: [], unknown: [] };
  let from = 0;
  for (const blank of legalBlanks(text)) {
    result.text += text.slice(from, blank.index);
    from = blank.index + LEGAL_BLANK.length;
    const value = blank.field ? values[blank.field] : undefined;
    if (!blank.field) result.unknown.push(blank.before.trim().slice(-40));
    else if (value) result.filled.push(blank.field);
    else result.missing.push(blank.field);
    result.text += value ?? LEGAL_BLANK;
  }
  result.text += text.slice(from);
  return result;
}
