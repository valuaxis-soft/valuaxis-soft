/**
 * Machinery and equipment (MEH): cost approach for the item and its
 * attachments, and market approach over offers of similar equipment.
 * Formulas follow docs/fase0/metodologia/01-costos.md §3.8 and
 * 02-mercado-homologacion.md §3.5, so the results match the MEH book.
 */
import { effectiveUsefulLife } from "./factors";
import { ADOPTED_VALUE_TOLERANCE, type RoundingDigits } from "./config";
import { roundIfSet } from "./rounding";
import { Trace, type TypedFigures } from "./trace";
import { evaluateFormula } from "../calculation/free-formula";

/** Rating 1–10 → factor and legend, as in the MEH book (`B41`, `'ll. DATOS'!H195`). */
export const MACHINERY_CONSERVATION = [
  { rating: 10, factor: 1, label: "Nuevo" },
  { rating: 9, factor: 0.99, label: "Excelente" },
  { rating: 8, factor: 0.975, label: "Muy bueno" },
  { rating: 7, factor: 0.92, label: "Bueno" },
  { rating: 6, factor: 0.82, label: "Regular" },
  { rating: 5, factor: 0.66, label: "Deficiente" },
  { rating: 4, factor: 0.47, label: "Malo" },
  { rating: 3, factor: 0.25, label: "Muy malo" },
  { rating: 2, factor: 0.1, label: "Ruinoso" },
  { rating: 1, factor: 0, label: "Chatarra" },
] as const;

export function conservationFactor(rating: number): number {
  const row = MACHINERY_CONSERVATION.find((item) => item.rating === rating);
  if (!row) throw new Error(`La calificación de conservación debe ser un entero de 1 a 10; se recibió ${rating}.`);
  return row.factor;
}

/**
 * The book's "calificación promedio": the most marked rating of the
 * inspection checklist; on a tie the lower rating wins (MATCH on MAX).
 */
export function modeRating(ratings: number[]): number {
  if (!ratings.length) throw new Error("Marque al menos una calificación de conservación.");
  const counts = new Map<number, number>();
  for (const rating of ratings) counts.set(rating, (counts.get(rating) ?? 0) + 1);
  return [...counts].sort(([ratingA, countA], [ratingB, countB]) => countB - countA || ratingA - ratingB)[0][0];
}

/**
 * How the age factor (FEd) is worked out (videos 9.9, 26:14, and 9.11, 05:21:
 * «especificar la fórmula… elijo sobre de esta… o yo ingreso mi propia
 * fórmula»). Ross-Heidecke with the rating is the book's (B43) and the one
 * every capture saved before used; the others are the columns of the
 * automobile book (B38, B40) and the usual ones of the appraisal texts.
 * «none» is the FEd column taken out of the homologation: it counts as 1.
 */
export const MACHINERY_AGE_METHODS = ["rossHeidecke", "linear", "parabola", "rossClassic", "indaabin", "custom", "none"] as const;
export type MachineryAgeMethod = (typeof MACHINERY_AGE_METHODS)[number];
export type MachineryAgeFormula = { method: MachineryAgeMethod; /** The appraiser's own, with E, VUT, VUR and Fcal: «=1-(E/(E+VUT))». */ expression?: string | null };
export const DEFAULT_MACHINERY_AGE_FORMULA: MachineryAgeFormula = { method: "rossHeidecke" };

/** Name and formula of each method, as the panel offers them and the dictamen prints them. */
export const MACHINERY_AGE_METHOD_INFO: Record<Exclude<MachineryAgeMethod, "none" | "custom">, { name: string; formula: string; usesRating: boolean }> = {
  rossHeidecke: { name: "Ross-Heidecke (exponente 1.4) con la calificación de conservación", formula: "FEd = [1 − (E / VUT)^1.4] × Fcal", usesRating: true },
  linear: { name: "Línea recta", formula: "FEd = (VUT − E) / VUT", usesRating: false },
  parabola: { name: "Parábola ajustada", formula: "FEd = 1 − E / (E + VUT)", usesRating: false },
  rossClassic: { name: "Ross clásico", formula: "FEd = 1 − ½ × [E / VUT + (E / VUT)²]", usesRating: false },
  indaabin: { name: "Línea recta con valor residual del 10 % (INDAABIN)", formula: "FEd = [0.10 × VUT + 0.90 × (VUT − E)] / VUT", usesRating: false },
};

