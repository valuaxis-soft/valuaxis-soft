/**
 * What the QA of videos 9.2 and 9.3 (1 Dec 2026) found in the alternative
 * methods, the conclusion boxes, the income approach and the edit lock.
 * Invented data; the methods' figures are the workbook's
 * (docs/fase0/metodologia/04-estructura-conclusion.md).
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

import { captureDisplayBlocks, withTakenBlock } from "../src/features/valuations/calculation/capture-display";
import { arrangeBoxes, printedBoxLines, withOwnBox, withOwnBoxRowChange, withOwnTableBoxes } from "../src/features/valuations/calculation/conclusion-boxes";
import { withOpeningSigners, withSectionSigners } from "../src/features/valuations/calculation/conclusion-document";
import { figureColumn, generatedApartado, generatedBlock, generatedTable, textColumn } from "../src/features/valuations/calculation/generated-content";
import { isPendingSettingsPatch, withPendingSettings } from "../src/features/valuations/calculation/generated-visibility";
import { replaceGeneratedBlocks } from "../src/features/valuations/calculation/market-document";
import { resultFigure } from "../src/features/valuations/components/calculation/income-calculation-panel";
import { defaultResponsibleUserId } from "../src/features/valuations/components/create-valuation-form";
import { refusalText } from "../src/features/edit-lock/edit-lock";
import type { IncomeApproachResult } from "../src/features/valuations/engine/income";
import { blockMetadataFromContent, hydrateBlockMetadata } from "../src/features/valuations/metadata";
import type { AppSection, Block, TableContent } from "../src/features/valuations/model";
import { conclusionesSection } from "../src/features/valuations/sections/conclusiones";
import { buildDocumentTemplate, stripClientDataFromSections } from "../src/features/valuations/services/document-template";
import { isSignatureConcept } from "../src/features/valuations/services/document-signers";
import { blockPrintsNothing } from "../src/features/valuations/services/hidden-content";
import { METHOD_TEMPLATES } from "../src/features/valuations/services/method-templates";
import { ensureTableV2, type TableV2 } from "../src/features/valuations/services/table";
import { getCellDisplayValue, getCellPrintedValue } from "../src/features/valuations/services/table-formula-engine";
import { applyValuationFormulas } from "../src/features/valuations/services/valuation-formulas";

const section = (blocks: Block[]): AppSection => ({ id: "metodosAlternativos", label: "", title: "MÉTODOS ALTERNATIVOS", sourceFile: "", enabled: true, required: false, blocks });
const build = (key: string) => METHOD_TEMPLATES.find((method) => method.key === key)!.build(randomUUID);
const tablesOf = (block: Block) => block.apartados.flatMap((apartado) => apartado.tables).map((table) => ensureTableV2(table));
/** Every formula cell of the block's tables as `read` gives it. */
const formulaCells = (block: Block, read: typeof getCellPrintedValue) => tablesOf(block).flatMap((table) => table.rows.flatMap((row) => table.columns
  .filter((column) => row.cells[column.id]?.kind === "formula")
  .map((column) => read(table, row.id, column.id, new Map(Object.entries(table.formulaResults ?? {}))))));

/* ── A2: a method not filled in prints no «$0.00» ─────────────────── */

test("A2: the cells a method calculates are blank until it is filled in, in the editor and printed; a dictamen concluded before keeps its zeros", () => {
  for (const method of METHOD_TEMPLATES) {
    const [now] = applyValuationFormulas([section([method.build(randomUUID)])]);
    const printed = formulaCells(now.blocks[0], getCellPrintedValue);
    const shown = formulaCells(now.blocks[0], getCellDisplayValue);
    assert.ok(printed.length > 0, method.name);
    assert.deepEqual([...new Set(printed)], [""], `${method.name}: printed`);
    assert.deepEqual([...new Set(shown)], [""], `${method.name}: in the editor`);
    const [before] = applyValuationFormulas([section([method.build(randomUUID)])], { blankAsEmpty: false });
    assert.ok(formulaCells(before.blocks[0], getCellPrintedValue).some((text) => /^\$?0(\.0+)?$|\$0\.00/.test(text)), `${method.name}: concluded before rule 3, its zero`);
  }
});

