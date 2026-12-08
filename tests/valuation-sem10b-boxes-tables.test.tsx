/**
 * Videos 10.2 and 10.3 (8 Dec 2026): the «Recuadros de valores» (renamed, the
 * same options over and under a table and in each box, no rule under their
 * title, an eye for the whole group) and the table operations (select all,
 * several rows deleted at once, the format of a selection from a header, no
 * text cut). Invented data.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  arrangeBoxes,
  boxFrameFor,
  boxLookOf,
  placeBoxes,
  printedBoxLines,
  withBoxFrame,
  withBoxGroupHidden,
  withBoxLook,
  withBoxStyle,
  type BoxView,
} from "../src/features/valuations/calculation/conclusion-boxes";
import { generatedTable, moneyColumn, textColumn } from "../src/features/valuations/calculation/generated-content";
import { applyTableLayout } from "../src/features/valuations/calculation/generated-table-layout";
import { DocumentTable } from "../src/features/valuations/components/document-table";
import { CONCLUSION_BOXES_TITLE } from "../src/features/valuations/components/editor/conclusion-boxes-editor";
import { deleteConfirmation } from "../src/features/valuations/components/editor/delete-confirm";
import { GeneratedTableEditor } from "../src/features/valuations/components/editor/generated-table-editor";
import { PrintVersionProvider } from "../src/features/valuations/components/print-version-context";
import { createConclusionBoxes } from "../src/features/valuations/components/workspace/model/content-factories";
import type { TableContent } from "../src/features/valuations/model";
import { CURRENT_PRINT_VERSION } from "../src/features/valuations/services/print-version";
import { ensureTableV2, estimateColumnChars, removeTableRows, selectedRowsOf, type GeneratedTableLayout, type TableSummaryBox, type TableV2 } from "../src/features/valuations/services/table";
import { LAST_ROW_HINT, SELECT_ALL_ITEM, tableContextMenu, type TableMenuGroup } from "../src/features/valuations/services/table-context-menu";

const box = (id: string, align: TableSummaryBox["align"], label: string, position: TableSummaryBox["position"] = "bottom", caption?: string): TableSummaryBox =>
  ({ id, align, position, rows: [{ label, value: "$ 1,000.00" }], ...(caption ? { caption } : {}) });
/** A homologation-like table: one box over it with a title, two boxes sharing a line under it. */
const BOXES = [
  box("acuerdo", "start", "Lote Sujeto:", "top", "Homologación de acuerdo a:"),
  box("sujeto", "start", "Superficie del sujeto (m²):"),
  box("valor", "end", "Valor homologado a utilizar ($/m²):"),
];
const table = (layout: GeneratedTableLayout = {}) =>
  ensureTableV2(applyTableLayout(generatedTable("motor-prueba-tabla", "Homologación", [textColumn("Ref"), moneyColumn("Valor")], [["1", "$ 10.00"], ["2", "$ 12.00"]], { summaryBoxes: BOXES }), layout));
const print = (tableV2: TableV2, version = CURRENT_PRINT_VERSION) =>
  renderToStaticMarkup(createElement(PrintVersionProvider, { version }, createElement(DocumentTable, { variant: "report", table: tableV2 as unknown as TableContent })));
const editor = (tableV2: TableV2) =>
  renderToStaticMarkup(createElement(GeneratedTableEditor, { table: tableV2 as unknown as TableContent, readOnly: false, onUpdate: () => undefined }));
const labels = (groups: TableMenuGroup[]) => groups.flat().map((item) => item.label);
const item = (groups: TableMenuGroup[], action: string) => groups.flat().find((entry) => entry.action === action)!;

/* ── Recuadros de valores ─────────────────────────────────────────── */

test("10.2 05:42: they are «Recuadros de valores» everywhere, also the one added from «+ Agregar»", () => {
  assert.equal(CONCLUSION_BOXES_TITLE, "Recuadros de valores");
  assert.equal(createConclusionBoxes().title, "Recuadro de valores");
  const html = editor(table());
  assert.match(html, /Recuadros de valores · arriba de la tabla/);
  assert.match(html, /aria-label="Recuadros de valores"/);
  assert.doesNotMatch(html, /conclusión de valores|recuadro de conclusión/i);
});

test("10.2 01:55: no rule under the title of a box from print rule 7; a dictamen concluded before keeps it", () => {
  assert.ok(CURRENT_PRINT_VERSION >= 7);
  const now = print(table());
  assert.match(now, /<p class="[^"]*"[^>]*data-conclusion-box-title=""[^>]*>Homologación de acuerdo a:/);
  assert.doesNotMatch(now, /<p class="[^"]*border-b[^"]*"[^>]*data-conclusion-box-title/, "only the frame");
  assert.doesNotMatch(now, /data-box-title-rule/);
  const before = print(table(), 6);
  assert.match(before, /<p class="[^"]*border-b[^"]*"[^>]*data-conclusion-box-title=""[^>]*data-box-title-rule=""/);
});