const AGE_VARIABLE = /\b(VUT|VUR|FCAL|E)\b/gi;

/** Whether a method reads the conservation rating (Fcal): Ross-Heidecke, and an own formula that names it. */
export function ageFormulaUsesRating(formula: MachineryAgeFormula | null | undefined): boolean {
  const chosen = formula ?? DEFAULT_MACHINERY_AGE_FORMULA;
  if (chosen.method === "custom") return /\bFCAL\b/i.test(chosen.expression ?? "");
  return chosen.method !== "none" && MACHINERY_AGE_METHOD_INFO[chosen.method].usesRating;
}

/** The appraiser's own formula with the figures of a row in place of E, VUT, VUR and Fcal; null when it does not read as one. */
export function customAgeFactor(expression: string, values: { age: number; usefulLife: number; ratingFactor: number }): number | null {
  const source = expression.trim().replace(/^(=\s*)+/, "");
  if (!source) return null;
  const figures: Record<string, number> = { E: values.age, VUT: values.usefulLife, VUR: Math.max(values.usefulLife - values.age, 0), FCAL: values.ratingFactor };
  return evaluateFormula(source.replace(AGE_VARIABLE, (name) => `(${figures[name.toUpperCase()]})`));
}

/** The age factor of a row by the chosen method; the life is already the effective one (age + 1 past it). */
export function machineryAgeFactor(formula: MachineryAgeFormula | null | undefined, age: number, life: number, ratingFactor: number): number {
  const chosen = formula ?? DEFAULT_MACHINERY_AGE_FORMULA;
  const ratio = age / life;
  switch (chosen.method) {
    case "rossHeidecke": return (1 - ratio ** 1.4) * ratingFactor;
    case "linear": return (life - age) / life;
    case "parabola": return 1 - age / (age + life);
    case "rossClassic": return 1 - (ratio + ratio ** 2) / 2;
    case "indaabin": return (0.1 * life + 0.9 * (life - age)) / life;
    case "none": return 1;
    case "custom": {
      const value = customAgeFactor(chosen.expression ?? "", { age, usefulLife: life, ratingFactor });
      if (value === null) throw new Error("La fórmula propia del factor de edad no se puede calcular: revísala (usa E, VUT, VUR y Fcal).");
      return value;
    }
  }
}

/** The FEd of a row as a formula over its figures, as the editor shows it on entering the cell (video 9.3); null without one. */
export function machineryAgeFactorCellFormula(formula: MachineryAgeFormula | null | undefined, age: number, life: number, ratingFactor: number): string | null {
  const chosen = formula ?? DEFAULT_MACHINERY_AGE_FORMULA;
  switch (chosen.method) {
    case "rossHeidecke": return `=(1-(${age}/${life})^1.4)*${ratingFactor}`;
    case "linear": return `=(${life}-${age})/${life}`;
    case "parabola": return `=1-${age}/(${age}+${life})`;
    case "rossClassic": return `=1-((${age}/${life})+(${age}/${life})^2)/2`;
    case "indaabin": return `=(0.1*${life}+0.9*(${life}-${age}))/${life}`;
    case "none": return null;
    case "custom": {
      const source = (chosen.expression ?? "").trim().replace(/^(=\s*)+/, "");
      if (!source) return null;
      const figures: Record<string, number> = { E: age, VUT: life, VUR: Math.max(life - age, 0), FCAL: ratingFactor };
      return `=${source.replace(AGE_VARIABLE, (name) => String(figures[name.toUpperCase()]))}`;
    }
  }
}

/** What the trace says of the method. */
const ageFormulaText = (formula: MachineryAgeFormula | null | undefined) => {
  const chosen = formula ?? DEFAULT_MACHINERY_AGE_FORMULA;
  if (chosen.method === "none") return "sin factor de edad (1)";
  if (chosen.method === "custom") return `fórmula propia: ${chosen.expression ?? ""}`;
  return MACHINERY_AGE_METHOD_INFO[chosen.method].formula;
};

/** Roundings of the MEH book, the starting ones: the physical value to thousands, the market value to tens of thousands. */
export const MACHINERY_ROUNDING = { physicalValue: -3, market: -4 } as const satisfies Record<string, RoundingDigits>;

/** Multipliers after the age factor, in the book's order: FCo · FMt · FOt · FOe. */
export type MachineryFactors = { conservation: number; maintenance: number; technological: number; economic: number };

