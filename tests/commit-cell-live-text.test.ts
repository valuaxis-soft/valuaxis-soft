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
  assert.equal(liveTextToSend("Tipo original", "", {}), "Tipo original");
  assert.equal(liveTextToSend("Tipo original", "Tipo original", {}), null, "nothing new");
  assert.equal(liveTextToSend(null, "Azul", {}), null, "not being typed in");
  assert.equal(liveTextToSend("15", "", { numeric: true }), null, "a figure waits");
  assert.equal(liveTextToSend("=A1*2", "", {}), null, "a formula waits");
  assert.equal(liveTextToSend("Concreto armado", "", {}), "Concreto armado", "a text cell that takes formulas too (Costos) follows");
  assert.equal(liveTextToSend("x", "", { editText: "=1/2" }), null, "a cell that offers the system's formula waits");
});

test("Costos saves a text typed in its cells after the pause, while still in them; figures and formulas wait (QA of video 9.11)", async () => {
  const { savesTypedText } = await import("../src/features/valuations/components/calculation/cost-calculation-panel");
  assert.equal(savesTypedText("constructions.0.description", "Concreto armado"), true);
  assert.equal(savesTypedText("installations.1.unit", "m²"), true);
  assert.equal(savesTypedText("indirects.0.concept", "Honorarios"), true);
  assert.equal(savesTypedText("installations.0.description", "=A1"), false, "a formula waits");
  assert.equal(savesTypedText("installations.0.quantity", "30"), false, "a figure waits");
  assert.equal(savesTypedText(undefined, "x"), false);
});
