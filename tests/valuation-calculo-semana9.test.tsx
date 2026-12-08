/**
 * Week 9 of the calculations (videos 9.5, 9.6, 9.9, 9.10, 9.11 and 9.12,
 * 3 Dec 2026): a «=» left alone in a cell, the conservation factor that
 * follows its criterion, the frame of the tables and of the boxes, the
 * boxes' own undo, the format of a column title, «Copiar formato», the
 * alignment of a table, the pie chart and the names of the justifications.
 * Every datum is invented.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  boxHistoryAfterChange,
  boxStyleOf,
  boxesPart,
  redoBoxes,
  renamedFrom,
  undoBoxes,
  withBoxStyle,
  withBoxesPart,
  type BoxHistory,
} from "../src/features/valuations/calculation/conclusion-boxes";
import { followConservationCriterion, type ConservationCriterionDto } from "../src/features/valuations/calculation/cost-types";
import { isUnfinishedFormula } from "../src/features/valuations/calculation/free-formula";
import { generatedTable, moneyColumn, textColumn } from "../src/features/valuations/calculation/generated-content";
import { machineryMarketBlocks } from "../src/features/valuations/calculation/machinery-document";
import { machineryInputSchema } from "../src/features/valuations/calculation/machinery-schemas";
import { justificationLabelOf } from "../src/features/valuations/calculation/market-document";
import { marketSettingsSchema } from "../src/features/valuations/calculation/market-schemas";
import { isApproachHereKey } from "../src/features/valuations/components/calculation/approach-here";
import { withUnfinishedFormulaUndone } from "../src/features/valuations/components/calculation/draft-texts";
import { ValueChart } from "../src/features/valuations/components/conclusion-preview-modules";
import { DocumentTable } from "../src/features/valuations/components/document-table";
import { modeOf } from "../src/features/valuations/components/editor/use-cell-selection";
import { PagePresentationProvider } from "../src/features/valuations/components/page-presentation-context";
import { PrintVersionProvider } from "../src/features/valuations/components/print-version-context";
import type { AppSection, TableContent } from "../src/features/valuations/model";
import { FORMULA_SIGNS } from "../src/features/valuations/services/formula-templates";
import { documentPagePresentation, type PagePresentation } from "../src/features/valuations/services/page-presentation";
import { CURRENT_PRINT_VERSION } from "../src/features/valuations/services/print-version";
import { alignTable, ensureTableV2, type GeneratedTableLayout, type TableSummaryBox, type TableV2 } from "../src/features/valuations/services/table";
import { cellStyleKey, copyCellFormat, setTableCellStyles, tableCellStyle } from "../src/features/valuations/services/table-cell-style";
import { tableContextMenu } from "../src/features/valuations/services/table-context-menu";
import { workbookCost, workbookMarket } from "./machinery-workbook.fixture";

/* ── 9.6.7: a «=» left alone ──────────────────────────────────────── */

test("a «=» alone is a formula begun and left, never a value", () => {
  assert.ok(isUnfinishedFormula("="));
  assert.ok(isUnfinishedFormula("  =  "));
  assert.ok(!isUnfinishedFormula("=B2*2"));
  assert.ok(!isUnfinishedFormula("Casa"));
  assert.ok(!isUnfinishedFormula(""));
  assert.ok(!isUnfinishedFormula(null));
});

test("a text cell of the costs left with «=» goes back to what it held when it was entered", () => {
  const draft = { constructions: [{ description: "=", conservation: "0.9" }], installations: [{ description: "Cisterna" }] };
  assert.deepEqual(withUnfinishedFormulaUndone(draft, "constructions.0.description", "=", "Casa").constructions[0], { description: "Casa", conservation: "0.9" });
  // What held «=» before is left empty, as the other cells: the system's figure applies again.
  assert.equal(withUnfinishedFormulaUndone(draft, "constructions.0.description", "=", "=").constructions[0].description, "");
  // A real formula, or a cell that is not a row's, stays as it is.
  assert.equal(withUnfinishedFormulaUndone(draft, "constructions.0.description", "=A1", "Casa"), draft);
  assert.equal(withUnfinishedFormulaUndone(draft, "settings.name", "=", "Casa"), draft);
});

/* ── 9.6.8: the factor follows the criterion ──────────────────────── */

const states = (bueno: number): ConservationCriterionDto => ({ kind: "TABLA_ESTADO", name: "", options: [{ label: "Bueno", factor: bueno }, { label: "Normal", factor: 0.9 }] });

