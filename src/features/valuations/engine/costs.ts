/**
 * Cost (physical) approach: land + constructions + special installations +
 * other assets + indirects. Formulas and multiplication order follow
 * docs/fase0/metodologia/01-costos.md, so the results match the Excel books.
 */
import type { EngineConfig } from "./config";
import { ageFactor, effectiveUsefulLife, productInOrder, resolveFactorSlots, surfaceFactor, type FactorSlot } from "./factors";
import { roundIfSet, shownAmount, shownFactor } from "./rounding";
import { Trace, type TypedFigures } from "./trace";

export type UrbanLandInput = {
  kind: "urban";
  subjectArea: number;
  /** Lote tipo; the subject area when the appraiser values against the subject. */
  referenceArea: number;
  /** Unit value adopted in the market approach ($/m²). */
  marketUnitValue: number;
  surfacePower: number;
  /** Factors in capture order, with SURFACE_SLOT where the surface factor goes. */
  factors: FactorSlot[];
  /** Captured Sup. (Y18); absent, the formula. */
  surfaceFactor?: number;
  /** Captured FRe (P18); absent, the product of the factors. */
  resultantFactor?: number;
};

export type RuralLandInput = {
  kind: "rural";
  fractions: { label: string; areaSquareMetres: number; unitValuePerHectare: number; factor: number }[];
};

export type ConstructionInput = {
  ref: string;
  description?: string;
  area: number;
  age: number;
  usefulLife: number;
  conservation: number;
  otherFactor?: number;
  /** Up to two more demerit factors the appraiser adds; they multiply the FRe like "otro". */
  extraFactors?: number[];
  /** Captured age factor (R26); absent, 1 − (edad / vida útil)^1.4. */
  ageFactor?: number;
  /** Captured FRe (T26); absent, conservación × edad × otro. */
  resultantFactor?: number;
  completion?: number;
  undivided?: number;
  /** Valor de reposición nuevo, $/m². */
  unitReplacementCost: number;
};

export type SpecialInstallationInput = {
  ref: string;
  description?: string;
  /** Privativa or común; informative, the total includes both. */
  share: "P" | "C";
  unit?: string;
  quantity: number;
  age: number;
  usefulLife: number;
  conservation: number;
  otherFactor?: number;
  /** Up to two more demerit factors the appraiser adds; they multiply the FRe like "otro". */
  extraFactors?: number[];
  /** Captured age factor (R47); absent, the formula. */
  ageFactor?: number;
  /** Captured FRe (T47); absent, conservación × edad × otro. */
  resultantFactor?: number;
  completion?: number;
  undivided?: number;
  unitReplacementCost: number;
};

export type OtherAssetInput = {
  ref: string;
  description?: string;
  quantity: number;
  age: number;
  usefulLife: number;
  conservation: number;
  riskFactor: number;
  unitReplacementCost: number;
};

/** `base` defaults to constructions plus special installations (B + C). */
export type IndirectInput = { concept: string; percentage: number; base?: number };

/**
 * A value the appraiser adds to the physical value as it is (video 8.14,
 * 43:50: «quiero cualquier otro dato… que me lo tome en cuenta»): a line of
 * the summary with its amount, which the physical value adds.
 */
export type CostAdditionInput = { label: string; amount: number };

export type CostApproachInput = {
  land?: UrbanLandInput | RuralLandInput;
  constructions?: ConstructionInput[];
  specialInstallations?: SpecialInstallationInput[];
  otherAssets?: OtherAssetInput[];
  indirects?: IndirectInput[];
  additions?: CostAdditionInput[];
  /** Figures the appraiser typed over the calculation's, by the key of their step. */
  typed?: TypedFigures;
};

export type CostApproachResult = {
  land: number;
  constructions: number;
  specialInstallations: number;
  otherAssets: number;
  indirects: number;
  /** The values the appraiser added to the summary, summed. */
  additions?: number;
  physicalValue: number;
};

