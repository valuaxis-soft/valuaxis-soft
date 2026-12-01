/**
 * Video 8.16 (30 nov 2026): constructions, costs and income. Every value is
 * invented.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  captureLinkPlan,
  conservationCells,
  conservationTablesOf,
  ownTableKind,
  withCostConservation,
} from "../src/features/valuations/calculation/construction-capture";
import { COST_BOX_PLACES, COST_PHYSICAL_VALUE_BOX, costBoxText, costDocumentBlocks } from "../src/features/valuations/calculation/cost-document";
import { costInputSchema } from "../src/features/valuations/calculation/cost-schemas";
import {
  CONSERVATION_STATE_TABLE,
  DEFAULT_COST_COLUMNS,
  DEFAULT_COST_ROUNDING,
  DEFAULT_LAND,
  costColumnsOf,
  conservationPick,
  costEngineConfig,
  emptyConstruction,
  emptyInstallation,
  readConservationWord,
  toCostEngineInput,
  type ConservationCriterionDto,
  type CostCalculationDto,
} from "../src/features/valuations/calculation/cost-types";
import { generatedTable, figureColumn, textColumn } from "../src/features/valuations/calculation/generated-content";
import { applyTableLayout, editGeneratedTable, layoutOf, sourceOf, withRowRestored } from "../src/features/valuations/calculation/generated-table-layout";
import { INCOME_BLOCK_ID, INCOME_CAPTURE, incomeCaptureBlocks, incomeDocumentBlocks, withIncomeBlocks } from "../src/features/valuations/calculation/income-document";
import {
  DEFAULT_INCOME,
  DEFAULT_RATE_TABLE,
  adoptedRowKey,
  rateCriteriaOf,
  toIncomeEngineInput,
  withInsertedRateRows,
  type IncomeCalculationDto,
} from "../src/features/valuations/calculation/income-types";
import { withIndirectsBack, withoutIndirects } from "../src/features/valuations/components/calculation/cost-calculation-panel";
import { FactorJustificationCapture } from "../src/features/valuations/components/calculation/factor-justification-capture";
import { calculatedCellReasons, calculatedRowReasons, isCalculatedCell, type CalculatedTableLock } from "../src/features/valuations/components/editor/calculated-table-context";
import { DocumentTable } from "../src/features/valuations/components/document-table";
import { documentBlockFlowItems } from "../src/features/valuations/components/document-block-renderer";
import { captureDisplayBlocks } from "../src/features/valuations/calculation/capture-display";
import { computeCostApproach } from "../src/features/valuations/engine/costs";
import { computeIncomeApproach } from "../src/features/valuations/engine/income";
import { DEFAULT_ENGINE_CONFIG } from "../src/features/valuations/engine/config";
import { Trace } from "../src/features/valuations/engine/trace";
import type { AppSection, Block, TableContent } from "../src/features/valuations/model";
import { apartadoRows, keptApartadoFlow, placeApartado } from "../src/features/valuations/services/generated-apartado-flow";
import { resolveBlockFlowV2 } from "../src/features/valuations/services/block-flow";
import { ensureTableV2, removeTableRow, setTableCaptionShown, type TableV2 } from "../src/features/valuations/services/table";

/* ------------------------------ Costs ------------------------------ */

