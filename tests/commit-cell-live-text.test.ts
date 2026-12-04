/**
 * Video 9.11 (00:55–02:35): text typed in a cell of a capture table (VII.3
 * Características técnicas, «Tipo original») reached the preview, beside
 * the editor or in its own window, only after Enter. A text cell sends what
 * is typed after a short pause; numbers and formulas wait for Enter or for
 * leaving the cell, as in a spreadsheet.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { LIVE_TEXT_DELAY, liveTextToSend } from "../src/features/valuations/components/calculation/commit-cell";

test("a text cell sends what is typed while still in it; a number, a formula or nothing new waits", () => {
  assert.ok(LIVE_TEXT_DELAY > 0 && LIVE_TEXT_DELAY <= 1000, "a short pause");
  assert.equal(liveTextToSend("Tipo original", "", { withFormulas: false }), "Tipo original");
  assert.equal(liveTextToSend("Tipo original", "Tipo original", { withFormulas: false }), null, "nothing new");
  assert.equal(liveTextToSend(null, "Azul", { withFormulas: false }), null, "not being typed in");
  assert.equal(liveTextToSend("15", "", { numeric: true, withFormulas: false }), null, "a figure waits");
  assert.equal(liveTextToSend("=A1*2", "", { withFormulas: false }), null, "a formula waits");
  assert.equal(liveTextToSend("12", "", { withFormulas: true }), null, "a cell with formulas waits");
  assert.equal(liveTextToSend("x", "", { withFormulas: false, editText: "=1/2" }), null, "a cell that offers the system's formula waits");
});
