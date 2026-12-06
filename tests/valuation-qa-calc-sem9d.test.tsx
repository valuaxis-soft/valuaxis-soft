/**
 * QA of 6 Dec 2026 on calculation and machinery (videos 9.16 and 9.17):
 * what the independent review found still open. Invented data.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { withCaptureFormulaResults, type CaptureDisplayBlock } from "../src/features/valuations/calculation/capture-display";
import { MACHINERY_EXPENSE_AMOUNTS_LABEL, MACHINERY_INDEXED_UNIT_NOTE, machineryCostBlocks, machineryCostTableId } from "../src/features/valuations/calculation/machinery-document";
import { EMPTY_MACHINERY_INDEXATION, EMPTY_MACHINERY_ITEM, toMachineryCostEngineInput, type MachineryCostDto } from "../src/features/valuations/calculation/machinery-types";
import { computeMachineryCost } from "../src/features/valuations/engine/machinery";
import { tableContextMenu } from "../src/features/valuations/services/table-context-menu";
import { shownSummaryRows } from "../src/features/valuations/components/calculation/conclusion-panel";
import type { AppSection, Block, TableContent } from "../src/features/valuations/model";
import { buildFormulaIndex, columnLetter, compileFormula } from "../src/features/valuations/services/formula-references";
import { NUMERIC_CELL_MESSAGE, checkBoxOf, ensureTableV2, insertTableColumnBeside, insertTableRow, isCheckBoxColumn, isInferredNumericColumn, numericCellProblem, setCellFormula, setCheckBoxColumn, toggledCheckBox, type TableV2 } from "../src/features/valuations/services/table";
import { evaluateTableFormulas, getCellDisplayValue } from "../src/features/valuations/services/table-formula-engine";

function tableOf(id: string, title: string, columns: string[], rows: string[][]): TableV2 {
  return {
    id, title, version: 2,
    columns: columns.map((name, index) => ({ id: `${id}-c${index + 1}`, name })),
    rows: rows.map((row, rowIndex) => ({
      id: `${id}-r${rowIndex + 1}`,
      cells: Object.fromEntries(row.map((value, columnIndex) => [`${id}-c${columnIndex + 1}`, { kind: "value" as const, value }])),
    })),
  };
}
const block = (id: string, title: string, tables: TableV2[]): Block => ({
  id, title, sectionLabel: "", enabled: true, required: false, concepts: [], apartados: [], images: [], tables: tables as unknown as TableContent[],
});
const section = (id: string, blocks: Block[]): AppSection => ({ id, label: id, title: id, sourceFile: "", enabled: true, required: false, blocks });

/** Writes a formula in a cell as the editor does, with the index of what is on screen. */
function typed(table: TableV2, address: string, text: string, sections: AppSection[]): TableV2 {
  const compiled = compileFormula(text, { index: buildFormulaIndex(sections), table });
  assert.ok(compiled.ok, `${text} compiles${compiled.ok ? "" : `: ${compiled.message}`}`);
  const [, letters, number] = /^([A-Z]+)(\d+)$/.exec(address)!;
  const column = table.columns.find((_, index) => columnLetter(index) === letters)!;
  return setCellFormula(table, table.rows[Number(number) - 1].id, column.id, compiled.formula);
}

const shownValue = (table: TableContent, rowIndex: number, columnIndex: number) => {
  const v2 = table as unknown as TableV2;
  return getCellDisplayValue(v2, v2.rows[rowIndex].id, v2.columns[columnIndex].id, evaluateTableFormulas(v2));
};

test("9.16.18: a row of the appraiser's in a calculation's table reads another table of the calculation, captured or calculated", () => {
  // «V.R.N. unitario del bien» as its capture holds it: D1 captured, I1 calculated.
  const unit = tableOf("motor-tabla-vrn-unitario", "V.R.N. unitario del bien", ["A", "B", "C", "D", "E", "F", "G", "H", "I"],
    [["Proveedor", "", "", "$65,000.00", "17.65", "", "$1,147,250.00", "1", "$1,147,250.00"]]);
  let installed = tableOf("motor-tabla-vrn-instalado", "V.R.N. instalado del bien", ["Gastos aduanales", "Fletes"], [["1%", "2%"], ["", ""]]);
  // The document has them as last saved; the editor shows the capture's.
  const saved = section("costos", [block("motor-bien", "V.R.N.", [unit, installed])]);
  installed = typed(installed, "A2", "=A1*[V.R.N. unitario del bien]!I1", [saved]);
  installed = typed(installed, "B2", "=[V.R.N. unitario del bien]!D1", [saved]);
  const display: CaptureDisplayBlock[] = [{ block: block("motor-bien", "V.R.N.", [unit, installed]), pending: false, capture: true }];

  // Alone, a table does not know the other: #REF!, as QA saw it.
  assert.equal(shownValue(display[0].block.tables[1], 1, 1), "#REF!");
  const [shown] = withCaptureFormulaResults(display, "costos", [saved]);
  assert.equal(shownValue(shown.block.tables[1], 1, 0), "$11,472.50");
  assert.equal(shownValue(shown.block.tables[1], 1, 1), "$65,000.00");
});

