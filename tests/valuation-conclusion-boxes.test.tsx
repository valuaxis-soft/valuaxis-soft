/**
 * «Recuadros de valores» (videos 9.2 and 9.3, 1 Dec 2026; «de conclusión de valores» until video 10.2): one
 * element for every box, arranged by the appraiser and printed as arranged
 * (print rule 3). A valuation saved before reads with its names, order, own
 * and hidden rows; one concluded before prints as it did. Invented data.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { captureDisplayBlocks } from "../src/features/valuations/calculation/capture-display";
import {
  arrangeBoxes,
  boxRowReferenceId,
  boxUnits,
  isBoxedTable,
  printedBoxLines,
  withBoxHidden,
  withBoxMoved,
  withBoxRemoved,
  withBoxRowHidden,
  withBoxRowMoved,
  withBoxRowPlaced,
  withBoxRowRemoved,
  withBoxRowStyle,
  withBoxTitle,
  withOwnBox,
  withOwnBoxRow,
  withOwnBoxRowChange,
  withOwnTableBoxes,
  withoutOwnBoxRow,
  type ArrangedBoxes,
} from "../src/features/valuations/calculation/conclusion-boxes";
import { costDocumentBlocks } from "../src/features/valuations/calculation/cost-document";
import { DEFAULT_LAND, emptyConstructionCost, emptyInstallation, toCostEngineInput, type CostCalculationDto } from "../src/features/valuations/calculation/cost-types";
import { generatedBlock, generatedApartado, generatedTable, moneyColumn, textColumn } from "../src/features/valuations/calculation/generated-content";
import { applyTableLayout, editGeneratedTable, layoutOf, sourceOf, withTableLayouts } from "../src/features/valuations/calculation/generated-table-layout";
import { INCOME_CAPTURE, incomeDocumentBlocks } from "../src/features/valuations/calculation/income-document";
import { DEFAULT_INCOME, toIncomeEngineInput, type IncomeCalculationDto } from "../src/features/valuations/calculation/income-types";
import { printsAdditionalAmount, writesAdditionalAmount, marketStatisticRowKey, printedStatisticsOf, type PrintedStatistics } from "../src/features/valuations/calculation/market-types";
import { statisticBoxRows } from "../src/features/valuations/components/calculation/statistic-box-rows";
import { DocumentTable } from "../src/features/valuations/components/document-table";
import { GeneratedTableEditor } from "../src/features/valuations/components/editor/generated-table-editor";
import { PrintVersionProvider } from "../src/features/valuations/components/print-version-context";
import { createConclusionBoxes } from "../src/features/valuations/components/workspace/model/content-factories";
import { DEFAULT_ENGINE_CONFIG } from "../src/features/valuations/engine/config";
import { computeCostApproach } from "../src/features/valuations/engine/costs";
import { computeIncomeApproach } from "../src/features/valuations/engine/income";
import { Trace } from "../src/features/valuations/engine/trace";
import type { AppSection, Block, TableContent } from "../src/features/valuations/model";
import { buildFormulaIndex, compileFormula } from "../src/features/valuations/services/formula-references";
import { tablePrints } from "../src/features/valuations/services/hidden-content";
import { copyBlock } from "../src/features/valuations/services/structure-transfer";
import { ensureTableV2, type GeneratedTableLayout, type TableSummaryBox, type TableV2 } from "../src/features/valuations/services/table";
import { serializeTableForSave } from "../src/features/valuations/services/table-persistence";
import { applyValuationFormulas } from "../src/features/valuations/services/valuation-formulas";

const box = (id: string, align: TableSummaryBox["align"], rows: TableSummaryBox["rows"], position: TableSummaryBox["position"] = "bottom"): TableSummaryBox => ({ id, align, position, rows });
const amount = (label: string, value = "$ 1,000.00", extra: object = {}) => ({ label, value, ...extra });

/** The boxes of B) Construcciones as the calculation writes them: three lines of two, misaligned (video 9.2, 24:50). */
const CONSTRUCTIONS = [
  box("subtotal", "end", [amount("Subtotal:")]),
  box("superficie", "start", [amount("Superficie valuada:", "236.00 m²")]),
  box("medio", "center", [amount("Valor Unitario Medio ($/m²):", "$ 1.00")]),
  box("valor", "end", [amount("B) Valor de las Construcciones:", "$ 4,290,000.00", { emphasis: "strong" })]),
];
const tableWith = (summaryBoxes: TableSummaryBox[], id = "motor-x-tabla") =>
  generatedTable(id, "Tabla", [textColumn("Concepto"), moneyColumn("Valor")], [["a", "$ 10.00"], ["b", "$ 32.00"]], { summaryBoxes });