const construction = { ...emptyConstruction(0), description: "Casa inventada", area: 236, age: 6, usefulLife: 80, conservation: 0.95, conservationState: "Normal" };
const installation = { ...emptyInstallation(0), description: "Cisterna", unit: "Lote", quantity: 1, age: 6, usefulLife: 20, conservation: 0.95, unitReplacementCost: 10_000 };
const costs = (patch: Partial<CostCalculationDto> = {}): CostCalculationDto => ({
  land: { ...DEFAULT_LAND, subjectArea: 360, unitValue: 10_500 },
  types: [construction],
  constructions: [construction],
  installations: [installation],
  indirects: [],
  columns: DEFAULT_COST_COLUMNS,
  market: { adoptedUnitValue: null, subjectArea: null, baseArea: null },
  configured: true,
  typesCaptured: true,
  locked: false,
  ...patch,
});
function printed(calculation: CostCalculationDto) {
  const input = toCostEngineInput(calculation);
  const trace = new Trace();
  const result = input.ok ? computeCostApproach(input.input, costEngineConfig(calculation), trace) : null;
  return { blocks: costDocumentBlocks(calculation, result, input.ok ? trace : null), result, trace };
}
const tablesOf = (blocks: Block[]) => blocks.flatMap((block) => [...block.tables, ...block.apartados.flatMap((apartado) => apartado.tables)]);
const rowsOf = (table: TableContent) => {
  const v2 = ensureTableV2(table);
  return v2.rows.map((row) => v2.columns.map((column) => {
    const cell = row.cells[column.id];
    return cell?.kind === "value" ? cell.value : "";
  }));
};
const boxRows = (blocks: Block[], boxId: string) => tablesOf(blocks).flatMap((table) => ensureTableV2(table).schema?.summaryBoxes ?? []).filter((box) => box.id === boxId).at(-1)?.rows ?? [];

test("06:50 a construction whose unit value is empty or 0 prints at $0.00, with its factors, in the page and in the memory", () => {
  for (const unitReplacementCost of [null, 0]) {
    const { blocks, result, trace } = printed(costs({ constructions: [{ ...construction, unitReplacementCost }] }));
    const b = blocks[0].apartados.find((apartado) => apartado.title.startsWith("B)"))!;
    assert.ok(b, "B) is not hidden");
    assert.deepEqual(rowsOf(b.tables[1])[0].slice(3), ["$ 0.00", "$ 0.00", "0.92", "$ 0.00", "$ 0.00"]);
    assert.equal(trace.find("costos.construcciones.T-1.vnrParcial")?.value, 0, "the memory shows its steps");
    assert.equal(result!.constructions, 0);
    assert.equal(boxRows(blocks, COST_PHYSICAL_VALUE_BOX).find((row) => row.id === "B")?.value, "$ 0.00");
  }
  // Nothing with a value: the page still shows what is captured, and the approach has no value for the conclusion.
  const nothing = costs({ land: { ...DEFAULT_LAND, subjectArea: 360 }, constructions: [{ ...construction, unitReplacementCost: null }], installations: [] });
  assert.equal(toCostEngineInput(nothing).ok, false);
  assert.deepEqual(printed(nothing).blocks[0].apartados.map((apartado) => apartado.title.slice(0, 2)), ["A)", "B)"]);
});

test("06:50 the value of what has one does not change because another row is at zero", () => {
  const valued = { ...construction, unitReplacementCost: 19_756.36 };
  const alone = printed(costs({ constructions: [valued] })).result!;
  const withZero = printed(costs({ constructions: [valued, { ...construction, ref: "T-2", unitReplacementCost: null }] })).result!;
  assert.equal(withZero.constructions, alone.constructions);
  assert.equal(withZero.physicalValue, alone.physicalValue);
});

test("08:10 every amount of the boxes has its rounding, a part one rounding wherever it shows, and the concluded values are bold", () => {
  const base = costs({ constructions: [{ ...construction, unitReplacementCost: 19_756.36 }], indirects: [{ concept: "Proyecto", percentage: 0.05, base: null }] });
  const plain = printed(base);
  assert.equal(costBoxText(plain.blocks, COST_BOX_PLACES.newValue), "$ 10,000.00");
  const net = costBoxText(plain.blocks, COST_BOX_PLACES.netValue)!;
  const rounded = printed({ ...base, rounding: { ...DEFAULT_COST_ROUNDING, constructions: -5, indirects: -3, boxes: { netValue: -3, constructionsSubtotal: -3 } } });
  assert.notEqual(net, costBoxText(rounded.blocks, COST_BOX_PLACES.netValue));
  assert.match(costBoxText(rounded.blocks, COST_BOX_PLACES.netValue)!, /000\.00$/);
  // A box's rounding is how it is written: what the approach adds is the part's own.
  assert.equal(rounded.result!.specialInstallations, plain.result!.specialInstallations);
  const closing = boxRows(rounded.blocks, COST_PHYSICAL_VALUE_BOX);
  const own = ensureTableV2(tablesOf(rounded.blocks).find((table) => table.id.endsWith("construcciones-valores"))!).schema!.summaryBoxes!.find((box) => box.id === "valor")!;
  assert.equal(closing.find((row) => row.id === "B")!.value, own.rows[0].value, "B) reads the same in both places");
  assert.equal(rounded.result!.indirects % 1000, 0, "D) has its rounding too, and the physical value adds it");
  assert.deepEqual(closing.map((row) => row.emphasis), ["bold", "bold", "bold", "bold", "total"]);
  const html = renderToStaticMarkup(createElement(DocumentTable, { variant: "report", table: tablesOf(rounded.blocks).at(-1)! }));
  assert.match(html, /font-bold[^>]*>(?:(?!<\/tr>).)*A\) Valor del Terreno:/);
  // Kept by the save; an older client sends none.
  const parsed = costInputSchema.parse({ land: DEFAULT_LAND, constructions: [], installations: [], indirects: [], rounding: { ...DEFAULT_COST_ROUNDING, indirects: -2, boxes: { newValue: -3 } } });
  assert.deepEqual(parsed.rounding, { ...DEFAULT_COST_ROUNDING, indirects: -2, boxes: { newValue: -3 } });
});

