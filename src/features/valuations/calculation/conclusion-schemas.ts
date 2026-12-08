import { z } from "zod";
import { capturedFormulasSchema } from "./captured-formulas";
import { MAX_SUMMARY_METHODS, METHOD_SOURCE_PREFIX, SUMMARY_SOURCES, type MethodSummarySource, type SummarySource } from "./conclusion-types";
import { roundingSchema } from "./market-schemas";
import { INTANGIBLE_REFUSAL_MESSAGE, mentionsIntangibles } from "../services/intangible-labels";
import { REPORT_APPROACHES } from "../services/report-approaches";

const approach = z.enum(["costos", "mercado", "ingresos"]);
/** The name of a value of the resumen never concludes on intangibles (24 Nov 2026). */
/** A value of the calculation, or a block of «Métodos alternativos» by its id. */
const summarySource = z.union([
  z.enum(SUMMARY_SOURCES),
  z.string().trim().max(160).regex(new RegExp(`^${METHOD_SOURCE_PREFIX}[\\w:.-]+$`)).transform((value) => value as SummarySource),
]);
const methodKey = z.string().trim().max(160).regex(new RegExp(`^${METHOD_SOURCE_PREFIX}[\\w:-]+$`)).transform((value) => value as MethodSummarySource);
/**
 * A weight: of an approach, or of a block of «Métodos alternativos» by its id
 * (7 Dec 2026). Weights by approach only, as stored before, read as always.
 */
const weights = z.partialRecord(z.union([approach, methodKey]), z.number().finite().min(0).max(1))
  .refine((given) => Object.keys(given).length <= 3 + MAX_SUMMARY_METHODS, "Demasiados pesos.");
const methodValue = z.object({
  id: z.string().trim().min(1).max(150),
  label: z.string().trim().max(200),
  value: z.number().finite().nullable(),
});
const summaryRow = z.object({
  source: summarySource,
  label: z.string().trim().max(200).refine((label) => !mentionsIntangibles(label), INTANGIBLE_REFUSAL_MESSAGE),
});

export const conclusionSettingsSchema = z.object({
  method: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("single"), approach }),
    z.object({ kind: z.literal("weighted"), weights }),
  ]),
  justification: z.string().trim().max(4000).nullable().transform((value) => value || null),
  rounding: roundingSchema.optional(),
  formulas: capturedFormulasSchema.optional(),
  /** Absent keeps the resumen as stored; an empty list lists the approaches as always. */
  summaryRows: z.array(summaryRow).max(SUMMARY_SOURCES.length + MAX_SUMMARY_METHODS).optional(),
  /** The value to conclude with; null goes back to the method. Absent keeps what is stored. */
  concludeWith: summarySource.nullable().optional(),
  /** The blocks of «Métodos alternativos» with their values as the editor reads them. Absent keeps what is stored. */
  methods: z.array(methodValue).max(MAX_SUMMARY_METHODS).optional(),
  /** Absent keeps what is stored. */
  concludedNameFromRow: z.boolean().optional(),
  valueChart: z.boolean().optional(),
  /** The approaches the editor leaves out of the dictamen now, saved or not: the answer reads with them. Nothing is stored. */
  excluded: z.array(z.enum(REPORT_APPROACHES)).max(REPORT_APPROACHES.length).optional(),
});

/**
 * `?excluidos=costos,mercado-terrenos` of GET: the approaches the editor
 * leaves out now (empty: none); absent, the saved document's.
 */
export const conclusionViewQuerySchema = z.string().max(200).nullable().transform((value, context) => {
  if (value === null) return undefined;
  const items = value.split(",").map((item) => item.trim()).filter(Boolean);
  const parsed = z.array(z.enum(REPORT_APPROACHES)).max(REPORT_APPROACHES.length).safeParse(items);
  if (!parsed.success) {
    context.addIssue({ code: "custom", message: "Enfoques excluidos inválidos." });
    return z.NEVER;
  }
  return parsed.data;
});

export type ConclusionSettingsPayload = z.infer<typeof conclusionSettingsSchema>;
