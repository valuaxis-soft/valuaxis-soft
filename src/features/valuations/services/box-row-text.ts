import type { BoxRowView } from "../calculation/conclusion-boxes";
import { amountInWords } from "../engine/amount-in-words";
import { roundIfSet } from "../engine/rounding";
import type { NumberPresentation } from "./number-presentation";
import type { FormulaResult, TableCellFormat, TableV2 } from "./table";
import { PRINTED_FORMULA_ERROR, formatFormulaNumber, formulaErrorLabel, getCellDisplayValue, isFormulaErrorLabel, isUnreadFormulaText, readSourceNumber } from "./table-formula-engine";

type Figure = { value: number; money: boolean; format?: TableCellFormat };

/** The figure of a row of a box as the editor shows it: its formula's result, its cell of a closing table or as written. */
export function boxRowText(table: TableV2, row: BoxRowView, results: Map<string, FormulaResult>, presentation?: NumberPresentation): string {
  if (row.at) {
    const shown = getCellDisplayValue(table, row.at.row, row.at.value, results, presentation);
    return withValueFormat(row, shown, figureOf(shown), presentation);
  }
  if (row.cell?.kind !== "formula") return withValueFormat(row, row.value, figureOf(row.value), presentation);
  const result = table.boxResults?.[row.key];
  if (!result) return PRINTED_FORMULA_ERROR;
  if (result.ok && result.blank) return "";
  if (!result.ok) return formulaErrorLabel(result.error);
  const shown = formatFormulaNumber(result.value, row.cell.format, result.money === true, presentation);
  return withValueFormat(row, shown, { value: result.value, money: result.money === true, format: row.cell.format }, presentation);
}

/** The format a row's figure reads in before anything is chosen on it: its formula's, or pesos when it is an amount; undefined, «Automático». */
export function boxRowBaseFormat(table: TableV2, row: BoxRowView, results: Map<string, FormulaResult>, presentation?: NumberPresentation): TableCellFormat | undefined {
  if (row.cell?.kind === "formula" && !row.at) {
    const result = table.boxResults?.[row.key];
    return row.cell.format ?? (result?.ok && result.money ? { type: "currency", precision: 2 } : undefined);
  }
  const shown = row.at ? getCellDisplayValue(table, row.at.row, row.at.value, results, presentation) : row.value;
  return figureOf(shown)?.format;
}

/** The number a written figure holds («$1,417,402.49», «860000»), with the format it reads in; null when it is a text. */
function figureOf(text: string): Figure | null {
  const source = readSourceNumber(text);
  if (source.kind !== "number") return null;
  const mn = /M\.\s*N\.\s*$/i.test(text.trim());
  return { value: source.value, money: source.money, ...(source.money ? { format: { type: "currency", precision: 2, ...(mn ? { unit: "mxn-mn" } : {}) } } : {}) };
}

/**
 * The figure with what was chosen on its row (video 9.15, 04:26–06:06): its
 * rounding, «En letra», its unit and its decimals, whoever wrote it — the
 * calculation, a formula or the appraiser. A text, or nothing chosen, as it is.
 */
function withValueFormat(row: BoxRowView, shown: string, figure: Figure | null, presentation?: NumberPresentation): string {
  const chosen = row.valueFormat;
  if (!chosen || !figure) return shown;
  const value = roundIfSet(figure.value, chosen.rounding ?? null);
  if (chosen.words) return amountInWords(value);
  if (chosen.format?.type === "text") return shown;
  if (!chosen.format && chosen.rounding === undefined) return shown;
  return formatFormulaNumber(value, chosen.format ?? figure.format, figure.money, presentation);
}

/** The same as it prints: a formula without a number is «—», never its error. */
export function boxRowPrintedText(table: TableV2, row: BoxRowView, results: Map<string, FormulaResult>, presentation?: NumberPresentation): string {
  const text = boxRowText(table, row, results, presentation);
  return isFormulaErrorLabel(text) || isUnreadFormulaText(text) ? PRINTED_FORMULA_ERROR : text;
}