test("9.16.18: the capture reads what is on screen, not what the document saved last", () => {
  const unit = tableOf("tabla-construcciones", "Construcciones", ["Superficie"], [["100"]]);
  const own = tableOf("tabla-propia", "Mi tabla", ["Doble"], [[""]]);
  const saved = section("costos", [block("motor-costos", "Costos", [unit]), block("propio", "Propio", [own])]);
  const formula = typed(own, "A1", "=[Construcciones]!A1*2", [saved]);
  const live = tableOf("tabla-construcciones", "Construcciones", ["Superficie"], [["150"]]);
  const world = [section("costos", [block("motor-costos", "Costos", [live]), block("propio", "Propio", [formula])])];
  const display: CaptureDisplayBlock[] = [
    { block: block("motor-costos", "Costos", [live, formula]), pending: false, capture: true },
  ];
  const [shown] = withCaptureFormulaResults(display, "costos", world);
  assert.equal(shownValue(shown.block.tables[1], 0, 0), "300");
  // Nothing captured, nothing computed again.
  const plain: CaptureDisplayBlock[] = [{ block: block("propio", "Propio", [own]), pending: false, capture: false }];
  assert.equal(withCaptureFormulaResults(plain, "costos", world), plain);
});

test("9.17.19: a range of figures in a numeric column («0.70 – 0.82» of «Edad FEd») is not marked as text", () => {
  const factors = tableOf("factores", "Factores de homologación", ["Factor", "Valores aplicados"], [
    ["Edad FEd", "0.70 – 0.82"], ["Conservación", "0.95"], ["Ubicación", "1.00 - 1.05"], ["Otro", "0.9"],
  ]);
  const column = factors.columns[1].id;
  assert.equal(isInferredNumericColumn(factors, column), true);
  for (const row of factors.rows) assert.equal(numericCellProblem(factors, column, row.cells[column]), null, String((row.cells[column] as { value: string }).value));
  // A typo still is.
  const typo = { kind: "value" as const, value: "0.7a" };
  assert.equal(numericCellProblem(factors, column, typo), NUMERIC_CELL_MESSAGE);
});

/* ------------------------------------------------------------------ */
/*  Machinery cost: the indexation and the expenses                    */
/* ------------------------------------------------------------------ */

const machineItem: MachineryCostDto["item"] = {
  ...EMPTY_MACHINERY_ITEM, supplier: "Proveedor Inventado", quotedPrice: 525_000, exchangeRate: 1, otherFactor: 1, age: 4, usefulLife: 30, rating: 8,
  customs: 0.05, freight: 0.05, conservation: 0.975, maintenance: 0.95, technological: 1, economic: 1,
};
const machineCost = (patch: Partial<MachineryCostDto> = {}): MachineryCostDto => ({ item: machineItem, attachments: [], rounding: null, conservationTwice: true, ...patch });
const machineResult = (dto: MachineryCostDto) => {
  const input = toMachineryCostEngineInput(dto);
  assert.ok(input.ok, input.ok ? "" : input.reason);
  return computeMachineryCost(input.input);
};
const costTable = (blocks: Block[], name: Parameters<typeof machineryCostTableId>[0]) => {
  const table = blocks.flatMap((item) => [...item.tables, ...item.apartados.flatMap((apartado) => apartado.tables)]).find((item) => item.id === machineryCostTableId(name));
  assert.ok(table, name);
  return ensureTableV2(table as TableContent);
};
const texts = (table: TableV2, rowIndex = 0) => table.columns.map((column) => {
  const cell = table.rows[rowIndex].cells[column.id];
  return cell?.kind === "value" ? cell.value : "";
});

test("with the indexation on, «Valor de cotización en MXN» is the quotation times the exchange rate and the V.R.N. says it is the indexation's", () => {
  // The case of the QA: $525,000 × 1, indexed to $24,643.25.
  const indexation = { ...EMPTY_MACHINERY_INDEXATION, price: 2_500, originYear: "1966", originIndex: 31.4, currentYear: "2025", currentIndex: 309.52 };
  const dto = machineCost({ item: { ...machineItem, exchangeRate: 1 }, indexation });
  const result = machineResult(dto);
  for (const capture of [false, true]) {
    const unit = costTable(machineryCostBlocks(dto, result, { capture }), "vrn-unitario");
    const row = texts(unit);
    assert.equal(row[6], "$ 525,000.00", "D×E, not the indexed V.R.N.");
    assert.equal(row[8], "$ 24,643.31", "the V.R.N. is the indexation's");
    assert.ok((unit.schema?.notes ?? []).some((note) => note.text === MACHINERY_INDEXED_UNIT_NOTE));
    if (capture) {
      const cell = unit.rows[0].cells[unit.columns[6].id];
      assert.equal(cell?.kind === "value" ? cell.calc?.value : null, 525_000);
    }
  }
  // Without the indexation it is the one figure, as before, and no note.
  const plain = costTable(machineryCostBlocks(machineCost(), machineResult(machineCost())), "vrn-unitario");
  assert.deepEqual([texts(plain)[6], texts(plain)[8]], ["$ 525,000.00", "$ 525,000.00"]);
  assert.equal((plain.schema?.notes ?? []).length, 0);
});

