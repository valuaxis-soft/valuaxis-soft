import { z } from "zod";
import { capturedFormulasSchema } from "./captured-formulas";
import { CONSERVATION_CRITERIA, COST_BOX_AMOUNTS, INDIRECT_FIGURES, LAND_FIGURES, MAX_CONSERVATION_OPTIONS, MAX_COST_EXTRA_VALUES, MAX_EXTRA_DEMERIT_FACTORS, MAX_INDIRECTS, ROW_FIGURES, isConservationRating } from "./cost-types";
import { roundingSchema, surfacePowerSchema } from "./market-schemas";

const text = (max: number) => z.string().trim().max(max);
const amount = z.number().finite().min(0).max(1e12).nullable();
const factor = z.number().finite().min(0).max(10);
const fraction = z.number().finite().min(0).max(1);
/** A factor with an Excel formula: empty (or missing, in older clients) takes the formula. */
const formulaFactor = factor.nullable().default(null);
/** Calificación of the conservation, as the sheet «ROSS HEIDECKE» rates it; missing in older clients. */
const conservationRating = z.number().refine(isConservationRating, "La calificación de conservación va de 2 a 10.").nullable().default(null);

/** The factors added after "Otro"; missing in older clients. */
const extraFactors = z.array(factor).max(MAX_EXTRA_DEMERIT_FACTORS).default([]);
/** Figures of the calculation typed over, by the cell they are; missing in older clients and while there are none. */
const figures = <K extends string>(known: Readonly<Record<K, string>>) =>
  z.partialRecord(z.enum(Object.keys(known) as [K, ...K[]]), z.number().finite().min(-1e12).max(1e12)).optional();
/** The state picked in a criterion other than Ross-Heidecke; missing in older clients. */
const conservationState = text(60).nullable().optional();
const demeritColumns = z.object({
  other: text(40),
  extra: z.array(text(40)).max(MAX_EXTRA_DEMERIT_FACTORS),
  conservation: z.object({
    kind: z.enum(CONSERVATION_CRITERIA, "Criterio de conservación inválido."),
    name: text(60),
    options: z.array(z.object({ label: text(60), factor: z.number().finite().min(0, "Un factor de conservación va de 0 a 10.").max(10, "Un factor de conservación va de 0 a 10.") }))
      .max(MAX_CONSERVATION_OPTIONS, `Un criterio lleva hasta ${MAX_CONSERVATION_OPTIONS} estados.`),
  }).optional(),
});

const uniqueRefs = (rows: { ref: string }[]) => new Set(rows.map((row) => row.ref.toLowerCase())).size === rows.length;

const constructionRef = text(20).min(1, "Cada construcción necesita su referencia.");

/** The construction types of the construction section: the single capture of their surface, age and useful life. */
export const constructionTypesSchema = z.object({
  types: z.array(z.object({
    // The type's row; absent for a new type, or from a client that matches types by reference.
    id: z.number().int().positive().optional(),
    ref: constructionRef,
    description: text(500),
    classification: text(120),
    quality: text(120),
    area: amount,
    age: amount,
    usefulLife: amount,
  })).max(30).refine(uniqueRefs, "Las referencias de los tipos de construcción no se pueden repetir."),
  formulas: capturedFormulasSchema.optional(),
});

export type ConstructionTypesPayload = z.infer<typeof constructionTypesSchema>;

export const costInputSchema = z.object({
  land: z.object({
    subjectArea: amount,
    referenceArea: amount,
    unitValue: amount,
    surfacePower: surfacePowerSchema,
    factors: z.object({
      negotiation: factor,
      location: factor,
      services: factor,
      classification: factor,
      topography: factor,
    }),
    surfaceFactor: formulaFactor,
    resultantFactor: formulaFactor,
    figures: figures(LAND_FIGURES),
  }),
  // The type's data is optional: it belongs to the construction section, and only creates a missing type.
  constructions: z.array(z.object({
    ref: constructionRef,
    description: text(500).optional(),
    classification: text(120).optional(),
    quality: text(120).optional(),
    area: amount.optional(),
    age: amount.optional(),
    usefulLife: amount.optional(),
    conservation: factor.nullable(),
    conservationRating,
    conservationState,
    ageFactor: formulaFactor,
    otherFactor: factor,
    extraFactors,
    resultantFactor: formulaFactor,
    completion: fraction,
    undivided: fraction,
    unitReplacementCost: amount,
    figures: figures(ROW_FIGURES),
  })).max(30).refine(uniqueRefs, "Las referencias de las construcciones no se pueden repetir."),
  installations: z.array(z.object({
    ref: text(20).min(1, "Cada instalación necesita su referencia."),
    // An installation captured without its description yet (unit, quantity, state, value…) is kept: it used to wait in the
    // panel and was lost on reloading. It prints once described.
    description: text(500),
    share: z.enum(["P", "C"]),
    unit: text(30),
    quantity: amount,
    age: amount,
    usefulLife: amount,
    conservation: factor.nullable(),
    conservationRating,
    conservationState,
    maintenance: text(120),
    // The cost approach's own name of the installation; missing in older clients (linked to the description).
    costName: text(500).nullable().optional(),
    ageFactor: formulaFactor,
    otherFactor: factor,
    extraFactors,
    resultantFactor: formulaFactor,
    completion: fraction,
    undivided: fraction,
    unitReplacementCost: amount,
    figures: figures(ROW_FIGURES),
  })).max(60).refine(uniqueRefs, "Las referencias de las instalaciones no se pueden repetir."),
  indirects: z.array(z.object({
    concept: text(180),
    // Typed as a percentage (10 = 10 %) and sent as its fraction (video 8.14, 45:09).
    percentage: z.number().finite().min(0, "El porcentaje de un indirecto va de 0 % a 100 %.").max(1, "El porcentaje de un indirecto va de 0 % a 100 %.").nullable(),
    base: amount,
    figures: figures(INDIRECT_FIGURES),
  })).max(MAX_INDIRECTS),
  rounding: z.object({
    land: roundingSchema, constructions: roundingSchema, installations: roundingSchema, physicalValue: roundingSchema,
    // Missing in older clients: D and the other amounts of the boxes are not rounded.
    indirects: roundingSchema.optional(),
    boxes: z.partialRecord(z.enum(COST_BOX_AMOUNTS), roundingSchema).optional(),
  }).optional(),
  columns: z.object({
    constructions: demeritColumns,
    installations: demeritColumns,
    showMaintenance: z.boolean().nullable(),
    excludedTypes: z.array(text(20)).max(30).optional(),
    extraValues: z.array(z.object({ id: text(40).min(1), label: text(120), amount })).max(MAX_COST_EXTRA_VALUES).optional(),
    // Taken out of the calculation, kept as written (a formula too) to be brought back.
    removedIndirects: z.array(z.object({ concept: text(180), percentage: text(2000), base: text(2000) })).max(MAX_INDIRECTS).optional(),
  }).optional(),
  formulas: capturedFormulasSchema.optional(),
});

/** What the service takes: the parsed body, or a capture of an older client without the formula factors. */
export type CostInputPayload = z.input<typeof costInputSchema>;