test("the indirects print with 0 % too, and D) is listed", () => {
  const { blocks } = printed(costs({ indirects: [{ concept: "Licencias", percentage: 0, base: null }] }));
  assert.deepEqual(rowsOf(tablesOf(blocks).at(-1)!)[0].filter((_, index) => index !== 2), ["Licencias", "0.00%", "$ 0.00"]);
  assert.equal(boxRows(blocks, COST_PHYSICAL_VALUE_BOX).at(-1)!.label, "VALOR FÍSICO DE REPOSICIÓN (A+B+C+D):");
});

/* ------------------------------ Conservation ------------------------------ */

const states: ConservationCriterionDto = { kind: "TABLA_ESTADO", name: "", options: CONSERVATION_STATE_TABLE };
const ross: ConservationCriterionDto = { kind: "ROSS_HEIDECKE", name: "", options: [] };

test("06:10 a state picked or written takes its factor from the criterion; a word that is no state changes nothing", () => {
  assert.deepEqual(conservationPick(states, "Normal"), { conservation: 0.9, conservationState: "Normal", conservationRating: null });
  assert.deepEqual(conservationPick(ross, "8"), { conservation: 0.975, conservationState: "Regular", conservationRating: 8 });
  assert.deepEqual(conservationPick(states, ""), { conservation: null, conservationState: null, conservationRating: null });
  assert.deepEqual(readConservationWord("normal", states, null), { conservation: 0.9, conservationState: "Normal", conservationRating: null });
  assert.deepEqual(readConservationWord("0.85", states, null), { conservation: 0.85, conservationState: null, conservationRating: null });
  assert.equal(readConservationWord("Impecable", states, null), null);
  // Two calificaciones share a word: the one the row has stays.
  assert.equal(readConservationWord("Regular", ross, { conservationRating: 7 })?.conservationRating, 7);
  assert.equal(readConservationWord("Regular", ross, null)?.conservationRating, 8);
});

const ownTypes = (conservation: string): TableV2 => {
  const names = ["Ref.", "Tipo", "Descripción", "Clasificación", "Calidad", "Conservación", "Edad", "VUT", "VUR", "Sup (m²)"];
  return {
    version: 2, id: "tabla-propia", title: "Tipos de Construcciones", enabled: true,
    columns: names.map((name, index) => ({ id: `c${index}`, name })),
    rows: [{ id: "f1", cells: Object.fromEntries(["T-1", "Casa", "3 niveles", "Moderno", "Buena", conservation, "6", "80", "74", "236"].map((value, index) => [`c${index}`, { kind: "value" as const, value }])) }],
  } as unknown as TableV2;
};
const sectionWith = (table: TableV2): AppSection => ({
  id: "construccion", label: "IV", title: "INF CONSTRUCCIONES", navLabel: "", navNumber: "", blocks: [{
    id: "bloque", title: "", sectionLabel: "", enabled: true, required: false, concepts: [], images: [], apartados: [], tables: [table as unknown as TableContent],
  }],
} as unknown as AppSection);
const textIn = (section: AppSection) => conservationCells(section.blocks[0].tables[0], "types")[0].text;

