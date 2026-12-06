/**
 * QA of 6 Dec 2026 on calculation and machinery (videos 9.16 and 9.17):
 * what the independent review found still open. Invented data.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { withCaptureFormulaResults, type CaptureDisplayBlock } from "../src/features/valuations/calculation/capture-display";
import type { AppSection, Block, TableContent } from "../src/features/valuations/model";
import { buildFormulaIndex, columnLetter, compileFormula } from "../src/features/valuations/services/formula-references";
import { NUMERIC_CELL_MESSAGE, isInferredNumericColumn, numericCellProblem, setCellFormula, type TableV2 } from "../src/features/valuations/services/table";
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
