/**
 * QA of the videos 9.2 and 9.3 (1 dic 2026): the formulas and the tables of
 * the calculations as Excel. Invented data.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { FormulaInput, roundedResultText } from "../src/features/valuations/components/calculation/formula-input";

const valueOf = (html: string) => /value="([^"]*)"/.exec(html)?.[1];

test("A7: a formula of the appraiser in a factor shows the number the calculation takes, with the factors' decimals", () => {
  // FRe = Cons. × Edad × Otro = 0.95 × 0.93 × 1 = 0.8835: the system's FRe shows 0.88, and with the precision shown it multiplies 0.88.
  const typed = renderToStaticMarkup(<FormulaInput aria-label="FRe" decimals={2} value="=0.95*0.93*1" onChange={() => {}} />);
  assert.equal(valueOf(typed), "0.88");
  assert.match(typed, /data-result="0.8835"/, "the result itself is kept for the tooltip and the menu");
  assert.equal(valueOf(renderToStaticMarkup(<FormulaInput aria-label="FRe" decimals={4} value="=0.95*0.93*1" onChange={() => {}} />)), "0.8835");
  // Half away from zero, as the calculation rounds (Excel's REDONDEAR).
  assert.equal(roundedResultText(0.885, 2), "0.89");
  assert.equal(roundedResultText(1, 2), "1.00");
  // A number typed is shown as typed; a field without decimals shows the whole result.
  assert.equal(valueOf(renderToStaticMarkup(<FormulaInput aria-label="FRe" decimals={2} value="0.8835" onChange={() => {}} />)), "0.8835");
  assert.equal(valueOf(renderToStaticMarkup(<FormulaInput aria-label="Cant." value="=0.95*0.93*1" onChange={() => {}} />)), "0.8835");
});