test("10.2 10:07: boxes fitted to what they hold sit where they were placed, by default the first left and the last right", () => {
  const arranged = arrangeBoxes(table());
  const line = arranged.lines.find((candidate) => candidate.boxes.length === 2)!;
  assert.deepEqual(line.boxes.map((item) => item.id), ["sujeto", "valor"]);
  // «Repartir el renglón»: they share the line, nothing to place.
  assert.deepEqual(placeBoxes(line, false).map((place) => [place.fit, place.margin]), [[false, null], [false, null]]);
  // «Ajustar al contenido» for all: one at the left, one at the right (it went to the middle, packed after the first).
  assert.deepEqual(placeBoxes(line, true).map((place) => [place.align, place.margin]), [["start", null], ["end", "left"]]);
  // As a dictamen concluded before printed them: packed to the left.
  assert.deepEqual(placeBoxes(line, true, false).map((place) => place.margin), [null, null]);
  // Each box placed by hand: the first one centered, the second one right; one fitted alone among shared ones.
  const centered = arrangeBoxes(table(withBoxLook({}, "sujeto", { align: "center", fit: true })));
  const placed = placeBoxes(centered.lines.find((candidate) => candidate.boxes.length === 2)!, false);
  assert.deepEqual(placed.map((place) => [place.align, place.fit, place.margin]), [["center", true, "both"], ["end", false, null]]);
  // Three in a line: left, middle, right.
  const three = { align: "start" as const, boxes: [line.boxes[0], line.boxes[1], line.boxes[0]] };
  assert.deepEqual(placeBoxes(three, true).map((place) => place.align), ["start", "center", "end"]);
});