/** The method's last table filled in («row,column» → text) and its value, as the dictamen reads them. */
function filled(key: string, cells: Record<string, string>) {
  const own = build(key);
  const last = own.apartados.at(-1)!;
  const table = structuredClone(ensureTableV2(last.tables[0])) as TableV2;
  for (const [place, value] of Object.entries(cells)) {
    const [row, column] = place.split(",").map(Number);
    table.rows[row].cells[table.columns[column].id] = { kind: "value", value };
  }
  last.tables = [table as unknown as TableContent];
  const [done] = applyValuationFormulas([section([own])]);
  return { value: done.blocks[0].apartados.at(-1)!.concepts[0].value, cells: formulaCells(done.blocks[0], getCellPrintedValue) };
}

test("A2: filled in, the methods still give the workbook's figures, and a cell with data is never blank", () => {
  const mexicano = filled("mexicano", { "0,0": "1600000", "0,1": "14", "0,2": "30", "0,3": "0.55", "0,4": "0.45" });
  assert.equal(mexicano.value, "805000");
  assert.ok(mexicano.cells.every((text) => text !== ""), mexicano.cells.join());
  assert.equal(filled("marston-agg", { "0,0": "1600000", "0,2": "30", "0,4": "14" }).value, "1290000");
  assert.equal(filled("helio-de-caires", { "0,0": "1600000", "0,1": "14", "0,2": "0.9955", "0,4": "0.48041" }).value, "930000");
  const offers: Array<[string, string]> = [["7600", "1480000"], ["10150", "1350000"], ["6540", "1475000"], ["11400", "1352000"], ["7150", "1450000"]];
  const cells = Object.fromEntries(offers.flatMap(([capacity, price], row) => [[`${row},5`, capacity], [`${row},6`, price], [`${row},9`, "0.5924"]]));
  const capacity = filled("costo-capacidad", { ...cells, "5,5": "8400" });
  assert.equal(capacity.value, "855000");
  assert.equal(capacity.cells.filter((text) => text !== "").length, 10);
});

/* ── A2b: the method's settings travel in a template ──────────────── */

const cellsOf = (table: TableV2, column: number) => table.rows.map((row) => {
  const cell = row.cells[table.columns[column].id];
  return cell?.kind === "value" ? cell.value : "=";
});

test("A2b: a template without data keeps the weights, exponents, residual values and factor tables of the methods, not the property's figures", () => {
  const blocks = METHOD_TEMPLATES.map((method) => method.build(randomUUID));
  // The regression (method 1 of the automobile workbook) comes first.
  const mexicano = blocks[2];
  // The property's figures, typed in the valuation the template is saved from.
  const van = mexicano.apartados.at(-1)!;
  const table = structuredClone(ensureTableV2(van.tables[0])) as TableV2;
  table.rows[0].cells[table.columns[0].id] = { kind: "value", value: "1600000" };
  van.tables = [table as unknown as TableContent];
  const template = buildDocumentTemplate([section(blocks)], { includeImages: false, includeData: false });
  // And a valuation made from it.
  for (const sections of [template.sections, stripClientDataFromSections(template.sections, { includeImages: false, valuationTexts: template.valuationTexts })]) {
    const [, costoCapacidad, mex, ross, marston, helio] = sections[0].blocks;
    const vanTable = tablesOf(mex).at(-1)!;
    assert.deepEqual([cellsOf(vanTable, 0)[0], cellsOf(vanTable, 5)[0], cellsOf(vanTable, 6)[0], cellsOf(vanTable, 7)[0]], ["", "40%", "40%", "20%"]);
    const [fc, fo] = tablesOf(mex);
    assert.deepEqual(cellsOf(fc, 1), ["0.05", "0.15", "0.35", "0.55", "0.90"]);
    assert.deepEqual(cellsOf(fo, 0), ["1 a 6 años", "7 a 12 años", "13 a 18 años", "19 a 24 años", "25 a 30 años"]);
    // Costo-capacidad keeps its rows, the subject's among them, its exponent and its factor.
    const capacity = tablesOf(costoCapacidad)[0];
    assert.deepEqual(cellsOf(capacity, 0), ["C1", "C2", "C3", "C4", "C5", "SUJ"]);
    assert.deepEqual(cellsOf(capacity, 7).slice(0, 5), ["0.6", "0.6", "0.6", "0.6", "0.6"]);
    assert.deepEqual(cellsOf(capacity, 9).slice(0, 5), ["1", "1", "1", "1", "1"]);
    assert.equal(tablesOf(ross).length, 4);
    assert.equal(cellsOf(tablesOf(ross).at(-1)!, 1)[0], "20%");
    assert.deepEqual([cellsOf(tablesOf(marston)[0], 1)[0], cellsOf(tablesOf(marston)[0], 3)[0]], ["10%", "8%"]);
    assert.equal(cellsOf(tablesOf(helio)[0], 3)[2], "0.9955");
    assert.equal(cellsOf(tablesOf(helio).at(-1)!, 5)[0], "20%");
    // Nothing reads a row that is not there: blank, never #REF! nor «$0.00».
    const [computed] = applyValuationFormulas(sections);
    for (const block of computed.blocks) assert.deepEqual([...new Set(formulaCells(block, getCellPrintedValue))], [""], block.title);
  }
});

