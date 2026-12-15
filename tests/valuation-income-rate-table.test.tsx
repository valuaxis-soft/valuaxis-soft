/**
 * The income approach as the firm's books (Álvaro, observations 8.3 and 8.4,
 * 24 nov 2026, and the Grok audit FAL-13 / FAL-45): Bravo Armejo's rate table
 * «XII.3 CALCULO DE TASA» and «XII.4 TASA A UTILIZAR» with the figures of the
 * TCH book (docs/fase0/dump/TCH/09_IX_ENF_INGRESOS.txt, the same in Arandas)
 * and of his «Avalúo casa Bugambilias», the rent inherited from the rent
 * market, the rate with every decimal, the rounding with «M.N.», and the
 * tables of a generated block laid out like any block's.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { tableRowsOf, withAppraiserLayout, withTableRows } from "../src/features/valuations/calculation/generated-block-layout";
import {
  BRAVO_ARMEJO_SOURCE,
  INCOME_CAPTURE,
  INCOME_TEMPLATE_BLOCK_IDS,
  incomeCaptureBlocks,
  incomeDocumentBlocks,
  incomeFirstWriting,
  incomeSectionInReport,
  incomeTemplateUntouched,
} from "../src/features/valuations/calculation/income-document";
import { DEFAULT_ANNUITY, DEFAULT_DEDUCTIONS, DEFAULT_MARKET_RATE, toIncomeEngineInput, type IncomeCalculationDto } from "../src/features/valuations/calculation/income-types";
import { replaceGeneratedBlocks } from "../src/features/valuations/calculation/market-document";
import { DocumentTable } from "../src/features/valuations/components/document-table";
import { DEFAULT_ENGINE_CONFIG } from "../src/features/valuations/engine/config";
import { computeIncomeApproach, rateTableBreakdown } from "../src/features/valuations/engine/income";
import type { AppSection, Block, ContentLayout, TableContent } from "../src/features/valuations/model";
import { resolveContentLayout } from "../src/features/valuations/services/content-layout";
import { ensureTableV2, type TableV2 } from "../src/features/valuations/services/table";
import { splitTableRows } from "../src/features/valuations/services/table-pagination";

/** TCH: 250 m² at $30, the book's deductions (31 %) and its ratings (K31, O33, K35, M37, M40, H43, R45). */
const tch: IncomeCalculationDto = {
  method: "tabla",
  annuity: DEFAULT_ANNUITY,
  marketRate: DEFAULT_MARKET_RATE,
  rentableUnits: [{ description: "Casa habitación de 2 niveles", area: 250, unitRent: null }],
  deductions: DEFAULT_DEDUCTIONS,
  ratingColumns: [1, 3, 1, 2, 2, 0, 4],
  appliedRate: null,
  rateFromMarket: null,
  weightedRate: null,
  rounding: null,
  rentMarket: { adoptedUnitRent: 30, subjectArea: 250, comparables: [], homologation: null },
  configured: true,
  locked: false,
};

const close = (actual: number, expected: number, message?: string) =>
  assert.ok(Math.abs(actual - expected) <= 1e-12 * Math.max(1, Math.abs(expected)), `${message ?? ""} ${actual} ≠ ${expected}`);
const resultOf = (calculation: IncomeCalculationDto) => {
  const input = toIncomeEngineInput(calculation);
  assert.ok(input.ok, input.ok ? "" : input.reason);
  return computeIncomeApproach(input.input, DEFAULT_ENGINE_CONFIG);
};
const tablesOf = (blocks: Block[]) => blocks.flatMap((block) => [...block.tables, ...block.apartados.flatMap((apartado) => apartado.tables)]);
const tableIn = (blocks: Block[], id: string) => ensureTableV2(tablesOf(blocks).find((table) => table.id === id)!);
const apartadoOf = (blocks: Block[], key: string) => blocks[0].apartados.find((apartado) => apartado.id === `motor-ingresos-enfoque-${key}`)!;
const valueOf = (blocks: Block[]) => ensureTableV2(apartadoOf(blocks, "resultado").tables[0]).schema!.summaryBoxes![0].rows[0].value;
const text = (table: TableV2, rowId: string) => table.columns.map((column) => {
  const cell = table.rows.find((row) => row.id === rowId)?.cells[column.id];
  return cell?.kind === "value" ? cell.value : "";
});
const rowsText = (table: TableV2) => table.rows.map((row) => text(table, row.id));

