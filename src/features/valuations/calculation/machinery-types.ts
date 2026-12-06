/**
 * Machinery and equipment (MEH) as the editor and the API exchange it: the
 * cost capture (the item, its quotation, expenses, depreciation and
 * attachments) and the market capture (offers of similar equipment), following
 * the sheets «IV. ENF. COSTOS» and «V. ENF. MERCADO» of the firm's book, and
 * their conversion to the engine input.
 */
import type { RoundingDigits } from "../engine/config";
import {
  MACHINERY_AGE_METHOD_INFO,
  MACHINERY_CONSERVATION,
  MACHINERY_ROUNDING,
  ageFormulaUsesRating,
  conservationFactor,
  customAgeFactor,
  machineryAgeFactor,
  type MachineryAgeFormula,
  type MachineryCostInput,
  type MachineryFactors,
  type MachineryMarketInput,
} from "../engine/machinery";
import { effectiveUsefulLife } from "../engine/factors";
import type { CapturedFormulas } from "./captured-formulas";
import { MARKET_STATISTICS, printedStatisticsOf, type OfferLevel, type PrintedStatistics } from "./market-types";

/** Key of the property type (TipoInmueble) whose valuations use the machinery panels. */
export const MACHINERY_PROPERTY_TYPE = "MAQUINARIA_EQUIPO";

/** `ValuationDetail.propertyKind` of a machinery valuation. */
export const isMachineryPropertyKind = (propertyKind: string | null | undefined) =>
  propertyKind?.toUpperCase() === MACHINERY_PROPERTY_TYPE;

/**
 * Whether the FCo of the item multiplies the resulting factor on top of the
 * rating that already enters the age factor, as the book does. Decided with
 * the appraiser on 9 Oct 2026 (question 3): both apply, exactly as the book
 * (933,000 in its example). A valuation keeps the setting it was saved with.
 */
export const MACHINERY_CONSERVATION_TWICE = true;

/** The table's factor for a rating, or null when the rating is not one of the table (question 3: the item's FCo starts from it). */
export function conservationFromRating(rating: number | null): number | null {
  return MACHINERY_CONSERVATION.find((row) => row.rating === rating)?.factor ?? null;
}

/** Whether a captured FCo is the one the rating's table row gives, so a new rating may replace it. */
export function conservationFollowsRating(conservation: number | null, rating: number | null): boolean {
  const fromRating = conservationFromRating(rating);
  return fromRating !== null && conservation === fromRating;
}

/** Kind of quotation, as the book marks it (V.2). */
export const QUOTATION_KINDS = ["Nuevo Igual", "Usado Igual", "Similar Nuevo", "Similar Usado"] as const;

/** Expenses that take the unit V.R.N. to the installed one (V.3), as fractions. */
export const MACHINERY_EXPENSES = [
  { key: "customs", label: "Gastos Aduanales" },
  { key: "freight", label: "Fletes y Maniobras" },
  { key: "insurance", label: "Seguros y/o Fianzas" },
  { key: "engineering", label: "Ingenierías" },
  { key: "installation", label: "Instalación" },
  { key: "otherExpenses", label: "Otros Gastos" },
] as const;

/** Depreciation factors after the age factor, in the book's order. */
export const MACHINERY_FACTORS = [
  { key: "conservation", short: "FCo", label: "Conservación FCo" },
  { key: "maintenance", short: "FMt", label: "Mantenimiento FMt" },
  { key: "technological", short: "FOt", label: "Obsolescencia Tecnofuncional FOt" },
  { key: "economic", short: "FOe", label: "Obsolescencia Económica FOe" },
] as const satisfies readonly { key: keyof MachineryFactors; short: string; label: string }[];