test("05:43 a table of his own that lists the types is known by its headers, takes the conservation of costs when it changes and keeps what he wrote", () => {
  assert.equal(ownTableKind(ownTypes("Bueno")), "types");
  const section = sectionWith(ownTypes("Bueno"));
  assert.deepEqual([...conservationTablesOf(section)], [["tabla-propia", "types"]]);
  const normal = costs();
  assert.equal(textIn(withCostConservation(section, normal, null, () => false)), "Bueno", "opening changes nothing he wrote");
  const changed = costs({ constructions: [{ ...construction, conservation: 1, conservationState: "Nuevo" }] });
  assert.equal(textIn(withCostConservation(section, changed, normal, () => false)), "Nuevo", "changed in costs, it changes here");
  assert.equal(textIn(withCostConservation(section, changed, normal, () => true)), "Bueno", "what is being written is left to him");
  assert.equal(textIn(withCostConservation(sectionWith(ownTypes("")), normal, null, () => false)), "Normal", "an empty one is filled");
  // «Vincular con Costos» takes it as types, its reference and description by their headers.
  const plan = captureLinkPlan(ownTypes("Bueno"), "types");
  assert.ok(plan.ok);
  assert.deepEqual(plan.taken.map((item) => item.field), ["Ref.", "Descripción", "Clasificación", "Calidad", "Edad", "Vida útil", "Superficie"]);
});

/* ------------------------------ Tables of the calculation ------------------------------ */

const written = (): TableContent => {
  const table = ensureTableV2(generatedTable("motor-x-tabla", "Tabla", [textColumn("Concepto"), figureColumn("Tasa")], [["I) Uno:", "1"], ["II) Dos:", "2"]], { rowKeys: ["uno", "dos"] }));
  return { ...table, schema: { ...table.schema!, editableText: ["col-1"] } } as unknown as TableContent;
};

test("26:25 a row of the calculation is taken out and put back, and a concept is rewritten or cleared; its figures stay the calculation's", () => {
  const second = sourceOf(written()).rows[1].id;
  const taken = editGeneratedTable(written(), (table) => removeTableRow(ensureTableV2(table), 1) as unknown as TableContent);
  assert.deepEqual(layoutOf(taken).removedRows, [second]);
  assert.deepEqual(rowsOf(taken), [["I) Uno:", "1"]]);
  assert.deepEqual(rowsOf(applyTableLayout(sourceOf(taken), withRowRestored(layoutOf(taken), second))), [["I) Uno:", "1"], ["II) Dos:", "2"]]);
  const retyped = editGeneratedTable(written(), (table) => {
    const v2 = ensureTableV2(table);
    return { ...v2, rows: v2.rows.map((row, index) => ({ ...row, cells: { "col-1": { kind: "value", value: index ? "" : "Tasa del despacho:" }, "col-2": { kind: "value", value: "99" } } })) } as unknown as TableContent;
  });
  assert.deepEqual(rowsOf(retyped), [["Tasa del despacho:", "1"], ["", "2"]], "the texts are his, the figures are not typed");
  // Written again by the next calculation, they stay.
  assert.deepEqual(rowsOf(applyTableLayout(written(), layoutOf(retyped))), [["Tasa del despacho:", "1"], ["", "2"]]);
});

test("26:25 the menu offers «Eliminar fila» where the calculation lets a row go", () => {
  const lock: CalculatedTableLock = { row: () => true, column: () => true, rowRemovable: (id) => id === "r1", editableText: (id) => id === "col-1" };
  assert.equal(calculatedRowReasons(lock, "r1")?.["delete-row"], undefined);
  assert.ok(calculatedRowReasons(lock, "r2")?.["delete-row"]);
  assert.equal(calculatedCellReasons(lock, "r1", "col-2")?.["delete-row"], undefined);
  assert.equal(isCalculatedCell(lock, "r1", "col-1"), false);
  assert.equal(isCalculatedCell(lock, "r1", "col-2"), true);
});

/* ------------------------------ Bravo Armejo ------------------------------ */

