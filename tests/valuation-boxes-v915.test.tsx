/**
 * Video 9.15 (3 Dec 2026), the alternative methods of a machine: a copied
 * formula moves its references to another table too, a word in bold is not
 * broken by its column, the boxes of conclusion offer the same on every row
 * (units, decimals, in words, rounding, size) and on their title, a row passes
 * from one group of boxes to another, and the goal programming is in «Método»,
 * solved as LINGO. Invented data; the goal programming's figures are the
 * client's workbook's LINGO solution (tests/valuation-engine-goal-programming.test.ts).
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { boxGroupsOf, withBoxRowTransferred } from "../src/features/valuations/calculation/box-transfer";
import {
  arrangeBoxes,
  boxLayoutOf,
  boxRowReferenceId,
  summaryCaptionKey,
  withBoxFrame,
  withBoxRowStyle,
  withBoxValueFormat,
  withOwnBoxRowChange,
  withOwnTableBoxes,
} from "../src/features/valuations/calculation/conclusion-boxes";
import { solveGoalProgram } from "../src/features/valuations/calculation/goal-programming-solver";
import { DocumentTable } from "../src/features/valuations/components/document-table";
import { PrintVersionProvider } from "../src/features/valuations/components/print-version-context";
import { createConclusionBoxes } from "../src/features/valuations/components/workspace/model/content-factories";
import { goalProgramProblem, readGoalSolution } from "../src/features/valuations/engine/goal-programming";
import type { AppSection, Block, Concept, TableContent } from "../src/features/valuations/model";
import { boxRowText } from "../src/features/valuations/services/box-row-text";
import { goalProgramRequestOf, withGoalCoefficients } from "../src/features/valuations/services/goal-program-table";
import { METHOD_TEMPLATES, goalProgrammingBlock } from "../src/features/valuations/services/method-templates";
import { ensureTableV2, fillColumnWithFormula, type FormulaExpression, type TableV2 } from "../src/features/valuations/services/table";
import { planTablePrintFit, printFitColumns, textWidthEm } from "../src/features/valuations/services/table-print-fit";
import { evaluateTableFormulas, getCellDisplayValue } from "../src/features/valuations/services/table-formula-engine";
import { applyValuationFormulas } from "../src/features/valuations/services/valuation-formulas";

const section = (blocks: Block[]): AppSection => ({ id: "metodosAlternativos", label: "", title: "VIII–XII. MÉTODOS ALTERNATIVOS", sourceFile: "", enabled: true, required: false, blocks });
const blockOf = (tables: TableContent[], concepts: Concept[] = []): Block => ({
  id: "b1", title: "MÉTODO DE COSTO-CAPACIDAD", sectionLabel: "", enabled: true, required: false, startOnNewPage: false, concepts: [], tables: [], images: [],
  apartados: [{ id: "a1", title: "Conclusión", enabled: true, startOnNewPage: false, concepts, tables, images: [] }],
} as unknown as Block);
const cell = (tableId: string | undefined, rowId: string, columnId: string, fixedRow = false): FormulaExpression =>
  ({ type: "operand", operand: { type: "cell", ...(tableId ? { tableId } : {}), rowId, columnId, ...(fixedRow ? { fixedRow: true } : {}) } }) as FormulaExpression;
const tableOf = (id: string, columns: string[], rows: string[][]): TableV2 => ({
  id, title: id, version: 2,
  columns: columns.map((name, index) => ({ id: `${id}-c${index}`, name })),
  rows: rows.map((cells, index) => ({ id: `${id}-r${index}`, cells: Object.fromEntries(cells.map((value, at) => [`${id}-c${at}`, { kind: "value" as const, value }])) })),
} as TableV2);

/* ── Obs. 1: «Copiar fórmula a toda la columna» moves the references to another table ── */