/* ── A3: the unrounded value of the income approach ───────────────── */

test("A3: «Valor sin redondear» shows money in the editor, as it prints; the rate stays a rate", () => {
  const result = { grossMonthlyRent: 15000, deductionsRate: 0, netMonthlyRent: 15000, netAnnualRent: 180000, appliedRate: 0.1, unroundedValue: 1800000 } as IncomeApproachResult;
  assert.equal(resultFigure("sin-redondeo", result, 15000), (1800000).toLocaleString("es-MX", { style: "currency", currency: "MXN" }));
  assert.match(resultFigure("sin-redondeo", result, 15000) ?? "", /^\$1,800,000\.00$/);
  assert.equal(resultFigure("tasa", result, 15000), "10.0000 %");
  assert.equal(resultFigure("neta-anual", result, 15000), "$180,000.00");
  assert.equal(resultFigure("bruta", null, 15000), "$15,000.00");
  assert.equal(resultFigure("sin-redondeo", null, null), null);
});

/* ── A6: an empty conclusion box prints nothing ───────────────────── */

test("A6: a box with no row with a name or a figure prints no frame; the editor still has it to fill in", () => {
  const table: TableV2 = { id: "t", title: "", version: 2, columns: [{ id: "c1", name: "A" }], rows: [{ id: "r1", cells: { c1: { kind: "value", value: "1" } } }], enabled: true, schema: { zones: [] } };
  const added = withOwnTableBoxes(table, (layout) => withOwnBox(layout, "bottom").layout);
  const arranged = arrangeBoxes(added);
  assert.equal(arranged.lines.flatMap((line) => line.boxes).length, 1, "the editor shows it");
  assert.equal(printedBoxLines(arranged, "bottom").length, 0, "nothing printed");
  // A row with a name prints, with its box.
  const key = arranged.lines[0].boxes[0].rows[0].key;
  const named = withOwnTableBoxes(added, (layout) => withOwnBoxRowChange(layout, key, { label: "Dato inventado:" }));
  assert.deepEqual(printedBoxLines(arrangeBoxes(named), "bottom").flatMap((line) => line.boxes.flatMap((box) => box.rows.map((row) => row.label))), ["Dato inventado:"]);
  // A formula of empty cells is no figure: printed with the text the dictamen gives it, the row goes.
  assert.equal(printedBoxLines(arranged, "bottom", () => "").length, 0);
});

/* ── A8: details of the lock, opening and a new valuation ─────────── */

test("A8a: the refusal of the lock ends with one period after «p.m.»", () => {
  const holder = { name: "Ana Inventada", since: "2026-12-01T00:05:00.000Z", sameUser: false, device: "" };
  const text = refusalText("AVALUO", holder, new Date("2026-12-01T01:00:00.000Z"));
  assert.match(text, /p\.\s?m\.$/);
  assert.doesNotMatch(text, /\.\.$/);
  assert.doesNotMatch(refusalText("AVALUO", { ...holder, sameUser: true }, new Date("2026-12-01T01:00:00.000Z")), /\.\.$/);
});

test("A8b: a valuation without signers made from a template opens as the editor keeps it: nothing pending", () => {
  // The template leaves the signature blank; the editor writes «Firma pendiente» in it.
  const blank: AppSection = {
    ...structuredClone(conclusionesSection),
    blocks: conclusionesSection.blocks.map((block) => ({ ...block, apartados: block.apartados.map((apartado) => ({ ...apartado, concepts: apartado.concepts.map((concept) => (isSignatureConcept(concept) ? { ...concept, value: "" } : concept)) })) })),
  };
  const opened = withOpeningSigners([blank], []);
  assert.notEqual(opened[0], blank);
  assert.equal(withSectionSigners(opened[0], []), opened[0], "the sync of the editor finds nothing to change");
});

test("A8c: «Usuario responsable» proposes who creates the valuation", () => {
  const users = [{ id: 1, label: "Administrador inventado" }, { id: 7, label: "Valuador inventado" }];
  assert.equal(defaultResponsibleUserId(users, 7), "7");
  assert.equal(defaultResponsibleUserId(users, 99), "1", "not one of the firm's: the first");
  assert.equal(defaultResponsibleUserId(users, null), "1");
  assert.equal(defaultResponsibleUserId([], 7), "");
});

