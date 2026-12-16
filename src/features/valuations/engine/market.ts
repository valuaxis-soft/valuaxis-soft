/**
 * Comparative market approach and the homologation it shares with the rent
 * market. Formulas follow docs/fase0/metodologia/02-mercado-homologacion.md.
 */
import { ADOPTED_VALUE_TOLERANCE, type EngineConfig, type SurfaceOrientation } from "./config";
import { marketSurfaceFormulaText, productInOrder, resolveFactorSlots, surfaceFactor, type FactorSlot } from "./factors";
import { roundIfSet, shownAmount, shownFactor } from "./rounding";
import { Trace, TYPED_FIGURE_FORMULA, type TraceStep } from "./trace";

export type ComparableInput = {
  id: string;
  /** Offer price (or monthly rent in the rent market). */
  price: number;
  area: number;
  /** Factors in capture order, with SURFACE_SLOT where the surface factor goes. */
  factors: FactorSlot[];
  /** Surface factor the appraiser typed instead of the formula. */
  surfaceFactor?: number;
  /** Figures of the homologation the appraiser typed over the ones it gives; what follows is calculated with them. */
  typed?: Partial<Record<HomologationFigure, number>>;
};

/** The figures of a comparable's row the homologation gives. */
export const HOMOLOGATION_FIGURES = ["unitValue", "resultant", "homologated"] as const;
export type HomologationFigure = (typeof HOMOLOGATION_FIGURES)[number];

export type HomologationInput = {
  subjectArea: number;
  /** Lote tipo when the appraiser homologates against it; defaults to the subject. */
  baseArea?: number;
  surfacePower: number;
  comparables: ComparableInput[];
  /** 10,000 when unit values are per hectare with areas in m² (rural). */
  unitScale?: number;
};

export type HomologatedComparable = {
  id: string;
  unitValue: number;
  surfaceFactor: number;
  resultantFactor: number;
  homologatedUnitValue: number;
};

export type HomologationStats = {
  count: number;
  mean: number;
  min: number;
  max: number;
  median: number;
  /** Sample standard deviation. */
  standardDeviation: number;
  coefficientOfVariation: number;
  /** "Dispersión final": max / min of the homologated values; the books recommend below 1.25. */
  dispersion: number;
  /** "Dispersión inicial": max / min of the unit values of the offers, before homologating. */
  initialDispersion: number;
  /** The lowest and highest unit value of the offers, before homologating. */
  offerMin: number;
  offerMax: number;
};

export type HomologationResult = {
  comparables: HomologatedComparable[];
  stats: HomologationStats;
};