export type MachineryItemInput = {
  /** Quotation in its currency. */
  quotedPrice: number;
  exchangeRate: number;
  /** "Otro" factor on the quotation (`U28`); 1 when none. */
  otherFactor: number;
  /**
   * «V.R.N. por indexación» (automobile book, rows 30–34, video 9.9 08:06): the
   * manufacturer's price in its currency brought to today by the cost indices,
   * current / origin; given, it stands for the quotation and the depreciation
   * follows from it.
   */
  indexation?: { price: number; originIndex: number; currentIndex: number };
  /** Customs, freight, insurance, engineering, installation, others; fractions. */
  expenses: { concept: string; rate: number }[];
  age: number;
  usefulLife: number;
  /** 1–10; its table factor multiplies the age factor (Ross-Heidecke); absent when the method does not read it. */
  rating?: number;
  factors: MachineryFactors;
};

export type AttachmentInput = {
  ref: string;
  description?: string;
  /** Quotation in MXN. */
  quotedPrice: number;
  /** F.E.E.S., engineering, installation; fractions. */
  expenseRates: number[];
  age: number;
  usefulLife: number;
  factors: MachineryFactors;
};

export type MachineryCostInput = {
  item: MachineryItemInput;
  attachments?: AttachmentInput[];
  /**
   * The book multiplies the rating's factor into the age factor and then the
   * captured FCo again (pregunta 3). `false` applies only the rating.
   */
  conservationTwice: boolean;
  /** Excel ROUND digits of the physical value, the appraiser's choice; the book rounds to thousands (−3). */
  rounding?: RoundingDigits;
  /** How the item's FEd is worked out; absent, the book's Ross-Heidecke. The attachments keep their straight line. */
  ageFormula?: MachineryAgeFormula;
  /** Figures the appraiser typed over the calculation's, by the key of their step (video 9.17: «no dejárselos bloqueados»). */
  typed?: TypedFigures;
  /**
   * The attachments' steps as a memory issued before print rules 6 read them:
   * no «Gastos» nor «Vida útil remanente» step, and the FEd from the age
   * (print-version.ts, rule 6). The figures are the same.
   */
  issuedAttachmentSteps?: boolean;
};

export type MachineryCostResult = {
  item: {
    /** The indexation's factor and the price brought to today, when the V.R.N. is by indexation. */
    indexation?: { factor: number; adjustedPrice: number };
    quotedMxn: number;
    newReplacementValue: number;
    expensesRate: number;
    installedValue: number;
    ratingFactor: number;
    ageFactor: number;
    resultantFactor: number;
    value: number;
  };
  attachments: { ref: string; expensesRate: number; installedValue: number; remainingLife: number; ageFactor: number; resultantFactor: number; value: number }[];
  attachmentsTotal: number;
  /** Item + attachments, rounded: ROUND(…, −3) in the book, `V61`. */
  physicalValue: number;
  trace: Trace;
};

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