export type MachineryItemDto = {
  // V.1 Identificación del bien.
  name: string;
  brand: string;
  model: string;
  year: string;
  serial: string;
  engineNumber: string;
  plate: string;
  other: string;
  hours: string;
  physicalState: string;
  deficiencies: string;
  attachmentsNote: string;
  notes: string;
  // V.2 V.R.N. unitario.
  quotationKind: string;
  supplier: string;
  contact: string;
  originCountry: string;
  quotationDate: string;
  /** Quotation in its currency. */
  quotedPrice: number | null;
  /** Pesos per unit of that currency; 1 for a quotation in pesos. */
  exchangeRate: number;
  /**
   * False when no exchange rate applies (a national quotation, video 9.9
   * 04:36): it prints «No aplica» and the quotation is taken in pesos (×1).
   * Absent, it applies.
   */
  exchangeRateApplies?: boolean;
  otherFactor: number;
  // V.3 V.R.N. instalado.
  customs: number;
  freight: number;
  insurance: number;
  engineering: number;
  installation: number;
  otherExpenses: number;
  expensesNotes: string;
  // V.4 V.N.R. unitario instalado.
  maintenanceKind: string;
  age: number | null;
  usefulLife: number | null;
  /** Conservation rating of the inspection, 1 to 10. */
  rating: number | null;
  conservation: number;
  maintenance: number;
  technological: number;
  economic: number;
  /** Figures of the cost the calculation gives, typed over (video 9.17, 00:00: «no dejárselos bloqueados»); empty, its formula. */
  figures?: Partial<Record<MachineryCostFigure, number>>;
};

/**
 * The figures of the item the cost calculation gives, each by the key of its
 * step: a figure typed over one takes its place and what follows is
 * calculated with it (engine/trace.ts, `typeOver`).
 */
export const MACHINERY_COST_FIGURES = {
  indexFactor: "meh.bien.indexacion.factor",
  indexPrice: "meh.bien.indexacion.precio",
  quotedMxn: "meh.bien.cotizacionMxn",
  newReplacementValue: "meh.bien.vrnUnitario",
  expensesRate: "meh.bien.gastos",
  installedValue: "meh.bien.vrnInstalado",
  ageFactor: "meh.bien.fed",
  resultantFactor: "meh.bien.fre",
  value: "meh.bien.vnr",
} as const;
export type MachineryCostFigure = keyof typeof MACHINERY_COST_FIGURES;

/** The figures of an attachment the cost calculation gives, by the end of the key of their step. */
export const MACHINERY_ATTACHMENT_FIGURES = {
  expensesRate: "gastos",
  installedValue: "vrnInstalado",
  remainingLife: "vur",
  ageFactor: "fed",
  resultantFactor: "fre",
  value: "vnr",
} as const;
export type MachineryAttachmentFigure = keyof typeof MACHINERY_ATTACHMENT_FIGURES;

/** The totals of the cost typed over: the attachments' sum and the physical value. */
export const MACHINERY_TOTAL_FIGURES = { attachmentsTotal: "meh.aditamentos.total", physicalValue: "meh.valorFisico" } as const;
export type MachineryTotalFigure = keyof typeof MACHINERY_TOTAL_FIGURES;

/**
 * «VALOR DE REPOSICIÓN NUEVO POR INDEXACIÓN» of the automobile book (rows
 * 30–34): the manufacturer's suggested price in its currency (empty: the
 * quotation's cost in that currency, C34 = M28), the cost indices of the
 * year of origin and of today, and the exchange rate of the quotation.
 */
export type MachineryIndexationDto = {
  enabled: boolean;
  price: number | null;
  originYear: string;
  originIndex: number | null;
  currentYear: string;
  currentIndex: number | null;
};

export const EMPTY_MACHINERY_INDEXATION: MachineryIndexationDto = { enabled: true, price: null, originYear: "", originIndex: null, currentYear: "", currentIndex: null };

/** The exchange rate the quotation is converted with: 1 when none applies. */
export const appliedExchangeRate = (item: Pick<MachineryItemDto, "exchangeRate" | "exchangeRateApplies">) => (item.exchangeRateApplies === false ? 1 : item.exchangeRate);

/** What is typed in the exchange rate's cell to say none applies: «No aplica», «N/A», «NA». */
export const NOT_APPLICABLE_TEXT = /^\s*(no\s*aplica|n\s*\/?\s*a)\s*\.?\s*$/i;

export type MachineryAttachmentDto = {
  ref: string;
  description: string;
  brand: string;
  supplier: string;
  source: string;
  quotationKind: string;
  /** Quotation in pesos. */
  quotedPrice: number | null;
  /** F.E.E.S., engineering and installation expenses, as fractions. */
  fees: number;
  engineering: number;
  installation: number;
  age: number | null;
  usefulLife: number | null;
  conservation: number;
  maintenance: number;
  technological: number;
  economic: number;
  /** Figures of its rows the calculation gives, typed over. */
  figures?: Partial<Record<MachineryAttachmentFigure, number>>;
};

