/**
 * Conclusion of the valuation as the editor and the API exchange it: the value
 * each approach stored, how the appraiser concludes, and the concluded value.
 */
import { weightedTerms, type Approach, type ConclusionInput, type WeightKey, type WeightedValue } from "../engine/conclusion";
import { DEFAULT_ENGINE_CONFIG, withRounding, type EngineConfig } from "../engine/config";
import type { CapturedFormulas, PercentFields } from "./captured-formulas";
import type { ReportApproach } from "../services/report-approaches";

export type ConclusionMethod = ConclusionInput["method"];

/**
 * The values a valuation may list in its "resumen de valores" (video 5.1,
 * 3 Nov 2026): the approaches and the statistical methods of the market for
 * sale. The appraiser picks which ones the conclusion lists and names each.
 */
export const SUMMARY_SOURCES = ["costos", "mercado-inmuebles", "mercado-terrenos", "mercado-rentas", "ingresos", "regresion", "metas"] as const;
export type CalculatedSummarySource = (typeof SUMMARY_SOURCES)[number];
/**
 * A block of «Métodos alternativos» is a method and a value of the resumen
 * (video 9.17, 12:50: «en métodos alternativos cada bloque es un método. Si
 * ellos agregan otro bloque, sería otro método»): `metodo:<id del bloque>`.
 */
export const METHOD_SOURCE_PREFIX = "metodo:";
export type MethodSummarySource = `metodo:${string}`;
export type SummarySource = CalculatedSummarySource | MethodSummarySource;
export const isMethodSource = (source: string): source is MethodSummarySource => source.startsWith(METHOD_SOURCE_PREFIX) && source.length > METHOD_SOURCE_PREFIX.length;
export const methodSource = (blockId: string): MethodSummarySource => `${METHOD_SOURCE_PREFIX}${blockId}`;
/** Most methods the conclusion keeps, and so most rows of the resumen. */
export const MAX_SUMMARY_METHODS = 30;

/**
 * The value of each block of «Métodos alternativos», as the editor reads it
 * in the document (the figure of its value box): the server has no
 * evaluation of the appraiser's own tables, so the panel sends it.
 */
export type AlternativeMethodValue = { id: string; label: string; value: number | null };

export const SUMMARY_SOURCE_LABELS: Record<CalculatedSummarySource, string> = {
  costos: "Valor por enfoque de costos",
  "mercado-inmuebles": "Valor por enfoque de mercado",
  "mercado-terrenos": "Valor de terreno por enfoque de mercado",
  "mercado-rentas": "Cálculo de renta mensual",
  ingresos: "Valor por enfoque de ingresos",
  regresion: "Valor estimado por regresión",
  metas: "Valor estimado por programación por metas",
};

/** The name a value is offered under: its calculation's, or the title of the method's block. */
export function summarySourceLabel(source: SummarySource, methods: readonly AlternativeMethodValue[] = []): string {
  if (!isMethodSource(source)) return SUMMARY_SOURCE_LABELS[source];
  const id = source.slice(METHOD_SOURCE_PREFIX.length);
  return methods.find((method) => method.id === id)?.label.trim() || "Método alternativo";
}

/** One line of the resumen de valores: which value, under the name the appraiser wrote. */
export type ConclusionSummaryRow = { source: SummarySource; label: string };

export type ConclusionSettingsDto = {
  method: ConclusionMethod;
  justification: string | null;
  /**
   * The lines of the resumen de valores the appraiser chose; absent, the
   * conclusion lists the three approaches as always. With one line only,
   * the concluded value is that value.
   */
  summaryRows?: ConclusionSummaryRow[];
  /**
   * With one line only in the resumen, the concluded value prints under that
   * line's name (V7.3-28); otherwise under the name the appraiser gave it.
   */
  concludedNameFromRow?: boolean;
  /** The dictamen prints a chart of the values of the resumen (V7.1-26, «extra»): off unless chosen. */
  valueChart?: boolean;
  /** Excel ROUND digits of the concluded value, the appraiser's choice; undefined keeps the default, null is no rounding. */
  rounding?: number | null;
  /** Formulas typed in the weights ("method.weights.costos", "method.weights.metodo:<id>"); absent keeps the stored ones whose value did not change. */
  formulas?: CapturedFormulas;
  /**
   * The value the valuation concludes with, chosen among all of them (video
   * 9.17, 14:08: «¿cuáles quieres mostrar y con cuál quieres concluir?»);
   * absent, the method (one approach or the weighting) decides as always.
   */
  concludeWith?: SummarySource;
  /** The blocks of «Métodos alternativos» with their values, as the editor last read them. */
  methods?: AlternativeMethodValue[];
};

/** The weights are typed as percentages. */
export const CONCLUSION_PERCENT_FIELDS: PercentFields = (path) => path.startsWith("method.weights.");

export function conclusionEngineConfig(settings: Pick<ConclusionSettingsDto, "rounding"> & { issuedIncomeRounding?: boolean }): EngineConfig {
  const config = settings.rounding === undefined ? DEFAULT_ENGINE_CONFIG : withRounding(DEFAULT_ENGINE_CONFIG, { conclusion: settings.rounding });
  return settings.issuedIncomeRounding ? { ...config, rounding: { ...config.rounding, summaryRoundsIncome: true } } : config;
}