export function homologate(
  input: HomologationInput,
  orientation: SurfaceOrientation,
  trace: Trace,
  keyPrefix: string,
  /** "Calcular con la precisión mostrada": factors and unit values as shown (EngineConfig.displayedPrecision). */
  precision: EngineConfig["displayedPrecision"] = null,
): HomologationResult {
  const baseArea = input.baseArea ?? input.subjectArea;
  const scale = input.unitScale ?? 1;
  const comparables = input.comparables.map((comparable): HomologatedComparable => {
    const key = `${keyPrefix}.comparables.${comparable.id}`;
    /** The step as the homologation gives it, or with the figure typed over it (the formula's stays among its inputs). */
    const record = (figure: HomologationFigure, step: TraceStep) => {
      const typed = comparable.typed?.[figure];
      return trace.record(typed === undefined ? step : { ...step, formula: TYPED_FIGURE_FORMULA, inputs: { ...step.inputs, formula: step.value }, value: typed });
    };
    const unitValue = record("unitValue", {
      key: `${key}.valorUnitario`,
      label: `Valor unitario, comparable ${comparable.id}`,
      formula: scale === 1 ? "precio / superficie" : `precio / superficie × ${scale}`,
      inputs: { precio: comparable.price, superficie: comparable.area },
      ...shownAmount(scale === 1 ? comparable.price / comparable.area : (comparable.price / comparable.area) * scale, precision),
    });
    const surface = comparable.surfaceFactor !== undefined
      ? trace.record({
          key: `${key}.factorSuperficie`,
          label: `Factor de superficie, comparable ${comparable.id}`,
          formula: "captura del perito",
          inputs: { capturado: comparable.surfaceFactor },
          ...shownFactor(comparable.surfaceFactor, precision),
        })
      : trace.record({
          key: `${key}.factorSuperficie`,
          label: `Factor de superficie, comparable ${comparable.id}`,
          formula: marketSurfaceFormulaText(orientation, input.baseArea !== undefined),
          inputs: {
            ...(input.baseArea !== undefined ? { superficieDelLoteTipo: baseArea } : { superficieDelSujeto: baseArea }),
            superficieDelComparable: comparable.area,
            n: input.surfacePower,
          },
          ...shownFactor(surfaceFactor(comparable.area, baseArea, input.surfacePower, orientation), precision),
        });
    // Each factor as it is shown, when the valuation calculates with the precision shown (0.9683 is 0.97).
    const factors = resolveFactorSlots(comparable.factors, surface).map((factor) => ({ ...factor, value: shownFactor(factor.value, precision).value }));
    const resultant = record("resultant", {
      key: `${key}.factorResultante`,
      label: `Factor resultante, comparable ${comparable.id}`,
      formula: factors.map((factor) => factor.key).join(" × "),
      inputs: Object.fromEntries(factors.map((factor) => [factor.key, factor.value])),
      ...shownFactor(productInOrder(factors.map((factor) => factor.value)), precision),
    });
    const homologated = record("homologated", {
      key: `${key}.valorHomologado`,
      label: `Valor unitario homologado, comparable ${comparable.id}`,
      formula: "factor resultante × valor unitario",
      inputs: { factorResultante: resultant, valorUnitario: unitValue },
      ...shownAmount(resultant * unitValue, precision),
    });
    return { id: comparable.id, unitValue, surfaceFactor: surface, resultantFactor: resultant, homologatedUnitValue: homologated };
  });

  const values = comparables.map((comparable) => comparable.homologatedUnitValue);
  const offers = comparables.map((comparable) => comparable.unitValue);
  const stats = describe(values, offers);
  trace.record({
    key: `${keyPrefix}.promedioHomologado`,
    label: "Valor unitario homologado promedio",
    formula: "promedio de los valores homologados",
    inputs: Object.fromEntries(comparables.map((comparable) => [comparable.id, comparable.homologatedUnitValue])),
    value: stats.mean,
  });
  // The dictamen prints it beside the mean, and the adopted value's ±30 % reads it: the memory shows it too (16 Dec 2026).
  trace.record({
    key: `${keyPrefix}.${HOMOLOGATED_MEDIAN_STEP}`,
    label: "Valor unitario homologado mediana",
    formula: "mediana de los valores homologados",
    inputs: Object.fromEntries(comparables.map((comparable) => [comparable.id, comparable.homologatedUnitValue])),
    value: stats.median,
  });
  trace.record({
    key: `${keyPrefix}.dispersion`,
    label: "Dispersión final (máximo / mínimo de los valores homologados)",
    formula: "máximo / mínimo",
    inputs: { maximo: stats.max, minimo: stats.min },
    value: stats.dispersion,
  });
  trace.record({
    key: `${keyPrefix}.dispersionInicial`,
    label: "Dispersión inicial (máximo / mínimo de los valores unitarios de las ofertas)",
    formula: "máximo / mínimo",
    inputs: { maximo: stats.offerMax, minimo: stats.offerMin },
    value: stats.initialDispersion,
  });
  return { comparables, stats };
}

/** The step of the homologated median, by the end of its key: a memory issued before print rules 15 does not list it. */
export const HOMOLOGATED_MEDIAN_STEP = "medianaHomologada";

