import type { ReactNode } from "react";

import type { Concept } from "@/features/valuations/model";
import {
  formatConceptValueForDocument,
  getConceptUrlHref,
  withPrintedCurrency,
} from "@/features/valuations/services/concept-value-format";
import { printsWith } from "@/features/valuations/services/print-version";
import { usePrintVersion } from "./print-version-context";
import { conceptTakesFormula } from "@/features/valuations/services/valuation-formulas";
import { isFormulaErrorLabel, isUnreadFormulaText, PRINTED_FORMULA_ERROR } from "@/features/valuations/services/table-formula-engine";
import { hasTextMarks, parseTextMarks } from "@/features/valuations/services/text-marks";
import { useNumberPresentation } from "./number-presentation-context";

/** The runs of a marked value, each in its own span with its marks nested bold > italic > underline. */
export function markedRuns(value: string): ReactNode {
  return parseTextMarks(value).map((segment, index) => {
    let node: ReactNode = segment.text;
    if (segment.underline) node = <u>{node}</u>;
    if (segment.italic) node = <em>{node}</em>;
    if (segment.bold) node = <strong>{node}</strong>;
    return <span key={index}>{node}</span>;
  });
}

/**
 * A concept's value as printed. Its unit, currency, date or phone format
 * belongs to the value, so every section prints it, whatever its layout.
 * Bold, italic and underline marks render; a value without them prints as
 * one text node, as before. A formula without a number (#DIV/0!, #REF!)
 * prints «—»: the dictamen never prints a spreadsheet error.
 */
export function DocumentConceptValue({
  concept,
  fallback = "",
}: {
  concept: Concept;
  fallback?: string;
}) {
  const presentation = useNumberPresentation();
  const printVersion = usePrintVersion();
  if (isFormulaErrorLabel(concept.value)) return PRINTED_FORMULA_ERROR;
  // A formula that cannot be read prints «—» too, never as written (FAL-09).
  if (conceptTakesFormula(concept) && isUnreadFormulaText(concept.value)) return PRINTED_FORMULA_ERROR;
  const formatted = formatConceptValueForDocument(concept, presentation);
  // The unit of an amount prints with it (video 9.8, 04:18: «que aparezcan siempre las unidades de valor»).
  // A «Moneda» concept with no unit chosen prints «M.N.» from print rule 6 (R2 of 6 Dec 2026).
  const value = printsWith(printVersion, 5) ? withPrintedCurrency(concept, formatted, { legalTender: printsWith(printVersion, 6) }) : formatted;
  const href = getConceptUrlHref(concept);

  if (href && value) {
    return (
      <a className="text-blue-700 underline underline-offset-2" href={href} target="_blank" rel="noopener noreferrer">
        {value}
      </a>
    );
  }

  if (value && hasTextMarks(value)) return markedRuns(value);
  return value || fallback;
}