export type MachineryCostDto = {
  item: MachineryItemDto;
  attachments: MachineryAttachmentDto[];
  /** Excel ROUND digits of the physical value, the appraiser's choice; null is no rounding. */
  rounding: RoundingDigits;
  conservationTwice: boolean;
  /** Formulas typed in the numeric fields, by path ("item.quotedPrice"); absent keeps the stored ones whose value did not change. */
  formulas?: CapturedFormulas;
  /** «V.R.N. por indexación», optional (video 9.9, 08:06); absent or off, the V.R.N. is the quotation's. */
  indexation?: MachineryIndexationDto | null;
  /** How the item's FEd is worked out (videos 9.9 and 9.11); absent, the book's Ross-Heidecke. */
  ageFormula?: MachineryAgeFormula | null;
  /** The attachments' total and the physical value typed over the calculation's. */
  figures?: Partial<Record<MachineryTotalFigure, number>>;
};

export type MachineryOfferDto = {
  ref: string;
  /** Number of its card in the firm's base (C-00091), when it came from one (the AI search); null for an offer typed here. */
  folio: number | null;
  /** Id of its card in the firm's base (the same card as real estate, machinery class: machinery-offer-card.ts); empty while it has none. */
  comparableId?: string;
  // Resumen de comparables.
  description: string;
  brand: string;
  model: string;
  year: string;
  hours: string;
  attachments: string;
  date: string;
  /** Asking price. */
  price: number | null;
  // Información de contacto.
  contact: string;
  company: string;
  phone: string;
  email: string;
  link: string;
  location: string;
  notes: string;
  // Cálculo del V.N.R. homologado.
  /** F.E.E.S. and installation expenses that put the offer on site, as fractions. */
  fees: number;
  installation: number;
  age: number | null;
  /** Its own useful life; empty to use the shared one. */
  usefulLife: number | null;
  rating: number | null;
  conservation: number;
  maintenance: number;
  technological: number;
  economic: number;
  /** The factors the appraiser added to the homologation, by their key (`MachineryFactorColumn`); a missing one is 1. */
  extraFactors: Record<string, number>;
  /** Figures of its row of the homologation typed over the ones it gives. */
  figures?: Partial<Record<MachineryFigure, number>>;
};

/** The figures of an offer the homologation gives. */
export const MACHINERY_FIGURES = { onSite: "precio", resultant: "fre", value: "valor" } as const;
export type MachineryFigure = keyof typeof MACHINERY_FIGURES;

/**
 * A free row of the block «CARACTERÍSTICAS TÉCNICAS» (Cabina, Kilómetros,
 * Procedencia, Nivel de demanda…): what the appraiser describes of the subject
 * and of each offer. Descriptive only: it never enters the calculation.
 */
export type MachineryCharacteristicDto = {
  label: string;
  subject: string;
  /** One value per offer, in the order of the offers. */
  values: string[];
};

export const MACHINERY_CHARACTERISTICS_MAX = 30;

/**
 * A factor of the market's homologation, a column of its table (video 8.10:
 * the factors are the homologation's columns): one of the book's (FCo, FMt,
 * FOt, FOe) with the name the appraiser gives it, or one he added (`x…`),
 * whose value each offer carries in `extraFactors`. FEd, the age factor,
 * always multiplies; the FRe is FEd times these.
 */
export type MachineryFactorColumn = { key: string; label: string };

/** The tables of the market a datum of the offer can be added to as a column. */
export const MACHINERY_LINK_TABLES = ["resumen", "contacto", "homologacion"] as const;
export type MachineryLinkTable = (typeof MACHINERY_LINK_TABLES)[number];