function assertPositive(value: number, label: string) {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${label} debe ser mayor que cero.`);
}

export function computeMachineryCost(input: MachineryCostInput, trace = new Trace()): MachineryCostResult {
  trace.typeOver(input.typed);
  const { item } = input;
  assertPositive(item.usefulLife, "La vida útil del bien");
  const indexed = item.indexation ? (() => {
    const { price, originIndex, currentIndex } = item.indexation;
    assertPositive(originIndex, "El índice de costo del año de origen");
    const factor = trace.record({
      key: "meh.bien.indexacion.factor", label: "Factor de indexación", formula: "indiceActual / indiceOrigen",
      inputs: { indiceActual: currentIndex, indiceOrigen: originIndex }, value: currentIndex / originIndex,
    });
    const adjusted = trace.record({
      key: "meh.bien.indexacion.precio", label: "Precio ajustado a la fecha", formula: "precio · factor",
      inputs: { precio: price, factor }, value: price * factor,
    });
    return { factor, adjusted };
  })() : null;
  const quotedMxn = indexed
    ? trace.record({
      key: "meh.bien.cotizacionMxn", label: "V.R.N. ajustado por indexación en pesos", formula: "precioAjustado · tipoCambio",
      inputs: { precioAjustado: indexed.adjusted, tipoCambio: item.exchangeRate }, value: indexed.adjusted * item.exchangeRate,
    })
    : trace.record({
      key: "meh.bien.cotizacionMxn", label: "Cotización en pesos", formula: "cotizacion · tipoCambio",
      inputs: { cotizacion: item.quotedPrice, tipoCambio: item.exchangeRate }, value: item.quotedPrice * item.exchangeRate,
    });
  const newReplacementValue = trace.record({
    key: "meh.bien.vrnUnitario", label: "V.R.N. unitario", formula: "cotizacionMxn · otro",
    inputs: { cotizacionMxn: quotedMxn, otro: item.otherFactor }, value: quotedMxn * item.otherFactor,
  });
  const expensesRate = trace.record({
    key: "meh.bien.gastos", label: "Gastos de importación e instalación", formula: "Σ gastos",
    inputs: Object.fromEntries(item.expenses.map((expense) => [expense.concept, expense.rate])), value: sum(item.expenses.map((expense) => expense.rate)),
  });
  const installedValue = trace.record({
    key: "meh.bien.vrnInstalado", label: "V.R.N. instalado", formula: "vrnUnitario · (1 + gastos)",
    inputs: { vrnUnitario: newReplacementValue, gastos: expensesRate }, value: newReplacementValue * (1 + expensesRate),
  });
  const ratingFactor = item.rating === undefined ? 1 : conservationFactor(item.rating);
  // An age at or past the useful life takes a useful life of age + 1, as in the other approaches.
  const itemLife = effectiveUsefulLife(item.age, item.usefulLife, true);
  const ageFactor = trace.record({
    key: "meh.bien.fed", label: "Factor de edad y conservación",
    formula: input.ageFormula ? ageFormulaText(input.ageFormula) : "(1 − (edad / vidaUtil)^1.4) · Fcal",
    inputs: { edad: item.age, vidaUtil: itemLife, calificacion: item.rating ?? null, Fcal: ratingFactor },
    value: machineryAgeFactor(input.ageFormula, item.age, itemLife, ratingFactor),
  });
  const conservation = input.conservationTwice ? item.factors.conservation : 1;
  const resultantFactor = trace.record({
    key: "meh.bien.fre", label: "Factor resultante", formula: "FEd · FCo · FMt · FOt · FOe",
    inputs: { FEd: ageFactor, FCo: conservation, FMt: item.factors.maintenance, FOt: item.factors.technological, FOe: item.factors.economic },
    value: ageFactor * conservation * item.factors.maintenance * item.factors.technological * item.factors.economic,
  });
  const itemValue = trace.record({
    key: "meh.bien.vnr", label: "V.N.R. del bien", formula: "FRe · vrnInstalado",
    inputs: { FRe: resultantFactor, vrnInstalado: installedValue }, value: resultantFactor * installedValue,
  });

  const attachments = (input.attachments ?? []).map((attachment) => {
    assertPositive(attachment.usefulLife, `La vida útil del aditamento ${attachment.ref}`);
    const key = `meh.aditamentos.${attachment.ref}`;
    const rates = input.issuedAttachmentSteps ? sum(attachment.expenseRates) : trace.record({
      key: `${key}.gastos`, label: `Gastos ${attachment.ref}`, formula: "Σ gastos",
      inputs: Object.fromEntries(attachment.expenseRates.map((rate, index) => [`gasto${index + 1}`, rate])), value: sum(attachment.expenseRates),
    });
    const life = effectiveUsefulLife(attachment.age, attachment.usefulLife, true);
    const installed = trace.record({
      key: `${key}.vrnInstalado`, label: `V.R.N. instalado ${attachment.ref}`, formula: "cotizacion + gastos · cotizacion",
      inputs: { cotizacion: attachment.quotedPrice, gastos: rates }, value: attachment.quotedPrice + rates * attachment.quotedPrice,
    });
    const remaining = input.issuedAttachmentSteps ? life - attachment.age : trace.record({
      key: `${key}.vur`, label: `Vida útil remanente ${attachment.ref}`, formula: "vidaUtil − edad",
      inputs: { edad: attachment.age, vidaUtil: life }, value: life - attachment.age,
    });
    // Linear, unlike the item's exponent 1.4 (hallazgo 16).
    const age = input.issuedAttachmentSteps
      ? trace.record({
        key: `${key}.fed`, label: `Factor de edad ${attachment.ref}`, formula: "(vidaUtil − edad) / vidaUtil",
        inputs: { edad: attachment.age, vidaUtil: life }, value: (life - attachment.age) / life,
      })
      : trace.record({
        key: `${key}.fed`, label: `Factor de edad ${attachment.ref}`, formula: "vur / vidaUtil",
        inputs: { vur: remaining, vidaUtil: life }, value: remaining / life,
      });
    const { conservation: fco, maintenance, technological, economic } = attachment.factors;
    const resultant = trace.record({
      key: `${key}.fre`, label: `Factor resultante ${attachment.ref}`, formula: "FEd · FCo · FMt · FOt · FOe",
      inputs: { FEd: age, FCo: fco, FMt: maintenance, FOt: technological, FOe: economic },
      value: age * fco * maintenance * technological * economic,
    });
    const value = trace.record({
      key: `${key}.vnr`, label: `V.N.R. ${attachment.ref}`, formula: "vrnInstalado · FRe",
      inputs: { vrnInstalado: installed, FRe: resultant }, value: installed * resultant,
    });
    return { ref: attachment.ref, expensesRate: rates, installedValue: installed, remainingLife: remaining, ageFactor: age, resultantFactor: resultant, value };
  });
  const attachmentsTotal = trace.record({
    key: "meh.aditamentos.total", label: "Aditamentos", formula: "Σ V.N.R. aditamentos",
    inputs: Object.fromEntries(attachments.map((attachment) => [attachment.ref, attachment.value])), value: sum(attachments.map((attachment) => attachment.value)),
  });
  const digits = input.rounding === undefined ? MACHINERY_ROUNDING.physicalValue : input.rounding;
  const physicalValue = trace.record({
    key: "meh.valorFisico", label: "Valor físico", formula: digits === null ? "bien + aditamentos" : `ROUND(bien + aditamentos, ${digits})`,
    inputs: { bien: itemValue, aditamentos: attachmentsTotal }, value: roundIfSet(itemValue + attachmentsTotal, digits),
    ...(digits === null ? {} : { rounding: digits }),
  });

  return {
    item: { ...(indexed ? { indexation: { factor: indexed.factor, adjustedPrice: indexed.adjusted } } : {}), quotedMxn, newReplacementValue, expensesRate, installedValue, ratingFactor, ageFactor, resultantFactor, value: itemValue },
    attachments,
    attachmentsTotal,
    physicalValue,
    trace,
  };
}

export type MachineryOfferInput = {
  id: string;
  /** Asking price. */
  price: number;
  /** Surcharge on the price (`%G`), a fraction. */
  surcharge: number;
  age: number;
  /** The offer's own useful life (`M73`); the shared one when it has none. */
  usefulLife?: number;
  /** Absent when the age method does not read the rating. */
  rating?: number;
  factors: MachineryFactors;
  /** Factors the appraiser added to the homologation, after the book's; they multiply the FRe too. */
  extra?: { label: string; value: number }[];
};

export type MachineryMarketInput = {
  usefulLife: number;
  offers: MachineryOfferInput[];
  /** Excel ROUND digits of the market value, the appraiser's choice; the book rounds to tens of thousands (−4). */
  rounding?: RoundingDigits;
  /** «Monto adicional a considerar», added to the rounded median (as a real estate market adds it); none in the book. */
  additionalAmount?: number;
  /** Figures the appraiser typed over the calculation's, by the key of their step. */
  typed?: TypedFigures;
  /** How the FEd of the offers is worked out; absent, the book's Ross-Heidecke. */
  ageFormula?: MachineryAgeFormula;
  /**
   * «Valor homologado a utilizar» the appraiser adopts (video 9.12, 01:01: «yo
   * lo quería cerrar en 700»), as a real estate market's; absent, the median.
   * It is rounded and the additional amount added, as the median was.
   */
  adoptedValue?: number;
};

export type MachineryMarketResult = {
  offers: { id: string; adjustedPrice: number; ageFactor: number; resultantFactor: number; value: number }[];
  mean: number;
  median: number;
  /** What the value starts from: the appraiser's adopted value, or the median. */
  adopted: number;
  /** The adopted value is outside ±30 % of the mean and the median (it only warns here). */
  adoptedOutsideLimits: boolean;
  /** The median, rounded: ROUND(…, −4) in the book. */
  value: number;
  trace: Trace;
};

/**
 * Each offer is depreciated by its own age and rating, like the item in the
 * cost approach; the subject's age does not enter (hallazgo in §3.5).
 */
export function computeMachineryMarket(input: MachineryMarketInput, trace = new Trace()): MachineryMarketResult {
  trace.typeOver(input.typed);
  assertPositive(input.usefulLife, "La vida útil");
  if (!input.offers.length) throw new Error("Capture al menos una oferta de mercado.");
  const offers = input.offers.map((offer) => {
    const key = `meh.mercado.${offer.id}`;
    const adjustedPrice = trace.record({
      key: `${key}.precio`, label: `Precio ajustado ${offer.id}`, formula: "precio · (1 + G)",
      inputs: { precio: offer.price, G: offer.surcharge }, value: offer.price * (1 + offer.surcharge),
    });
    const ratingFactor = offer.rating === undefined ? 1 : conservationFactor(offer.rating);
    if (offer.usefulLife !== undefined) assertPositive(offer.usefulLife, `La vida útil de la oferta ${offer.id}`);
    const life = effectiveUsefulLife(offer.age, offer.usefulLife ?? input.usefulLife, true);
    const ageFactor = trace.record({
      key: `${key}.fed`, label: `Factor de edad ${offer.id}`,
      formula: input.ageFormula ? ageFormulaText(input.ageFormula) : "(1 − (edad / vidaUtil)^1.4) · Fcal",
      inputs: { edad: offer.age, vidaUtil: life, calificacion: offer.rating ?? null, Fcal: ratingFactor },
      value: machineryAgeFactor(input.ageFormula, offer.age, life, ratingFactor),
    });
    const { conservation, maintenance, technological, economic } = offer.factors;
    const extra = offer.extra ?? [];
    const resultantFactor = trace.record({
      key: `${key}.fre`, label: `Factor resultante ${offer.id}`,
      formula: ["FEd · FCo · FMt · FOt · FOe", ...extra.map((factor) => factor.label)].join(" · "),
      inputs: { FEd: ageFactor, FCo: conservation, FMt: maintenance, FOt: technological, FOe: economic, ...Object.fromEntries(extra.map((factor) => [factor.label, factor.value])) },
      value: extra.reduce((product, factor) => product * factor.value, ageFactor * conservation * maintenance * technological * economic),
    });
    const value = trace.record({
      key: `${key}.valor`, label: `Valor homologado ${offer.id}`, formula: "FRe · precioAjustado",
      inputs: { FRe: resultantFactor, precioAjustado: adjustedPrice }, value: resultantFactor * adjustedPrice,
    });
    return { id: offer.id, adjustedPrice, ageFactor, resultantFactor, value };
  });

  const values = offers.map((offer) => offer.value);
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const mean = trace.record({
    key: "meh.mercado.promedio", label: "Promedio", formula: "Σ valores / n",
    inputs: { n: values.length }, value: sum(values) / values.length,
  });
  const median = trace.record({
    key: "meh.mercado.mediana", label: "Mediana", formula: "MEDIAN(valores)",
    inputs: { n: values.length }, value: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
  });
  const digits = input.rounding === undefined ? MACHINERY_ROUNDING.market : input.rounding;
  const typedAdopted = input.adoptedValue !== undefined && Number.isFinite(input.adoptedValue);
  const adopted = typedAdopted
    ? trace.record({
        key: "meh.mercado.adoptado", label: "Valor homologado a utilizar", formula: "captura del perito",
        inputs: { mediana: median, capturado: input.adoptedValue as number }, value: input.adoptedValue as number,
      })
    : median;
  const name = typedAdopted ? "adoptado" : "mediana";
  const rounded = roundIfSet(adopted, digits);
  const additional = input.additionalAmount ?? 0;
  const value = trace.record({
    key: "meh.mercado.valor", label: "Valor de mercado",
    formula: `${digits === null ? name : `ROUND(${name}, ${digits})`}${additional ? " + monto adicional" : ""}`,
    inputs: { [name]: adopted, ...(additional ? { adicional: additional } : {}) }, value: rounded + additional,
    ...(digits === null ? {} : { rounding: digits }),
  });
  const limits = { min: Math.min(mean, median) * (1 - ADOPTED_VALUE_TOLERANCE), max: Math.max(mean, median) * (1 + ADOPTED_VALUE_TOLERANCE) };
  const adoptedOutsideLimits = adopted < limits.min - 1e-9 || adopted > limits.max + 1e-9;
  return { offers, mean, median, adopted, adoptedOutsideLimits, value, trace };
}
