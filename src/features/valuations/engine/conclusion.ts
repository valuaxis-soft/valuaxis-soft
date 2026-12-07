/**
 * Summary of values and concluded value. The books conclude with a single
 * approach, each one rounded in the summary; weighting is optional and off by
 * default until the appraiser decides (question 6).
 */
import { amountInWords } from "./amount-in-words";
import type { EngineConfig } from "./config";
import { roundIfSet } from "./rounding";
import { Trace } from "./trace";

export type Approach = "costos" | "mercado" | "ingresos";

export const APPROACH_LABELS: Record<Approach, string> = {
  costos: "Enfoque de costos",
  mercado: "Enfoque de mercado",
  ingresos: "Enfoque de ingresos",
};

/**
 * What a weighting weighs: an approach, or another value of the resumen by its
 * key (a block of «Métodos alternativos», `metodo:<id>`; audio of 7 Dec 2026:
 * «se pueden incluir los métodos alternativos que la persona decida
 * seleccionar»).
 */
export type WeightKey = Approach | `metodo:${string}`;

/** A value weighted besides the approaches, under the name it prints with. */
export type WeightedValue = { label: string; value: number | null };

export type ConclusionInput = {
  /** Value of each approach; `null` when it does not apply ("NO APLICA"). */
  values: Partial<Record<Approach, number | null>>;
  method: { kind: "single"; approach: Approach } | { kind: "weighted"; weights: Partial<Record<WeightKey, number>> };
  /** The values a weighting may weigh besides the approaches, by their key; one missing has no value, as an approach that does not apply. */
  others?: Partial<Record<WeightKey, WeightedValue>>;
};

export type ConclusionResult = {
  summary: Partial<Record<Approach, number | null>>;
  value: number;
  valueInWords: string;
};

/** The approaches that round their own value (the physical value, the comparative value, the capitalized value), each with the rounding chosen on it. */
const ROUNDS_ITS_OWN: ReadonlySet<Approach> = new Set(["costos", "mercado", "ingresos"]);

export function concludeValue(input: ConclusionInput, config: EngineConfig, trace = new Trace()): ConclusionResult {
  const digits = config.rounding.conclusion;
  // One figure per value (FAL-14, FAL-45): each approach is listed as it printed its value, with the rounding chosen there.
  const roundsAgain = (approach: Approach) => config.rounding.summaryRoundsApproaches !== false || !ROUNDS_ITS_OWN.has(approach)
    || (approach === "ingresos" && config.rounding.summaryRoundsIncome === true);
  const summary: Partial<Record<Approach, number | null>> = {};
  for (const [approach, value] of Object.entries(input.values) as [Approach, number | null][]) {
    const rounding = roundsAgain(approach) ? digits : null;
    summary[approach] = value === null
      ? null
      : trace.record({
          key: `conclusion.${approach}`,
          label: `Valor por ${APPROACH_LABELS[approach].toLowerCase()}`,
          formula: "valor del enfoque",
          inputs: { valor: value },
          value: roundIfSet(value, rounding),
          ...(rounding === null ? {} : { rounding }),
        });
  }

  const value = input.method.kind === "single"
    ? selectApproach(summary, input.method.approach, roundsAgain(input.method.approach) ? null : digits, trace)
    : weightApproaches(summary, input.method.weights, input.others ?? {}, digits, trace);
  return { summary, value, valueInWords: amountInWords(value) };
}

/** The value of the approach concluded with; `digits`, the conclusion's rounding when the summary did not apply it. */
function selectApproach(summary: Partial<Record<Approach, number | null>>, approach: Approach, digits: number | null, trace: Trace): number {
  const value = summary[approach];
  if (value === null || value === undefined) {
    throw new Error(`El ${APPROACH_LABELS[approach].toLowerCase()} no tiene valor para concluir.`);
  }
  return trace.record({
    key: "conclusion.valorConcluido",
    label: "Valor concluido",
    formula: `valor por ${APPROACH_LABELS[approach].toLowerCase()}`,
    inputs: { [approach]: value },
    value: roundIfSet(value, digits),
    ...(digits === null ? {} : { rounding: digits }),
  });
}

const isApproach = (key: string): key is Approach => Object.hasOwn(APPROACH_LABELS, key);

/**
 * The terms a weighting adds up: each value with a weight over 0 and a value,
 * in the order of the weights. A value without one is left out as an
 * approach that does not apply, so the rest must still add up to 100 %.
 */
export function weightedTerms(
  values: Partial<Record<Approach, number | null>>,
  weights: Partial<Record<WeightKey, number>>,
  others: Partial<Record<WeightKey, WeightedValue>> = {},
): Array<{ key: WeightKey; weight: number; value: number }> {
  return (Object.entries(weights) as [WeightKey, number | undefined][]).flatMap(([key, weight]) => {
    const value = isApproach(key) ? values[key] : others[key]?.value;
    return (weight ?? 0) > 0 && typeof value === "number" ? [{ key, weight: weight as number, value }] : [];
  });
}

function weightApproaches(
  summary: Partial<Record<Approach, number | null>>,
  weights: Partial<Record<WeightKey, number>>,
  others: Partial<Record<WeightKey, WeightedValue>>,
  digits: number | null,
  trace: Trace,
): number {
  // A value other than an approach is weighted as the resumen lists it: with the rounding of the conclusion.
  const rounded = Object.fromEntries((Object.entries(others) as [WeightKey, WeightedValue][]).map(([key, other]) => [
    key,
    { ...other, value: other.value === null ? null : roundIfSet(other.value, digits) },
  ])) as Partial<Record<WeightKey, WeightedValue>>;
  const used = weightedTerms(summary, weights, rounded);
  const totalWeight = used.reduce((sum, term) => sum + term.weight, 0);
  if (!used.length || Math.abs(totalWeight - 1) > 1e-9) {
    throw new Error("Los pesos de los enfoques con valor deben sumar 100 %.");
  }
  // The approaches go by their key as always; another value by the name it prints with.
  const names = new Map<WeightKey, string>();
  for (const { key } of used) {
    if (isApproach(key)) {
      names.set(key, key);
      continue;
    }
    const label = rounded[key]?.label.trim() || "método alternativo";
    let name = label;
    for (let count = 2; [...names.values()].includes(name); count += 1) name = `${label} ${count}`;
    names.set(key, name);
    trace.record({
      key: `conclusion.${key}`,
      label: `Valor por ${label}`,
      formula: "valor del método",
      inputs: { valor: others[key]?.value as number },
      value: rounded[key]?.value as number,
      ...(digits === null ? {} : { rounding: digits }),
    });
  }
  const weighted = used.reduce((sum, term) => sum + term.value * term.weight, 0);
  return trace.record({
    key: "conclusion.valorConcluido",
    label: "Valor concluido (ponderado)",
    formula: used.map(({ key }) => `${names.get(key)} × peso`).join(" + "),
    inputs: Object.fromEntries(used.flatMap(({ key, weight, value }) => [[names.get(key) as string, value], [`peso ${names.get(key)}`, weight]])),
    value: roundIfSet(weighted, digits),
    ...(digits === null ? {} : { rounding: digits }),
  });
}