export type MachineryMarketDto = {
  /** The book's level, as captured before its options could be renamed; `offerMark` is read first. */
  offerLevel: OfferLevel | null;
  /** The options of «Nivel de oferta observada», the place of the one observed and the sentence above, as a real estate market. */
  offerLabels?: string[] | null;
  offerMark?: number | null;
  offerIntro?: string | null;
  /** Useful life (V.U.T.) of the offers that do not carry their own. */
  usefulLife: number | null;
  offers: MachineryOfferDto[];
  /** Free rows of the technical characteristics, in printing order. */
  characteristics: MachineryCharacteristicDto[];
  /** Formulas typed in the numeric fields, by path ("offers.0.price"); absent keeps the stored ones whose value did not change. */
  formulas?: CapturedFormulas;
  /** Excel ROUND digits of the market value, the appraiser's choice; null is no rounding. */
  rounding: RoundingDigits;
  /** The factors of the homologation in their order; absent, the book's four. */
  factorColumns?: MachineryFactorColumn[] | null;
  /** The names the appraiser gave the data of the offers, by key: the column, the row and the card read the same one. */
  fieldLabels?: Record<string, string> | null;
  /** Data of the offer shown as columns of a table, in the order added. */
  linkedColumns?: Partial<Record<MachineryLinkTable, string[]>> | null;
  /** The statistics of the box under the homologation: which print, their names, their order and the appraiser's own. */
  printedStatistics?: PrintedStatistics | null;
  /** «Monto adicional a considerar», added to the rounded median; 0 by default. */
  additionalAmount?: number;
  /** «Justificación de los factores utilizados», after the homologation; none by default. */
  justification?: string | null;
  /** Its «Se imprime en el dictamen», as in the real estate markets (video 9.10, 05:30); absent, it prints. */
  showJustification?: boolean;
  /** How the FEd of the offers is worked out (videos 9.9 and 9.11); absent, the book's Ross-Heidecke. «none»: its column was taken out. */
  ageFormula?: MachineryAgeFormula | null;
  /** «Valor homologado a utilizar» the appraiser adopts (video 9.12); absent or null, the median. */
  adoptedValue?: number | null;
  /**
   * The subject's data typed in its column of the technical characteristics (video 9.11, 00:00: «no me deja»):
   * each one written there prints instead of the cost capture's or «Datos»'s; empty, it takes theirs. Descriptive only.
   */
  subject?: MachineryMarketSubject | null;
};

/** The subject's own data of the market's characteristics: texts as captured, the lives in years. */
export type MachineryMarketSubject = {
  brand?: string;
  model?: string;
  year?: string;
  hours?: string;
  age?: number | null;
  usefulLife?: number | null;
};

/** The subject of the market's characteristics: what was typed in its column, and what was not, the cost capture's (and «Datos»'). */
export function marketSubjectOf<T extends Pick<MachineryItemDto, "brand" | "model" | "year" | "hours" | "age" | "usefulLife">>(item: T, own: MachineryMarketSubject | null | undefined): T {
  if (!own) return item;
  const text = (key: "brand" | "model" | "year" | "hours") => own[key]?.trim() || item[key];
  return {
    ...item,
    brand: text("brand"), model: text("model"), year: text("year"), hours: text("hours"),
    age: own.age ?? item.age,
    usefulLife: own.usefulLife ?? item.usefulLife,
  };
}

export type MachineryInputDto = { cost?: MachineryCostDto; market?: MachineryMarketDto };

export type MachineryCalculationDto = {
  cost: MachineryCostDto;
  market: MachineryMarketDto;
  /** Which captures the appraiser has saved at least once. */
  configured: { cost: boolean; market: boolean };
  /** The valuation is of machinery and equipment, so the conclusion takes these values. */
  applies: boolean;
  locked: boolean;
};

export const EMPTY_MACHINERY_ITEM: MachineryItemDto = {
  name: "", brand: "", model: "", year: "", serial: "", engineNumber: "", plate: "", other: "", hours: "",
  physicalState: "", deficiencies: "", attachmentsNote: "", notes: "",
  quotationKind: "", supplier: "", contact: "", originCountry: "", quotationDate: "", quotedPrice: null, exchangeRate: 1, otherFactor: 1,
  customs: 0, freight: 0, insurance: 0, engineering: 0, installation: 0, otherExpenses: 0, expensesNotes: "",
  maintenanceKind: "", age: null, usefulLife: null, rating: null, conservation: 1, maintenance: 1, technological: 1, economic: 1,
};

export const DEFAULT_MACHINERY_COST: MachineryCostDto = {
  item: EMPTY_MACHINERY_ITEM,
  attachments: [],
  rounding: MACHINERY_ROUNDING.physicalValue,
  conservationTwice: MACHINERY_CONSERVATION_TWICE,
};