const v2 = (table: TableContent) => ensureTableV2(table);
const shape = (arranged: ArrangedBoxes) => arranged.lines.map((line) => `${line.position}:${line.boxes.map((item) => item.id).join("+")}`);
const rowsOf = (arranged: ArrangedBoxes, id: string) => arranged.lines.flatMap((line) => line.boxes).find((item) => item.id === id)!.rows;
const keysOf = (arranged: ArrangedBoxes, id: string) => rowsOf(arranged, id).map((row) => row.key);
const laid = (table: TableContent, layout: GeneratedTableLayout) => v2(applyTableLayout(table, layout));
const print = (table: TableContent | TableV2, version = 3) =>
  renderToStaticMarkup(createElement(PrintVersionProvider, { version }, createElement(DocumentTable, { variant: "report", table: table as TableContent })));

/* ── The arrangement nobody made ───────────────────────────────────── */

test("without an arrangement the boxes fill lines of up to three in their places, with no double levels", () => {
  assert.deepEqual(shape(arrangeBoxes(v2(tableWith(CONSTRUCTIONS)))), ["bottom:superficie+medio+subtotal", "bottom:valor"]);
  // Two boxes to the left share a line; the value that concludes closes it on its own.
  const market = [
    box("sujeto", "start", [amount("Superficie del sujeto (m²):", "200.00 m²")]),
    box("dispersion", "start", [amount("Dispersión final:", "1.39")]),
    box("valores", "end", [amount("Renta Prom. Homologada ($/m²/mes):", "$ 130.22")]),
    box("valor", "end", [amount("RENTA MENSUAL ESTIMADA:", "$ 31,000.00", { emphasis: "total" })]),
  ];
  // Print rules 7: «Renta Prom. Homologada» reads on one line, so it does not fit in a third beside two others.
  assert.deepEqual(shape(arrangeBoxes(v2(tableWith(market)))), ["bottom:sujeto+dispersion", "bottom:valores", "bottom:valor"]);
  assert.deepEqual(shape(arrangeBoxes(v2(tableWith(market)), undefined, undefined, { oneLineLabels: false })), ["bottom:sujeto+dispersion+valores", "bottom:valor"]);
  const top = [box("lote", "start", [amount("Lote:")], "top"), box("mercado", "end", [amount("Valor:")], "top")];
  assert.deepEqual(shape(arrangeBoxes(v2(tableWith(top)))), ["top:lote+mercado"]);
});

test("a wide box takes half of the line or all of it: nothing is cut", () => {
  const view = (label: string, value = "$ 1.00") => ({ title: "", rows: [{ label, value, hidden: false }] }) as never;
  assert.equal(boxUnits(view("Subtotal:")), 2);
  assert.equal(boxUnits(view("VALOR COMPARATIVO DE MERCADO (TERRENOS EN VENTA):", "$ 3,780,000.00")), 6, "print rules 7: its label on one line, as it prints");
  assert.equal(boxUnits(view("Renta homologada a utilizar ($/m²/mes):", "$ 150.00")), 3);
  // Before print rules 7 a label counted in two lines (a dictamen concluded with them keeps its lines).
  assert.equal(boxUnits(view("VALOR COMPARATIVO DE MERCADO (TERRENOS EN VENTA):", "$ 3,780,000.00"), false), 3);
  assert.equal(boxUnits(view("Renta homologada a utilizar ($/m²/mes):", "$ 150.00"), false), 2);
  assert.equal(boxUnits(view("x".repeat(120), "$ 3,780,000.00")), 6);
  const wide = [box("a", "start", [amount("Uno:")]), box("b", "center", [amount("Dos:")]), box("c", "end", [amount(`${"palabra ".repeat(14)}:`)])];
  assert.deepEqual(shape(arrangeBoxes(v2(tableWith(wide)))), ["bottom:a+b", "bottom:c"]);
});

/* ── What was saved before ─────────────────────────────────────────── */