export type ConclusionCalculationDto = ConclusionSettingsDto & {
  /** Value each approach stored; null when it does not apply. */
  values: Record<Approach, number | null>;
  /** The market value comes from the building comparables when there are any, else from land; from the equipment offers in a machinery valuation. */
  marketSource: "INMUEBLE_VENTA" | "TERRENO_VENTA" | "MAQUINARIA_VENTA" | null;
  /** The approaches the document leaves out of the dictamen: their values read "no aplica". */
  excluded?: ReportApproach[];
  /** Every value the valuation has to list in the resumen de valores; null when it is not calculated. */
  available?: Partial<Record<SummarySource, number | null>>;
  /** Concluded before income had one figure: its summary rounds the income value, as it was issued (FAL-45). */
  issuedIncomeRounding?: boolean;
  configured: boolean;
  locked: boolean;
};

/** The figure of a value: its calculation's, or the one the editor read in the method's block; null when it has none. */
export function summarySourceValue(calculation: Pick<ConclusionCalculationDto, "available" | "methods">, source: SummarySource): number | null {
  if (!isMethodSource(source)) return calculation.available?.[source] ?? null;
  const id = source.slice(METHOD_SOURCE_PREFIX.length);
  return calculation.methods?.find((method) => method.id === id)?.value ?? null;
}

/** The approach slot of the engine a summary value concludes through. */
export function summarySourceApproach(source: SummarySource): Approach {
  if (source === "costos" || source === "ingresos") return source;
  return "mercado";
}

/** The lines of the resumen de valores with their values: the rows chosen, or none when the conclusion lists the approaches as always. */
export function summaryRowValues(calculation: Pick<ConclusionCalculationDto, "summaryRows" | "available" | "methods">): Array<ConclusionSummaryRow & { value: number | null }> {
  return (calculation.summaryRows ?? []).map((row) => ({
    ...row,
    label: row.label.trim() || summarySourceLabel(row.source, calculation.methods),
    value: summarySourceValue(calculation, row.source),
  }));
}

/**
 * The resumen with a value added: the first one added starts from the three
 * approaches the conclusion listed until then, so adding a value never takes
 * the others away (FAL-03: costos and mercado disappeared from the
 * dictamen). The market is the one the conclusion takes (buildings, else
 * land). A machinery valuation, whose values are not among these, starts
 * from the value alone.
 */
export function summaryRowsWith(
  calculation: Pick<ConclusionCalculationDto, "summaryRows" | "marketSource" | "methods">,
  source: SummarySource,
): ConclusionSummaryRow[] {
  const current = calculation.summaryRows ?? [];
  const starting: ConclusionSummaryRow[] = current.length || calculation.marketSource === "MAQUINARIA_VENTA"
    ? current
    : [
        { source: "costos", label: SUMMARY_SOURCE_LABELS.costos },
        { source: calculation.marketSource === "TERRENO_VENTA" ? "mercado-terrenos" : "mercado-inmuebles", label: SUMMARY_SOURCE_LABELS["mercado-inmuebles"] },
        { source: "ingresos", label: SUMMARY_SOURCE_LABELS.ingresos },
      ];
  return starting.some((row) => row.source === source) ? starting : [...starting, { source, label: summarySourceLabel(source, calculation.methods) }];
}

/**
 * The blocks of «Métodos alternativos» a weighting weighs, with the value and
 * the name each prints with in the resumen; none when it weighs approaches
 * only, so the weighting of before computes as always.
 */
function weightedMethods(calculation: Pick<ConclusionCalculationDto, "method" | "methods">): Partial<Record<WeightKey, WeightedValue>> | undefined {
  if (calculation.method.kind !== "weighted") return undefined;
  const keys = (Object.keys(calculation.method.weights) as WeightKey[]).filter(isMethodSource);
  if (!keys.length) return undefined;
  return Object.fromEntries(keys.map((key) => [key, {
    label: summarySourceLabel(key, calculation.methods),
    value: summarySourceValue({ methods: calculation.methods }, key),
  }]));
}

/**
 * What the engine concludes with: the method over the approach values as
 * always, except when the resumen lists one value only: then that value is
 * the concluded one, through the approach slot it belongs to. A weighting
 * takes the blocks of «Métodos alternativos» it weighs too (7 Dec 2026).
 */
export function conclusionInput(calculation: Pick<ConclusionCalculationDto, "values" | "method" | "summaryRows" | "available" | "methods" | "concludeWith">): ConclusionInput {
  // The value chosen to conclude with, wherever it is (video 9.17, 14:08).
  if (calculation.concludeWith) {
    const value = summarySourceValue(calculation, calculation.concludeWith);
    const approach = summarySourceApproach(calculation.concludeWith);
    return { values: { costos: null, mercado: null, ingresos: null, [approach]: value }, method: { kind: "single", approach } };
  }
  const rows = summaryRowValues(calculation);
  if (rows.length !== 1 || rows[0].value === null) {
    const others = weightedMethods(calculation);
    return { values: calculation.values, method: calculation.method, ...(others ? { others } : {}) };
  }
  const approach = summarySourceApproach(rows[0].source);
  return { values: { costos: null, mercado: null, ingresos: null, [approach]: rows[0].value }, method: { kind: "single", approach } };
}

/** Until the appraiser decides, conclude with the first approach that has a value, cost first as in Arandas. */
export function defaultMethod(values: Record<Approach, number | null>): ConclusionMethod {
  const approach = (["costos", "mercado", "ingresos"] as const).find((key) => values[key] !== null) ?? "costos";
  return { kind: "single", approach };
}

export function canConclude(calculation: Pick<ConclusionCalculationDto, "values" | "method" | "summaryRows" | "available" | "methods" | "concludeWith">) {
  const { values, method, others } = conclusionInput(calculation);
  if (method.kind === "single") return values[method.approach] !== null;
  const used = weightedTerms(values, method.weights, others);
  return used.length > 0 && Math.abs(used.reduce((sum, term) => sum + term.weight, 0) - 1) < 1e-9;
}
