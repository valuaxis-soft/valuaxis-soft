/**
 * Settings of the calculation engine. The Excel books differ in roundings and
 * in the direction of the surface factor, so each one has a profile that
 * reproduces it exactly; the default follows the rules proposed in
 * docs/fase0/README.md until the appraiser confirms them.
 */
/** Stored with every calculation (EjecucionCalculo.SVersionCalculo); change it when formulas change. */
export const ENGINE_VERSION = "motor-2026.10.2";

export type SurfaceOrientation = "reference-over-subject" | "subject-over-reference";

/** Excel ROUND digits (-4 = tens of thousands); `null` = no rounding. */
export type RoundingDigits = number | null;

export type EngineConfig = {
  ageFactor: {
    exponent: number;
    floor: number | null;
    /** An age at or past the useful life takes a useful life of age + 1, so the factor never reaches zero. */
    extendUsefulLife: boolean;
  };
  surfaceOrientation: { costs: SurfaceOrientation; market: SurfaceOrientation; income: SurfaceOrientation };
  rounding: {
    costs: {
      /** Market unit value carried into the land of the cost approach. */
      marketUnitValue: RoundingDigits;
      land: RoundingDigits;
      constructions: RoundingDigits;
      installations: RoundingDigits;
      otherAssets: RoundingDigits;
      physicalValue: RoundingDigits;
      /** D) Costos indirectos; missing, not rounded (as the books). */
      indirects?: RoundingDigits;
    };
    market: { comparativeValue: RoundingDigits };
    /** Each approach value in the summary and the concluded value. */
    conclusion: RoundingDigits;
    /**
     * Whether the summary rounds again, with the conclusion's digits, the
     * value of an approach that rounds its own (costs, market, income), as the
     * books do (933,000 in the cost sheet, 930,000 in the summary). The
     * appraiser asked for one figure per value across the dictamen (audit of
     * 23 Nov 2026, FAL-14): off in the system's default; missing, as the books.
     */
    summaryRoundsApproaches?: boolean;
    /** A dictamen concluded before income had one figure (print rules 2): its summary rounds the income value, as it was issued. */
    summaryRoundsIncome?: boolean;
  };
  /**
   * "Calcular con la precisión mostrada", as Excel's precision as displayed:
   * every homologation and demerit factor is rounded to the decimals it is
   * shown with, and unit values to cents, before it is used, so the printed
   * figures multiply to the printed result (14,361.99 × 0.97 = 13,931.13).
   * Null computes with every decimal, as the Excel books do.
   */
  displayedPrecision: { factors: number } | null;
};

const ARANDAS: EngineConfig = {
  ageFactor: { exponent: 1.4, floor: null, extendUsefulLife: false },
  displayedPrecision: null,
  surfaceOrientation: { costs: "subject-over-reference", market: "reference-over-subject", income: "reference-over-subject" },
  rounding: {
    costs: { marketUnitValue: -1, land: -2, constructions: -4, installations: -3, otherAssets: null, physicalValue: -4 },
    market: { comparativeValue: -2 },
    conclusion: -4,
  },
};

const TCH: EngineConfig = {
  ...ARANDAS,
  rounding: { ...ARANDAS.rounding, costs: { ...ARANDAS.rounding.costs, land: -4 }, market: { comparativeValue: null } },
};

const TU: EngineConfig = {
  ...TCH,
  rounding: { ...TCH.rounding, costs: { ...TCH.rounding.costs, installations: null } },
};

const TU_OFICIAL: EngineConfig = {
  ...TU,
  surfaceOrientation: { costs: "reference-over-subject", market: "subject-over-reference", income: "subject-over-reference" },
};

const RURAL: EngineConfig = {
  ...TU,
  rounding: {
    ...TU.rounding,
    costs: { marketUnitValue: null, land: null, constructions: null, installations: null, otherAssets: null, physicalValue: null },
  },
};

/** One profile per Excel book, to reproduce each one exactly. */
export const EXCEL_PROFILES = { ARANDAS, TCH, TU, TU_OFICIAL, TR: RURAL, TRC: RURAL } as const satisfies Record<string, EngineConfig>;

/** Powers n of the surface factor an appraiser may use. */
export const SURFACE_POWERS = [3, 6, 9, 12] as const;

/** The adopted unit value may leave the homologated mean and median by this fraction at most. */
export const ADOPTED_VALUE_TOLERANCE = 0.3;

/**
 * The system default, as the appraiser defined it (docs/fase0/RESPUESTAS-PERITO.md):
 * - Market: the comparable is brought to the base, (base / comparable)^(1/n),
 *   where the base is the lote tipo (indirect) or the subject (direct). The
 *   market value is subject area × adopted unit value, as the books: the
 *   subject is not homologated there (clarified 9 Oct 2026).
 * - Costs: the subject is homologated against the lote tipo in the land
 *   block, with Sup. = (lote tipo / subject)^(1/n), 1 without a lote tipo.
 * - An age at or past the useful life takes a useful life of age + 1.
 * Roundings are the appraiser's choice per valuation; these are the starting ones.
 */
export const DEFAULT_ENGINE_CONFIG: EngineConfig = {
  ...ARANDAS,
  // The appraiser adopts the unit value; the land takes it as it is. One figure per value: the summary does not round again.
  rounding: { ...ARANDAS.rounding, costs: { ...ARANDAS.rounding.costs, marketUnitValue: null }, summaryRoundsApproaches: false },
  ageFactor: { exponent: 1.4, floor: 0, extendUsefulLife: true },
  surfaceOrientation: { costs: "reference-over-subject", market: "subject-over-reference", income: "subject-over-reference" },
};

/** Roundings an appraiser chose for a valuation; a missing key keeps the default. */
export type RoundingOverrides = {
  costs?: Partial<Pick<EngineConfig["rounding"]["costs"], "land" | "constructions" | "installations" | "physicalValue" | "indirects">>;
  market?: RoundingDigits;
  conclusion?: RoundingDigits;
};

export function withRounding(config: EngineConfig, overrides: RoundingOverrides | null | undefined): EngineConfig {
  if (!overrides) return config;
  return {
    ...config,
    rounding: {
      ...config.rounding,
      costs: { ...config.rounding.costs, ...overrides.costs },
      market: { comparativeValue: overrides.market === undefined ? config.rounding.market.comparativeValue : overrides.market },
      conclusion: overrides.conclusion === undefined ? config.rounding.conclusion : overrides.conclusion,
    },
  };
}

/** Rounding choices offered in the editor (Excel ROUND digits; null = none). */
export const ROUNDING_OPTIONS: { digits: RoundingDigits; label: string }[] = [
  { digits: null, label: "Sin redondeo" },
  { digits: 2, label: "A centavos" },
  { digits: 0, label: "A pesos" },
  { digits: -1, label: "A decenas" },
  { digits: -2, label: "A centenas" },
  { digits: -3, label: "A miles" },
  { digits: -4, label: "A decenas de miles" },
  { digits: -5, label: "A centenas de miles" },
];

/**
 * Settings that still wait for the appraiser. Empty since 9 Oct 2026: the
 * machinery conservation (question 3) was decided as the book does it,
 * `MACHINERY_CONSERVATION_TWICE` in calculation/machinery-types.ts.
 */
export const PENDING_DECISIONS: readonly { question: number; setting: string; note: string }[] = [];