const income = (patch: Partial<IncomeCalculationDto> = {}): IncomeCalculationDto => ({
  ...DEFAULT_INCOME,
  rentableUnits: [{ description: "Casa", area: 236, unitRent: 130 }],
  ratingColumns: [1, 0, 1, 0, 4, 0, 1],
  rentMarket: { adoptedUnitRent: null, subjectArea: null, comparables: [], homologation: null },
  configured: true,
  locked: false,
  ...patch,
});
const incomePages = (calculation: IncomeCalculationDto) => {
  const input = toIncomeEngineInput(calculation);
  return incomeDocumentBlocks(calculation, input.ok ? computeIncomeApproach(input.input, DEFAULT_ENGINE_CONFIG) : null, input.ok ? undefined : input.reason);
};
const rating = (blocks: Block[]) => tablesOf(blocks).find((table) => table.id === INCOME_CAPTURE.rating.table)!;

test("24:36 rows added with the table's own «Agregar fila» are the rate table's: a «calificación» is shaded and counts", () => {
  const table = { rateTable: DEFAULT_RATE_TABLE, ratingColumns: [1, 0, 1, 0, 4, 0, 1] };
  const added = withInsertedRateRows(table, [
    { id: "fila-1", index: DEFAULT_RATE_TABLE.length, cells: ["TOPOGRAFÍA", "PLANA", "", "", "", "", ""] },
    { id: "fila-2", index: DEFAULT_RATE_TABLE.length, cells: ["Calificación", "1.0000", "", "", "", "", ""] },
  ]);
  assert.deepEqual(added.rateTable.slice(-2).map((row) => row.cells.slice(0, 2)), [["TOPOGRAFÍA", "PLANA"], ["Calificación", ""]]);
  assert.deepEqual(rateCriteriaOf(added.rateTable).at(-1)!.name, "TOPOGRAFÍA");
  assert.deepEqual(added.ratingColumns, [1, 0, 1, 0, 4, 0, 1, 0], "the others keep their rating");
  const blocks = incomePages(income({ ...added }));
  const printedTable = ensureTableV2(rating(blocks));
  assert.ok(printedTable.schema!.shadedRows!.includes(printedTable.rows.at(-1)!.id));
  // Blank rows first, as «Agregar fila» adds them, then named: in the middle, the ratings after it stay on theirs.
  const middle = withInsertedRateRows(table, [{ id: "fila-3", index: 2, cells: [] }]);
  assert.equal(middle.rateTable[2].cells.every((cell) => cell === ""), true);
  assert.deepEqual(middle.ratingColumns, table.ratingColumns);
});

test("24:37 on a valuation worked on before, his own row that reads «calificación» is shaded, and is not repeated once it counts", () => {
  const value = (text: string) => ({ kind: "value" as const, value: text });
  const extraRows = [
    { id: "suya-1", after: null, last: true, cells: { "col-1": value("TOPOGRAFIA"), "col-2": value("plana") } },
    { id: "suya-2", after: null, last: true, cells: { "col-1": value("calificación"), "col-2": value("1") } },
  ];
  const before = applyTableLayout(rating(incomePages(income())), { extraRows });
  assert.deepEqual(ensureTableV2(before).schema!.shadedRows!.slice(-1), ["suya-2"]);
  // Saved without it, opening it writes it again: the page of before is not taken as the same.
  const stored = ensureTableV2(before);
  const old = { ...stored, schema: { ...stored.schema!, shadedRows: stored.schema!.shadedRows!.slice(0, -1), compact: undefined } } as unknown as TableContent;
  const blocks = incomePages(income());
  const section = { id: "ingresos", blocks: blocks.map((block) => ({ ...block, apartados: block.apartados.map((apartado) => ({ ...apartado, tables: apartado.tables.map((table) => (table.id === old.id ? old : table)) })) })) } as unknown as AppSection;
  const opened = withIncomeBlocks(section, blocks);
  const again = ensureTableV2(rating(opened.blocks));
  assert.ok(again.schema!.shadedRows!.includes("suya-2"));
  assert.equal(again.schema!.compact, true);
  // Counted in the calculation, the row of the calculation takes its place.
  const counted = withInsertedRateRows({ rateTable: DEFAULT_RATE_TABLE, ratingColumns: [1, 0, 1, 0, 4, 0, 1] }, extraRows.map((row) => ({ id: row.id, index: DEFAULT_RATE_TABLE.length, cells: [row.cells["col-1"].value, row.cells["col-2"].value] })));
  assert.equal(counted.rateTable.at(-1)!.key, adoptedRowKey("suya-2"));
  const after = applyTableLayout(rating(incomePages(income({ ...counted }))), { extraRows });
  assert.equal(ensureTableV2(after).rows.length, DEFAULT_RATE_TABLE.length + 2);
});