test("a valuation saved before keeps names, order, own rows and hidden ones, with nothing to migrate", () => {
  const sums = [box("vrn", "center", [amount("V.R.N.:", "$ 34,000.00", { id: "total" })]), box("sumas", "end", ["Suma Privativa (P):", "Suma Común (C):", "V.N.R.:"].map((label, id) => amount(label, "$ 1.00", { id: String(id) })))];
  const saved: GeneratedTableLayout = {
    boxLabels: { "sumas.0": "Suma de privativas:", "vrn.caption": "Nuevo" },
    boxRows: { sumas: { order: ["sumas.2", "sumas.propio-1", "sumas.0"], hidden: ["sumas.1"], extra: [{ id: "propio-1", label: "Dato mío:", value: "$ 5.00" }] } },
  };
  // As the database returns it.
  const stored = JSON.parse(JSON.stringify(serializeTableForSave(laid(tableWith(sums), saved) as unknown as TableContent))) as TableContent;
  const arranged = arrangeBoxes(v2(stored));
  assert.deepEqual(rowsOf(arranged, "sumas").map((row) => [row.label, row.value, row.hidden, row.own]), [
    ["V.N.R.:", "$ 1.00", false, false], ["Dato mío:", "$ 5.00", false, true], ["Suma de privativas:", "$ 1.00", false, false], ["Suma Común (C):", "$ 1.00", true, false],
  ]);
  assert.equal(arranged.lines[0].boxes.find((item) => item.id === "vrn")?.title, "Nuevo");
  const printed = printedBoxLines(arranged, "bottom").flatMap((line) => line.boxes.flatMap((item) => item.rows.map((row) => row.label)));
  assert.deepEqual(printed, ["V.R.N.:", "V.N.R.:", "Dato mío:", "Suma de privativas:"]);
  // What else reads the table's boxes reads them as before: the same summary boxes.
  assert.deepEqual(v2(stored).schema?.summaryBoxes?.find((item) => item.id === "sumas")?.rows.map((row) => row.label), ["V.N.R.:", "Dato mío:", "Suma de privativas:"]);
});

const income: IncomeCalculationDto = {
  ...DEFAULT_INCOME, method: "tabla", rentableUnits: [{ description: "Casa", area: 100, unitRent: 150 }],
  deductions: [{ concept: "Vacíos", rate: 0.12 }], ratingColumns: [0, 1, 1, 2, 2, 1, 1], appliedRate: null, rateFromMarket: null, weightedRate: null, rounding: null,
  rentMarket: { adoptedUnitRent: 150, subjectArea: 100, comparables: [], homologation: null, concludedMonthlyRent: null }, configured: true, locked: false,
} as IncomeCalculationDto;
const incomeBlocks = () => {
  const input = toIncomeEngineInput(income);
  assert.ok(input.ok);
  return incomeDocumentBlocks(income, computeIncomeApproach(input.input, DEFAULT_ENGINE_CONFIG));
};
const tableIn = (blocks: Block[], id: string) => blocks.flatMap((block) => block.apartados.flatMap((apartado) => apartado.tables)).find((table) => table.id === id)!;

test("the closing tables of the income approach read as one box, their rows and the value that closes them", () => {
  const result = tableIn(incomeBlocks(), INCOME_CAPTURE.result.table);
  assert.ok(isBoxedTable(v2(result)));
  const arranged = arrangeBoxes(v2(result));
  assert.deepEqual(shape(arranged), ["bottom:filas"]);
  const rows = rowsOf(arranged, "filas");
  assert.equal(rows[0].label, "Ingreso bruto mensual ($):");
  assert.equal(rows.at(-1)?.label, "VALOR DE CAPITALIZACIÓN:");
  assert.equal(rows.at(-1)?.style.shade, "solid");
  assert.deepEqual(shape(arrangeBoxes(v2(tableIn(incomeBlocks(), INCOME_CAPTURE.rateToUse.table)))), ["bottom:filas"]);
  // Bravo Armejo and what it gives stay tables.
  for (const id of [INCOME_CAPTURE.rating.table, INCOME_CAPTURE.rateResult.table, INCOME_CAPTURE.units.table]) assert.equal(isBoxedTable(v2(tableIn(incomeBlocks(), id))), false, id);
});

test("what the appraiser had set on those tables stays on the rows of the box: names, hidden, own rows, marks and order", () => {
  const result = tableIn(incomeBlocks(), INCOME_CAPTURE.result.table);
  const [label, value] = v2(result).columns.map((column) => column.id);
  const first = v2(result).rows[0].id;
  const second = v2(result).rows[1].id;
  const edited = editGeneratedTable(result, (current) => {
    const table = v2(current);
    return {
      ...table,
      rows: [
        ...table.rows.map((row) => (row.id === first ? { ...row, cells: { ...row.cells, [label]: { kind: "value" as const, value: "Renta bruta del mes:" } } } : row)),
        { id: "fila-mia", cells: { [label]: { kind: "value" as const, value: "Mi nota" }, [value]: { kind: "value" as const, value: "Dato" } } },
      ],
      schema: { ...table.schema!, hiddenRows: [second], cellStyles: { ...table.schema!.cellStyles, [`${first}:${label}`]: { bold: true, italic: true } } },
    } as unknown as TableContent;
  });
  const withValueRows = applyTableLayout(sourceOf(edited), { ...layoutOf(edited), boxLabels: { "valor.valor": "VALOR POR INGRESOS:" }, boxRows: { valor: { extra: [{ id: "propio-1", label: "Nota del recuadro:", value: "X" }] } } });
  const rows = rowsOf(arrangeBoxes(v2(withValueRows)), "filas");
  assert.deepEqual([rows[0].label, rows[0].style.bold, rows[0].style.italic], ["Renta bruta del mes:", true, true]);
  assert.equal(rows.find((row) => row.key === `filas.${second}`)?.hidden, true);
  assert.deepEqual(rows.find((row) => row.key === "filas.fila-mia") && [rows.find((row) => row.key === "filas.fila-mia")!.label, rows.find((row) => row.key === "filas.fila-mia")!.own], ["Mi nota", true]);
  assert.ok(rows.some((row) => row.label === "VALOR POR INGRESOS:") && rows.some((row) => row.label === "Nota del recuadro:"));
  const html = print(withValueRows);
  assert.match(html, /data-boxes-only=""/);
  assert.doesNotMatch(html, /Total de deducciones/, "the hidden row does not print");
  assert.match(html, /Renta bruta del mes:[\s\S]*Mi nota[\s\S]*VALOR POR INGRESOS:/);
  // The same table, concluded before: the grid and its box, as it printed.
  assert.match(print(withValueRows, 2), /data-split-table=""[\s\S]*<th[^>]*>VALOR POR INGRESOS:/);
});

