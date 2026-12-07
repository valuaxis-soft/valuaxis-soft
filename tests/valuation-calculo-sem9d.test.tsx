/**
 * Videos 9.16 and 9.17 (6 Dec 2026), the calculation: every figure the
 * calculation writes is open to be typed over (9.17.1, «todo editable»), the
 * figure written replaces the system's formula with a mark, what follows is
 * calculated with it, and emptied it is the system's again. The calculation
 * warns, never locks.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { withBoxRowTransferred } from "../src/features/valuations/calculation/box-transfer";
import { arrangeBoxes, boxRowReferenceId, namedBoxRows, withBoxRowTyped, withOwnTableBoxes } from "../src/features/valuations/calculation/conclusion-boxes";
import { machineryCostBlocks, machineryMarketBlocks, machineryMarketTableId } from "../src/features/valuations/calculation/machinery-document";
import { captureDisplayBlocks } from "../src/features/valuations/calculation/capture-display";
import { duplicateContentItem } from "../src/features/valuations/services/structure-transfer";
import { tableContextMenu } from "../src/features/valuations/services/table-context-menu";
import { figureColumn, generatedTable, moneyColumn, resultantColumn, textColumn } from "../src/features/valuations/calculation/generated-content";
import { editGeneratedTable, layoutOf, sourceOf, applyTableLayout } from "../src/features/valuations/calculation/generated-table-layout";
import { toMachineryCostEngineInput, toMachineryMarketEngineInput } from "../src/features/valuations/calculation/machinery-types";
import { machineryInputSchema } from "../src/features/valuations/calculation/machinery-schemas";
import { computeMachineryCost, computeMachineryMarket } from "../src/features/valuations/engine/machinery";
import { createConclusionBoxes } from "../src/features/valuations/components/workspace/model/content-factories";
import { boxRowText } from "../src/features/valuations/services/box-row-text";
import { evaluateTableFormulas } from "../src/features/valuations/services/table-formula-engine";
import { applyValuationFormulas } from "../src/features/valuations/services/valuation-formulas";
import { DocumentTable } from "../src/features/valuations/components/document-table";
import { PrintVersionProvider } from "../src/features/valuations/components/print-version-context";
import { DocumentParagraph } from "../src/features/valuations/components/document-paragraph";
import type { AppSection, Block, Concept, TableContent } from "../src/features/valuations/model";
import { DEFAULT_FORMULA_DISPLAY } from "../src/features/valuations/services/formula-notation";
import { labelGuideColumns } from "../src/features/valuations/services/concept-presentation";
import { BOX_SHADOW_COLOR } from "../src/features/valuations/services/document-palette";
import { conceptPrints } from "../src/features/valuations/services/hidden-content";
import { CURRENT_PRINT_VERSION, printsWith } from "../src/features/valuations/services/print-version";
import { ensureTableV2, type TableSummaryBox, type TableV2 } from "../src/features/valuations/services/table";
import { workbookCost, workbookMarket } from "./machinery-workbook.fixture";

const close = (actual: number, expected: number, label: string) => assert.ok(Math.abs(actual - expected) < 1e-6, `${label}: ${actual} ≠ ${expected}`);

const costOf = (cost: typeof workbookCost) => {
  const input = toMachineryCostEngineInput(cost);
  assert.ok(input.ok);
  return computeMachineryCost(input.input);
};

test("9.17.1: a figure of the machinery cost typed over is what the calculation follows with", () => {
  const plain = costOf(workbookCost);
  // The book: 65,000 × 17.65 = 1,147,250; installed × 1.09.
  close(plain.item.newReplacementValue, 1_147_250, "V.R.N. unitario");
  const typed = costOf({ ...workbookCost, item: { ...workbookCost.item, figures: { newReplacementValue: 1_000_000 } } });
  close(typed.item.newReplacementValue, 1_000_000, "V.R.N. unitario escrito");
  close(typed.item.installedValue, 1_090_000, "V.R.N. instalado sigue con la cifra escrita");
  assert.ok(typed.physicalValue < plain.physicalValue);
  // The physical value written over is the one concluded.
  const physical = costOf({ ...workbookCost, figures: { physicalValue: 950_000 } });
  close(physical.physicalValue, 950_000, "valor físico escrito");
  // An attachment's FEd typed over.
  const attachment = workbookCost.attachments[0];
  const fed = costOf({ ...workbookCost, attachments: [{ ...attachment, figures: { ageFactor: 0.9 } }, ...workbookCost.attachments.slice(1)] });
  close(fed.attachments[0].ageFactor, 0.9, "FEd del aditamento escrito");
});

test("9.17.1: the figures written are saved with the cost and nothing else is accepted", () => {
  const ok = machineryInputSchema.safeParse({ cost: { ...workbookCost, item: { ...workbookCost.item, figures: { newReplacementValue: 1_000_000 } }, figures: { physicalValue: 950_000 } } });
  assert.ok(ok.success, JSON.stringify(ok.error?.issues));
  const bad = machineryInputSchema.safeParse({ cost: { ...workbookCost, item: { ...workbookCost.item, figures: { anything: 1 } } } });
  assert.equal(bad.success, false);
});

const TABLE_ID = "motor-costos-tabla-construcciones-valores";
const written = () =>
  generatedTable(TABLE_ID, "Valores de las construcciones",
    [figureColumn("Ref."), textColumn("Tipo"), figureColumn("Cons.", { group: "Factores" }), resultantColumn("FRe", "Factores"), moneyColumn("Valor parcial")],
    [["T-1", "Casa", "1.00", "0.72", "$ 1,200,000.00"]],
    { rowKeys: ["T-1"] });
const edit = (table: TableContent, change: (table: TableV2) => TableV2) =>
  editGeneratedTable(table, (current) => ({ ...change(ensureTableV2(current)), version: 2 }) as unknown as TableContent);

test("9.17.1: a gray figure of a calculation's table typed over stays marked, survives recalculating and its emptied cell is the system's again", () => {
  const table = written();
  const fre = ensureTableV2(table).columns.find((column) => column.name === "FRe")!.id;
  const row = ensureTableV2(table).rows[0].id;
  const typed = edit(table, (v2) => ({ ...v2, rows: v2.rows.map((each) => ({ ...each, cells: { ...each.cells, [fre]: { kind: "value", value: "0.65", typedOver: true } } })) }));
  const cell = ensureTableV2(typed).rows[0].cells[fre] as { value: string; typedOver?: true };
  assert.equal(cell.value, "0.65");
  assert.equal(cell.typedOver, true);
  assert.deepEqual(Object.keys(layoutOf(typed).cellValues ?? {}), [`${row}:${fre}`]);
  // The calculation writes the table again: the figure written stays.
  const again = applyTableLayout(sourceOf(typed), layoutOf(typed));
  assert.equal((ensureTableV2(again).rows[0].cells[fre] as { value: string }).value, "0.65");
  // Without the mark (the editor's «Fórmula del sistema»), it is the calculation's.
  const back = edit(typed, (v2) => ({ ...v2, rows: v2.rows.map((each) => ({ ...each, cells: { ...each.cells, [fre]: sourceOf(typed).rows[0].cells[fre] } })) }));
  assert.equal((ensureTableV2(back).rows[0].cells[fre] as { value: string }).value, "0.72");
  assert.equal(layoutOf(back).cellValues, undefined);
});

test("9.16.5: a formula written only for its legend prints the legend and nothing in the formula's place", () => {
  const concept: Concept = { id: "f-1", label: "", value: "", type: "paragraph", formulaDisplay: { ...DEFAULT_FORMULA_DISPLAY, legend: "t0 = Instante inicial\nD0 = 1" } };
  assert.equal(conceptPrints(concept), true);
  const html = renderToStaticMarkup(<DocumentParagraph concept={concept} />);
  assert.match(html, /Instante inicial/);
  assert.doesNotMatch(html, /<math/, "no formula, no stray «.»");
  // Empty without a legend it still prints nothing.
  assert.equal(conceptPrints({ ...concept, formulaDisplay: DEFAULT_FORMULA_DISPLAY }), false);
});

test("9.16.2: from print rule 6 a concept's label takes at most half of its column; a dictamen concluded before keeps its guide", () => {
  assert.equal(labelGuideColumns(240), "240px minmax(0, 1fr)");
  assert.equal(labelGuideColumns(240, { roomForValue: true }), "min(240px, 50%) minmax(0, 1fr)");
  assert.equal(labelGuideColumns(60, { roomForValue: true }), "minmax(min(60px, 50%), min-content) minmax(0, 1fr)");
  assert.equal(CURRENT_PRINT_VERSION, 6);
  assert.equal(printsWith(5, 6), false);
});

test("9.17.9: «Con sombra» prints the darker shadow from print rule 6; a dictamen concluded before keeps the light one", () => {
  const boxes: TableSummaryBox[] = [{ id: "valor", position: "bottom", align: "end", rows: [{ id: "valor", label: "VALOR COMPARATIVO DE MERCADO:", value: "$ 690,000.00", emphasis: "strong" }] }];
  const table = ensureTableV2(generatedTable("motor-x", "Tabla", [textColumn("Concepto"), moneyColumn("Valor")], [["a", "$ 10.00"]], { summaryBoxes: boxes }) as TableContent);
  const shadowed = { ...table, schema: { ...table.schema!, ownBoxes: { boxStyle: { relief: "shadow" as const } } } };
  const print = (version: number) => renderToStaticMarkup(<PrintVersionProvider version={version}><DocumentTable variant="report" table={shadowed as unknown as TableContent} /></PrintVersionProvider>);
  assert.ok(print(6).includes("box-shadow:2px 2px 0 color-mix(in srgb, var(--doc-rule, #A9BCD6) 55%, #1a1a1a)"));
  assert.ok(BOX_SHADOW_COLOR.startsWith("color-mix("));
  const before = print(5);
  assert.match(before, /shadow-\[2px_2px_0_var\(--doc-rule,#A9BCD6\)\]/);
  assert.doesNotMatch(before, /color-mix/);
});

test("9.17.6: a row the calculation writes goes to another group as a row that reads it, with its look", () => {
  const input = toMachineryMarketEngineInput(workbookMarket);
  assert.ok(input.ok);
  const blocks = machineryMarketBlocks(workbookMarket, workbookCost.item, computeMachineryMarket(input.input), { capture: true });
  const calculated = blocks.flatMap((block) => [block, ...block.apartados]).flatMap((container) => container.tables).find((table) => table.id === machineryMarketTableId("homologacion"))!;
  const free = withOwnTableBoxes(ensureTableV2({ ...createConclusionBoxes(), id: "grupo-2" }), (layout) => ({ ...layout, boxRows: { "recuadro-1": { extra: [{ id: "propio-1", label: "", value: "" }] } } }));
  const block = { id: "b-libre", title: "", sectionLabel: "", enabled: true, required: false, concepts: [], tables: [free as unknown as TableContent], images: [], apartados: [] } as unknown as Block;
  const section = { id: "mercadoVenta", label: "", title: "", sourceFile: "", enabled: true, required: false, blocks: [...blocks, block] } as AppSection;
  const next = withBoxRowTransferred([section], { fromTable: calculated.id, rowKey: "valor.valor", toTable: "grupo-2", toBox: "recuadro-1", calculated: true });
  assert.ok(next, "it goes");
  const target = ensureTableV2(next[0].blocks.at(-1)!.tables[0]);
  const arrived = arrangeBoxes(target).lines[0].boxes[0].rows.find((row) => row.label.startsWith("VALOR COMPARATIVO DE MERCADO"))!;
  assert.ok(arrived);
  assert.deepEqual(arrived.cell, { kind: "formula", formula: { expression: { type: "operand", operand: { type: "concept", conceptId: boxRowReferenceId(calculated.id, "valor.valor") } } } });
  const shown = arrangeBoxes(ensureTableV2(calculated)).lines.flatMap((line) => line.boxes.flatMap((box) => box.rows)).find((row) => row.key === "valor.valor")!;
  assert.deepEqual(arrived.style, shown.style, "it looks as it did");
  // What it reads is the calculation's figure.
  const computed = applyValuationFormulas(next);
  const after = ensureTableV2(computed[0].blocks.at(-1)!.tables[0]);
  const read = arrangeBoxes(after).lines[0].boxes[0].rows.find((row) => row.key === arrived.key)!;
  assert.equal(boxRowText(after, read, evaluateTableFormulas(after)).replace(/[^\d.]/g, ""), shown.value.replace(/[^\d.]/g, ""));
  // The calculation's table is not changed here: its boxes' editor hides the row there, as its eye does.
  assert.deepEqual(next[0].blocks[0], section.blocks[0]);
});

test("9.16.14: «Duplicar» of a table the calculation writes makes one of his own, editable, with what it shows", () => {
  const blocks = machineryCostBlocks(workbookCost, costOf(workbookCost), { structure: true });
  const section = { id: "costos", label: "", title: "", sourceFile: "", enabled: true, required: false, blocks } as AppSection;
  const apartado = blocks[0].apartados.find((item) => item.tables.some((table) => table.id.endsWith("tabla-cotizacion")))!;
  const source = apartado.tables.find((table) => table.id.endsWith("tabla-cotizacion"))!;
  const result = duplicateContentItem([section], { sectionId: "costos", blockId: blocks[0].id, apartadoId: apartado.id }, { type: "table", id: source.id });
  assert.ok(result.changed, "it is duplicated, not refused");
  const after = result.sections[0].blocks[0].apartados.find((item) => item.id === apartado.id)!;
  const copy = ensureTableV2(after.tables.find((table) => table.id !== source.id && !apartado.tables.some((item) => item.id === table.id))!);
  // His: a table id of his own, nothing of the calculation's (not a plain grid, not generated, not captured).
  assert.ok(!copy.id.startsWith("motor-"), copy.id);
  assert.equal(copy.schema?.plain, undefined);
  assert.equal(copy.schema?.generated, undefined);
  assert.equal(copy.schema?.capture, undefined);
  // With the marks the calculation printed, right after the table it copies.
  assert.match(JSON.stringify(copy.rows), /Nuevo Igual \( ?X ?\)/i);
  const order = after.contentLayout!.rows.flatMap((row) => row.columns.flatMap((column) => column.items.map((item) => item.id)));
  assert.equal(order.indexOf(copy.id), order.indexOf(source.id) + 1);
  // And the editor shows it while the calculation is captured: the copy is in the subbloque it was made in.
  const live = machineryCostBlocks(workbookCost, costOf(workbookCost), { capture: true });
  const shown = captureDisplayBlocks(result.sections[0].blocks, { blocks: live, placeholderIds: [] })[0].block.apartados.find((item) => item.id === apartado.id)!;
  assert.ok(shown.tables.some((table) => table.id === copy.id));
  // The calculation's own table is not changed.
  assert.deepEqual(blocks[0].apartados.find((item) => item.id === apartado.id)!.tables.find((table) => table.id === source.id), source);
});

test("9.16.14: «Casilla ( X ) / ( )» is in the cell menu of any table, his own and the calculation's he can write", () => {
  const items = (kind: "editable" | "capture") => tableContextMenu(kind, { kind: "cell", editable: true, hasFormula: false, canPaste: true, canInsertRow: true, canInsertColumn: true, canDeleteColumn: true, canDeleteRow: true }).flat();
  assert.equal(items("editable").find((item) => item.action === "check-box")?.label, "Casilla ( X ) / ( )");
  assert.equal(items("editable").find((item) => item.action === "check-box")?.disabled, undefined);
  assert.ok(items("capture").some((item) => item.action === "check-box"));
  const several = tableContextMenu("editable", { kind: "cell", editable: true, hasFormula: false, canPaste: true, canInsertRow: true, canInsertColumn: true, canDeleteColumn: true, canDeleteRow: true, selected: 3 }).flat();
  assert.equal(several.find((item) => item.action === "check-box")?.label, "Casilla ( X ) / ( ) (3 celdas)");
});

test("9.17.1: a figure the calculation writes in a box is typed over, read by what refers to it, printed, and emptied is the system's again", () => {
  const input = toMachineryMarketEngineInput(workbookMarket);
  assert.ok(input.ok);
  const blocks = machineryMarketBlocks(workbookMarket, workbookCost.item, computeMachineryMarket(input.input), {});
  const calculated = ensureTableV2(blocks.flatMap((block) => [block, ...block.apartados]).flatMap((container) => container.tables).find((table) => table.id === machineryMarketTableId("homologacion"))!);
  const rowOf = (table: TableV2) => arrangeBoxes(table).lines.flatMap((line) => line.boxes.flatMap((box) => box.rows)).find((row) => row.key === "valor.valor")!;
  const system = rowOf(calculated);
  assert.equal(system.typedOver, undefined);
  const typed = applyTableLayout(sourceOf(calculated), withBoxRowTyped(layoutOf(calculated), "valor.valor", "$1,000,000.00"));
  const row = rowOf(ensureTableV2(typed));
  assert.equal(row.value, "$1,000,000.00");
  assert.equal(row.typedOver, true);
  // What reads the row reads the appraiser's figure.
  assert.equal(namedBoxRows(ensureTableV2(typed)).find((item) => item.id === boxRowReferenceId(calculated.id, "valor.valor"))!.value, "$1,000,000.00");
  // It prints as written.
  const html = renderToStaticMarkup(<PrintVersionProvider version={CURRENT_PRINT_VERSION}><DocumentTable table={typed} /></PrintVersionProvider>);
  assert.match(html, /1,000,000\.00/);
  // Emptied, the calculation's figure is back and nothing of his stays.
  const back = applyTableLayout(sourceOf(typed), withBoxRowTyped(layoutOf(typed), "valor.valor", ""));
  assert.equal(rowOf(ensureTableV2(back)).value, system.value);
  assert.equal(layoutOf(back).boxes?.typed, undefined);
});