export const DEFAULT_MACHINERY_MARKET: MachineryMarketDto = { offerLevel: null, usefulLife: null, offers: [], characteristics: [], rounding: MACHINERY_ROUNDING.market };

/** The free rows with exactly one value per offer: a capture saved before they existed has none. */
export function alignedCharacteristics(characteristics: Partial<MachineryCharacteristicDto>[] | undefined, offerCount: number): MachineryCharacteristicDto[] {
  return (characteristics ?? []).map((row) => ({
    label: row.label ?? "",
    subject: row.subject ?? "",
    values: Array.from({ length: offerCount }, (_, index) => row.values?.[index] ?? ""),
  }));
}

export function emptyAttachment(index: number): MachineryAttachmentDto {
  return {
    ref: String(index + 1), description: "", brand: "", supplier: "", source: "", quotationKind: "", quotedPrice: null,
    fees: 0, engineering: 0, installation: 0, age: null, usefulLife: null, conservation: 1, maintenance: 1, technological: 1, economic: 1,
  };
}

export function emptyOffer(index: number): MachineryOfferDto {
  return {
    ref: `C${index + 1}`, folio: null, comparableId: "", description: "", brand: "", model: "", year: "", hours: "", attachments: "", date: "", price: null,
    contact: "", company: "", phone: "", email: "", link: "", location: "", notes: "",
    fees: 0, installation: 0, age: null, usefulLife: null, rating: null, conservation: 1, maintenance: 1, technological: 1, economic: 1,
    extraFactors: {},
  };
}

const positive = (value: number | null): value is number => value !== null && value > 0;
const isRating = (value: number | null): value is number => MACHINERY_CONSERVATION.some((row) => row.rating === value);
const factorsOf = (row: MachineryFactors): MachineryFactors =>
  ({ conservation: row.conservation, maintenance: row.maintenance, technological: row.technological, economic: row.economic });

/** An attachment enters the calculation once its numbers are captured. */
export function isAttachmentComplete(row: MachineryAttachmentDto) {
  return Boolean(row.ref.trim()) && positive(row.quotedPrice) && row.age !== null && row.age >= 0 && positive(row.usefulLife);
}

export function toMachineryCostEngineInput(cost: MachineryCostDto): { ok: true; input: MachineryCostInput } | { ok: false; reason: string } {
  const { item } = cost;
  if (!positive(item.quotedPrice)) return { ok: false, reason: "Captura la cotización del bien." };
  if (!positive(appliedExchangeRate(item))) return { ok: false, reason: "El tipo de cambio debe ser mayor que cero, o escribe «No aplica» si la cotización es nacional." };
  const indexation = cost.indexation?.enabled ? cost.indexation : null;
  const indexedPrice = indexation ? (indexation.price ?? item.quotedPrice) : null;
  if (indexation && (!positive(indexedPrice) || !positive(indexation.originIndex) || !positive(indexation.currentIndex))) {
    return { ok: false, reason: "Captura el precio y los índices de costo del año de origen y del actual en «V.R.N. por indexación», o quita la indexación." };
  }
  if (item.age === null || item.age < 0 || !positive(item.usefulLife)) return { ok: false, reason: "Captura la edad y la vida útil total del bien." };
  const usesRating = ageFormulaUsesRating(cost.ageFormula);
  if (usesRating && !isRating(item.rating)) return { ok: false, reason: "Captura la calificación de conservación del bien, de 1 a 10." };
  if (!ageFormulaReadable(cost.ageFormula)) return { ok: false, reason: AGE_FORMULA_UNREADABLE };
  return {
    ok: true,
    input: {
      item: {
        quotedPrice: item.quotedPrice,
        exchangeRate: appliedExchangeRate(item),
        ...(indexation ? { indexation: { price: indexedPrice as number, originIndex: indexation.originIndex as number, currentIndex: indexation.currentIndex as number } } : {}),
        otherFactor: item.otherFactor,
        expenses: MACHINERY_EXPENSES.map((expense) => ({ concept: expense.label, rate: item[expense.key] })),
        age: item.age,
        usefulLife: item.usefulLife,
        ...(isRating(item.rating) ? { rating: item.rating } : {}),
        factors: factorsOf(item),
      },
      attachments: cost.attachments.filter(isAttachmentComplete).map((row) => ({
        ref: row.ref,
        description: row.description,
        quotedPrice: row.quotedPrice as number,
        expenseRates: [row.fees, row.engineering, row.installation],
        age: row.age as number,
        usefulLife: row.usefulLife as number,
        factors: factorsOf(row),
      })),
      conservationTwice: cost.conservationTwice,
      rounding: cost.rounding,
      ...(cost.ageFormula && cost.ageFormula.method !== "rossHeidecke" ? { ageFormula: cost.ageFormula } : {}),
      ...withTypedCostFigures(cost),
    },
  };
}

