/**
 * Video of 15 Dec 2026 («Observación: alineación de recuadros de valores y
 * textos»): the boxes over a table offer what the ones under it do; a row
 * dragged into another box comes out again to a box of its own; each group
 * keeps its own frame, width and relief; «Alineación del recuadro» moves the
 * box in every case and «Alineación del texto» places what it holds. A
 * valuation saved before reads and prints as it did. Invented data.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  arrangeBoxes,
  boxFrameFor,
  boxFrameOf,
  boxStyleOf,
  placeBoxes,
  withBoxAligned,
  withBoxDropped,
  withBoxFrame,
  withBoxGroupLook,
  withBoxLook,
  withBoxMoved,
  withBoxRowMoved,
  withBoxRowSplit,
  withBoxStyle,
} from "../src/features/valuations/calculation/conclusion-boxes";
import { generatedTable, moneyColumn, textColumn } from "../src/features/valuations/calculation/generated-content";
import { applyTableLayout } from "../src/features/valuations/calculation/generated-table-layout";
import { DocumentTable } from "../src/features/valuations/components/document-table";
import { GeneratedTableEditor } from "../src/features/valuations/components/editor/generated-table-editor";
import { PrintVersionProvider } from "../src/features/valuations/components/print-version-context";
import type { TableContent } from "../src/features/valuations/model";
import { CURRENT_PRINT_VERSION } from "../src/features/valuations/services/print-version";
import { ensureTableV2, type GeneratedTableLayout, type TableSummaryBox, type TableV2 } from "../src/features/valuations/services/table";

const box = (id: string, align: TableSummaryBox["align"], label: string, position: TableSummaryBox["position"] = "bottom"): TableSummaryBox =>
  ({ id, align, position, rows: [{ label, value: "$ 1,000.00" }] });
/** As «A) Terreno en estudio» of costs: two boxes over the table, three under it. */
const BOXES = [
  box("lote", "start", "Lote Sujeto:", "top"),
  box("mercado", "end", "Valor comparativo de Mercado ($/m²):", "top"),
  box("superficie", "start", "Superficie valuada:"),
  box("medio", "end", "Valor Unitario Medio ($/m²):"),
  { ...box("valor", "end", "A) Valor del Terreno:"), rows: [{ label: "A) Valor del Terreno:", value: "$ 2,400,000.00", emphasis: "total" as const }] },
];
const table = (layout: GeneratedTableLayout = {}) =>
  ensureTableV2(applyTableLayout(generatedTable("motor-prueba-tabla-terreno", "Terreno", [textColumn("Fracción"), moneyColumn("Valor")], [["I", "$ 10.00"]], { summaryBoxes: BOXES }), layout));
const print = (tableV2: TableV2, version = CURRENT_PRINT_VERSION) =>
  renderToStaticMarkup(createElement(PrintVersionProvider, { version }, createElement(DocumentTable, { variant: "report", table: tableV2 as unknown as TableContent })));
const editor = (tableV2: TableV2) =>
  renderToStaticMarkup(createElement(GeneratedTableEditor, { table: tableV2 as unknown as TableContent, readOnly: false, onUpdate: () => undefined }));
const lines = (layout: GeneratedTableLayout, position: "top" | "bottom" = "top") =>
  arrangeBoxes(table(layout)).lines.filter((line) => line.position === position).map((line) => ({ align: line.align, boxes: line.boxes.map((item) => `${item.id}:${item.rows.map((row) => row.key).join("+")}`) }));
const group = (html: string, position: "top" | "bottom") => html.match(new RegExp(`<section[^>]*data-conclusion-boxes="${position}".*?</section>`, "s"))?.[0] ?? "";

test("the boxes over the table offer what the ones under it do: add a box and take them all out", () => {
  const html = editor(table());
  for (const position of ["top", "bottom"] as const) {
    const section = group(html, position);
    // «Al lado de la tabla» needs the section around the table: the browser test checks it in both.
    for (const control of [`data-add-conclusion-box="${position}"`, `data-boxes-remove-all="${position}"`, "data-box-frame-select", "data-box-width-select", "data-box-relief-select", `data-boxes-eye="${position}"`, "data-boxes-undo", "data-boxes-redo"]) {
      assert.ok(section.includes(control), `${position}: ${control}`);
    }
  }
});