test("25:28 the approach prints tight, with «Tasa a utilizar» beside «Determinación del valor»", () => {
  const [block] = incomePages(income());
  assert.equal(block.id, INCOME_BLOCK_ID);
  assert.deepEqual(apartadoRows(block).map((row) => row.map((id) => id.split("enfoque-")[1])), [["rentas"], ["deducciones"], ["tasa"], ["tasa-utilizar", "resultado"]]);
  for (const table of tablesOf([block])) assert.equal(ensureTableV2(table).schema?.compact, true, table.title);
  const html = renderToStaticMarkup(createElement(DocumentTable, { variant: "report", table: rating([block]) }));
  assert.match(html, /py-0 /, "the «calificación» rows are thinner");
  assert.match(html, /data-shaded-row=""/);
});

test("23:33 the two tables of deductions have the same columns", () => {
  const blocks = incomePages(income({ deductionsSplit: 5 }));
  const [first, second] = INCOME_CAPTURE.deductions.tables.map((id) => ensureTableV2(tablesOf(blocks).find((table) => table.id === id)!).schema!.columnPresentation!);
  assert.deepEqual(first, second);
});

test("07:21 the income tables show a surface without its area or rent at zero", () => {
  const blocks = incomePages(income({ rentableUnits: [{ description: "Local", area: null, unitRent: null }, { description: "Bodega", area: 100, unitRent: null }] }));
  const units = tablesOf(blocks).find((table) => table.id === INCOME_CAPTURE.units.table)!;
  assert.deepEqual(rowsOf(units), [["Local", "0.00 m²", "$0.00 /m²/mes", "$0.00"], ["Bodega", "100.00 m²", "$0.00 /m²/mes", "$0.00"]]);
});

/* ------------------------------ Subbloques arranged ------------------------------ */

test("25:56 a subbloque of the calculation goes above, below or beside another, and stays when the calculation writes it again", () => {
  const [block] = incomePages(income());
  const id = (key: string) => `${INCOME_BLOCK_ID}-${key}`;
  const keys = (next: Block) => apartadoRows(next).map((row) => row.map((item) => item.split("enfoque-")[1]).join("+")).join(" ");
  const flow = resolveBlockFlowV2(block)!;
  const below = { ...block, blockFlow: placeApartado(flow, id("resultado"), id("tasa-utilizar"), "after") };
  assert.equal(keys(below), "rentas deducciones tasa tasa-utilizar resultado");
  assert.equal(keys({ ...block, blockFlow: keptApartadoFlow(block, below.blockFlow) }), keys(below), "one under another stays, though the calculation puts them side by side");
  const beside = { ...block, blockFlow: placeApartado(flow, id("rentas"), id("deducciones"), "left") };
  assert.equal(keys(beside), "rentas+deducciones tasa tasa-utilizar+resultado");
  assert.equal(placeApartado(beside.blockFlow, id("tasa"), id("rentas"), "right"), beside.blockFlow, "two in a row at most");
  // The calculation's subbloques that come and go keep the arrangement of the others.
  const fewer = { ...block, apartados: block.apartados.filter((apartado) => apartado.id !== id("tasa")) };
  assert.equal(keys({ ...fewer, blockFlow: keptApartadoFlow(fewer, beside.blockFlow) }), "rentas+deducciones tasa-utilizar+resultado");
  assert.equal(keys({ ...block, blockFlow: keptApartadoFlow(block, keptApartadoFlow(fewer, beside.blockFlow)) }), "rentas+deducciones tasa tasa-utilizar+resultado");
  // Nothing arranged in a block the calculation does not arrange: nothing to keep.
  const { blockFlow: _own, ...plain } = block;
  assert.equal(keptApartadoFlow(plain, resolveBlockFlowV2(plain)), undefined);
});