test("a closing table given more columns or a hidden one stays the table the appraiser made of it", () => {
  const result = v2(tableIn(incomeBlocks(), INCOME_CAPTURE.result.table));
  assert.equal(isBoxedTable({ ...result, columns: [...result.columns, { id: "extra", name: "Nota" }] }), false);
  assert.equal(isBoxedTable({ ...result, schema: { ...result.schema!, hiddenColumns: [result.columns[1].id] } }), false);
});

/* ── What the appraiser does ───────────────────────────────────────── */

test("a box goes to another line, beside another, over the table or to a side of its own line, and it prints there", () => {
  const table = tableWith(CONSTRUCTIONS);
  let layout: GeneratedTableLayout = {};
  // Printed with rules 3 (`print`), a label measured in two lines, as they were.
  const old = { oneLineLabels: false };
  const now = () => arrangeBoxes(laid(table, layout), undefined, undefined, old);
  const move = (id: string, target: Parameters<typeof withBoxMoved>[3]) => { layout = withBoxMoved(layout, now(), id, target); };
  move("superficie", { kind: "new", position: "top", before: null, align: "center" });
  assert.deepEqual(shape(now()), ["top:superficie", "bottom:medio+subtotal", "bottom:valor"]);
  assert.equal(now().lines[0].align, "center");
  move("valor", { kind: "line", line: now().lines[1].id, index: 0 });
  assert.deepEqual(shape(now()), ["top:superficie", "bottom:valor+medio+subtotal"]);
  // Three are a full line: a fourth stays where it was.
  move("superficie", { kind: "line", line: now().lines[1].id, index: 0 });
  assert.deepEqual(shape(now())[0], "top:superficie");
  move("medio", { kind: "line", line: now().lines[1].id, index: 3 });
  assert.deepEqual(shape(now())[1], "bottom:valor+subtotal+medio");
  move("superficie", { kind: "new", position: "top", before: now().lines[0].id, align: "end" });
  assert.equal(now().lines[0].align, "end", "only its side of its line changes");
  const html = print(laid(table, layout));
  const [top, bottom] = html.split("<thead");
  assert.match(top, /data-conclusion-box="superficie"/);
  assert.match(bottom, /data-box-line="3"[\s\S]*data-conclusion-box="valor"[\s\S]*data-conclusion-box="subtotal"[\s\S]*data-conclusion-box="medio"/);
  assert.match(bottom, /repeat\(3, minmax\(0, 1fr\)\)/, "as wide as each other");
});

test("the calculation writes again and keeps the arrangement; a box it writes for the first time takes its place", () => {
  const table = tableWith(CONSTRUCTIONS);
  let layout = withBoxMoved<GeneratedTableLayout>({}, arrangeBoxes(v2(table)), "subtotal", { kind: "new", position: "top", before: null, align: "start" });
  layout = withBoxTitle(withBoxRowStyle(layout, "valor.0", { shade: "solid" }), { id: "medio", writtenTitle: "" }, "Medio");
  const before = [generatedBlock("motor-x", "X", { apartados: [generatedApartado("motor-x-a", "A", { tables: [applyTableLayout(table, layout)] })] })];
  const fresh = tableWith([...CONSTRUCTIONS.slice(0, 3), box("nuevo", "start", [amount("Nuevo:")]), CONSTRUCTIONS[3]]);
  const after = withTableLayouts([generatedBlock("motor-x", "X", { apartados: [generatedApartado("motor-x-a", "A", { tables: [fresh] })] })], before);
  const arranged = arrangeBoxes(v2(after[0].apartados[0].tables[0]));
  assert.deepEqual(shape(arranged), ["top:subtotal", "bottom:superficie+medio", "bottom:nuevo", "bottom:valor"]);
  assert.equal(rowsOf(arranged, "valor")[0].style.shade, "solid");
  // Any other edit of the table keeps it too.
  const renamed = editGeneratedTable(after[0].apartados[0].tables[0], (current) => ({ ...v2(current), title: "Otra" }) as unknown as TableContent);
  assert.deepEqual(shape(arrangeBoxes(v2(renamed))), shape(arranged));
});