export function computeCostApproach(input: CostApproachInput, config: EngineConfig, trace = new Trace()): CostApproachResult {
  const rounding = config.rounding.costs;
  trace.typeOver(input.typed);
  const land = input.land ? costLand(input.land, config, trace) : 0;
  const constructions = input.constructions?.length ? costConstructions(input.constructions, config, trace) : 0;
  const specialInstallations = input.specialInstallations?.length ? costInstallations(input.specialInstallations, config, trace) : 0;
  const otherAssets = input.otherAssets?.length ? costOtherAssets(input.otherAssets, config, trace) : 0;
  const indirects = input.indirects?.length ? costIndirects(input.indirects, constructions + specialInstallations, config, trace) : 0;

  const additions = input.additions?.length ? costAdditions(input.additions, trace) : 0;

  const sum = land + constructions + specialInstallations + otherAssets + indirects + additions;
  const physicalValue = trace.record({
    key: "costos.valorFisico",
    label: "Valor físico o directo",
    formula: additions ? "A + B + C + D + E + otros valores" : "A + B + C + D + E",
    inputs: { A: land, B: constructions, C: specialInstallations, D: otherAssets, E: indirects, ...(additions ? { otros: additions } : {}) },
    value: roundIfSet(sum, rounding.physicalValue),
    ...roundingField(rounding.physicalValue),
  });
  return { land, constructions, specialInstallations, otherAssets, indirects, ...(additions ? { additions } : {}), physicalValue };
}

function costAdditions(rows: CostAdditionInput[], trace: Trace): number {
  let total = 0;
  rows.forEach((row, index) => {
    total += trace.record({ key: `costos.adiciones.${index + 1}`, label: row.label, formula: "valor capturado", inputs: {}, value: row.amount });
  });
  return trace.record({ key: "costos.adiciones.valor", label: "Otros valores", formula: "Σ otros valores", inputs: {}, value: total });
}

function roundingField(digits: number | null) {
  return digits === null ? {} : { rounding: digits };
}

function costLand(land: UrbanLandInput | RuralLandInput, config: EngineConfig, trace: Trace): number {
  const digits = config.rounding.costs.land;
  if (land.kind === "rural") {
    let subtotal = 0;
    land.fractions.forEach((fraction, index) => {
      const key = `costos.terreno.fraccion${index + 1}`;
      const unitValue = trace.record({
        key: `${key}.valorUnitarioResultante`,
        label: `Valor unitario resultante, fracción ${fraction.label}`,
        formula: "factor × valor unitario ($/ha)",
        inputs: { factor: fraction.factor, valorUnitario: fraction.unitValuePerHectare },
        value: fraction.factor * fraction.unitValuePerHectare,
      });
      subtotal += trace.record({
        key: `${key}.valorParcial`,
        label: `Valor parcial, fracción ${fraction.label}`,
        formula: "valor unitario resultante × superficie (m²) / 10,000",
        inputs: { valorUnitarioResultante: unitValue, superficie: fraction.areaSquareMetres },
        value: (unitValue * fraction.areaSquareMetres) / 10000,
      });
    });
    return trace.record({
      key: "costos.terreno.valor",
      label: "A) Valor del terreno",
      formula: "Σ valores parciales",
      inputs: { subtotal },
      value: roundIfSet(subtotal, digits),
      ...roundingField(digits),
    });
  }

  const unitValue = trace.record({
    key: "costos.terreno.valorUnitario",
    label: "Valor unitario de mercado",
    formula: "valor adoptado en el enfoque de mercado",
    inputs: { valorAdoptado: land.marketUnitValue },
    value: roundIfSet(land.marketUnitValue, config.rounding.costs.marketUnitValue),
    ...roundingField(config.rounding.costs.marketUnitValue),
  });
  const orientation = config.surfaceOrientation.costs;
  const surfaceFormula = surfaceFactor(land.referenceArea, land.subjectArea, land.surfacePower, orientation);
  const surface = trace.record({
    key: "costos.terreno.factorSuperficie",
    label: "Factor de superficie",
    formula: land.surfaceFactor !== undefined
      ? "capturado por el valuador"
      : orientation === "reference-over-subject"
        ? "(lote tipo / superficie del sujeto)^(1/n)"
        : "(superficie del sujeto / lote tipo)^(1/n)",
    inputs: {
      loteTipo: land.referenceArea, superficieSujeto: land.subjectArea, n: land.surfacePower,
      ...(land.surfaceFactor !== undefined ? { formula: surfaceFormula } : {}),
    },
    ...shownFactor(land.surfaceFactor ?? surfaceFormula, config.displayedPrecision),
  });
  // Each factor as it is shown, when the valuation calculates with the precision shown.
  const factors = resolveFactorSlots(land.factors, surface)
    .map((factor) => ({ ...factor, value: shownFactor(factor.value, config.displayedPrecision).value }));
  const product = productInOrder(factors.map((factor) => factor.value));
  const resultant = trace.record({
    key: "costos.terreno.factorResultante",
    label: "Factor resultante",
    formula: land.resultantFactor === undefined ? factors.map((factor) => factor.key).join(" × ") : "capturado por el valuador",
    inputs: { ...Object.fromEntries(factors.map((factor) => [factor.key, factor.value])), ...(land.resultantFactor === undefined ? {} : { formula: product }) },
    ...shownFactor(land.resultantFactor ?? product, config.displayedPrecision),
  });
  const netUnitValue = trace.record({
    key: "costos.terreno.valorUnitarioNeto",
    label: "Valor unitario neto",
    formula: "factor resultante × valor unitario",
    inputs: { factorResultante: resultant, valorUnitario: unitValue },
    ...shownAmount(resultant * unitValue, config.displayedPrecision),
  });
  const partial = trace.record({
    key: "costos.terreno.valorParcial",
    label: "Valor parcial del terreno",
    formula: "valor unitario neto × superficie del sujeto",
    inputs: { valorUnitarioNeto: netUnitValue, superficieSujeto: land.subjectArea },
    value: netUnitValue * land.subjectArea,
  });
  return trace.record({
    key: "costos.terreno.valor",
    label: "A) Valor del terreno",
    formula: "valor parcial",
    inputs: { valorParcial: partial },
    value: roundIfSet(partial, digits),
    ...roundingField(digits),
  });
}

