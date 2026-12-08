import { z } from "zod";
import {
  MAX_VALIDITY_MONTHS,
  MIN_VALIDITY_MONTHS,
  parseSignatures,
  VALIDITY_MONTHS_ERROR,
  type ValuationSignature,
} from "@/features/valuations/services/valuation-signatures";
import { comparableReviewChecklistSchema } from "@/features/valuations/calculation/comparable-review-checklist";
import { documentTypographySchema } from "@/features/valuations/services/document-typography";
import { documentPaletteSchema } from "@/features/valuations/services/document-palette";
import { normalizeFolioPrefix, normalizeRfc } from "./firm-rules";

const COMPARABLE_MONTHS_ERROR = "La vigencia de los comparables va de 1 a 12 meses.";

const optionalText = (max: number) =>
  z.string().trim().max(max).transform((value) => (value.length ? value : null)).nullable().optional()
    .transform((value) => value ?? null);

export const firmSettingsSchema = z.object({
  legalName: optionalText(220),
  // Optional and never a reason not to save (video 10.1: a made-up one stopped the address from saving); the form warns.
  rfc: z.string().transform(normalizeRfc).pipe(z.string().max(20, "El RFC tiene máximo 20 caracteres."))
    .transform((value) => (value.length ? value : null)).nullable().optional()
    .transform((value) => value ?? null),
  address: optionalText(500),
  phone: optionalText(30),
  email: z.string().trim().toLowerCase().max(180).transform((value) => (value.length ? value : null)).nullable().optional()
    .transform((value) => value ?? null)
    .refine((value) => value === null || z.email().safeParse(value).success, "Escribe un correo válido."),
  /** The signatures every new valuation starts with; none when left out. */
  signers: z.unknown().optional().transform((value, context): ValuationSignature[] => {
    const parsed = parseSignatures(value ?? []);
    if (parsed.ok) return parsed.value;
    context.addIssue({ code: "custom", message: parsed.error });
    return z.NEVER;
  }),
  validityMonths: z.number().int(VALIDITY_MONTHS_ERROR).min(MIN_VALIDITY_MONTHS, VALIDITY_MONTHS_ERROR).max(MAX_VALIDITY_MONTHS, VALIDITY_MONTHS_ERROR),
  folioPrefix: z.string().transform(normalizeFolioPrefix).pipe(z.string().min(1, "Escribe un prefijo.").max(10, "Máximo 10 caracteres.")),
  /** Months a comparable of the firm's base stays valid; a client of before leaves it out and it stays as stored. */
  comparableValidityMonths: z.number().int(COMPARABLE_MONTHS_ERROR).min(1, COMPARABLE_MONTHS_ERROR).max(12, COMPARABLE_MONTHS_ERROR).optional(),
});

export type FirmSettingsInput = z.infer<typeof firmSettingsSchema>;

/** Despacho → Revisión de comparables: the checklist (null: back to the built-in one) and the months of validity. */
export const comparableReviewSettingsSchema = z.object({
  checklist: comparableReviewChecklistSchema.nullable(),
  validityMonths: z.number().int(COMPARABLE_MONTHS_ERROR).min(1, COMPARABLE_MONTHS_ERROR).max(12, COMPARABLE_MONTHS_ERROR),
});

export type ComparableReviewSettingsInput = z.infer<typeof comparableReviewSettingsSchema>;

/** Despacho → Colores del dictamen: the firm's palette, or null to go back to the document's own blue. */
export const firmDocumentPaletteSchema = z.object({ palette: documentPaletteSchema.nullable() });

/** Despacho → Letra del dictamen: the firm's letter, or null to go back to the format's. */
export const firmDocumentTypographySchema = z.object({ typography: documentTypographySchema.nullable() });