test("obs. 1: a formula copied down moves its reference to another table, unless it is fixed with «$»", () => {
  const capacity = tableOf("capacidad", ["F"], [["1"], ["2"], ["3"]]);
  const values = tableOf("valores", ["V.R.N.", "%"], [["100", ""], ["200", ""], ["300", ""]]);
  // C1 = [Capacidad]!F1 / [Capacidad]!$F$1, as written in row 1.
  values.rows[0].cells["valores-c1"] = { kind: "formula", formula: { expression: { type: "binary", operator: "DIVIDE", left: cell("capacidad", "capacidad-r0", "capacidad-c0"), right: cell("capacidad", "capacidad-r0", "capacidad-c0", true) } } };
  const filled = fillColumnWithFormula(values, "valores-r0", "valores-c1", { overwrite: true, tablesOf: (id) => (id === "capacidad" ? capacity : undefined) });
  const third = filled.rows[2].cells["valores-c1"];
  assert.equal(third?.kind, "formula");
  const expression = third.kind === "formula" ? third.formula.expression : null;
  assert.ok(expression?.type === "binary");
  assert.deepEqual(expression.left, cell("capacidad", "capacidad-r2", "capacidad-c0"), "F1 → F3 in the third row");
  assert.deepEqual(expression.right, cell("capacidad", "capacidad-r0", "capacidad-c0", true), "$F$1 stays");
  // Without the other table at hand, as before: the reference stays.
  const blind = fillColumnWithFormula(values, "valores-r0", "valores-c1", { overwrite: true });
  const kept = blind.rows[2].cells["valores-c1"];
  assert.ok(kept?.kind === "formula" && kept.formula.expression.type === "binary");
  assert.deepEqual(kept.formula.expression.left, cell("capacidad", "capacidad-r0", "capacidad-c0"));
});

/* ── Obs. 3: a word in bold is measured in bold ─────────────────────── */

test("obs. 3: the column of a word in bold is as wide as the word in bold (print rule 5)", () => {
  const table = tableOf("comparables", ["REF.", "Descripción", "A", "B", "C", "D", "E", "F", "G", "H"], [
    ["SUJ", "Retroexcavadora", "1", "2", "3", "4", "5", "6", "7", "8"],
    ["C1", "Retroexcavadora", "1", "2", "3", "4", "5", "6", "7", "8"],
  ]);
  table.schema = { zones: [], cellStyles: { "comparables-r0:comparables-c1": { bold: true } } } as TableV2["schema"];
  const plain = printFitColumns(table, new Map());
  const bold = printFitColumns(table, new Map(), undefined, { measureBold: true });
  assert.equal(plain[1].bold, undefined, "a dictamen of before measures as it did");
  assert.deepEqual(bold[1].bold, [true, false]);
  // Narrow enough for the columns to share the page: the description is at least the bold word.
  const width = 300;
  const fit = planTablePrintFit(bold, width);
  assert.equal(fit.kind, "fit");
  const fitted = fit.kind === "fit" ? fit : null;
  const word = textWidthEm("Retroexcavadora", true) * fitted!.fontPx;
  assert.ok(fitted!.widths[1] >= word, `${fitted!.widths[1]} < ${word}`);
});

/* ── Obs. 5, 7, 8, 9, 10: the same options on every row and on the title ── */

const boxes = (id: string, rows: Array<{ label: string; value: string }>) => {
  const table = ensureTableV2({ ...createConclusionBoxes(), id });
  return withOwnTableBoxes(table, (layout) => {
    const own = { ...layout, boxRows: { "recuadro-1": { extra: rows.map((row, index) => ({ id: `propio-${index + 1}`, ...row })) } } };
    return own;
  });
};

test("obs. 8, 9, 10: a written row takes its unit, decimals, rounding and «En letra», as a formula's", () => {
  let table = boxes("r", [{ label: "VALOR ESTIMADO POR COSTO-CAPACIDAD", value: "$859,620.64" }, { label: "Cifra en letras", value: "860000" }]);
  const change = (next: (layout: ReturnType<typeof boxLayoutOf>) => ReturnType<typeof boxLayoutOf>) => {
    table = withOwnTableBoxes(table, (layout) => next(layout));
  };
  change((layout) => withBoxValueFormat(layout, "recuadro-1.propio-1", { rounding: -3 }));
  change((layout) => withBoxValueFormat(layout, "recuadro-1.propio-2", { words: true }));
  const [value, words] = arrangeBoxes(table).lines[0].boxes[0].rows;
  assert.equal(boxRowText(table, value, new Map()), "$860,000.00");
  assert.equal(boxRowText(table, words, new Map()), "(OCHOCIENTOS SESENTA MIL PESOS 00/100 M.N.)");
  // Units and decimals on a written row; «Automático» (null) gives back the figure as written.
  change((layout) => withBoxValueFormat(layout, "recuadro-1.propio-2", { words: null, format: { type: "currency", precision: 0 } }));
  assert.equal(boxRowText(table, arrangeBoxes(table).lines[0].boxes[0].rows[1], new Map()), "$860,000");
  change((layout) => withBoxValueFormat(layout, "recuadro-1.propio-2", { format: null }));
  assert.equal(boxRowText(table, arrangeBoxes(table).lines[0].boxes[0].rows[1], new Map()), "860000");
  // A text stays a text.
  change((layout) => withOwnBoxRowChange(withBoxValueFormat(layout, "recuadro-1.propio-2", { words: true }), "recuadro-1.propio-2", { value: "Ver anexo" }));
  assert.equal(boxRowText(table, arrangeBoxes(table).lines[0].boxes[0].rows[1], new Map()), "Ver anexo");
});