test("the rate table works out as the TCH book: sums, capitalization, partial rates and 8.857142 % (rows 47 to U50)", () => {
  const breakdown = rateTableBreakdown(tch.ratingColumns);
  assert.deepEqual(breakdown.sums, [1, 2, 2, 1, 1, 0]);
  [1, 1.1428571428571428, 1.2857142857142856, 1.4285714285714286, 1.5714285714285716, 1.7142857142857144]
    .forEach((expected, column) => close(breakdown.capitalization[column], expected, `H48…U48 ${column}`));
  [1, 2.2857142857142856, 2.571428571428571, 1.4285714285714286, 1.5714285714285716, 0]
    .forEach((expected, column) => close(breakdown.partials[column], expected, `H49…U49 ${column}`));
  close(breakdown.resultant!, 0.08857142857142858, "U50");
  // With a criterion not rated there is no resultant rate yet.
  assert.equal(rateTableBreakdown([1, 3, null, 2, 2, 0, 4]).resultant, null);
});

test("the rate table of Álvaro's «Bugambilias» book gives 8.00 %", () => {
  const breakdown = rateTableBreakdown([1, 0, 1, 0, 4, 0, 1]);
  assert.deepEqual(breakdown.sums, [3, 3, 0, 0, 1, 0]);
  close(breakdown.resultant!, 0.08);
});