/** The statistics of homologated values (`values`) and of the offers they come from (`offers`); a machinery market reads them too. */
export function describe(values: number[], offers: number[]): HomologationStats {
  const count = values.length;
  const mean = values.reduce((sum, value) => sum + value, 0) / count;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(count / 2);
  const median = count % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  const variance = count > 1 ? values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (count - 1) : 0;
  const standardDeviation = Math.sqrt(variance);
  return {
    count,
    mean,
    min: sorted[0],
    max: sorted[count - 1],
    median,
    standardDeviation,
    coefficientOfVariation: standardDeviation / mean,
    dispersion: sorted[count - 1] / sorted[0],
    initialDispersion: Math.max(...offers) / Math.min(...offers),
    offerMin: Math.min(...offers),
    offerMax: Math.max(...offers),
  };
}

export type MarketApproachInput = HomologationInput & {
  /** Unit value the appraiser adopts; the homologated mean when missing. */
  adoptedUnitValue?: number;
  additionalAmount?: number;
};

export type MarketApproachResult = {
  homologation: HomologationResult;
  suggestedUnitValue: number;
  adoptedUnitValue: number;
  /** What the appraiser may adopt: within 30 % of the homologated mean and median. */
  adoptedLimits: { min: number; max: number };
  adoptedOutsideLimits: boolean;
  value: number;
};

export function computeMarketApproach(input: MarketApproachInput, config: EngineConfig, trace = new Trace()): MarketApproachResult {
  const homologation = homologate(input, config.surfaceOrientation.market, trace, "mercado", config.displayedPrecision);
  const suggestedUnitValue = homologation.stats.mean;
  const adoptedLimits = adoptedValueLimits(homologation.stats);
  const adoptedUnitValue = trace.record({
    key: "mercado.valorAdoptado",
    label: "Valor unitario adoptado",
    formula: input.adoptedUnitValue === undefined ? "promedio homologado (sugerido)" : "captura del perito",
    inputs: { sugerido: suggestedUnitValue, capturado: input.adoptedUnitValue ?? null },
    value: input.adoptedUnitValue ?? suggestedUnitValue,
  });
  const scale = input.unitScale ?? 1;
  // As the books (T53 = T52 × T50): the subject is not homologated here, even
  // with a lote tipo; the cost approach homologates it in its land block.
  const area = scale === 1 ? input.subjectArea : input.subjectArea / scale;
  const subtotal = trace.record({
    key: "mercado.subtotal",
    label: "Subtotal",
    formula: `superficie del sujeto${scale === 1 ? "" : ` / ${scale}`} × valor adoptado`,
    inputs: { superficieSujeto: input.subjectArea, valorAdoptado: adoptedUnitValue },
    value: area * adoptedUnitValue,
  });
  const digits = config.rounding.market.comparativeValue;
  const value = trace.record({
    key: "mercado.valor",
    label: "Valor comparativo de mercado",
    formula: "subtotal + monto adicional",
    inputs: { subtotal, montoAdicional: input.additionalAmount ?? 0 },
    value: roundIfSet(subtotal + (input.additionalAmount ?? 0), digits),
    ...(digits === null ? {} : { rounding: digits }),
  });
  return {
    homologation,
    suggestedUnitValue,
    adoptedUnitValue,
    adoptedLimits,
    adoptedOutsideLimits: adoptedUnitValue < adoptedLimits.min - 1e-9 || adoptedUnitValue > adoptedLimits.max + 1e-9,
    value,
  };
}

/**
 * A guard against typing 130,000 for 13,000: the adopted value stays within
 * 30 % of the homologated mean and median (below the lower, above the higher).
 */
export function adoptedValueLimits(stats: Pick<HomologationStats, "mean" | "median">) {
  return {
    min: Math.min(stats.mean, stats.median) * (1 - ADOPTED_VALUE_TOLERANCE),
    max: Math.max(stats.mean, stats.median) * (1 + ADOPTED_VALUE_TOLERANCE),
  };
}