test("rows go to another box and come back; hidden or taken out and put back; nothing of it touches the figures", () => {
  const table = tableWith(CONSTRUCTIONS);
  let layout: GeneratedTableLayout = {};
  const now = () => arrangeBoxes(laid(table, layout));
  layout = withBoxRowMoved(layout, now(), "subtotal.0", "valor", 0);
  assert.deepEqual(keysOf(now(), "valor"), ["subtotal.0", "valor.0"]);
  assert.ok(!shape(now()).join().includes("subtotal"), "a box left without rows is gone");
  layout = withBoxRowHidden(layout, "subtotal.0", true);
  assert.doesNotMatch(print(laid(table, layout)), /Subtotal:/);
  layout = withBoxRowHidden(layout, "subtotal.0", false);
  layout = withBoxRowRemoved(layout, "medio.0", true);
  assert.deepEqual(now().removedRows, [{ key: "medio.0", label: "Valor Unitario Medio ($/m²):" }]);
  layout = withBoxRowRemoved(layout, "medio.0", false);
  assert.deepEqual(keysOf(now(), "medio"), ["medio.0"]);
  layout = withBoxRemoved(layout, "superficie", true);
  assert.deepEqual(now().removedBoxes, [{ id: "superficie", label: "Superficie valuada:" }]);
  layout = withBoxRemoved(layout, "superficie", false);
  layout = withBoxHidden(layout, "superficie", true);
  assert.doesNotMatch(print(laid(table, layout)), /Superficie valuada/);
  assert.deepEqual(sourceOf(laid(table, layout)).schema?.summaryBoxes, v2(table).schema?.summaryBoxes, "the calculation's boxes stay as written");
});

test("own boxes and rows: a datum, a formula over the table or a link, with its format, and its title", () => {
  const table = tableWith(CONSTRUCTIONS, "motor-costos-x-tabla");
  const added = withOwnBox<GeneratedTableLayout>({});
  assert.equal(added.id, "recuadro-1");
  let layout = withOwnBoxRowChange(added.layout, "recuadro-1.propio-1", { label: "Suma:" });
  const section = (content: TableContent): AppSection[] => [{ id: "costos", label: "", title: "Costos", sourceFile: "", enabled: true, required: false, blocks: [generatedBlock("motor-costos-x", "X", { tables: [content] })] }];
  const first = laid(table, layout) as unknown as TableContent;
  const formula = (text: string, sections = section(first)) => {
    const compiled = compileFormula(text, { index: buildFormulaIndex(sections), table: v2(first) });
    assert.ok(compiled.ok, compiled.ok ? "" : compiled.message);
    return { kind: "formula" as const, formula: compiled.formula };
  };
  layout = withOwnBoxRowChange(layout, "recuadro-1.propio-1", { value: "", cell: formula("=SUMA(B1:B2)") });
  const second = withOwnBoxRow(layout, "recuadro-1", { label: "Doble de B:", cell: formula("=2*[B) Valor de las Construcciones]") });
  layout = withBoxTitle(second.layout, { id: "recuadro-1", writtenTitle: "" }, "Resumen");
  const [computed] = applyValuationFormulas(section(laid(table, layout) as unknown as TableContent));
  const shown = computed.blocks[0].tables[0];
  assert.deepEqual(Object.values(v2(shown).boxResults ?? {}).map((result) => result.ok && result.value), [42, 8580000]);
  const html = print(shown);
  assert.match(html, /data-conclusion-box-title="">Resumen<[\s\S]*Suma:[\s\S]*\$42\.00[\s\S]*\$8,580,000\.00/);
  assert.ok(!("boxResults" in serializeTableForSave(shown)), "results are never saved");
  // The same result twice changes nothing, and the rows are named for other formulas.
  assert.equal(applyValuationFormulas([computed])[0], computed);
  assert.equal(buildFormulaIndex([computed]).conceptById.has(boxRowReferenceId("motor-costos-x-tabla", "recuadro-1.propio-1").replace(/[^a-z0-9_-]+/g, "_")), true);
  // Its capture shows the results of the document.
  const [capture] = captureDisplayBlocks(computed.blocks, { blocks: [generatedBlock("motor-costos-x", "X", { tables: [table] })], placeholderIds: [] });
  assert.deepEqual(v2(capture.block.tables[0]).boxResults, v2(shown).boxResults);
  // A formula without a number prints «—».
  assert.match(print({ ...v2(shown), boxResults: {} }), /Suma:<\/th><td[^>]*>—</);
  layout = withoutOwnBoxRow(layout, second.key!);
  assert.deepEqual(keysOf(arrangeBoxes(laid(table, layout)), "recuadro-1"), ["recuadro-1.propio-1"]);
});