function costConstructions(rows: ConstructionInput[], config: EngineConfig, trace: Trace): number {
  let subtotal = 0;
  let totalArea = 0;
  for (const row of rows) {
    const key = `costos.construcciones.${row.ref}`;
    const other = row.otherFactor ?? 1;
    const completion = row.completion ?? 1;
    const undivided = row.undivided ?? 1;
    const age = recordAgeFactor(row, key, config, trace);
    const resultant = recordResultant(row, key, age, other, trace, config);
    trace.record({
      key: `${key}.vrnParcial`,
      label: `Valor de reposición nuevo ${row.ref}`,
      formula: "VRN unitario × superficie",
      inputs: { vrnUnitario: row.unitReplacementCost, superficie: row.area },
      value: row.unitReplacementCost * row.area,
    });
    const netUnit = trace.record({
      key: `${key}.vnrUnitario`,
      label: `Valor neto de reposición unitario ${row.ref}`,
      formula: "factor resultante × VRN unitario",
      inputs: { factorResultante: resultant, vrnUnitario: row.unitReplacementCost },
      ...shownAmount(resultant * row.unitReplacementCost, config.displayedPrecision),
    });
    subtotal += trace.record({
      key: `${key}.vnrParcial`,
      label: `Valor neto de reposición ${row.ref}`,
      formula: "VNR unitario × superficie × grado de terminación × indiviso",
      inputs: { vnrUnitario: netUnit, superficie: row.area, gradoTerminacion: completion, indiviso: undivided },
      value: netUnit * row.area * completion * undivided,
    });
    totalArea += row.area;
  }
  const digits = config.rounding.costs.constructions;
  const value = trace.record({
    key: "costos.construcciones.valor",
    label: "B) Valor de las construcciones",
    formula: "Σ VNR parciales",
    inputs: { subtotal },
    value: roundIfSet(subtotal, digits),
    ...roundingField(digits),
  });
  trace.record({
    key: "costos.construcciones.valorUnitarioMedio",
    label: "Valor unitario medio de construcción",
    formula: "B / superficie construida total",
    inputs: { B: value, superficie: totalArea },
    value: value / totalArea,
  });
  return value;
}

type DemeritRow = Pick<ConstructionInput, "ref" | "age" | "usefulLife" | "conservation" | "ageFactor" | "resultantFactor" | "extraFactors">;