/** The figures typed over the cost's, by the key of their step; nothing when none was. */
function withTypedCostFigures(cost: MachineryCostDto): { typed?: Record<string, number> } {
  const entries = <K extends string>(figures: Partial<Record<K, number>> | undefined, keyOf: (name: K) => string) =>
    Object.entries(figures ?? {}).flatMap(([name, value]) => (typeof value === "number" && Number.isFinite(value) ? [[keyOf(name as K), value] as const] : []));
  const typed = [
    ...entries(cost.item.figures, (name: MachineryCostFigure) => MACHINERY_COST_FIGURES[name]),
    ...cost.attachments.filter(isAttachmentComplete).flatMap((row) => entries(row.figures, (name: MachineryAttachmentFigure) => `meh.aditamentos.${row.ref}.${MACHINERY_ATTACHMENT_FIGURES[name]}`)),
    ...entries(cost.figures, (name: MachineryTotalFigure) => MACHINERY_TOTAL_FIGURES[name]),
  ];
  return typed.length ? { typed: Object.fromEntries(typed) } : {};
}

/**
 * The figures of the item that its data already give, while the whole cost
 * cannot be computed yet (video 9.16, 21:40: with the quotation and the
 * exchange rate captured, «Valor de cotización en MXN» and «V.R.N.
 * unitario» stayed red because the age was not captured, three tables
 * below): the quotation in pesos, the V.R.N., the expenses and the installed
 * V.R.N. follow from the quotation alone; the FEd, the FRe and the V.N.R.
 * from the age and the useful life. Each is absent until its data are there.
 */
export type MachineryCostFigures = Partial<{
  indexation: { factor: number; adjustedPrice: number };
  quotedMxn: number;
  newReplacementValue: number;
  expensesRate: number;
  installedValue: number;
  ageFactor: number;
  resultantFactor: number;
  value: number;
}>;

export function machineryCostFigures(cost: MachineryCostDto): MachineryCostFigures {
  const { item } = cost;
  const figures: MachineryCostFigures = {};
  const rate = appliedExchangeRate(item);
  const indexation = cost.indexation?.enabled ? cost.indexation : null;
  if (indexation) {
    const price = indexation.price ?? item.quotedPrice;
    if (positive(price) && positive(indexation.originIndex) && indexation.currentIndex !== null && Number.isFinite(indexation.currentIndex)) {
      const factor = indexation.currentIndex / indexation.originIndex;
      figures.indexation = { factor, adjustedPrice: price * factor };
      if (positive(rate)) figures.quotedMxn = price * factor * rate;
    }
  } else if (item.quotedPrice !== null && Number.isFinite(item.quotedPrice) && positive(rate)) {
    figures.quotedMxn = item.quotedPrice * rate;
  }
  figures.expensesRate = MACHINERY_EXPENSES.reduce((total, expense) => total + item[expense.key], 0);
  if (figures.quotedMxn !== undefined) {
    figures.newReplacementValue = figures.quotedMxn * item.otherFactor;
    figures.installedValue = figures.newReplacementValue * (1 + figures.expensesRate);
  }
  const usesRating = ageFormulaUsesRating(cost.ageFormula);
  if (item.age !== null && item.age >= 0 && positive(item.usefulLife) && (!usesRating || isRating(item.rating)) && ageFormulaReadable(cost.ageFormula)) {
    const life = effectiveUsefulLife(item.age, item.usefulLife, true);
    const ratingFactor = isRating(item.rating) ? conservationFactor(item.rating) : 1;
    try {
      figures.ageFactor = machineryAgeFactor(cost.ageFormula && cost.ageFormula.method !== "rossHeidecke" ? cost.ageFormula : undefined, item.age, life, ratingFactor);
      const conservation = cost.conservationTwice ? item.conservation : 1;
      figures.resultantFactor = figures.ageFactor * conservation * item.maintenance * item.technological * item.economic;
      if (figures.installedValue !== undefined) figures.value = figures.resultantFactor * figures.installedValue;
    } catch {
      // An own formula that cannot be computed: the FEd waits for it.
    }
  }
  return figures;
}