test("each group keeps its own frame, width and relief; one saved before reads the table's in both", () => {
  const before = withBoxStyle(withBoxFrame<GeneratedTableLayout>({}, "thin"), { fit: true, relief: "shadow" });
  for (const position of ["top", "bottom"] as const) {
    assert.equal(boxFrameOf(table(before), position), "thin");
    assert.deepEqual(boxStyleOf(table(before), position), { fit: true, relief: "shadow" });
  }
  // The group over the table changes; the one under it keeps what it showed.
  const top = withBoxGroupLook(withBoxGroupLook(withBoxGroupLook(before, "top", { frame: "medium" }), "top", { fit: false }), "top", { relief: "none" });
  assert.equal(boxFrameOf(table(top), "top"), "medium");
  assert.deepEqual(boxStyleOf(table(top), "top"), {});
  assert.equal(boxFrameOf(table(top), "bottom"), "thin");
  assert.deepEqual(boxStyleOf(table(top), "bottom"), { fit: true, relief: "shadow" });
  // «Marco automático» of a group is its own too, not the frame the table had.
  assert.equal(boxFrameOf(table(withBoxGroupLook(before, "bottom", { frame: "auto" })), "bottom"), null);
  assert.equal(boxFrameOf(table(withBoxGroupLook(before, "bottom", { frame: "auto" })), "top"), "thin");
  // A box with its own frame keeps it over its group's.
  const own = table(withBoxLook(top, "lote", { frame: "thick" }));
  const [lote, mercado] = arrangeBoxes(own).lines[0].boxes;
  assert.equal(boxFrameFor(own, lote, "top"), "thick");
  assert.equal(boxFrameFor(own, mercado, "top"), "medium");
});

test("the dictamen prints each group with its own frame, and one saved before as it did", () => {
  const frames = (html: string, position: "top" | "bottom") =>
    [...(html.match(new RegExp(`data-table-summary="${position}".*?(?=data-table-summary=|$)`, "s"))?.[0] ?? "").matchAll(/data-box-frame="(\d)"/g)].map((match) => match[1]);
  const own = print(table(withBoxGroupLook(withBoxGroupLook({}, "top", { frame: "medium" }), "bottom", { frame: "none" })));
  assert.deepEqual(frames(own, "top"), ["2", "2"]);
  assert.deepEqual(frames(own, "bottom"), ["0", "0", "0"]);
  const before = withBoxFrame<GeneratedTableLayout>({}, "thick");
  assert.deepEqual(frames(print(table(before)), "top"), ["3", "3"]);
  assert.deepEqual(frames(print(table(before)), "bottom"), ["3", "3", "3"]);
  assert.equal(print(table(before), 10), print(table(before), 10), "stable");
  assert.equal(print(table(before), CURRENT_PRINT_VERSION), print(table(before), 10), "a layout of before prints the same with the new rules");
});

test("a row dragged into another box comes out again, to a box of its own where it is dropped", () => {
  const arranged = arrangeBoxes(table());
  const merged = withBoxRowMoved<GeneratedTableLayout>({}, arranged, "lote.0", "mercado", 0);
  assert.deepEqual(lines(merged), [{ align: "end", boxes: ["mercado:lote.0+mercado.0"] }]);
  const line = arrangeBoxes(table(merged)).lines[0];
  // On the left of the room of its line.
  const split = withBoxRowSplit(merged, arrangeBoxes(table(merged)), "lote.0", { kind: "room", line: line.id, index: 0, side: "start" }, false);
  assert.equal(split.box, "recuadro-1");
  assert.deepEqual(lines(split.layout).map((item) => item.boxes), [["recuadro-1:lote.0", "mercado:mercado.0"]]);
  // To a line of its own under it, in the centre.
  const below = withBoxRowSplit(merged, arrangeBoxes(table(merged)), "lote.0", { kind: "new", position: "top", before: null, align: "center" }, false);
  assert.deepEqual(lines(below.layout), [{ align: "end", boxes: ["mercado:mercado.0"] }, { align: "center", boxes: ["recuadro-1:lote.0"] }]);
  // The calculation is not touched: the row is the same one, shown in another box.
  assert.equal(arrangeBoxes(table(below.layout)).lines[1].boxes[0].rows[0].own, false);
});

test("the only row of a box dragged by its own handle moves the box, as the handle of the box does", () => {
  const arranged = arrangeBoxes(table());
  const drop = { kind: "new", position: "top", before: null, align: "center" } as const;
  const byRow = withBoxRowSplit<GeneratedTableLayout>({}, arranged, "lote.0", drop, false);
  assert.equal(byRow.box, "lote");
  assert.deepEqual(byRow.layout, withBoxMoved<GeneratedTableLayout>({}, arranged, "lote", drop));
});