/** Edad of the demerit factors: the captured one, or 1 − (edad / vida útil)^1.4 (R26, R47). */
function recordAgeFactor(row: DemeritRow, key: string, config: EngineConfig, trace: Trace): number {
  const formula = ageFactor(row.age, row.usefulLife, config.ageFactor);
  const exponent = config.ageFactor.exponent;
  // An age at or past the useful life takes age + 1: the step says so, or its formula would not give its figure (FAL-50).
  const life = effectiveUsefulLife(row.age, row.usefulLife, config.ageFactor.extendUsefulLife);
  const extended = life !== row.usefulLife;
  return trace.record({
    key: `${key}.factorEdad`,
    label: `Factor de edad ${row.ref}`,
    formula: row.ageFactor !== undefined ? "capturado por el valuador"
      : extended ? `1 − (edad / (edad + 1))^${exponent}, porque la edad alcanzó la vida útil` : `1 − (edad / vida útil)^${exponent}`,
    inputs: { edad: row.age, vidaUtil: row.usefulLife, ...(extended && row.ageFactor === undefined ? { vidaUtilAplicada: life } : {}), ...(row.ageFactor === undefined ? {} : { formula }) },
    ...shownFactor(row.ageFactor ?? formula, config.displayedPrecision),
  });
}

/**
 * FRe of the demerit factors: the captured one, or conservación × edad × otro
 * (T26, T47), times the factors the appraiser added (factor1, factor2) in order.
 * With the precision shown, each factor and the FRe are rounded as they are shown.
 */
function recordResultant(row: DemeritRow, key: string, age: number, other: number, trace: Trace, config: EngineConfig): number {
  const shown = (value: number) => shownFactor(value, config.displayedPrecision).value;
  const conservation = shown(row.conservation);
  const otherShown = shown(other);
  const extras = (row.extraFactors ?? []).map(shown);
  const formula = extras.reduce((product, factor) => product * factor, conservation * age * otherShown);
  const names = extras.map((_, index) => `factor${index + 1}`);
  return trace.record({
    key: `${key}.factorResultante`,
    label: `Factor resultante ${row.ref}`,
    formula: row.resultantFactor === undefined ? ["conservación × edad × otro", ...names].join(" × ") : "capturado por el valuador",
    inputs: {
      conservacion: conservation,
      edad: age,
      otro: otherShown,
      ...Object.fromEntries(extras.map((factor, index) => [names[index], factor])),
      ...(row.resultantFactor === undefined ? {} : { formula }),
    },
    ...shownFactor(row.resultantFactor ?? formula, config.displayedPrecision),
  });
}

/**
 * Edad and FRe of a row that does not enter the calculation yet (no unit
 * value, for one), with the same formulas and roundings as the calculation:
 * the panel and the dictamen show them as soon as the row has what they
 * need (video 7.4, 24:10). Null where it does not.
 */
export function demeritPreview(
  row: {
    ref: string; age: number | null; usefulLife: number | null; conservation: number | null;
    ageFactor?: number; resultantFactor?: number; otherFactor?: number; extraFactors?: number[];
  },
  config: EngineConfig,
): { ageFactor: number | null; resultantFactor: number | null } {
  const trace = new Trace();
  const key = `vista.${row.ref}`;
  const hasLife = row.age !== null && row.age >= 0 && row.usefulLife !== null && row.usefulLife > 0;
  const age = hasLife
    ? recordAgeFactor({ ...row, age: row.age as number, usefulLife: row.usefulLife as number, conservation: row.conservation ?? 0 }, key, config, trace)
    : row.ageFactor === undefined ? null : shownFactor(row.ageFactor, config.displayedPrecision).value;
  if (row.resultantFactor !== undefined) return { ageFactor: age, resultantFactor: shownFactor(row.resultantFactor, config.displayedPrecision).value };
  if (age === null || row.conservation === null) return { ageFactor: age, resultantFactor: null };
  const demerit = { ...row, age: row.age ?? 0, usefulLife: row.usefulLife ?? 0, conservation: row.conservation };
  return { ageFactor: age, resultantFactor: recordResultant(demerit, key, age, row.otherFactor ?? 1, trace, config) };
}