/* ------------------------------ Justification ------------------------------ */

test("20:50 the justification of the factors folds with its arrow, folded until he opens it, and says when it has text", () => {
  const render = (filled: boolean) => renderToStaticMarkup(createElement(FactorJustificationCapture, { readOnly: false, filled, memoryKey: "v1:TERRENO_VENTA" } as Parameters<typeof FactorJustificationCapture>[0], "texto"));
  for (const filled of [false, true]) assert.doesNotMatch(render(filled), /<details[^>]*open=""/);
  assert.match(render(false), /Sin texto/);
  assert.match(render(true), /Tiene texto/);
});

/* ------------------------------ QA of 30 Nov 2026 ------------------------------ */

const unitsTable = (blocks: Block[]) => tablesOf(blocks).find((table) => table.id === INCOME_CAPTURE.units.table)!;
const captionPrints = (table: TableContent) => renderToStaticMarkup(createElement(DocumentTable, { variant: "report", table })).includes("<caption");

test("QA 1: a title he gave a table of rents or deductions prints, the calculation's own does not, and his choice rules", () => {
  const blocks = incomePages(income());
  assert.equal(captionPrints(unitsTable(blocks)), false, "the default title");
  const renamed = editGeneratedTable(unitsTable(blocks), (table) => ({ ...table, title: "Rentas del despacho" }));
  assert.equal(layoutOf(renamed).hideCaption, undefined, "renaming it is not a choice");
  assert.equal(captionPrints(renamed), true);
  // A valuation saved with the pages of before, whose titles always printed.
  const { compact: _compact, captionWhenNamed: _named, hideCaption: _hidden, ...schema } = ensureTableV2(unitsTable(blocks)).schema!;
  const old = applyTableLayout({ ...ensureTableV2(unitsTable(blocks)), schema }, { title: "Rentas del despacho" });
  const section = { id: "ingresos", blocks: blocks.map((block) => ({ ...block, apartados: block.apartados.map((apartado) => ({ ...apartado, tables: apartado.tables.map((table) => (table.id === old.id ? old : table)) })) })) } as unknown as AppSection;
  const opened = unitsTable(withIncomeBlocks(section, blocks).blocks);
  assert.equal(opened.title, "Rentas del despacho");
  assert.equal(captionPrints(opened), true);
  // Named again as the calculation's, it does not print; clicked, what he clicked.
  const back = editGeneratedTable(renamed, (table) => ({ ...table, title: "Renta bruta mensual" }));
  assert.equal(captionPrints(back), false);
  const hide = (table: TableContent, shown: boolean) => editGeneratedTable(table, (item) => setTableCaptionShown(ensureTableV2(item), shown) as unknown as TableContent);
  assert.equal(captionPrints(hide(renamed, false)), false);
  assert.equal(captionPrints(hide(unitsTable(blocks), true)), true);
  assert.equal(captionPrints(editGeneratedTable(hide(unitsTable(blocks), false), (table) => ({ ...table, title: "Otra" }))), true, "hidden already: nothing was clicked");
  assert.equal(captionPrints(editGeneratedTable(hide(hide(unitsTable(blocks), true), false), (table) => ({ ...table, title: "Otra" }))), false, "hidden by him, it stays hidden");
});

test("QA 2: the subbloques of a block printed tight go close, so it fills its page; a page break of his stays", () => {
  const [block] = incomePages(income());
  const items = documentBlockFlowItems({ ...block, sectionLabel: "XII" });
  assert.ok(items.slice(1).every((item) => item.continuesPrevious), "no room of a section between them");
  const broken = documentBlockFlowItems({ ...block, sectionLabel: "XII", apartados: block.apartados.map((apartado, index) => (index === 2 ? { ...apartado, pageBreak: "new-page" as const } : apartado)) });
  const tasa = broken.find((item) => item.startOnNewPage && item.id.includes("tasa"))!;
  assert.equal(tasa.continuesPrevious, undefined);
  // Any other block keeps its room.
  const costsItems = documentBlockFlowItems({ ...printed(costs()).blocks[0], sectionLabel: "IX" });
  assert.equal(costsItems.filter((item) => item.id.startsWith("ap-")).slice(1).some((item) => item.continuesPrevious && !item.id.includes(":")), false);
});