test("a box alone in its line goes to the side of the line it is dropped on, and back", () => {
  const alone = withBoxMoved<GeneratedTableLayout>({}, arrangeBoxes(table()), "lote", { kind: "new", position: "top", before: null, align: "center" });
  const at = () => arrangeBoxes(table(alone)).lines.find((line) => line.boxes[0].id === "lote")!;
  assert.equal(at().align, "center");
  const left = withBoxDropped(alone, arrangeBoxes(table(alone)), "lote", { kind: "room", line: at().id, index: 0, side: "start" }, false);
  assert.equal(arrangeBoxes(table(left)).lines.find((line) => line.boxes[0].id === "lote")!.align, "start");
  const right = withBoxDropped(left, arrangeBoxes(table(left)), "lote", { kind: "room", line: at().id, index: 1, side: "end" }, false);
  assert.equal(arrangeBoxes(table(right)).lines.find((line) => line.boxes[0].id === "lote")!.align, "end");
});

test("«Alineación del recuadro» moves a box of a shared line: to its left end, its right end or the centre", () => {
  const start = table();
  const right = withBoxAligned<GeneratedTableLayout>({}, arrangeBoxes(start), "lote", "end", false);
  const line = arrangeBoxes(table(right)).lines[0];
  assert.deepEqual(line.boxes.map((item) => item.id), ["mercado", "lote"], "the last of its line");
  assert.deepEqual(line.boxes[1].look, { fit: true, align: "end" });
  const left = withBoxAligned(right, arrangeBoxes(table(right)), "lote", "start", true);
  assert.deepEqual(arrangeBoxes(table(left)).lines[0].boxes.map((item) => item.id), ["lote", "mercado"]);
  const centre = withBoxAligned(left, arrangeBoxes(table(left)), "lote", "center", true);
  assert.deepEqual(arrangeBoxes(table(centre)).lines[0].boxes.map((item) => `${item.id}:${item.look.align ?? ""}`), ["lote:center", "mercado:"]);
});

test("a box placed at the left of a line put at the right goes to the left (print rule 12); before, it stayed packed", () => {
  // The line of «mercado», at the right, joined by «lote»: the line keeps its side.
  const own = withBoxMoved<GeneratedTableLayout>({}, arrangeBoxes(table()), "mercado", { kind: "new", position: "top", before: null, align: "end" });
  const target = arrangeBoxes(table(own)).lines.find((line) => line.boxes[0].id === "mercado")!;
  const joined = withBoxMoved(own, arrangeBoxes(table(own)), "lote", { kind: "line", line: target.id, index: 0 });
  const placed = withBoxLook(joined, "lote", { align: "start" });
  const line = arrangeBoxes(table(placed)).lines[0];
  assert.equal(line.align, "end");
  assert.deepEqual(placeBoxes(line, true).map((place) => place.margin), ["right", null]);
  assert.deepEqual(placeBoxes(line, true, true, false).map((place) => place.margin), [null, null], "as a dictamen concluded before prints it");
  const fitted = table(withBoxGroupLook(placed, "top", { fit: true }));
  assert.match(print(fitted), /data-conclusion-box="lote"/);
  assert.match(print(fitted).match(/<div class="([^"]*)"[^>]*data-conclusion-box="lote"/)![1], /mr-auto/);
  assert.doesNotMatch(print(fitted, 11).match(/<div class="([^"]*)"[^>]*data-conclusion-box="lote"/)![1], /mr-auto/);
});

test("«Alineación del texto» places what a box holds, in the editor and in the dictamen; without it, as always", () => {
  const plain = print(table());
  assert.doesNotMatch(plain, /data-box-text=/);
  assert.match(plain, /<table class="border-collapse w-full">/);
  const layout = withBoxLook(withBoxLook<GeneratedTableLayout>({}, "superficie", { text: "start" }), "medio", { text: "center" });
  const html = print(table(layout));
  const boxOf = (id: string) => html.match(new RegExp(`data-conclusion-box="${id}".*?</table>`, "s"))![0];
  assert.match(boxOf("superficie"), /data-box-text="start"/);
  assert.match(boxOf("superficie"), /<table class="border-collapse mr-auto w-auto max-w-full">/);
  assert.match(boxOf("superficie"), /<th class="[^"]*text-left/);
  assert.match(boxOf("medio"), /<table class="border-collapse mx-auto w-auto max-w-full">/);
  assert.match(boxOf("valor"), /<table class="border-collapse w-full">/, "a box without it, as always");
  const shown = editor(table(layout));
  assert.match(shown, /data-box-editor="superficie"[^>]*data-box-text="start"/);
  assert.match(shown, /data-box-editor="medio"[^>]*data-box-text="center"/);
  // Chosen again, it is taken off.
  assert.deepEqual(withBoxLook(layout, "superficie", { text: null }).boxes?.looks, { medio: { text: "center" } });
});
