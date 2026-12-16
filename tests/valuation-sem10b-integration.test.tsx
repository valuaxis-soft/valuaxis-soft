/**
 * The round of the videos 10.2 and 10.3 (8 Dec 2026) put together: one print
 * version for all of it, a line of boxes on its side with the boxes placed
 * by their order, several rows deleted at once in the capture tables of the
 * calculation as in the editor's tables, and a partial table repaired
 * without losing its formats. Invented data.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { placeBoxes, type BoxLineView, type BoxView } from "../src/features/valuations/calculation/conclusion-boxes";
import { rowActionsOf, withoutRowsAt } from "../src/features/valuations/components/calculation/calc-table-rows";
import { withCostRowsBack, withoutCostRows } from "../src/features/valuations/components/calculation/cost-calculation-panel";
import { COST_TEMPLATE_BLOCK_IDS, costDocumentBlocks } from "../src/features/valuations/calculation/cost-document";
import { DEFAULT_LAND, type CostCalculationDto } from "../src/features/valuations/calculation/cost-types";
import { GENERATED_BLOCK_PREFIX, replaceGeneratedBlocks } from "../src/features/valuations/calculation/market-document";
import { calculatedRowsDeletion, capturedRowsDeletion, rowsDeletionAsks } from "../src/features/valuations/components/editor/delete-confirm";
import { resequenceSections } from "../src/features/valuations/components/workspace/model/section-numbering";
import type { AppSection } from "../src/features/valuations/model";
import { createInitialSections } from "../src/features/valuations/sections";
import { getCanonicalSectionKey } from "../src/features/valuations/sections/section-registry";
import { CURRENT_PRINT_VERSION, printVersionOf, printsWith } from "../src/features/valuations/services/print-version";
import { ensureTableV2 } from "../src/features/valuations/services/table";

test("one print version 7 for the whole round; a dictamen concluded with 6 keeps the rules of before", () => {
  assert.ok(CURRENT_PRINT_VERSION >= 7);
  // A draft prints with the current rules; a concluded one with the ones stamped on it.
  assert.equal(printVersionOf({}, false), CURRENT_PRINT_VERSION);
  assert.equal(printVersionOf({ dictamenPrintVersion: 6 }, true), 6);
  // Boxes without a rule under their title, hectares in the formulas, Medidas in its place, labels on one line: all 7.
  assert.equal(printsWith(7, 7), true);
  assert.equal(printsWith(6, 7), false);
});

const view = (id: string, look: BoxView["look"] = {}) => ({ id, look }) as unknown as BoxView;
const line = (align: BoxLineView["align"], boxes: BoxView[]) => ({ align, boxes }) as Pick<BoxLineView, "align" | "boxes">;

test("a line of boxes put on a side keeps them together there; on the left, each one by its order", () => {
  // Video 10.2, 03:40: «lo quiero cargados a la derecha y me los pone en el centro».
  const right = placeBoxes(line("end", [view("a"), view("b")]), true);
  assert.deepEqual(right.map((place) => [place.align, place.margin]), [["end", null], ["end", null]]);
  // 10:07: on a line of the left, the first at the left and the last at the right, as before.
  const left = placeBoxes(line("start", [view("a"), view("b")]), true);
  assert.deepEqual(left.map((place) => [place.align, place.margin]), [["start", null], ["end", "left"]]);
  // A box placed on its own keeps its place on a line on a side.
  // Print rule 12 (video of 15 Dec 2026, «Alineación izquierda no hizo nada»): it goes to the left; before, it stayed packed with the other.
  const own = placeBoxes(line("center", [view("a", { align: "start" }), view("b")]), true);
  assert.deepEqual(own.map((place) => [place.align, place.margin]), [["start", "right"], ["center", null]]);
  assert.deepEqual(placeBoxes(line("center", [view("a", { align: "start" }), view("b")]), true, true, false).map((place) => [place.align, place.margin]), [["start", null], ["center", null]]);
  // A dictamen concluded before: packed to the left, whatever the side.
  assert.deepEqual(placeBoxes(line("end", [view("a"), view("b")]), true, false).map((place) => place.margin), [null, null]);
});

test("several rows deleted at once ask first only past three, as the concepts", () => {
  assert.equal(rowsDeletionAsks(1), null);
  assert.equal(rowsDeletionAsks(3), null);
  assert.equal(rowsDeletionAsks(4)?.title, "¿Eliminar 4 filas?");
  // A construction type already saved leaves the cost approach: asked even for two.
  const asks = capturedRowsDeletion(2);
  assert.equal(rowsDeletionAsks(2, asks), asks);
  assert.match(asks.description, /también del enfoque de costos/);
  assert.match(asks.description, /Deshacer/);
  // Rows the calculation takes: the dialog says they leave the calculation, and the notice of its panel undoes it.
  const taken = calculatedRowsDeletion(5);
  assert.equal(rowsDeletionAsks(5, null, taken), taken);
  assert.equal(rowsDeletionAsks(2, null, taken), null);
  assert.match(taken.description, /Se quitan del cálculo/);
});

test("a capture table of a panel takes several rows out at once and «Deshacer» gives them back", () => {
  let rows = [{ concept: "Predial" }, { concept: "Agua" }, { concept: "Mantenimiento" }, { concept: "Seguro" }];
  const actions = rowActionsOf(rows, () => ({ concept: "" }), (next) => { rows = next; });
  const undo = actions.deleteMany?.([0, 2]);
  assert.deepEqual(rows.map((row) => row.concept), ["Agua", "Seguro"]);
  assert.equal(typeof undo, "function");
  undo!();
  assert.deepEqual(rows.map((row) => row.concept), ["Predial", "Agua", "Mantenimiento", "Seguro"]);
  // The rows a table needs stay: with one row at least, deleting them all leaves the first.
  assert.deepEqual(withoutRowsAt(["a", "b", "c"], [0, 1, 2], 1), ["a"]);
  assert.deepEqual(withoutRowsAt(["a", "b", "c"], [2, 2, 7], 0), ["a", "b"]);
});

test("the cost approach takes several rows out of the calculation at once and puts them back in their places", () => {
  const draft = {
    land: {},
    columns: { excludedTypes: [] as string[] },
    constructions: [{ ref: "T-1" }, { ref: "T-2" }, { ref: "T-3" }],
    installations: [{ ref: "1" }, { ref: "2" }, { ref: "3" }, { ref: "4" }],
    indirects: [],
  };
  type Draft = Parameters<typeof withoutCostRows>[0];
  const before = draft as unknown as Draft;
  // Before, only the first row of the selection left the calculation.
  const types = withoutCostRows(before, "constructions", [0, 2]);
  assert.deepEqual(types.constructions.map((row) => row.ref), ["T-2"]);
  assert.deepEqual(types.columns.excludedTypes, ["T-3", "T-1"]);
  // Installations numbered 1, 2, 3… are numbered again.
  const installations = withoutCostRows(before, "installations", [1, 2]);
  assert.deepEqual(installations.installations.map((row) => row.ref), ["1", "2"]);
  // «Deshacer» over a draft changed since: the rows go back where they were.
  const back = withCostRowsBack(types, "constructions", [0, 2], before);
  assert.deepEqual(back.constructions.map((row) => row.ref), ["T-1", "T-2", "T-3"]);
  assert.deepEqual(back.columns.excludedTypes, []);
});

test("a table saved with a row short of a cell keeps the formats of its columns and its schema", () => {
  const table = {
    id: "t-ha",
    title: "Superficies",
    version: 2,
    columns: [{ id: "c-sup", name: "Superficie", format: { unit: "ha" } }, { id: "c-val", name: "Valor", format: { unit: "$/ha" }, checkBox: true }],
    rows: [
      { id: "r1", cells: { "c-sup": { kind: "value", value: "38575" }, "c-val": { kind: "value", value: "7000000" } } },
      // The second row lacks the cell of «Valor».
      { id: "r2", cells: { "c-sup": { kind: "value", value: "12000" } } },
    ],
    schema: { compact: true },
  };
  const repaired = ensureTableV2(table);
  assert.deepEqual(repaired.columns.map((column) => column.format), [{ unit: "ha" }, { unit: "$/ha" }]);
  assert.equal(repaired.columns[1].checkBox, true);
  assert.deepEqual(repaired.schema, { compact: true });
  assert.deepEqual(repaired.rows[1].cells["c-val"], { kind: "value", value: "" });
});

const keyOf = (section: Pick<AppSection, "id">) => getCanonicalSectionKey(section.id);
const numerals = (sections: AppSection[], key: string) => sections.find((item) => keyOf(item) === key)?.blocks.filter((block) => block.sectionLabel).length ?? 0;
const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };
const fromRoman = (label: string) => [...label].reduce((total, char, index, all) => total + (ROMAN[char] < (ROMAN[all[index + 1]] ?? 0) ? -ROMAN[char] : ROMAN[char]), 0);

test("costs written as their structure take one chapter, and the numerals after them come from section-numbering.ts", () => {
  const unconfigured: CostCalculationDto = {
    land: { ...DEFAULT_LAND }, types: [], constructions: [], installations: [], indirects: [],
    market: { adoptedUnitValue: null, subjectArea: null, baseArea: null }, configured: false, typesCaptured: false, locked: false,
  };
  const before = resequenceSections(createInitialSections());
  // What the calculation sync writes on opening a draft whose costs were never configured (applyCosts, `structure`);
  // a concluded valuation is never written (`calculation.locked`), so its chapters stay as they printed.
  const blocks = costDocumentBlocks(unconfigured, null, null, { structure: true });
  const after = resequenceSections(before.map((section) => (keyOf(section) === "COSTOS"
    ? replaceGeneratedBlocks(section, (block) => block.id.startsWith(`${GENERATED_BLOCK_PREFIX}costos`), blocks, { placeholderIds: COST_TEMPLATE_BLOCK_IDS })
    : section)));
  assert.equal(numerals(after, "COSTOS"), 1, "one chapter: the calculation's block with A, B, C and the physical value");
  const shift = numerals(before, "COSTOS") - numerals(after, "COSTOS");
  const costsAt = after.findIndex((section) => keyOf(section) === "COSTOS");
  for (const [index, section] of after.entries()) {
    const first = section.blocks.find((block) => block.sectionLabel)?.sectionLabel ?? "";
    // Each tab reads the numeral of its first printed block, as the dictamen.
    assert.equal(section.label, first, `${keyOf(section)}: the tab reads the dictamen's numeral`);
    if (!section.label || !before[index].label || before[index].blocks.some((block) => block.annex)) continue;
    // Before the costs nothing moves; after them, every chapter by the numerals the costs no longer take.
    assert.equal(fromRoman(section.label), fromRoman(before[index].label) - (index > costsAt ? shift : 0), keyOf(section));
  }
});