test("a row with a state of the table takes the state's new factor; one written by hand stays", () => {
  assert.equal(followConservationCriterion("Bueno = 1", states(1), states(0.98)), "Bueno = 0.98");
  assert.equal(followConservationCriterion("Normal = 0.9", states(1), states(0.98)), "Normal = 0.9");
  assert.equal(followConservationCriterion("Bueno = 0.95", states(1), states(0.98)), "Bueno = 0.95", "his own factor");
  assert.equal(followConservationCriterion("", states(1), states(0.98)), "");
  const ross: ConservationCriterionDto = { kind: "ROSS_HEIDECKE", name: "", options: [] };
  assert.equal(followConservationCriterion("Bueno = 1", ross, states(0.98)), "Bueno = 1");
});

/* ── 9.11.8: signs ────────────────────────────────────────────────── */

test("the formula buttons carry «<» and «>»", () => {
  const labels = FORMULA_SIGNS.map((sign) => sign.label);
  assert.ok(labels.includes("<"));
  assert.ok(labels.includes(">"));
});

/* ── 9.6.4 and 9.9.17: the menus ──────────────────────────────────── */

const column = { kind: "column" as const, canInsertBeside: true, canRename: true, canMoveLeft: true, canMoveRight: true, canDelete: true, hidden: false, canHide: true };
const cell = { kind: "cell" as const, editable: true, hasFormula: false, canPaste: true, canInsertRow: true, canInsertColumn: true, canDeleteColumn: true, canDeleteRow: true };
const items = (groups: ReturnType<typeof tableContextMenu>) => groups.flat();

test("the title of a column has bold, italic, underline, alignment and «Limpiar formato», as a cell", () => {
  for (const kind of ["editable", "generated"] as const) {
    const actions = items(tableContextMenu(kind, column)).filter((item) => !item.disabled).map((item) => item.action);
    for (const action of ["bold", "italic", "underline", "align", "clear-format"] as const) assert.ok(actions.includes(action), `${kind}: ${action}`);
  }
  // A capture table does not print: its titles take their format where the dictamen prints them.
  const capture = items(tableContextMenu("capture", column)).find((item) => item.action === "bold");
  assert.equal(capture?.disabled, true);
});

test("a cell offers «Copiar formato a toda la columna» and «… a toda la fila»", () => {
  const labels = items(tableContextMenu("editable", cell)).map((item) => item.label);
  assert.ok(labels.includes("Copiar formato a toda la columna"));
  assert.ok(labels.includes("Copiar formato a toda la fila"));
});

const plain = (): TableV2 =>
  ensureTableV2(generatedTable("t", "Tabla", [textColumn("Concepto"), moneyColumn("Valor")], [["a", "$ 10.00"], ["b", "$ 20.00"], ["c", "$ 30.00"]]) as TableContent);

test("«Copiar formato» puts the cell's style on its column or row, and what is written stays", () => {
  const table = plain();
  const [first, second, third] = table.rows;
  const [label, value] = table.columns;
  const styled = setTableCellStyles(setTableCellStyles(table, [cellStyleKey(first.id, value.id)], { bold: true, align: "right" }), [cellStyleKey(second.id, value.id)], { italic: true });
  const down = copyCellFormat(styled, { rowId: first.id, columnId: value.id }, "column");
  for (const row of [second, third]) assert.deepEqual(tableCellStyle(down, cellStyleKey(row.id, value.id)), { bold: true, align: "right" }, "the italic it had goes too");
  assert.deepEqual(tableCellStyle(down, cellStyleKey(first.id, label.id)), {}, "the other column stays");
  assert.deepEqual(down.rows.map((row) => row.cells[value.id]), styled.rows.map((row) => row.cells[value.id]), "the values stay");
  const across = copyCellFormat(styled, { rowId: first.id, columnId: value.id }, "row");
  assert.deepEqual(tableCellStyle(across, cellStyleKey(first.id, label.id)), { bold: true, align: "right" });
});

/* ── 9.6.6: Ctrl/⌘ selects ────────────────────────────────────────── */

test("Shift extends, Ctrl/⌘ adds, a plain click replaces", () => {
  assert.equal(modeOf({ shiftKey: false, ctrlKey: true, metaKey: false }), "add");
  assert.equal(modeOf({ shiftKey: false, ctrlKey: false, metaKey: true }), "add");
  assert.equal(modeOf({ shiftKey: true, ctrlKey: false, metaKey: false }), "extend");
  assert.equal(modeOf({ shiftKey: false, ctrlKey: false, metaKey: false }), "replace");
});