test("9.16.16: the second row of «V.R.N. instalado del bien» says what it is, and can be hidden from the dictamen", () => {
  const dto = machineCost();
  const installed = costTable(machineryCostBlocks(dto, machineResult(dto), { capture: true }), "vrn-instalado");
  assert.equal(texts(installed, 1).at(-1), MACHINERY_EXPENSE_AMOUNTS_LABEL);
  assert.equal(numericCellProblem(installed, installed.columns.at(-1)!.id, installed.rows[1].cells[installed.columns.at(-1)!.id]), null, "not marked as a typo");
  // A row of the calculation: hidden, not deleted (generated-visibility.ts, the layout's hiddenRows).
  const items = tableContextMenu("editable", { kind: "row", canInsert: true, canMoveUp: true, canMoveDown: false, hidden: false, canHide: true, canDelete: true }).flat();
  assert.ok(items.some((item) => item.action === "hide-row" && !item.disabled));
});

test("9.16.14: a check box «( X ) / ( )» toggles keeping its label, and a column of them gives new rows and columns beside it their box", () => {
  assert.deepEqual(checkBoxOf("( X )"), { label: "", checked: true });
  assert.deepEqual(checkBoxOf("Nuevo Igual ( X )"), { label: "Nuevo Igual", checked: true });
  assert.deepEqual(checkBoxOf("Usado Igual ( )"), { label: "Usado Igual", checked: false });
  assert.equal(checkBoxOf("Superficie (m²)"), null);
  assert.equal(toggledCheckBox("Nuevo Igual ( X )"), "Nuevo Igual ( )");
  assert.equal(toggledCheckBox("( )"), "( X )");

  // A copy of the calculation's «Cotización»: its cells are boxes, and a column inserted beside them is one too.
  const copy = tableOf("cotizacion-copia", "Cotización", ["Nuevo Igual", "Usado Igual"], [["Nuevo Igual ( X )", "Usado Igual ( )"]]);
  assert.equal(isCheckBoxColumn(copy, copy.columns[1].id), true);
  const wider = insertTableColumnBeside(copy, copy.columns[1].id, "right", "Similar Nuevo");
  const added = wider.columns.find((column) => column.name === "Similar Nuevo")!;
  assert.equal(added.checkBox, true);
  assert.equal((wider.rows[0].cells[added.id] as { value: string }).value, "( )");

  // A table of his own: «Columna de casillas» on a column of text.
  const own = tableOf("propia", "Equipo", ["Concepto", "Incluido"], [["Grúa", ""], ["Cucharón", "sí"]]);
  const boxes = setCheckBoxColumn(own, own.columns[1].id, true);
  assert.deepEqual(boxes.rows.map((row) => (row.cells[own.columns[1].id] as { value: string }).value), ["( )", "sí ( )"]);
  const longer = insertTableRow(boxes, boxes.rows.length);
  assert.equal((longer.rows.at(-1)!.cells[own.columns[1].id] as { value: string }).value, "( )");
  // Off, the marks stay as text and new rows come empty.
  const off = setCheckBoxColumn(longer, own.columns[1].id, false);
  assert.equal(off.columns[1].checkBox, undefined);
  assert.equal((insertTableRow(off, 0).rows[0].cells[own.columns[1].id] as { value: string }).value, "");
  // The column menu offers it, marked when it is on.
  const item = tableContextMenu("editable", { kind: "column", canInsertBeside: true, canRename: true, canMoveLeft: true, canMoveRight: true, canDelete: true, hidden: false, canHide: true, checkBoxes: true })
    .flat().find((entry) => entry.action === "check-box-column");
  assert.equal(item?.checked, true);
});

test("resumen de valores: before any is chosen, a value «Sin calcular» does not come marked «Mostrar»", () => {
  const calculation = { summaryRows: [], marketSource: "MAQUINARIA_VENTA", available: { costos: 21_000, "mercado-inmuebles": 560_000, ingresos: null }, methods: [] } as const;
  assert.deepEqual(shownSummaryRows(calculation as never).map((row) => row.source), ["costos", "mercado-inmuebles"]);
  // With a figure it comes marked, as always; the rows chosen are his.
  assert.deepEqual(shownSummaryRows({ ...calculation, available: { ...calculation.available, ingresos: 1_000 } } as never).map((row) => row.source), ["costos", "mercado-inmuebles", "ingresos"]);
  assert.deepEqual(shownSummaryRows({ ...calculation, summaryRows: [{ source: "ingresos", label: "Rentas" }] } as never).map((row) => row.source), ["ingresos"]);
});