test("obs. 8: what reads a rounded row reads it rounded, a formula of the box too", () => {
  let table = boxes("r", [{ label: "VALOR", value: "$859,620.64" }, { label: "Cifra en letras", value: "" }]);
  const valueId = boxRowReferenceId("r", "recuadro-1.propio-1");
  table = withOwnTableBoxes(table, (layout) => withOwnBoxRowChange(
    withBoxValueFormat(withBoxValueFormat(layout, "recuadro-1.propio-1", { rounding: -3 }), "recuadro-1.propio-2", { words: true }),
    "recuadro-1.propio-2",
    { value: "", cell: { kind: "formula", formula: { expression: { type: "operand", operand: { type: "concept", conceptId: valueId } } } } },
  ));
  const [computed] = applyValuationFormulas([section([blockOf([table as unknown as TableContent])])]);
  const after = ensureTableV2(computed.blocks[0].apartados[0].tables[0]);
  assert.equal(after.boxResults?.["recuadro-1.propio-2"]?.ok && after.boxResults["recuadro-1.propio-2"].value, 860000);
  assert.equal(boxRowText(after, arrangeBoxes(after).lines[0].boxes[0].rows[1], new Map()), "(OCHOCIENTOS SESENTA MIL PESOS 00/100 M.N.)");
  // A formula row rounded computes rounded.
  const rounded = withOwnTableBoxes(after, (layout) => withBoxValueFormat(layout, "recuadro-1.propio-2", { words: null, rounding: -5 }));
  const [again] = applyValuationFormulas([section([blockOf([rounded as unknown as TableContent])])]);
  const result = ensureTableV2(again.blocks[0].apartados[0].tables[0]).boxResults?.["recuadro-1.propio-2"];
  assert.equal(result?.ok && result.value, 900000);
});