test("a row added to a box goes before the value that closes it («+ Valor» went under the total, video 9.2, 14:38)", () => {
  const table = tableWith([box("fisico", "end", [amount("A)"), amount("TOTAL:", "$ 1.00", { id: "total", emphasis: "total" })])]);
  const own = withOwnBoxRow<GeneratedTableLayout>({}, "fisico", { label: "Otro:" });
  const layout = withBoxRowPlaced(own.layout, arrangeBoxes(v2(table)), "fisico", own.key!);
  assert.deepEqual(keysOf(arrangeBoxes(laid(table, layout)), "fisico"), ["fisico.0", "fisico.propio-1", "fisico.total"]);
  // Before it is written, too (a statistic being added), and in another box than its own.
  const placed = withBoxRowPlaced<GeneratedTableLayout>({}, arrangeBoxes(v2(table)), "fisico", "dispersion.custom:a1");
  const written = tableWith([...(v2(table).schema!.summaryBoxes!), box("dispersion", "start", [amount("Moda:", "$ 9.00", { id: "custom:a1" })])]);
  assert.deepEqual(keysOf(arrangeBoxes(laid(written, placed)), "fisico"), ["fisico.0", "dispersion.custom:a1", "fisico.total"]);
});

test("the statistics and the additional amount are rows of the boxes", () => {
  let choice: PrintedStatistics = { order: [...printedStatisticsOf({ printedStatistics: undefined }).order], hidden: ["median"] };
  const rows = () => statisticBoxRows({ choice, rowKey: marketStatisticRowKey, onChange: (next) => { choice = next; }, current: () => choice });
  const median = rows().boxRowOptions().find((option) => option.key === "median")!;
  assert.equal(median.run(), "valores.median");
  assert.deepEqual(choice.hidden, []);
  const key = rows().boxRowOptions().find((option) => option.key === "nuevo:mode")!.run()!;
  assert.match(key, /^dispersion\.custom:/);
  assert.equal(choice.extra?.[0].kind, "mode");
  const removal = rows().boxRowRemove(key)!;
  assert.equal(choice.extra?.length, 0);
  removal.undo();
  assert.equal(choice.extra?.length, 1);
  assert.equal(rows().boxRowRemove("dispersion.min"), null, "the homologation's only leave the box");
  // Its line is in the box while it counts, printed or not.
  const amountOf = (settings: object) => ({ additionalAmount: 100, ...settings }) as never;
  assert.equal(writesAdditionalAmount(amountOf({ showAdditionalAmount: false })), true);
  assert.equal(printsAdditionalAmount(amountOf({ showAdditionalAmount: false })), false);
  assert.equal(writesAdditionalAmount(amountOf({ additionalAmountInCalculation: false })), false);
});

/* ── The values ────────────────────────────────────────────────────── */

const cost = (extra: Partial<CostCalculationDto["columns"]> = {}): CostCalculationDto => ({
  land: { ...DEFAULT_LAND, subjectArea: 200, unitValue: 9000 },
  constructions: [{ ...emptyConstructionCost("T-1"), description: "Casa", area: 150, age: 6, usefulLife: 80, conservation: 0.95, unitReplacementCost: 12000 }],
  installations: [{ ...emptyInstallation(0), description: "Cisterna", unit: "Pieza", quantity: 1, age: 6, usefulLife: 40, conservation: 0.95, unitReplacementCost: 25000 }],
  indirects: [], types: [], market: { subjectArea: null, adoptedUnitValue: null, baseArea: null }, typesCaptured: true,
  columns: { constructions: { other: "Otro", extra: [] }, installations: { other: "Otro", extra: [] }, showMaintenance: null, ...extra },
  rounding: { land: null, constructions: null, installations: null, physicalValue: null }, configured: true, locked: false,
}) as unknown as CostCalculationDto;
const costBlocks = (calculation: CostCalculationDto, capture = false) => {
  const input = toCostEngineInput(calculation);
  assert.ok(input.ok);
  const trace = new Trace();
  const computed = computeCostApproach(input.input, DEFAULT_ENGINE_CONFIG, trace);
  return { result: computed, blocks: costDocumentBlocks(calculation, computed, trace, { capture }) };
};