/* ── 9.6.3: alignment ─────────────────────────────────────────────── */

test("aligning a table to the centre or the right fits it to its content, so it shows", () => {
  const table = plain();
  assert.equal(table.schema?.widthMode === "content", false);
  const right = alignTable(table, "right");
  assert.equal(right.schema?.widthMode, "content");
  assert.equal(right.schema?.align, "right");
  const left = alignTable(table, "left");
  assert.notEqual(left.schema?.widthMode, "content", "left needs no room");
});

/* ── 9.9.15 and 9.10.2: the frame of the tables ───────────────────── */

const caratula = (extra: Partial<AppSection>): AppSection =>
  ({ id: "caratula", label: "", title: "", sourceFile: "", enabled: true, required: false, blocks: [], ...extra });

test("the document's «Marco de las tablas» lives on the carátula; none is the default", () => {
  assert.equal(documentPagePresentation([caratula({})]).tableFrame, undefined);
  assert.equal(documentPagePresentation([caratula({ tableFrame: "none" })]).tableFrame, undefined);
  assert.equal(documentPagePresentation([caratula({ tableFrame: "medium" })]).tableFrame, "medium");
});

const printTable = (table: TableContent | TableV2, version = CURRENT_PRINT_VERSION, presentation: PagePresentation = documentPagePresentation([])) =>
  renderToStaticMarkup(
    createElement(PagePresentationProvider, { presentation }, createElement(PrintVersionProvider, { version }, createElement(DocumentTable, { variant: "report", table: table as TableContent }))),
  );

test("an «Automático» table prints with the document's frame, and without one by default", () => {
  const table = plain();
  assert.match(printTable(table), /data-table-frame="none"/);
  assert.match(printTable(table, CURRENT_PRINT_VERSION, documentPagePresentation([caratula({ tableFrame: "thick" })])), /data-table-frame="thick"/);
  // A valuation concluded before prints as it did.
  assert.doesNotMatch(printTable(table, 4), /data-table-frame="none"/);
});

/* ── 9.11: the boxes ──────────────────────────────────────────────── */

const boxes: TableSummaryBox[] = [
  { id: "valor", position: "bottom", align: "end", rows: [{ id: "valor", label: "Valor:", value: "$ 1,000.00", emphasis: "strong" }, { id: "letras", label: "Cifra en letras:", value: "(MIL PESOS 00/100 M.N.)" }] },
];
const boxed = () => ensureTableV2(generatedTable("motor-x", "Tabla", [textColumn("Concepto"), moneyColumn("Valor")], [["a", "$ 10.00"]], { summaryBoxes: boxes }) as TableContent);
const withLayout = (table: TableV2, layout: GeneratedTableLayout): TableV2 => ({ ...table, schema: { ...table.schema!, ownBoxes: layout } });

test("the width and the relief of the boxes are kept with them", () => {
  const layout = withBoxStyle<GeneratedTableLayout>({}, { fit: true, relief: "shadow" });
  assert.deepEqual(layout.boxStyle, { fit: true, relief: "shadow" });
  assert.deepEqual(withBoxStyle(layout, { fit: null, relief: null }).boxStyle, undefined);
  const table = withLayout(boxed(), layout);
  assert.deepEqual(boxStyleOf(table), { fit: true, relief: "shadow" });
});

test("boxes print framed only, fitted and with their relief; before rule 5, as they did", () => {
  const table = withLayout(boxed(), { boxFrame: "thin", boxStyle: { fit: true, relief: "tone" } });
  const now = printTable(table);
  assert.match(now, /data-box-relief="tone"/, "a tenuous background");
  const box = now.slice(now.indexOf('data-conclusion-box="valor"'));
  assert.doesNotMatch(box, /<tr class="[^"]*border-b/, "no lines between its rows: only its frame");
  // Two boxes in a line, fitted to what each holds.
  const two: TableSummaryBox[] = [...boxes, { id: "otro", position: "bottom", align: "start", rows: [{ id: "x", label: "Dato:", value: "1" }] }];
  const pair = withLayout(ensureTableV2(generatedTable("motor-y", "Tabla", [textColumn("Concepto")], [["a"]], { summaryBoxes: two }) as TableContent), { boxStyle: { fit: true } });
  assert.match(printTable(pair), /flex-\[0_1_auto\]/);
  assert.doesNotMatch(printTable(pair, 4), /flex-\[0_1_auto\]/, "a valuation concluded before prints as it did");
});

