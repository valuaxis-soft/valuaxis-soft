/**
 * Traceability (COT-2026-001, feature 19): every value the engine produces is
 * recorded with the formula and the inputs it came from, so a figure in the
 * dictamen can be followed back to the data the appraiser captured.
 */
/** What a step says of its formula when the appraiser typed its figure. */
export const TYPED_FIGURE_FORMULA = "capturado por el valuador";

export type TraceInputs = Record<string, number | string | null>;

export type TraceStep = {
  /** Stable key, e.g. "costos.construcciones.T-1.vnrParcial". */
  key: string;
  label: string;
  /** Readable formula with the input names used in `inputs`. */
  formula: string;
  inputs: TraceInputs;
  value: number;
  /** Excel ROUND digits applied to this value, if any. */
  rounding?: number;
};

/** Figures typed over the ones the calculation gives, by the key of their step. */
export type TypedFigures = Readonly<Record<string, number>>;

export class Trace {
  readonly steps: TraceStep[] = [];

  private typed: TypedFigures = {};

  /**
   * The figures the appraiser typed over the calculation's (video 9.3,
   * 25:08: «no deberían de dejármelas bloqueadas»): such a step takes his
   * figure, keeps the one of its formula among its inputs and what follows
   * is calculated with his.
   */
  typeOver(figures: TypedFigures | undefined) {
    if (figures) this.typed = figures;
  }

  record(step: TraceStep): number {
    const typed = Object.hasOwn(this.typed, step.key) ? this.typed[step.key] : undefined;
    if (typed === undefined || !Number.isFinite(typed)) {
      this.steps.push(step);
      return step.value;
    }
    this.steps.push({ ...step, formula: TYPED_FIGURE_FORMULA, inputs: { ...step.inputs, formula: step.value }, value: typed });
    return typed;
  }

  find(key: string): TraceStep | undefined {
    return this.steps.find((step) => step.key === key);
  }
}