test("QA 4: the indirects taken out are kept as written, do not count, and come back with their rows", () => {
  const rows = [{ concept: "Proyecto", percentage: "5", base: "" }, { concept: "Licencias", percentage: "=2+1", base: "100000" }, { concept: "", percentage: "", base: "" }];
  const out = withoutIndirects({ indirects: rows, columns: DEFAULT_COST_COLUMNS } as never) as unknown as { indirects: typeof rows; columns: CostCalculationDto["columns"] };
  assert.deepEqual(out.indirects, []);
  assert.deepEqual(out.columns!.removedIndirects, rows.slice(0, 2));
  // Saved and opened again.
  const parsed = costInputSchema.parse({ land: DEFAULT_LAND, constructions: [], installations: [], indirects: [], columns: out.columns });
  const stored = costColumnsOf(JSON.parse(JSON.stringify(parsed.columns)));
  assert.deepEqual(stored.removedIndirects, rows.slice(0, 2));
  assert.equal(printed(costs({ columns: stored })).result!.indirects, 0, "they do not count");
  assert.ok(!printed(costs({ columns: stored })).blocks[0].apartados.some((apartado) => apartado.title.startsWith("D)")), "nor print");
  const back = withIndirectsBack({ indirects: [], columns: stored } as never) as unknown as typeof out;
  assert.deepEqual(back.indirects, rows.slice(0, 2).map((row) => ({ ...row, figures: {} })));
  assert.equal(back.columns!.removedIndirects, undefined);
});

test("QA 4: a deleted subbloque keeps his formats and tables for when it is put back, and is neither shown nor printed", () => {
  const blocks = incomePages(income());
  const id = `${INCOME_BLOCK_ID}-tasa-utilizar`;
  const own = { id: "suya", title: "Nota", enabled: true, columns: ["A"], rows: [["x"]] } as unknown as TableContent;
  const deleted = { id: "ingresos", blocks: [{ ...blocks[0], removedApartados: [id], apartados: blocks[0].apartados.map((apartado) => (apartado.id === id ? { ...apartado, enabled: false, tables: [...apartado.tables, own] } : apartado)) }] } as unknown as AppSection;
  const again = withIncomeBlocks(deleted, incomePages(income({ appliedRate: 0.09 }))).blocks[0];
  const kept = again.apartados.find((apartado) => apartado.id === id)!;
  assert.equal(kept.enabled, false);
  assert.ok(kept.tables.some((table) => table.id === "suya"));
  assert.ok(!documentBlockFlowItems({ ...again, sectionLabel: "XII" }).some((item) => renderToStaticMarkup(createElement("div", null, item.node)).includes("TASA A UTILIZAR")));
  const shown = captureDisplayBlocks([again], { blocks: incomeCaptureBlocks(income(), null), placeholderIds: [] });
  assert.ok(!shown[0].block.apartados.some((apartado) => apartado.id === id));
});

test("QA 3: the chart beside the summary of values: the titles of both at the same height", () => {
  const apartado = (id: string, patch: object) => ({ id, title: id, enabled: true, concepts: [{ id: `c-${id}`, label: "Dato", value: "1" }], tables: [], images: [], ...patch });
  const block = {
    id: "conclusion", title: "CONCLUSIÓN", sectionLabel: "XVI", enabled: true, required: false, concepts: [], tables: [], images: [],
    apartados: [apartado("resumen", {}), apartado("grafica", { valueChart: true })],
    blockFlow: { version: 2, rows: [{ id: "par", items: [{ type: "apartado", apartadoId: "resumen" }, { type: "apartado", apartadoId: "grafica" }] }] },
  } as unknown as Block;
  const html = renderToStaticMarkup(createElement("div", null, documentBlockFlowItems(block).at(-1)!.node));
  assert.match(html, /grid items-start gap-4[^>]*grid-template-columns/);
  assert.doesNotMatch(html, /items-center/);
});