test("a row the appraiser renamed says which figure of the calculation it is", () => {
  assert.equal(renamedFrom({ own: false, label: "moda", writtenLabel: "Dispersión final:" }), "Dispersión final");
  assert.equal(renamedFrom({ own: false, label: "Dispersión final", writtenLabel: "Dispersión final:" }), null);
  assert.equal(renamedFrom({ own: false, label: "", writtenLabel: "Dispersión final:" }), null);
  assert.equal(renamedFrom({ own: true, label: "Mi dato", writtenLabel: "" }), null);
});

test("the boxes keep their own undo and redo, without touching the rest of the table", () => {
  const before: GeneratedTableLayout = { boxLabels: { "valor.valor": "Total" }, widths: { a: 10 } } as GeneratedTableLayout;
  const after: GeneratedTableLayout = { ...before, boxRows: { valor: { removed: ["valor.letras"] } } };
  let history: BoxHistory = { past: [], future: [] };
  history = boxHistoryAfterChange(history, boxesPart(before), boxesPart(after));
  assert.equal(history.past.length, 1);
  assert.equal(boxHistoryAfterChange(history, boxesPart(after), boxesPart(after)), history, "nothing changed, nothing kept");
  const undone = undoBoxes(history, boxesPart(after));
  assert.ok(undone);
  const restored = withBoxesPart(after, undone.part);
  assert.deepEqual(restored, before, "the rows come back; the widths stay");
  const redone = redoBoxes(undone.history, boxesPart(restored));
  assert.ok(redone);
  assert.deepEqual(withBoxesPart(restored, redone.part), after);
  assert.equal(undoBoxes({ past: [], future: [] }, {}), null);
});

/* ── 9.6.10: pie ──────────────────────────────────────────────────── */

test("the chart of the values can be a pie, each value with its share", () => {
  const html = renderToStaticMarkup(createElement(ValueChart, { style: "pie", rows: [{ id: "a", label: "COSTOS", value: 300 }, { id: "b", label: "MERCADO", value: 100 }] }));
  assert.match(html, /data-chart-style="pie"/);
  assert.match(html, /75 %/);
  assert.match(html, /25 %/);
});

/* ── 9.10.12 and 9.5.5: the justification ─────────────────────────── */

test("machinery's justification of the factors can stay out of the dictamen", () => {
  const market = { ...workbookMarket, justification: "Factores del mercado de prueba." };
  const printed = (shown?: boolean) =>
    JSON.stringify(machineryMarketBlocks({ ...market, ...(shown === undefined ? {} : { showJustification: shown }) }, workbookCost.item, null, { capture: true }));
  assert.ok(printed().includes("Factores del mercado de prueba."));
  assert.ok(!printed(false).includes("Factores del mercado de prueba."));
  const parsed = machineryInputSchema.safeParse({ market: { ...market, showJustification: false } });
  assert.ok(parsed.success ? parsed.data.market?.showJustification === false : !parsed.error.issues.some((issue) => issue.path.includes("showJustification")));
});

test("each justification prints with the name he gives it, «Comparable N» when none", () => {
  assert.equal(justificationLabelOf({}, { id: "c1", reference: 1 }), "Comparable 1");
  assert.equal(justificationLabelOf({ justificationLabels: { c1: "Negociación:" } }, { id: "c1", reference: 1 }), "Negociación");
  assert.equal(justificationLabelOf({ justificationLabels: { c1: "  " } }, { id: "c1", reference: 1 }), "Comparable 1");
  assert.ok(marketSettingsSchema.shape.justificationLabels.safeParse({ c1: "Zona" }).success);
});

/* ── 9.5.7: «Estás en» in every calculation ───────────────────────── */

test("costs, income and the alternative methods carry their «Estás en» bar", () => {
  for (const key of ["COSTOS", "INGRESOS"]) assert.ok(isApproachHereKey(key));
  assert.ok(!isApproachHereKey("CARATULA"));
  // The alternative methods carry theirs with a tab per method (audio of 7 Dec 2026).
  assert.ok(!isApproachHereKey("METODOS_ALTERNATIVOS"));
});