test("obs. 5 and 7: the title has its own format and the rows a size, as they print (rule 5)", () => {
  let table = boxes("r", [{ label: "VALOR NETO DE REPOSICIÓN (V.N.R.)", value: "$859,620.64" }]);
  table = withOwnTableBoxes(table, (layout) => {
    const titled = { ...layout, boxLabels: { [summaryCaptionKey({ id: "recuadro-1" })]: "VALOR ESTIMADO POR COSTO-CAPACIDAD" } };
    return withBoxRowStyle(withBoxRowStyle(titled, summaryCaptionKey({ id: "recuadro-1" }), { shade: "pastel", bold: false, italic: true }), "recuadro-1.propio-1", { size: "xlarge" });
  });
  const box = arrangeBoxes(table).lines[0].boxes[0];
  assert.deepEqual(box.titleStyle, { bold: false, italic: true, underline: false, shade: "pastel", size: "normal" });
  assert.equal(box.rows[0].style.size, "xlarge");
  const print = (version: number) => renderToStaticMarkup(createElement(PrintVersionProvider, { version }, createElement(DocumentTable, { variant: "report", table: table as unknown as TableContent })));
  const now = print(5);
  assert.match(now, /<p class="[^"]*font-normal[^"]*italic[^"]*bg-\[var\(--doc-zebra-strong[^"]*"[^>]*data-conclusion-box-title=""[^>]*data-box-title-shade="pastel">VALOR ESTIMADO POR COSTO-CAPACIDAD<\/p>/);
  assert.match(now, /style="font-size:1.5em"[^>]*data-box-row-size="xlarge"/);
  // Concluded with rule 4: the title in bold and every row at the table's letter, as it was.
  const before = print(4);
  assert.match(before, /<p class="border-b px-2 py-px font-bold[^"]*" data-conclusion-box-title="">/);
  assert.doesNotMatch(before, /font-size:1.5em/);
});

test("the frame of the boxes of a table of his own is kept (it was lost on the way)", () => {
  const table = withOwnTableBoxes(boxes("r", [{ label: "A", value: "1" }]), (layout) => withBoxFrame(layout, "thick"));
  assert.equal(table.schema?.ownBoxes?.boxFrame, "thick");
});

/* ── Obs. 6: a row passes to another group of boxes ───────────────── */

test("obs. 6: a row of his own passes to the boxes of another table, its format and what reads it with it", () => {
  let first = boxes("t1", [{ label: "VALOR DE REPOSICIÓN NUEVO (V.R.N.)", value: "$1,417,402.49" }, { label: "VALOR NETO DE REPOSICIÓN (V.N.R.)", value: "$859,620.64" }]);
  first = withOwnTableBoxes(first, (layout) => withBoxValueFormat(withBoxRowStyle(layout, "recuadro-1.propio-2", { shade: "solid", bold: true }), "recuadro-1.propio-2", { rounding: -3 }));
  const second = boxes("t2", [{ label: "", value: "" }]);
  const moved = boxRowReferenceId("t1", "recuadro-1.propio-2");
  const reader = { id: "letras", label: "Cifra en letras", value: "", type: "currency", valueFormat: "words", formula: { expression: { type: "operand", operand: { type: "concept", conceptId: moved } } } } as unknown as Concept;
  const sections = [section([blockOf([first, second] as unknown as TableContent[], [reader])])];
  assert.deepEqual(boxGroupsOf(sections[0]).map((group) => group.tableId), ["t1", "t2"]);
  const next = withBoxRowTransferred(sections, { fromTable: "t1", rowKey: "recuadro-1.propio-2", toTable: "t2", toBox: "recuadro-1" });
  assert.ok(next);
  const [t1, t2] = next[0].blocks[0].apartados[0].tables.map((table) => ensureTableV2(table));
  assert.deepEqual(arrangeBoxes(t1).lines[0].boxes[0].rows.map((row) => row.label), ["VALOR DE REPOSICIÓN NUEVO (V.R.N.)"]);
  const target = arrangeBoxes(t2).lines[0].boxes[0].rows;
  const arrived = target.find((row) => row.label === "VALOR NETO DE REPOSICIÓN (V.N.R.)")!;
  assert.ok(arrived);
  assert.equal(arrived.style.shade, "solid");
  assert.equal(arrived.valueFormat?.rounding, -3);
  const read = next[0].blocks[0].apartados[0].concepts[0].formula?.expression;
  assert.deepEqual(read, { type: "operand", operand: { type: "concept", conceptId: boxRowReferenceId("t2", arrived.key) } });
  // The value still reaches what reads it, rounded as chosen (the concept prints it in words).
  const [computed] = applyValuationFormulas(next);
  assert.equal(computed.blocks[0].apartados[0].concepts[0].value, "860000");
  // Not to its own table, nor a row of the calculation.
  assert.equal(withBoxRowTransferred(sections, { fromTable: "t1", rowKey: "recuadro-1.propio-1", toTable: "t1", toBox: "recuadro-1" }), null);
  assert.equal(withBoxRowTransferred(sections, { fromTable: "t1", rowKey: "fila.x", toTable: "t2", toBox: "recuadro-1" }), null);
});

/* ── Obs. 11: «Programación por metas» in «Método», as LINGO ──────── */

/** The client's workbook (LINGO model): six houses, seven criteria, the price as the goal. */
const CRITERIA = ["M2T", "M2C", "NoPlantas", "VUR", "NoRec", "EdoCon", "Colonia"];
const SUBJECT = [137.24, 146.52, 2, 40, 3, 3, 1];
const HOUSES = [
  [3450000, 106, 136, 2, 42, 3, 3, 4],
  [3850000, 204, 229, 2, 30, 5, 2, 1],
  [5150000, 176, 260, 2, 35, 3, 3, 3],
  [2490000, 77, 114, 2, 55, 3, 4, 1],
  [4850000, 180, 216, 2, 55, 4, 4, 4],
  [5500000, 140, 194, 3, 50, 3, 3, 4],
];

test("obs. 11: «Método» offers the goal programming, and its block gives LINGO's weights, deviations and value", async () => {
  assert.ok(METHOD_TEMPLATES.some((method) => method.key === "programacion-metas" && method.name === "Programación por metas"));
  assert.ok(METHOD_TEMPLATES.some((method) => method.key === "regresion-lineal"));
  const block = goalProgrammingBlock(randomUUID, CRITERIA);
  const tables = block.apartados.flatMap((apartado) => apartado.tables).map((table) => ensureTableV2(table));
  const comparables = tables.find((table) => table.schema?.goalProgram === "comparables")!;
  const weights = tables.find((table) => table.schema?.goalProgram === "coefficients")!;
  // The subject and the six houses typed in, the other rows left empty.
  const typed: TableV2 = {
    ...comparables,
    rows: comparables.rows.map((row, index) => {
      const data = index === 0 ? ["", ...SUBJECT] : HOUSES[index - 1];
      if (!data) return row;
      return { ...row, cells: Object.fromEntries(comparables.columns.map((column, at) => [column.id, at === 0 ? row.cells[column.id] : { kind: "value" as const, value: String(data[at - 1] ?? "") }])) };
    }),
  };
  const read = goalProgramRequestOf(typed, evaluateTableFormulas(typed));
  assert.ok(read.ok, read.ok ? "" : read.reason);
  assert.deepEqual(read.request.variables, CRITERIA);
  assert.equal(read.request.observations.length, 6);
  // Solved as the server does (goal-program-request.ts, without the database).
  const estimation = { dependent: "Precio", ...read.request };
  const stated = goalProgramProblem(estimation);
  assert.ok(stated.ok);
  const outcome = readGoalSolution(estimation, await solveGoalProgram(stated.problem));
  assert.ok(outcome.ok);
  const solved = withGoalCoefficients(weights, outcome.fit.coefficients)!;
  const replaced = (block2: Block): Block => ({
    ...block2,
    apartados: block2.apartados.map((apartado) => ({ ...apartado, tables: apartado.tables.map((table) => (table.id === typed.id ? typed : table.id === solved.id ? solved : table) as unknown as TableContent) })),
  });
  const [computed] = applyValuationFormulas([section([replaced(block)])]);
  const after = computed.blocks[0].apartados.flatMap((apartado) => apartado.tables).map((table) => ensureTableV2(table));
  const deviations = after.find((table) => table.title === "Desviaciones de los comparables")!;
  const figure = (table: TableV2, row: number, column: number) => getCellDisplayValue(table, table.rows[row].id, table.columns[column].id, new Map(Object.entries(table.formulaResults ?? {})));
  // LINGO: n of the first house 453,913.04; p of the third 164,231.88 and of the sixth 531,550.72; the objective 1,149,695.65.
  assert.equal(figure(deviations, 0, 4), "$453,913.04");
  assert.equal(figure(deviations, 2, 3), "$164,231.88");
  assert.equal(figure(deviations, 5, 3), "$531,550.72");
  assert.equal(figure(deviations, 10, 3), "$1,149,695.65");
  // The subject: 2,874,584.35, rounded to tens of thousands as the regression.
  const applied = after.find((table) => table.title === "Aplicación de los pesos al sujeto")!;
  assert.equal(figure(applied, 0, CRITERIA.length), "$2,874,584.35");
  const value = computed.blocks[0].apartados.flatMap((apartado) => apartado.concepts).find((concept) => concept.label.startsWith("VALOR DEL EQUIPO"))!;
  assert.match(value.value, /2,?870,?000/);
  // Missing data are said, not sent.
  const gap = { ...typed, rows: typed.rows.map((row, index) => (index === 2 ? { ...row, cells: { ...row.cells, [typed.columns[1].id]: { kind: "value" as const, value: "" } } } : row)) };
  const missing = goalProgramRequestOf(gap, new Map());
  assert.ok(!missing.ok);
  assert.match(missing.reason, /C2 le falta el precio/);
});