test("a value just added is a row of the box while it is captured, at zero, and prints once it has its amount", () => {
  const calculation = cost({ extraValues: [{ id: "v1", label: "Mejoras", amount: null }] });
  const closing = (blocks: Block[]) => {
    const table = blocks[0].apartados.at(-1)!.tables.at(-1)!;
    return rowsOf(arrangeBoxes(v2(table)), "valor-fisico").map((row) => `${row.label} ${row.value}`);
  };
  assert.ok(closing(costBlocks(calculation, true).blocks).includes("E) Mejoras: $ 0.00"));
  assert.ok(!closing(costBlocks(calculation).blocks).join().includes("Mejoras"));
  const counted = costBlocks(cost({ extraValues: [{ id: "v1", label: "Mejoras", amount: 5255 }] }));
  assert.ok(closing(counted.blocks).includes("E) Mejoras: $ 5,255.00"));
  // The books' rounding to tens of thousands: 1,800,000 + 1,660,000 + 20,000 + 5,255.
  assert.equal(costBlocks(cost()).result.physicalValue, 3480000);
  assert.equal(counted.result.physicalValue, 3490000);
});

test("the physical value's box keeps its arrangement when it closes another table (the indirects)", () => {
  const without = costBlocks(cost());
  const table = without.blocks[0].apartados.at(-1)!.tables.at(-1)!;
  const layout = withBoxRowStyle(withOwnBoxRow<GeneratedTableLayout>({ boxLabels: { "valor-fisico.A": "Terreno:" } }, "valor-fisico", { label: "Nota:", value: "X" }).layout, "valor-fisico.A", { italic: true });
  const previous = without.blocks.map((block) => ({ ...block, apartados: block.apartados.map((apartado) => ({ ...apartado, tables: apartado.tables.map((item) => (item === table ? applyTableLayout(item, layout) : item)) })) }));
  const next = withTableLayouts(costBlocks({ ...cost(), indirects: [{ concept: "Proyecto", percentage: 0.05, base: 0 }] } as CostCalculationDto).blocks, previous);
  const closing = next[0].apartados.at(-1)!.tables.at(-1)!;
  assert.match(closing.id, /indirectos/);
  // A formula that read one of its rows still reads it.
  assert.equal(boxRowReferenceId(table.id, "valor-fisico.B"), boxRowReferenceId(closing.id, "valor-fisico.B"));
  assert.notEqual(boxRowReferenceId(table.id, "valor.0"), boxRowReferenceId(closing.id, "valor.0"));
  const rows = rowsOf(arrangeBoxes(v2(closing)), "valor-fisico");
  assert.deepEqual([rows[0].label, rows[0].style.italic], ["Terreno:", true]);
  assert.ok(rows.some((row) => row.label === "Nota:" && row.own) && rows.some((row) => row.label === "D) Costos Indirectos:"));
  // And back, when the indirects (and their table) are taken out.
  const back = withTableLayouts(costBlocks(cost()).blocks, next);
  const again = rowsOf(arrangeBoxes(v2(back[0].apartados.at(-1)!.tables.at(-1)!)), "valor-fisico");
  assert.deepEqual([again[0].label, again[0].style.italic], ["Terreno:", true]);
});

/* ── Printed and edited ────────────────────────────────────────────── */

