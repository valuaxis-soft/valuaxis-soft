import { isUnfinishedFormula, parseDecimal } from "@/features/valuations/calculation/free-formula";

/** Every number is edited as text so "0." or "14,361" survive while typing. */
export type Texts<T> = { [K in keyof T]: T[K] extends number | null ? string : T[K] };

const toText = (value: number | null) => (value === null ? "" : String(value));

export function textsOf<T extends object>(row: T): Texts<T> {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, typeof value === "number" || value === null ? toText(value as number | null) : value])) as Texts<T>;
}

export function numbersOf<T extends object>(row: Texts<T>, template: T): T {
  return Object.fromEntries(Object.entries(template).map(([key, value]) => {
    const text = (row as Record<string, unknown>)[key];
    if (typeof value === "number" || value === null) {
      const parsed = parseDecimal(String(text ?? ""));
      // Factors default to 1 and fractions to their template value when left empty.
      return [key, parsed ?? (typeof value === "number" ? value : null)];
    }
    return [key, text];
  })) as T;
}

/**
 * A text cell of a list left holding only the «=» of a formula begun (video
 * 9.6, 05:27: «se quedó el signo igual ahí»): the row takes back what the cell
 * had when it was entered. `cell` is its path, «constructions.0.description»;
 * anything else leaves the draft as it is.
 */
export function withUnfinishedFormulaUndone<D extends object>(draft: D, cell: string, typed: string, before: string): D {
  if (!isUnfinishedFormula(typed)) return draft;
  const [list, index, key, ...rest] = cell.split(".");
  const rows = (draft as Record<string, unknown>)[list];
  if (rest.length || !key || !Array.isArray(rows) || !/^\d+$/.test(index) || !rows[Number(index)]) return draft;
  const restored = isUnfinishedFormula(before) ? "" : before;
  return { ...draft, [list]: rows.map((row, position) => (position === Number(index) ? { ...row, [key]: restored } : row)) };
}
