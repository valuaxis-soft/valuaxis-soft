/**
 * Details of the boxes (QA of videos 9.2 and 9.3, 2 Dec 2026): a line of two
 * or three boxes shares its room by what each holds (print rule 4), the
 * editor draws their frame in the colour it prints in, and a calculated
 * figure names its row in the formula bar. Invented data.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { generatedTable, moneyColumn, textColumn } from "../src/features/valuations/calculation/generated-content";
import { INCOME_CAPTURE, incomeDocumentBlocks } from "../src/features/valuations/calculation/income-document";
import { DEFAULT_INCOME, toIncomeEngineInput, type IncomeCalculationDto } from "../src/features/valuations/calculation/income-types";
import { DocumentTable } from "../src/features/valuations/components/document-table";
import { GeneratedTableEditor } from "../src/features/valuations/components/editor/generated-table-editor";
import { PrintVersionProvider } from "../src/features/valuations/components/print-version-context";
import { DEFAULT_ENGINE_CONFIG } from "../src/features/valuations/engine/config";
import { computeIncomeApproach } from "../src/features/valuations/engine/income";
import type { TableContent } from "../src/features/valuations/model";
import { BOX_RULE_COLOR } from "../src/features/valuations/services/document-palette";
import { rowName } from "../src/features/valuations/services/formula-references";
import { CURRENT_PRINT_VERSION } from "../src/features/valuations/services/print-version";
import { ensureTableV2, type TableSummaryBox } from "../src/features/valuations/services/table";

const box = (id: string, align: TableSummaryBox["align"], label: string, value: string): TableSummaryBox => ({ id, align, position: "bottom", rows: [{ label, value }] });
/** The rent market's boxes as the video showed them: a long label in a third of the line went to two lines. */
const RENT = [
  box("sujeto", "start", "Superficie rentable del sujeto (m²):", "100.00 m²"),
  box("oferta", "center", "Máximo homologado ($/m²/mes):", "$ 161.78"),
  box("valores", "end", "Renta homologada a utilizar ($/m²/mes):", "$ 150.00"),
];
const table = generatedTable("motor-x-tabla", "Tabla", [textColumn("Concepto"), moneyColumn("Valor")], [["a", "$ 10.00"]], { summaryBoxes: RENT });
const print = (version: number) =>
  renderToStaticMarkup(createElement(PrintVersionProvider, { version }, createElement(DocumentTable, { variant: "report", table: table as TableContent })));
const lineOf = (html: string) => html.match(/<div[^>]*data-box-line="3"[^>]*>/)?.[0] ?? "";

test("rule 4: the boxes of a line share it by what each holds and the one that does not fit goes down; rule 3 prints its thirds", () => {
  assert.ok(CURRENT_PRINT_VERSION >= 4);
  const now = print(4);
  assert.match(lineOf(now), /class="flex flex-wrap[^"]*"/);
  assert.match(lineOf(now), /data-box-line-fit=""/);
  assert.equal([...now.matchAll(/class="[^"]*flex-\[1_1_auto\][^"]*"[^>]*data-conclusion-box=/g)].length, 3);
  // A dictamen concluded with rule 3 keeps its three equal thirds.
  const before = print(3);
  assert.match(lineOf(before), /grid-template-columns:repeat\(3, minmax\(0, 1fr\)\)/);
  assert.doesNotMatch(before, /data-box-line-fit|flex-\[1_1_auto\]/);
});

const pairOf = (html: string) => html.match(/<div[^>]*data-box-line="2"[^>]*>/)?.[0] ?? "";
const linesIn = (html: string, attribute: string) => [...html.matchAll(new RegExp(`${attribute}="(\\d)"`, "g"))].map((match) => Number(match[1]));

test("rule 7: the boxes are measured with each label on one line and a line prints whole, as the editor shows it", () => {
  // Video 10.2, 11:21: «según están en el mismo nivel… y me aparecen diferente». The three labels read whole
  // on one line: two share the line and the third goes under them, in the editor and in the dictamen alike.
  const now = print(7);
  assert.deepEqual(linesIn(now, "data-box-line"), [2, 1]);
  assert.match(pairOf(now), /flex-nowrap/);
  assert.doesNotMatch(pairOf(now), /flex-wrap/);
  // A dictamen concluded before keeps its line of three, which the page wrapped.
  assert.deepEqual(linesIn(print(6), "data-box-line"), [3]);
  assert.match(lineOf(print(6)), /flex-wrap/);
});

test("the editor lays the line out as the dictamen does and draws the frame in the colour it prints in", () => {
  const editor = renderToStaticMarkup(createElement(GeneratedTableEditor, { table: table as unknown as TableContent, readOnly: false, onUpdate: () => undefined }));
  assert.deepEqual(linesIn(editor, "data-box-line"), linesIn(print(7), "data-box-line"), "the same lines as the dictamen");
  assert.match(pairOf(editor), /class="[^"]*flex flex-nowrap[^"]*"/);
  assert.equal([...editor.matchAll(/class="[^"]*flex-\[1_1_auto\][^"]*"[^>]*style="border-color:var\(--doc-rule, #A9BCD6\)"/g)].length, 2);
  assert.equal(BOX_RULE_COLOR, "var(--doc-rule, #A9BCD6)");
  // The dictamen's frame: the same variable and the same colour of always.
  assert.match(print(4), /border-\[var\(--doc-rule,#A9BCD6\)\][^"]*"[^>]*data-conclusion-box="sujeto"/);
});

test("a figure of «Determinación del valor» is named by its row, not «Cifra calculada»", () => {
  const income = {
    ...DEFAULT_INCOME, method: "tabla", rentableUnits: [{ description: "Local", area: 100, unitRent: 150 }],
    deductions: [], ratingColumns: [0, 1, 1, 2, 2, 1, 1], appliedRate: 0.1, rateFromMarket: null, weightedRate: null, rounding: null,
    rentMarket: { adoptedUnitRent: 150, subjectArea: 100, comparables: [], homologation: null, concludedMonthlyRent: null }, configured: true, locked: false,
  } as IncomeCalculationDto;
  const input = toIncomeEngineInput(income);
  assert.ok(input.ok);
  const blocks = incomeDocumentBlocks(income, computeIncomeApproach(input.input, DEFAULT_ENGINE_CONFIG));
  const result = blocks.flatMap((block) => block.apartados.flatMap((apartado) => apartado.tables)).find((item) => item.id === INCOME_CAPTURE.result.table)!;
  const v2 = ensureTableV2(result);
  assert.equal(rowName(v2, INCOME_CAPTURE.result.row("neta-anual")), "Renta neta anual ($)");
  assert.equal(rowName(v2, INCOME_CAPTURE.result.row("bruta")), "Ingreso bruto mensual ($)");
  // A row whose first cell is a figure, or one that is not there, has no name: the bar says «Cifra calculada».
  const figures = ensureTableV2(generatedTable("t", "T", [moneyColumn("A"), moneyColumn("B")], [["$ 1.00", "$ 2.00"]]));
  assert.equal(rowName(figures, figures.rows[0].id), null);
  assert.equal(rowName(v2, "no-existe"), null);
});