test("rule 3 frames every table and its boxes thicker; a dictamen concluded with rule 2 prints as it did", () => {
  const table = tableWith(CONSTRUCTIONS);
  const now = print(table);
  assert.match(now, /data-table-frame=""/);
  assert.match(now, /border-\[1\.5px\][^"]*"[^>]*data-conclusion-box="valor"/);
  for (const version of [0, 1, 2]) {
    const before = print(table, version);
    assert.doesNotMatch(before, /data-table-frame|data-conclusion-box|border-\[1\.5px\]/);
    assert.match(before, /data-table-summary-line/);
  }
});

test("each row with its format: bold, italic, underline and shade of the palette, with the letter that reads over it", () => {
  const layout = withBoxRowStyle(withBoxRowStyle<GeneratedTableLayout>({}, "subtotal.0", { shade: "solid", italic: true, underline: true }), "valor.0", { shade: "none", bold: false });
  const html = print(laid(tableWith(CONSTRUCTIONS), layout));
  assert.match(html, /<tr class="[^"]*bg-\[var\(--caratula-dark-blue\)\] text-\[color:var\(--doc-on-strong,#fff\)\] italic underline[^"]*" data-box-shade="solid"><th[^>]*>Subtotal:/);
  assert.match(html, /<tr class="[^"]*"><th class="[^"]*font-normal[^"]*"[^>]*>B\) Valor de las Construcciones:/);
  const editor = renderToStaticMarkup(createElement(GeneratedTableEditor, { table: laid(tableWith(CONSTRUCTIONS), layout) as unknown as TableContent, readOnly: false, onUpdate: () => undefined }));
  assert.match(editor, /Recuadros de valores/);
  assert.match(editor, /data-box-row="subtotal\.0" data-box-shade="solid"/, "painted in the editor too");
  // The editor shows the same lines, in the same order, as the dictamen prints.
  const lines = (markup: string, attribute: string) => [...markup.matchAll(new RegExp(`${attribute}="([^"]+)"`, "g"))].map((match) => match[1]);
  assert.deepEqual(lines(editor, "data-box-editor"), lines(html, "data-conclusion-box"));
  assert.deepEqual(lines(editor, "data-box-line"), lines(html, "data-box-line"));
});

test("«+ Agregar → Recuadro de valores»: boxes alone in any block, that print what is written in them", () => {
  const table = createConclusionBoxes();
  // Nothing written in it yet: no empty frame in the dictamen (QA of videos 9.2 and 9.3, A6).
  assert.equal(tablePrints(table), false);
  const written = withOwnTableBoxes(v2(table), (layout) => withOwnBoxRowChange(layout, "recuadro-1.propio-1", { label: "Valor de reposición:", value: "$ 9.00" }));
  assert.equal(tablePrints(written as unknown as TableContent), true);
  const html = print(written);
  assert.match(html, /data-boxes-only="">[\s\S]*Valor de reposición:[\s\S]*\$ 9\.00/);
  assert.doesNotMatch(html, /<thead|Observación/);
  const hidden = withOwnTableBoxes(written, (layout) => withBoxHidden(layout, "recuadro-1", true));
  assert.equal(tablePrints(hidden as unknown as TableContent), false, "with its box hidden it prints nothing");
  // A table of the appraiser's own takes boxes too, and its cells stay his.
  const own = withOwnTableBoxes(v2({ ...table, schema: { zones: [] } } as unknown as TableContent), (layout) => withOwnBox(layout).layout);
  assert.deepEqual(shape(arrangeBoxes(own)), ["bottom:recuadro-1"]);
});

test("a copied block keeps its boxes, and their formulas read the copy", () => {
  const concept = { id: "c-valor", label: "Importe", value: "$ 100.00", enabled: true };
  const boxes = v2(createConclusionBoxes());
  const block = { id: "b1", title: "B", sectionLabel: "", enabled: true, required: false, apartados: [], images: [], concepts: [concept], tables: [boxes as unknown as TableContent] } as unknown as Block;
  const index = buildFormulaIndex([{ id: "s", label: "", title: "S", sourceFile: "", enabled: true, required: false, blocks: [block] }]);
  const compiled = compileFormula("=[Importe]*2", { index });
  assert.ok(compiled.ok);
  const withFormula = withOwnTableBoxes(boxes, (layout) => withOwnBoxRowChange(layout, "recuadro-1.propio-1", { label: "Doble:", cell: { kind: "formula", formula: compiled.formula } }));
  const copy = copyBlock({ ...block, tables: [withFormula as unknown as TableContent] }, []);
  const [copied] = applyValuationFormulas([{ id: "s", label: "", title: "S", sourceFile: "", enabled: true, required: false, blocks: [{ ...copy, concepts: copy.concepts.map((item) => ({ ...item, value: "$ 7.00" })) }] }]);
  assert.deepEqual(Object.values(v2(copied.blocks[0].tables[0]).boxResults ?? {}).map((result) => result.ok && result.value), [14]);
});

test("a template keeps how the boxes are arranged, without the data written in them", () => {
  const table = tableWith(CONSTRUCTIONS);
  let layout = withBoxMoved<GeneratedTableLayout>({}, arrangeBoxes(v2(table)), "subtotal", { kind: "new", position: "top", before: null, align: "end" });
  layout = withOwnBoxRow(withBoxRowStyle(layout, "valor.0", { shade: "solid" }), "valor", { label: "Nota:", value: "DATO PRIVADO" }).layout;
  const block = generatedBlock("motor-x", "X", { tables: [applyTableLayout(table, layout)] });
  const copy = copyBlock(block, [], { includeData: false });
  assert.doesNotMatch(JSON.stringify(copy), /DATO PRIVADO|4,290,000/);
  // The calculation of the new valuation writes the table again with it.
  const [written] = withTableLayouts([generatedBlock("motor-x", "X", { tables: [{ ...table, id: copy.tables[0].id }] })], [copy]);
  const arranged = arrangeBoxes(v2(written.tables[0]));
  assert.equal(shape(arranged)[0], "top:subtotal");
  assert.deepEqual(rowsOf(arranged, "valor").map((row) => [row.label, row.value, row.style.shade]), [["B) Valor de las Construcciones:", "$ 4,290,000.00", "solid"], ["Nota:", "", "none"]]);
});
