import type { BoxRowView } from "../calculation/conclusion-boxes";
import type { NumberPresentation } from "./number-presentation";
import type { FormulaResult, TableV2 } from "./table";
import { PRINTED_FORMULA_ERROR, formatFormulaNumber, formulaErrorLabel, getCellDisplayValue, isFormulaErrorLabel, isUnreadFormulaText } from "./table-formula-engine";

/** The figure of a row of a box as the editor shows it: its formula's result, its cell of a closing table or as written. */
export function boxRowText(table: TableV2, row: BoxRowView, results: Map<string, FormulaResult>, presentation?: NumberPresentation): string {
  if (row.at) return getCellDisplayValue(table, row.at.row, row.at.value, results, presentation);
  if (row.cell?.kind !== "formula") return row.value;
  const result = table.boxResults?.[row.key];
  if (!result) return PRINTED_FORMULA_ERROR;
  if (result.ok && result.blank) return "";
  return result.ok ? formatFormulaNumber(result.value, row.cell.format, result.money === true, presentation) : formulaErrorLabel(result.error);
}

/** The same as it prints: a formula without a number is «—», never its error. */
export function boxRowPrintedText(table: TableV2, row: BoxRowView, results: Map<string, FormulaResult>, presentation?: NumberPresentation): string {
  const text = boxRowText(table, row, results, presentation);
  return isFormulaErrorLabel(text) || isUnreadFormulaText(text) ? PRINTED_FORMULA_ERROR : text;
}
