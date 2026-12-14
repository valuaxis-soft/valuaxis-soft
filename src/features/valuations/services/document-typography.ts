/**
 * The letter of the dictamen: its typeface and one size for the whole
 * document that scales every text in proportion (video 9.2, 4:18). One choice
 * for the document, kept on its carátula section like the palette; the firm
 * keeps the one its new valuations start with. A document that chose nothing
 * prints exactly as before: it sets no variable and no attribute.
 *
 * Pure TypeScript — no React, no side effects.
 */
import { z } from "zod";

export const TYPEFACE_KEYS = ["geist", "arimo", "open-sans", "carlito", "jost", "tinos", "gelasio"] as const;
export type TypefaceKey = (typeof TYPEFACE_KEYS)[number];

export type DocumentTypography = {
  /** Absent, the letter of the format. */
  typeface?: TypefaceKey;
  /** Size of every text in % of the format's; absent, 100. */
  textScale?: number;
};

type Typeface = { key: TypefaceKey; name: string; hint: string; family: string };

/**
 * Every one is open (OFL or Apache) and served from our own origin
 * (src/app/document-fonts.ts), so the PDF carries it embedded.
 */
export const DOCUMENT_TYPEFACES: readonly Typeface[] = [
  { key: "geist", name: "Geist", hint: "la del formato", family: "var(--font-geist-sans), Arial, 'Symbols STIX Two', sans-serif" },
  { key: "arimo", name: "Arimo", hint: "ancho de Arial", family: "'Arimo', 'Arimo Fallback', Arial, 'Symbols STIX Two', sans-serif" },
  { key: "open-sans", name: "Open Sans", hint: "abierta y clara", family: "'Open Sans', 'Open Sans Fallback', Arial, 'Symbols STIX Two', sans-serif" },
  { key: "carlito", name: "Carlito", hint: "ancho de Calibri", family: "'Carlito', 'Carlito Fallback', Arial, 'Symbols STIX Two', sans-serif" },
  { key: "jost", name: "Jost", hint: "geométrica", family: "'Jost', 'Jost Fallback', Arial, 'Symbols STIX Two', sans-serif" },
  { key: "tinos", name: "Tinos", hint: "ancho de Times New Roman", family: "'Tinos', 'Tinos Fallback', 'Times New Roman', 'Symbols STIX Two', serif" },
  { key: "gelasio", name: "Gelasio", hint: "ancho de Georgia", family: "'Gelasio', 'Gelasio Fallback', Georgia, 'Symbols STIX Two', serif" },
];

export const DEFAULT_TYPEFACE: TypefaceKey = "geist";
export const DEFAULT_TEXT_SCALE = 100;

/** The sizes offered; ±1 is one point of the letter of the concepts (11 px), and everything else in its proportion. */
export const TEXT_SCALES = [
  { value: 82, label: "Más chica (−2)" },
  { value: 91, label: "Chica (−1)" },
  { value: 100, label: "Normal (la del formato)" },
  { value: 109, label: "Grande (+1)" },
  { value: 118, label: "Más grande (+2)" },
  { value: 127, label: "Muy grande (+3)" },
] as const;

const isScale = (value: unknown): value is number => TEXT_SCALES.some((scale) => scale.value === value);
const isTypeface = (value: unknown): value is TypefaceKey => TYPEFACE_KEYS.some((key) => key === value);

export const documentTypographySchema = z.object({
  typeface: z.enum(TYPEFACE_KEYS).optional(),
  textScale: z.number().refine(isScale, "Elige uno de los tamaños de letra.").optional(),
});

/** What was chosen, without what is the format's own; undefined when nothing is. */
export function readDocumentTypography(value: unknown): DocumentTypography | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  const { typeface, textScale } = value as Record<string, unknown>;
  const read: DocumentTypography = {
    ...(isTypeface(typeface) && typeface !== DEFAULT_TYPEFACE ? { typeface } : {}),
    ...(isScale(textScale) && textScale !== DEFAULT_TEXT_SCALE ? { textScale } : {}),
  };
  return read.typeface || read.textScale ? read : undefined;
}

export const sameTypography = (a: DocumentTypography | undefined, b: DocumentTypography | undefined) =>
  (a?.typeface ?? DEFAULT_TYPEFACE) === (b?.typeface ?? DEFAULT_TYPEFACE) && (a?.textScale ?? DEFAULT_TEXT_SCALE) === (b?.textScale ?? DEFAULT_TEXT_SCALE);

export const typefaceOf = (typography: DocumentTypography | undefined): Typeface =>
  DOCUMENT_TYPEFACES.find((typeface) => typeface.key === (typography?.typeface ?? DEFAULT_TYPEFACE)) ?? DOCUMENT_TYPEFACES[0];

/** 1 for the size of the format. */
export const textScaleOf = (typography: DocumentTypography | undefined) => (typography?.textScale ?? DEFAULT_TEXT_SCALE) / 100;

/**
 * What the root of a page sets: the letter and the scale as CSS variables and
 * the attribute under which globals.css scales each size of text
 * (`[data-document-text-scale]`). Empty without a choice.
 */
export function typographyProps(typography: DocumentTypography | undefined): { style: Record<string, string>; "data-document-text-scale"?: string; "data-document-typeface"?: string } {
  const chosen = readDocumentTypography(typography);
  return {
    style: {
      ...(chosen?.typeface ? { "--font-document": typefaceOf(chosen).family } : {}),
      ...(chosen?.textScale ? { "--doc-text-scale": String(textScaleOf(chosen)) } : {}),
    },
    ...(chosen?.textScale ? { "data-document-text-scale": String(chosen.textScale) } : {}),
    ...(chosen?.typeface ? { "data-document-typeface": chosen.typeface } : {}),
  };
}

/** What the folded «Formato del documento» says of the letter. */
export function typographySummary(typography: DocumentTypography | undefined): string {
  const scale = TEXT_SCALES.find((entry) => entry.value === (typography?.textScale ?? DEFAULT_TEXT_SCALE));
  return `Letra ${typefaceOf(typography).name}${scale && scale.value !== DEFAULT_TEXT_SCALE ? `, ${scale.label.toLowerCase()}` : ""}`;
}