function costInstallations(rows: SpecialInstallationInput[], config: EngineConfig, trace: Trace): number {
  let subtotal = 0;
  let privateSum = 0;
  let commonSum = 0;
  for (const row of rows) {
    const key = `costos.instalaciones.${row.ref}`;
    const other = row.otherFactor ?? 1;
    const completion = row.completion ?? 1;
    const undivided = row.undivided ?? 1;
    const age = recordAgeFactor(row, key, config, trace);
    const resultant = recordResultant(row, key, age, other, trace, config);
    trace.record({
      key: `${key}.vrnParcial`,
      label: `Valor de reposición nuevo ${row.ref}`,
      formula: "cantidad × VRN unitario",
      inputs: { cantidad: row.quantity, vrnUnitario: row.unitReplacementCost },
      value: row.quantity * row.unitReplacementCost,
    });
    const netUnit = trace.record({
      key: `${key}.vnrUnitario`,
      label: `Valor neto de reposición unitario ${row.ref}`,
      formula: "factor resultante × VRN unitario",
      inputs: { factorResultante: resultant, vrnUnitario: row.unitReplacementCost },
      ...shownAmount(resultant * row.unitReplacementCost, config.displayedPrecision),
    });
    const partial = trace.record({
      key: `${key}.vnrParcial`,
      label: `Valor neto de reposición ${row.ref}`,
      formula: "VNR unitario × cantidad × indiviso × grado de terminación",
      inputs: { vnrUnitario: netUnit, cantidad: row.quantity, indiviso: undivided, gradoTerminacion: completion },
      value: netUnit * row.quantity * undivided * completion,
    });
    subtotal += partial;
    if (row.share === "P") privateSum += partial;
    else commonSum += partial;
  }
  trace.record({ key: "costos.instalaciones.privativas", label: "Suma privativa", formula: "Σ partidas privativas", inputs: {}, value: privateSum });
  trace.record({ key: "costos.instalaciones.comunes", label: "Suma común", formula: "Σ partidas comunes", inputs: {}, value: commonSum });
  const digits = config.rounding.costs.installations;
  return trace.record({
    key: "costos.instalaciones.valor",
    label: "C) Instalaciones especiales, elementos accesorios y obras complementarias",
    formula: "Σ VNR parciales",
    inputs: { subtotal },
    value: roundIfSet(subtotal, digits),
    ...roundingField(digits),
  });
}

function costOtherAssets(rows: OtherAssetInput[], config: EngineConfig, trace: Trace): number {
  let subtotal = 0;
  for (const row of rows) {
    const key = `costos.otrosBienes.${row.ref}`;
    const shown = (value: number) => shownFactor(value, config.displayedPrecision).value;
    const age = shown(ageFactor(row.age, row.usefulLife, config.ageFactor));
    const resultant = trace.record({
      key: `${key}.factorResultante`,
      label: `Factor resultante ${row.ref}`,
      formula: "conservación × edad × riesgo",
      inputs: { conservacion: shown(row.conservation), factorEdad: age, riesgo: shown(row.riskFactor) },
      ...shownFactor(shown(row.conservation) * age * shown(row.riskFactor), config.displayedPrecision),
    });
    subtotal += trace.record({
      key: `${key}.vnrParcial`,
      label: `Valor neto de reposición ${row.ref}`,
      formula: "factor resultante × VRN unitario × cantidad",
      inputs: { factorResultante: resultant, vrnUnitario: row.unitReplacementCost, cantidad: row.quantity },
      value: resultant * row.unitReplacementCost * row.quantity,
    });
  }
  const digits = config.rounding.costs.otherAssets;
  return trace.record({
    key: "costos.otrosBienes.valor",
    label: "D) Bienes distintos a la tierra",
    formula: "Σ VNR parciales",
    inputs: { subtotal },
    value: roundIfSet(subtotal, digits),
    ...roundingField(digits),
  });
}

function costIndirects(rows: IndirectInput[], constructionsValue: number, config: EngineConfig, trace: Trace): number {
  let total = 0;
  const digits = config.rounding.costs.indirects ?? null;
  rows.forEach((row, index) => {
    const base = row.base ?? constructionsValue;
    total += trace.record({
      key: `costos.indirectos.${index + 1}`,
      label: row.concept,
      formula: row.base === undefined ? "porcentaje × (construcciones + instalaciones)" : "porcentaje × base",
      inputs: { porcentaje: row.percentage, base },
      value: row.percentage * base,
    });
  });
  return trace.record({ key: "costos.indirectos.valor", label: "E) Indirectos", formula: "Σ indirectos", inputs: {}, value: roundIfSet(total, digits), ...roundingField(digits) });
}