test("«Cálculo de tasa» prints exactly as the book: TASAS over 7 %…12 %, each criterion with its «calificación» row shaded, totals and Bravo Armejo cited", () => {
  const blocks = incomeDocumentBlocks(tch, resultOf(tch));
  const table = tableIn(blocks, INCOME_CAPTURE.rating.table);
  assert.deepEqual(table.columns.map((column) => column.name), ["CONCEPTO", "7%", "8%", "9%", "10%", "11%", "12%"]);
  assert.deepEqual(table.schema?.headerGroups?.map((group) => group.title), ["TASAS"]);
  const rows = rowsText(table);
  assert.deepEqual(rows[0], ["EDAD (AÑOS)", "0 - 5", "5 - 20", "20 - 40", "40 - 50", "50 - 60", "MÁS DE 60"]);
  assert.deepEqual(rows[1], ["calificación", "", "1", "", "", "", ""], "K31");
  assert.deepEqual(rows[3], ["calificación", "", "", "", "1", "", ""], "O33");
  assert.deepEqual(rows[8], ["REL. SUP. (TERRENO/CONSTR.)", "CONST>TERR", "CONST>TERR", "CONST>TERR", "CONST=TERR", "TERR > CONST", "TERR > CONST"]);
  assert.deepEqual(rows[9], ["RELACIÓN", "MAYOR 3-1", "HASTA 3-1", "HASTA 2-1", "1 -1", "HASTA 3-1", "MAYOR 3-1"]);
  assert.deepEqual(rows[12], ["INMUEBLE", "UNIF.", "HAB-COM", "CONDOM.", "CONDOM.", "UNIF.", "INDUSTRIA"]);
  assert.deepEqual(rows[14], ["CLASIFICACIÓN DE ZONA", "LUJO", "1ER. ORDEN", "2DO. ORDEN", "3ER. ORDEN", "PROL. SERV. COM.", "PROL. SERV. INC."]);
  assert.equal(rows.at(-1)![0], "calificación", "the criteria end with the last «calificación»: the results go apart");
  // What the ratings give, as a table of its own under the criteria (video 8.10, 24:30), Bravo Armejo cited under it.
  const results = tableIn(blocks, INCOME_CAPTURE.rateResult.table);
  assert.deepEqual(rowsText(results), [
    ["SUMA CALIFICACIONES", "1", "2", "2", "1", "1", "0"],
    ["CAPITALIZACIÓN", "1.0000", "1.1429", "1.2857", "1.4286", "1.5714", "1.7143"],
    ["TASAS PARCIALES", "1.0000", "2.2857", "2.5714", "1.4286", "1.5714", "0.0000"],
    ["TASA RESULTANTE", "", "", "", "", "", "8.8571%"],
  ]);
  assert.deepEqual(results.schema?.notes, [{ position: "bottom", text: BRAVO_ARMEJO_SOURCE, small: true }]);
  assert.equal(results.schema?.keepTogether, true);
  // Only the seven «calificación» rows take the alternate color; the rest print white.
  const shaded = new Set(table.schema?.shadedRows);
  assert.deepEqual(table.rows.filter((row) => shaded.has(row.id)).map((row) => text(table, row.id)[0]), Array(7).fill("calificación"));
  const html = renderToStaticMarkup(createElement(DocumentTable, { variant: "report", table: table as unknown as TableContent }));
  assert.equal((html.match(/data-shaded-row=""/g) ?? []).length, 7);
  assert.equal((html.match(/var\(--doc-zebra,#F1F5F9\)/g) ?? []).length, 7, "the palette's alternate color, with the color of always as fallback");
  const resultsHtml = renderToStaticMarkup(createElement(DocumentTable, { variant: "report", table: results as unknown as TableContent }));
  assert.ok(resultsHtml.includes("Fuente: tabla de Bravo Armejo para la construcción de la tasa de capitalización."));
});

test("«Cálculo de tasa» reads as his Excel: every cell centered, criteria in bold, «RELACIÓN» and «INMUEBLE» in italics under theirs, «calificación» plain (video 8.10, 23:20)", () => {
  const blocks = incomeDocumentBlocks(tch, resultOf(tch));
  const table = tableIn(blocks, INCOME_CAPTURE.rating.table);
  const styles = table.schema?.cellStyles ?? {};
  const styleOf = (rowIndex: number, column = 0) => styles[`${table.rows[rowIndex].id}:${table.columns[column].id}`];
  for (const row of table.rows.keys()) for (const column of table.columns.keys()) assert.equal(styleOf(row, column)?.align, "center", `row ${row + 1}, column ${column + 1}`);
  assert.deepEqual(styleOf(0), { align: "center", bold: true }, "EDAD (AÑOS)");
  assert.deepEqual(styleOf(1), { align: "center" }, "calificación");
  assert.deepEqual(styleOf(9), { align: "center", italic: true }, "RELACIÓN");
  assert.deepEqual(styleOf(12), { align: "center", italic: true }, "INMUEBLE");
  // The results: bold and centered, the resultant rate beside its label.
  const results = tableIn(blocks, INCOME_CAPTURE.rateResult.table);
  const resultStyles = results.schema?.cellStyles ?? {};
  assert.deepEqual(resultStyles[`${results.rows[0].id}:${results.columns[0].id}`], { align: "center", bold: true });
  assert.deepEqual(resultStyles[`${results.rows[3].id}:${results.columns[6].id}`], { bold: true, align: "center" });
});

test("«Tasa a utilizar»: I) resultant, II) market and III) weighted when captured, IV) the rate applied", () => {
  const blocks = incomeDocumentBlocks({ ...tch, appliedRate: 0.0886, rateFromMarket: 0.09 }, resultOf({ ...tch, appliedRate: 0.0886 }));
  const table = tableIn(blocks, INCOME_CAPTURE.rateToUse.table);
  assert.deepEqual(rowsText(table), [
    ["I) Tasa resultante:", "8.8571%"],
    ["II) Tasa obtenida de mercado:", "9.0000%"],
    ["III) Tasa ponderada:", ""],
    ["IV) Tasa aplicada:", "8.8600%"],
  ]);
  // The TCH book's value with its applied rate (I65 = I63 / I64).
  assert.equal(valueOf(blocks), "$700,902.93 M.N.");
});

test("FAL-13: without a rate typed, the value divides by the table's rate with every decimal, not by the one printed", () => {
  // 8.428571 % (59 / 7): printed 8.4286 %, the audit saw a value divided by 8.43 %.
  const calculation = { ...tch, ratingColumns: [1, 1, 1, 1, 2, 2, 2] };
  const result = resultOf(calculation);
  close(result.appliedRate, 0.59 / 7);
  close(result.value, 62100 / (0.59 / 7));
  assert.notEqual(Math.round(result.value * 100), Math.round((62100 / 0.0843) * 100));
  assert.equal(Math.round(result.value * 100) / 100, 736779.66);
});

test("FAL-45: the value follows the rounding chosen and prints with «M.N.»; the unrounded one is printed beside it", () => {
  const calculation = { ...tch, appliedRate: 0.0886, rounding: -4 };
  const result = resultOf(calculation);
  assert.equal(result.value, 700000);
  close(result.unroundedValue, 700902.934537246);
  const blocks = incomeDocumentBlocks(calculation, result);
  const table = tableIn(blocks, "motor-ingresos-tabla-resultado");
  assert.deepEqual(rowsText(table).at(-1), ["Valor sin redondear:", "$700,902.93"]);
  // In the dark bar of the concluded value, as the other approaches (video 8.14, 26:25).
  assert.deepEqual(table.schema?.summaryBoxes?.[0].rows, [{ id: "valor", label: "VALOR DE CAPITALIZACIÓN:", value: "$700,000.00 M.N.", emphasis: "total" }]);
});

test("FAL-13: the rent adopted in the rent market and its subject's area flow into the rentable surface, with the rents worked out before the rate", () => {
  const calculation: IncomeCalculationDto = {
    ...tch,
    rentableUnits: [{ description: "", area: null, unitRent: null }],
    ratingColumns: [null, null, null, null, null, null, null],
    rentMarket: { adoptedUnitRent: 112, subjectArea: 248, comparables: [], homologation: null },
  };
  const input = toIncomeEngineInput(calculation);
  assert.equal(input.ok, false, "the rate is still missing");
  for (const blocks of [incomeCaptureBlocks(calculation, null), incomeDocumentBlocks(calculation, null, input.ok ? "" : input.reason)]) {
    const table = tableIn(blocks, INCOME_CAPTURE.units.table);
    assert.deepEqual(text(table, table.rows[0].id), ["Superficie rentable", "248.00 m²", "$112.00 /m²/mes", "$27,776.00"]);
    const result = tableIn(blocks, INCOME_CAPTURE.result.table);
    assert.deepEqual(text(result, INCOME_CAPTURE.result.row("bruta")), ["Ingreso bruto mensual ($):", "$27,776.00"]);
    assert.deepEqual(text(result, INCOME_CAPTURE.result.row("neta-mensual")), ["Renta neta mensual ($):", "$19,165.44"]);
  }
  // One rent: the engine takes the adopted one, as the memory does.
  const rated = resultOf({ ...calculation, ratingColumns: tch.ratingColumns });
  assert.equal(rated.unitRent, 112);
  assert.equal(rated.grossMonthlyRent, 27776);
});

test("the template's income blocks give way to the pages only while nothing was written in them", () => {
  const template = (value: string): Pick<AppSection, "blocks"> => ({
    blocks: INCOME_TEMPLATE_BLOCK_IDS.map((id) => ({
      id, title: id, sectionLabel: "", enabled: true, required: false, apartados: [], tables: [], images: [],
      concepts: [{ id: `${id}-c`, label: "Tasa adoptada", value, enabled: true }],
    })),
  });
  assert.equal(incomeTemplateUntouched(template("")), true);
  assert.equal(incomeTemplateUntouched(template("8.5 % según mercado")), false);
  // Writing the pages for the first time settles the document (video 9.2: no «Cambios pendientes» on a first visit);
  // once they are there, or with something written in the template's blocks, it is a change.
  assert.equal(incomeFirstWriting(template("")), true);
  assert.equal(incomeFirstWriting(template("8.5 % según mercado")), false);
  assert.equal(incomeFirstWriting({ blocks: incomeDocumentBlocks(tch, resultOf(tch)) }), false);
  // A section that came without the template's blocks (the Provider's base templates, a template made from a
  // valuation; 15 dic 2026: the first visit said «Cambios pendientes» and autosaved) is a first writing too.
  assert.equal(incomeFirstWriting({ blocks: [] }), true);
  const own = { ...template("").blocks[0], id: "block-own", concepts: [{ id: "own-c", label: "Nota", value: "Texto del valuador", enabled: true }] };
  assert.equal(incomeFirstWriting({ blocks: [own] }), true, "a block of the appraiser's is not the income pages");
  assert.equal(incomeFirstWriting({ blocks: [own, ...incomeDocumentBlocks(tch, resultOf(tch))] }), false);
});

test("an income approach never saved writes its pages on opening only where its section goes into the dictamen", () => {
  // 15 dic 2026: «Enfoque de ingresos se imprime si desean que imprima, si no se ocultan»: before, the chapter and
  // its numeral appeared only once the section was visited.
  const income = { id: "ingresos", enabled: true };
  assert.equal(incomeSectionInReport(income), true);
  // Hidden, by the appraiser or by its template («ENF. INGRESOS · oculta» of the machinery one): it does not start printing.
  assert.equal(incomeSectionInReport({ ...income, enabled: false }), false);
  // «Agregar al informe valuatorio» off, which is «Quitar este enfoque» too.
  assert.equal(incomeSectionInReport({ ...income, excludedFromReport: ["ingresos"] }), false);
  assert.equal(incomeSectionInReport({ ...income, excludedFromReport: ["costos"] }), true, "another approach's switch is not this one's");
  // Deleted from the tab strip, or a document without the section.
  assert.equal(incomeSectionInReport({ ...income, removed: true }), false);
  assert.equal(incomeSectionInReport(undefined), false);
});

test("the rate tables print whole on one page: they move to the next page instead of breaking after PROYECTO", () => {
  const blocks = incomeDocumentBlocks(tch, resultOf(tch));
  // «Tasa a utilizar» is a box since video 9.3: whole by itself.
  for (const id of [INCOME_CAPTURE.rating.table, INCOME_CAPTURE.rateResult.table]) {
    const table = tableIn(blocks, id);
    assert.equal(table.schema?.keepTogether, true, id);
    const html = renderToStaticMarkup(createElement(DocumentTable, { variant: "report", table: table as unknown as TableContent }));
    assert.ok(html.includes("data-keep-together") && html.includes("break-inside-avoid"), id);
  }
  // 21 rows of 20 px under a 60 px head, with 300 px left on a 700 px page: the whole table on the next page.
  const measured = { leadHeight: 60, headerHeight: 40, rowHeights: Array(21).fill(20), tailHeight: 20 };
  const kept = splitTableRows({ ...measured, keepTogether: true }, { remainingHeight: 300, pageHeight: 700, atPageTop: false });
  assert.deepEqual(kept, { startsOnNewPage: true, fragments: [{ from: 0, to: 21, height: 500, clipped: false }], oversizedRows: [] });
  // Room enough on this page: it stays, whole.
  assert.equal(splitTableRows({ ...measured, keepTogether: true }, { remainingHeight: 600, pageHeight: 700, atPageTop: false }).startsOnNewPage, false);
  // Any other table breaks by rows, as before; one kept together but taller than a page breaks too.
  assert.ok(splitTableRows(measured, { remainingHeight: 300, pageHeight: 700, atPageTop: false }).fragments.length > 1);
  assert.ok(splitTableRows({ ...measured, keepTogether: true }, { remainingHeight: 300, pageHeight: 400, atPageTop: false }).fragments.length > 1);
});

/* --------------------- Tables of a generated block --------------------- */

const ownTable = { id: "tabla-propia-1", title: "Notas del valuador", columns: ["A", "B"], rows: [["x", "y"]], enabled: true } as TableContent;
const section = (blocks: Block[]): AppSection => ({ id: "ingresos", label: "XII", title: "ENFOQUE DE INGRESOS", sourceFile: "", enabled: true, required: false, blocks });

/** Two tables side by side in one row of a layout: the row of `first` takes `second` beside it. */
function besideIn(layout: ContentLayout, first: string, second: string): ContentLayout {
  const ids = new Set([first, second]);
  const tables = tableRowsOf(layout, ids);
  const rowOf = (id: string) => tables.rows.find((row) => row.columns.some((column) => column.items.some((item) => item.id === id)))!;
  const target = rowOf(first);
  const moved = rowOf(second);
  const rows = tables.rows.filter((row) => row !== moved).map((row) => (row === target ? { ...row, columns: [...row.columns, ...moved.columns] } : row));
  return withTableRows(layout, { version: 2, rows }, ids);
}

test("the tables of a generated block are arranged as any block's: its rows of tables are taken out and put back in their place (video 8.10, 25:40)", () => {
  const rate = apartadoOf(incomeDocumentBlocks(tch, resultOf(tch)), "tasa") as unknown as Block;
  const layout = resolveContentLayout(rate);
  const ids = new Set(rate.tables.map((table) => table.id));
  const [first, second] = rate.tables.map((table) => table.id);
  // Only the rows of tables are dragged; given back unchanged, the layout is the same.
  assert.deepEqual(tableRowsOf(layout, ids).rows.map((row) => row.columns[0].items[0].id), rate.tables.map((table) => table.id));
  assert.deepEqual(withTableRows(layout, tableRowsOf(layout, ids), ids).rows.map((row) => row.columns.map((column) => column.items[0].id)), layout.rows.map((row) => row.columns.map((column) => column.items[0].id)));
  // «Resultado» dropped beside «Cálculo de tasa»: one row with the two.
  const beside = besideIn(layout, first, second);
  assert.equal(beside.rows.length, layout.rows.length - 1);
  assert.deepEqual(beside.rows.find((row) => row.columns.length === 2)!.columns.map((column) => column.items[0].id), [first, second]);
  // A row of concepts keeps its place among the rows of tables.
  const withConcept: ContentLayout = { version: 2, rows: [{ id: "r-concepto", columns: [{ id: "c-concepto", items: [{ type: "concept", id: "nota" }] }] }, ...layout.rows] };
  const arranged = withTableRows(withConcept, { version: 2, rows: [...tableRowsOf(withConcept, ids).rows].reverse() }, ids);
  assert.deepEqual(arranged.rows.map((row) => row.columns[0].items[0].id), ["nota", ...[...rate.tables.map((table) => table.id)].reverse()]);
});

test("the appraiser's own table in a subbloque and its layout stay when the calculation writes the block again (video 8.14, 19:50)", () => {
  const written = incomeDocumentBlocks(tch, resultOf(tch));
  const block = written[0];
  const rate = apartadoOf(written, "tasa");
  const withOwn = { ...rate, tables: [...rate.tables, ownTable] };
  const [first, second] = rate.tables.map((table) => table.id);
  const arranged = { ...withOwn, contentLayout: besideIn(resolveContentLayout(withOwn), first, second) };
  const before = section([{ ...block, apartados: block.apartados.map((apartado) => (apartado.id === rate.id ? arranged : apartado)) }]);
  // Another rating: the rate table changes, the appraiser's table and the two tables side by side stay.
  const again = { ...tch, ratingColumns: [1, 0, 1, 0, 4, 0, 1] };
  const after = replaceGeneratedBlocks(before, (item) => item.id.startsWith("motor-ingresos"), incomeDocumentBlocks(again, resultOf(again)));
  const kept = after.blocks[0].apartados.find((apartado) => apartado.id === rate.id)!;
  assert.deepEqual(kept.tables.map((table) => table.id), [first, second, ownTable.id]);
  assert.ok(text(tableIn(after.blocks, INCOME_CAPTURE.rateResult.table), tableIn(after.blocks, INCOME_CAPTURE.rateResult.table).rows.at(-1)!.id).includes("8.0000%"));
  const rows = resolveContentLayout(kept).rows.map((row) => row.columns.map((column) => column.items[0].id));
  assert.deepEqual(rows, [[first, second], [ownTable.id]]);
  // Written again the same, nothing changes.
  assert.equal(replaceGeneratedBlocks(after, (item) => item.id.startsWith("motor-ingresos"), incomeDocumentBlocks(again, resultOf(again))), after);
  // A block without anything of the appraiser's is written as the calculation gives it.
  assert.equal(withAppraiserLayout(block, undefined), block);
});