export const AGE_FORMULA_UNREADABLE = "Revisa la fórmula propia del factor de edad: usa E (edad), VUT, VUR y Fcal, por ejemplo =1-(E/(E+VUT)).";

/** Whether the chosen age method can be computed: an own formula must read as one. */
export function ageFormulaReadable(formula: MachineryAgeFormula | null | undefined): boolean {
  if (formula?.method !== "custom") return true;
  return customAgeFactor(formula.expression ?? "", { age: 1, usefulLife: 10, ratingFactor: 1 }) !== null;
}

/** Name and formula of the chosen age method, as the dictamen states it under the table; null when it has none (the FEd taken out). */
export function machineryAgeFormulaText(formula: MachineryAgeFormula | null | undefined): { name: string; formula: string } | null {
  const chosen = formula ?? { method: "rossHeidecke" as const };
  if (chosen.method === "none") return null;
  if (chosen.method === "custom") return { name: "Fórmula propia del valuador", formula: `FEd = ${(chosen.expression ?? "").trim().replace(/^(=\s*)+/, "")}` };
  return MACHINERY_AGE_METHOD_INFO[chosen.method];
}

/** An offer enters the calculation once its price, age, rating and a useful life are captured. */
export function isOfferComplete(row: MachineryOfferDto, sharedUsefulLife: number | null, needsRating = true) {
  return Boolean(row.ref.trim()) && positive(row.price) && row.age !== null && row.age >= 0 && (!needsRating || isRating(row.rating))
    && positive(row.usefulLife ?? sharedUsefulLife);
}

/** The book's factors of the homologation after the age factor, with their short names. */
const MACHINERY_FACTOR_KEYS: readonly string[] = MACHINERY_FACTORS.map((factor) => factor.key);
const isBookFactor = (key: string): key is keyof MachineryFactors => MACHINERY_FACTOR_KEYS.includes(key);
const DEFAULT_MACHINERY_FACTOR_COLUMNS: readonly MachineryFactorColumn[] = MACHINERY_FACTORS.map((factor) => ({ key: factor.key, label: factor.short }));
/** Key of a factor the appraiser added. */
export const EXTRA_FACTOR_KEY = /^x[a-z0-9]{1,20}$/;
/**
 * Six factors per homologation, as in every market (video 8.13, 18:01): the
 * FEd, which the age gives, and up to five more; the FRe is not one of them.
 */
export const MAX_MACHINERY_FACTORS = 5;
/** What a homologation saved while ten were allowed may still hold: it keeps its factors and adds no more. */
export const LEGACY_MAX_MACHINERY_FACTORS = 10;
export const MACHINERY_FACTOR_LIMIT_MESSAGE = `La homologación lleva hasta ${MAX_MACHINERY_FACTORS + 1} factores contando el FEd, sin contar el FRe. Quita uno para agregar otro.`;
/** Whether the homologation may have `next` factors besides the FEd after having `previous`: up to five, or no more than it had. */
export const machineryFactorCountAllowed = (next: number, previous: number) => next <= MAX_MACHINERY_FACTORS || next <= previous;

/** The name the book gives one of its factors (FCo…), or null for one the appraiser added. */
export const bookFactorShort = (key: string) => MACHINERY_FACTORS.find((factor) => factor.key === key)?.short ?? null;

/** The factors of the market's homologation, in their order: the appraiser's, or the book's four. */
export function machineryFactorColumns(market: Pick<MachineryMarketDto, "factorColumns">): MachineryFactorColumn[] {
  const chosen = market.factorColumns;
  if (!chosen) return [...DEFAULT_MACHINERY_FACTOR_COLUMNS];
  const seen = new Set<string>();
  return chosen
    .filter((column) => {
      if (!(isBookFactor(column.key) || EXTRA_FACTOR_KEY.test(column.key)) || seen.has(column.key)) return false;
      seen.add(column.key);
      return true;
    })
    .map((column) => ({ key: column.key, label: column.label.trim() || bookFactorShort(column.key) || "Factor" }));
}