test("10.2 10:07: the dictamen prints each box where the editor shows it, fitted and placed", () => {
  const layout = withBoxStyle<GeneratedTableLayout>({}, { fit: true });
  const html = print(table(layout));
  assert.match(html, /<div class="[^"]*flex-\[0_1_auto\][^"]*"[^>]*data-conclusion-box="sujeto"[^>]*data-box-align="start"/);
  assert.match(html, /<div class="[^"]*flex-\[0_1_auto\][^"]*ml-auto[^"]*"[^>]*data-conclusion-box="valor"[^>]*data-box-align="end"/);
  const markup = editor(table(layout));
  assert.match(markup, /class="[^"]*ml-auto[^"]*"[^>]*data-box-editor="valor"[^>]*data-box-align="end" data-box-fit=""/);
  // A dictamen concluded with rule 6 keeps them packed to the left.
  assert.doesNotMatch(print(table(layout), 6), /ml-auto[^"]*"[^>]*data-conclusion-box="valor"/);
});

test("10.2 18:44: each box has its own frame, width and place; «Como los demás recuadros» gives back the table's", () => {
  const own = withBoxLook(withBoxLook(withBoxFrame<GeneratedTableLayout>({}, "thick"), "valor", { frame: "none", fit: true }), "valor", { align: "end" });
  assert.deepEqual(own.boxes?.looks, { valor: { frame: "none", fit: true, align: "end" } });
  const arranged = arrangeBoxes(table(own));
  const byId = (id: string) => arranged.lines.flatMap((line) => line.boxes).find((item) => item.id === id) as BoxView;
  assert.equal(boxFrameFor(table(own), byId("valor")), "none");
  assert.equal(boxFrameFor(table(own), byId("sujeto")), "thick", "the others keep the table's");
  const html = print(table(own));
  assert.match(html, /data-conclusion-box="valor" data-box-frame="0"/);
  assert.match(html, /data-conclusion-box="sujeto" data-box-frame="3"/);
  // Taken back, nothing is left of it.
  const back = withBoxLook(withBoxLook(own, "valor", { frame: null, fit: null }), "valor", { align: null });
  assert.equal(back.boxes?.looks, undefined);
  // Nothing unknown is read from what was saved.
  assert.deepEqual(boxLookOf({ frame: "dotted" as never, fit: "yes" as never, align: "left" as never }), {});
});

test("10.2 18:46: the boxes over the table offer the same frame, width and relief as the ones under it", () => {
  const html = editor(table());
  const top = html.slice(html.indexOf('data-conclusion-boxes="top"'), html.indexOf('data-conclusion-boxes="bottom"'));
  assert.match(top, /data-box-frame-select=""/);
  assert.match(top, /data-box-width-select=""/);
  assert.match(top, /data-box-relief-select=""/);
});

test("10.3 10:16: an eye for the group hides every box of it in the dictamen and shows them back; each box keeps its own", () => {
  const html = editor(table());
  assert.match(html, /data-boxes-eye="top"/);
  assert.match(html, /data-boxes-eye="bottom"/);
  const arranged = arrangeBoxes(table());
  const hidden = withBoxGroupHidden<GeneratedTableLayout>({}, arranged, "bottom", true);
  assert.deepEqual(hidden.boxes?.hidden, ["sujeto", "valor"]);
  const out = arrangeBoxes(table(hidden));
  assert.equal(printedBoxLines(out, "bottom").length, 0, "nothing under the table prints");
  assert.equal(printedBoxLines(out, "top").length, 1, "the box over the table still prints");
  const shown = withBoxGroupHidden(hidden, out, "bottom", false);
  assert.deepEqual(shown.boxes?.hidden ?? [], []);
});

/* ── Tables ────────────────────────────────────────────────────────── */

test("10.2 16:19: «Seleccionar todo» in the menu of a cell, a header and a row, in every kind of table", () => {
  for (const kind of ["editable", "capture", "generated"] as const) {
    const cell = tableContextMenu(kind, { kind: "cell", editable: true, hasFormula: false, canPaste: true, canInsertRow: true, canInsertColumn: true, canDeleteColumn: true, canDeleteRow: true });
    const column = tableContextMenu(kind, { kind: "column", canInsertBeside: true, canRename: true, canMoveLeft: true, canMoveRight: true, canDelete: true, hidden: false, canHide: true });
    const row = tableContextMenu(kind, { kind: "row", canInsert: true, canMoveUp: true, canMoveDown: true, hidden: false, canHide: true, canDelete: true });
    for (const groups of [cell, column, row]) {
      assert.ok(labels(groups).includes(SELECT_ALL_ITEM.label), `${kind}: ${labels(groups).join(", ")}`);
      assert.equal(item(groups, "select-all").disabled, undefined);
    }
  }
});

test("10.2 01:35: with several rows selected the menu deletes all of them, asks first and keeps one row", () => {
  const several = tableContextMenu("editable", { kind: "cell", editable: true, hasFormula: false, canPaste: true, canInsertRow: true, canInsertColumn: true, canDeleteColumn: true, canDeleteRow: true, selected: 6, rows: 3 });
  assert.equal(item(several, "delete-row").label, "Eliminar filas (3)");
  assert.equal(item(several, "delete-row").destructive, true);
  const row = tableContextMenu("editable", { kind: "row", canInsert: true, canMoveUp: true, canMoveDown: true, hidden: false, canHide: true, canDelete: true, rows: 2 });
  assert.equal(item(row, "delete-row").label, "Eliminar filas (2)");
  const all = tableContextMenu("editable", { kind: "row", canInsert: true, canMoveUp: true, canMoveDown: true, hidden: false, canHide: true, canDelete: false, rows: 4 });
  assert.equal(item(all, "delete-row").disabled, true);
  assert.equal(item(all, "delete-row").hint, LAST_ROW_HINT);

  const grid = ensureTableV2({ id: "t", type: "table", title: "Medidas", version: 2, enabled: true, columns: [{ id: "a", name: "Rumbo" }], rows: ["Al Norte:", "Al Sur:", "Al Este:", "Al Oeste:"].map((text, index) => ({ id: `r${index}`, cells: { a: { kind: "value", value: text } } })) } as unknown as TableContent);
  // Cells of rows 1 and 3 and a header: two rows reached.
  assert.deepEqual(selectedRowsOf(grid, [{ row: -1 }, { row: 1 }, { row: 3 }, { row: 3 }]), ["r1", "r3"]);
  const left = removeTableRows(grid, ["r1", "r3"]);
  assert.deepEqual(left.rows.map((entry) => entry.id), ["r0", "r2"], "one change: one «Deshacer» brings both back");
  assert.equal(removeTableRows(grid, ["r0", "r1", "r2", "r3"]), grid, "never without rows");
  const asked = deleteConfirmation("rows", undefined, 2);
  assert.equal(asked.title, "¿Eliminar 2 filas?");
  assert.equal(asked.confirmLabel, "Eliminar filas");
  assert.match(asked.description, /Deshacer/);
});

test("10.2 00:12: an editor column is as wide as its whole text, so a long name is never cut", () => {
  const long = "Vialidad principal de la zona a 1550 mts al norte del inmueble.";
  const [wrapped] = estimateColumnChars([{ header: "Importancia", cells: [long] }]);
  const [whole] = estimateColumnChars([{ header: "Importancia", cells: [long], noWrap: true }]);
  assert.ok(wrapped < long.length, "the printed table wraps it");
  assert.equal(whole, long.length, "the editor's single-line cell takes all of it");
});
