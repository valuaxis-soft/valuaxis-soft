/**
 * The tables of the goal programming of «Método» (method-templates.ts) read
 * as the problem the server solves, and its weights written back (video
 * 9.15, 06:08). The comparables' table: the subject in its first row, then a
 * comparable per row, its price (Y) in the second column and its criteria
 * from the third one on; a row with nothing written is left out.
 *
 * Pure TypeScript — no React, no side effects.
 */
import type { GoalProgramRequest } from "../calculation/goal-program-request";
import { getDisplayColumns, type FormulaResult, type TableV2 } from "./table";
import { getCellDisplayValue, readSourceNumber } from "./table-formula-engine";

/** The criterion a column names: «X2 · Kms» is «Kms». */
const criterionName = (name: string, index: number) => name.replace(/^X\d+\s*·\s*/, "").trim() || `X${index + 1}`;

/** The data of the comparables' table as the server takes them, or what is missing, said for the appraiser. */
export function goalProgramRequestOf(table: TableV2, results: Map<string, FormulaResult>): { ok: true; request: GoalProgramRequest } | { ok: false; reason: string } {
  const columns = getDisplayColumns(table);
  const [reference, price, ...criteria] = columns;
  if (!reference || !price || !criteria.length) return { ok: false, reason: "La tabla de comparables necesita su referencia, el precio y al menos un criterio." };
  const read = (rowId: string, columnId: string) => readSourceNumber(getCellDisplayValue(table, rowId, columnId, results));
  const label = (rowId: string, index: number) => getCellDisplayValue(table, rowId, reference.id, results).trim() || `Renglón ${index + 1}`;
  const [subjectRow, ...rows] = table.rows;
  if (!subjectRow) return { ok: false, reason: "Escribe en el primer renglón los criterios del sujeto." };
  const subject = criteria.map((column) => read(subjectRow.id, column.id));
  const missing = subject.findIndex((value) => value.kind !== "number");
  if (missing !== -1) return { ok: false, reason: `Falta el criterio «${criterionName(criteria[missing].name, missing)}» del sujeto (primer renglón).` };
  const observations: GoalProgramRequest["observations"] = [];
  for (const [index, row] of rows.entries()) {
    const cells = [price, ...criteria].map((column) => read(row.id, column.id));
    if (cells.every((cell) => cell.kind === "blank")) continue;
    const gap = cells.findIndex((cell) => cell.kind !== "number");
    if (gap !== -1) {
      const what = gap === 0 ? "el precio" : `el criterio «${criterionName(criteria[gap - 1].name, gap - 1)}»`;
      return { ok: false, reason: `A ${label(row.id, index + 1)} le falta ${what}: escríbelo o borra el renglón.` };
    }
    const [y, ...x] = cells.map((cell) => (cell.kind === "number" ? cell.value : 0));
    observations.push({ id: label(row.id, index + 1), y, x });
  }
  return {
    ok: true,
    request: {
      variables: criteria.map((column, index) => criterionName(column.name, index)),
      subject: subject.map((cell) => (cell.kind === "number" ? cell.value : 0)),
      observations,
    },
  };
}

/** Decimals a weight is written with: LINGO's, enough for the value to come out to the cent. */
const WEIGHT_DECIMALS = 6;

/**
 * The table of weights with the ones solved written in its second column, in
 * the order of the criteria; null when it has fewer rows than criteria.
 */
export function withGoalCoefficients(table: TableV2, coefficients: number[]): TableV2 | null {
  const column = getDisplayColumns(table)[1];
  if (!column || table.rows.length < coefficients.length) return null;
  return {
    ...table,
    rows: table.rows.map((row, index) => (index < coefficients.length
      ? { ...row, cells: { ...row.cells, [column.id]: { kind: "value", value: String(Number(coefficients[index].toFixed(WEIGHT_DECIMALS))) } } }
      : row)),
  };
}