/** The value of one factor of an offer: the book's from its field, the added ones from `extraFactors` (1 while empty). */
export function machineryOfferFactor(offer: Pick<MachineryOfferDto, keyof MachineryFactors | "extraFactors">, key: string): number {
  if (isBookFactor(key)) return offer[key];
  const value = offer.extraFactors?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : 1;
}

/**
 * The factors of an offer as the engine multiplies them: a factor of the book
 * taken out of the table counts as 1, the ones added come after them. With
 * the book's four, exactly the book's.
 */
function offerFactorsFor(offer: MachineryOfferDto, columns: readonly MachineryFactorColumn[]) {
  const keys = new Set(columns.map((column) => column.key));
  const factors = Object.fromEntries(MACHINERY_FACTOR_KEYS.map((key) => [key, keys.has(key) ? machineryOfferFactor(offer, key) : 1])) as MachineryFactors;
  const extra = columns.filter((column) => !isBookFactor(column.key)).map((column) => ({ label: column.label, value: machineryOfferFactor(offer, column.key) }));
  return extra.length ? { factors, extra } : { factors };
}

/** The book's statistics in the box: the mean and the median; the others may be printed too. */
export const DEFAULT_MACHINERY_STATISTICS: PrintedStatistics = {
  order: ["mean", "median", ...MARKET_STATISTICS.filter((key) => key !== "mean" && key !== "median")],
  hidden: MARKET_STATISTICS.filter((key) => key !== "mean" && key !== "median"),
  labels: { mean: "Valor Prom. Homologado", median: "Mediana" },
};

/** The appraiser's choice of statistics, every one once; missing, the book's. */
export const machineryStatisticsOf = (market: Pick<MachineryMarketDto, "printedStatistics">): PrintedStatistics =>
  (market.printedStatistics ? printedStatisticsOf({ printedStatistics: market.printedStatistics }) : DEFAULT_MACHINERY_STATISTICS);

export function toMachineryMarketEngineInput(market: MachineryMarketDto): { ok: true; input: MachineryMarketInput } | { ok: false; reason: string } {
  const needsRating = ageFormulaUsesRating(market.ageFormula);
  const offers = market.offers.filter((row) => isOfferComplete(row, market.usefulLife, needsRating));
  const columns = machineryFactorColumns(market);
  if (!offers.length) return { ok: false, reason: needsRating ? "Captura al menos una oferta con su precio, edad, vida útil y calificación de conservación." : "Captura al menos una oferta con su precio, edad y vida útil." };
  if (!ageFormulaReadable(market.ageFormula)) return { ok: false, reason: AGE_FORMULA_UNREADABLE };
  return {
    ok: true,
    input: {
      // Every offer left has a useful life; the shared one only fills the ones without their own.
      usefulLife: positive(market.usefulLife) ? market.usefulLife : (offers[0].usefulLife as number),
      offers: offers.map((row) => ({
        id: row.ref,
        price: row.price as number,
        surcharge: row.fees + row.installation,
        age: row.age as number,
        ...(row.usefulLife === null ? {} : { usefulLife: row.usefulLife }),
        ...(isRating(row.rating) ? { rating: row.rating } : {}),
        ...offerFactorsFor(row, columns),
      })),
      rounding: market.rounding,
      ...(offers.some((row) => row.figures) ? {
        typed: Object.fromEntries(offers.flatMap((row) => (Object.keys(MACHINERY_FIGURES) as MachineryFigure[]).flatMap((name) => {
          const value = row.figures?.[name];
          return typeof value === "number" ? [[`meh.mercado.${row.ref}.${MACHINERY_FIGURES[name]}`, value] as const] : [];
        }))),
      } : {}),
      ...(market.additionalAmount ? { additionalAmount: market.additionalAmount } : {}),
      ...(market.ageFormula && market.ageFormula.method !== "rossHeidecke" ? { ageFormula: market.ageFormula } : {}),
      ...(typeof market.adoptedValue === "number" ? { adoptedValue: market.adoptedValue } : {}),
    },
  };
}