/* ── Huecos: a pending block has the controls of any block ────────── */

const P = "motor-prueba-enfoque";
const pendingWritten = (value = "1") => generatedBlock(P, "ENFOQUE DE PRUEBA", {
  apartados: [generatedApartado(`${P}-uno`, "PRIMERO", { tables: [generatedTable(`${P}-tabla-uno`, "uno", [textColumn("Dato"), figureColumn("Cifra")], [["uno", value]])] })],
});
const own: Block = { id: "propio", title: "BLOQUE PROPIO", sectionLabel: "", enabled: true, required: false, concepts: [{ id: "c", label: "Dato", value: "inventado", enabled: true }], apartados: [], tables: [], images: [] };
const incomeSection = (blocks: Block[], extra: Partial<AppSection> = {}): AppSection => ({ id: "ingresos", label: "XI", title: "INGRESOS", sourceFile: "", enabled: true, required: false, blocks, ...extra });
const writeIn = (section: AppSection, blocks: Block[]) => replaceGeneratedBlocks(section, (block) => block.id.startsWith("motor-prueba"), blocks);

test("Hueco a: a pending block moved or added to is taken into the document where it shows, prints nothing, and its first result keeps what was added", () => {
  const section = incomeSection([own], { pendingBlocks: withPendingSettings(undefined, P, { title: "MI ENFOQUE" }) });
  const display = captureDisplayBlocks(section.blocks, { blocks: [pendingWritten()], placeholderIds: [] }, section.pendingBlocks);
  assert.deepEqual(display.map((item) => [item.block.id, item.pending]), [[P, true], ["propio", false]]);
  const taken = withTakenBlock(section, display, P)!;
  assert.deepEqual(taken.blocks.map((block) => block.id), [P, "propio"], "where the editor shows it");
  assert.equal(taken.blocks[0].awaitingCalculation, true);
  assert.equal(taken.blocks[0].title, "MI ENFOQUE", "with what was set on it before");
  assert.equal(taken.pendingBlocks, undefined);
  assert.equal(withTakenBlock({ ...section, ...taken }, display, P), null, "once");
  // It prints nothing and takes no number while it waits.
  assert.equal(blockPrintsNothing(taken.blocks[0]), true);
  // Something of the appraiser's added to it, and moved after the other block.
  const withOwn: Block = { ...taken.blocks[0], apartados: [...taken.blocks[0].apartados, { id: "mio-1", title: "MI SUBBLOQUE", enabled: true, concepts: [{ id: "n", label: "Nota", value: "inventada", enabled: true }], tables: [], images: [] }] };
  const moved = incomeSection([own, withOwn]);
  // Recalculated without a result yet: it stays as he left it.
  assert.equal(writeIn(moved, []), moved);
  // Its first result: the calculation's figures with what he added, and it prints.
  const first = writeIn(moved, [pendingWritten("2")]);
  const block = first.blocks.find((item) => item.id === P)!;
  assert.equal(block.awaitingCalculation, undefined);
  assert.equal(blockPrintsNothing(block), false);
  assert.deepEqual(block.apartados.map((apartado) => apartado.title), ["PRIMERO", "MI SUBBLOQUE"]);
  assert.match(JSON.stringify(block.apartados[0].tables), /"2"/);
  // Saved and read back, it still waits.
  const back = hydrateBlockMetadata(JSON.parse(JSON.stringify(blockMetadataFromContent({ enabled: true, awaitingCalculation: true }))));
  assert.equal(back.awaitingCalculation, true);
  assert.equal("awaitingCalculation" in blockMetadataFromContent({ enabled: true }), false);
});

test("Hueco a: its titles, what it hides and how it prints stay settings of the pending block; anything else takes it", () => {
  assert.equal(isPendingSettingsPatch({ title: "X" }), true);
  assert.equal(isPendingSettingsPatch({ ownTitles: {}, apartados: [] }), true, "a subbloque renamed");
  assert.equal(isPendingSettingsPatch({ hiddenTables: ["t"], tables: [] }), true, "a table hidden");
  assert.equal(isPendingSettingsPatch({ blockFlow: { version: 2, rows: [] } }), false, "its subbloques arranged");
  assert.equal(isPendingSettingsPatch({ apartados: [] }), false, "a subbloque's format");
  assert.equal(isPendingSettingsPatch({ concepts: [] }), false);
});
