/**
 * Video 10.6 of Álvaro (8 Dec 2026, 00:17): «a las tablas también… la opción
 * de iniciar en siguiente página». Every table (his own, the calculation's,
 * the capture, the boxes alone) can start on the next page of the dictamen;
 * without it, it prints as always. Every datum is invented.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { costDocumentBlocks } from "../src/features/valuations/calculation/cost-document";
import {
  DEFAULT_COST_COLUMNS,
  DEFAULT_LAND,
  costEngineConfig,
  emptyConstruction,
  emptyInstallation,
  toCostEngineInput,
  type CostCalculationDto,
} from "../src/features/valuations/calculation/cost-types";
import { applyTableLayout, editGeneratedTable, layoutOf } from "../src/features/valuations/calculation/generated-table-layout";
import { documentBlockFlowItems } from "../src/features/valuations/components/document-block-renderer";
import { splitMeasuredDocumentFlowItems, type DocumentFlowItem } from "../src/features/valuations/components/document-preview-page";
import { TablePageBreakControl } from "../src/features/valuations/components/editor/table-format-control";
import { createConclusionBoxes, createTable, valueBoxesTitle } from "../src/features/valuations/components/workspace/model/content-factories";
import { computeCostApproach } from "../src/features/valuations/engine/costs";
import { Trace } from "../src/features/valuations/engine/trace";
import type { Apartado, Block, TableContent } from "../src/features/valuations/model";
import {
  ensureTableV2,
  setTableStartsOnNewPage,
  setTablePrintLayout,
  tablePrintLayout,
  tableStartsOnNewPage,
  type TableV2,
} from "../src/features/valuations/services/table";
import { withTableFormatGroup } from "../src/features/valuations/services/table-context-menu";

const asContent = (table: TableV2) => table as unknown as TableContent;
const breaking = (table: TableContent) => asContent(setTableStartsOnNewPage(ensureTableV2(table), true));

/* ── The choice, in the table's JSON ── */

test("10.6 00:17: «Iniciar en nueva página» is kept in the table and taken off leaves it as it was", () => {
  const table = ensureTableV2(createTable());
  assert.equal(tableStartsOnNewPage(table), false);
  const on = setTableStartsOnNewPage(table, true);
  assert.equal(on.schema?.startOnNewPage, true);
  assert.equal(tableStartsOnNewPage(on), true);
  // Other choices of «Formato de la tabla» keep it, and it keeps them.
  const spaced = setTablePrintLayout(on, { spacingBefore: 12 });
  assert.deepEqual(tablePrintLayout(spaced), { spacingBefore: 12, startOnNewPage: true });
  const off = setTableStartsOnNewPage(spaced, false);
  assert.equal("startOnNewPage" in (off.schema ?? {}), false, "off is not stored");
  assert.deepEqual(tablePrintLayout(setTableStartsOnNewPage(table, false)), tablePrintLayout(table));
});

test("10.6 00:17: the right click on a table offers it checked, as «Mostrar el título en el dictamen»", () => {
  const item = (startsOnNewPage: boolean) => withTableFormatGroup([], { captionShown: true, startsOnNewPage }).at(-1)!.find((entry) => entry.action === "table-page-break")!;
  const off = item(false);
  assert.deepEqual([off.action, off.label, off.checked], ["table-page-break", "Iniciar en nueva página", false]);
  const on = item(true);
  assert.equal(on.checked, true);
});

test("10.6 00:17: the table's toolbar has the same «Salto de página» control as a block, with the choices of a table", () => {
  const html = (table: TableV2) => renderToStaticMarkup(createElement(TablePageBreakControl, { table, readOnly: false, onChange: () => undefined }));
  const table = ensureTableV2(createTable());
  assert.match(html(table), /data-structural-action="pageBreak"/);
  assert.match(html(table), /aria-label="Salto de página de la tabla: automático"/);
  const chosen = html(setTableStartsOnNewPage(table, true));
  assert.match(chosen, /aria-label="Salto de página de la tabla: iniciar en nueva página"/);
  assert.match(chosen, /data-page-break="new-page"/);
});

/* ── The calculation's tables keep it when it writes them again ── */

const construction = { ...emptyConstruction(0), description: "Casa inventada", area: 120, age: 6, usefulLife: 80, conservation: 0.95, conservationState: "Normal" };
const installation = (index: number) => ({ ...emptyInstallation(index), description: `Instalación ${index + 1}`, unit: "Lote", quantity: 1, age: 6, usefulLife: 20, conservation: 0.95, unitReplacementCost: 10_000 + index });
const costs = (installations = 9): CostCalculationDto => ({
  land: { ...DEFAULT_LAND, subjectArea: 300, unitValue: 9_000 },
  types: [construction],
  constructions: [construction],
  installations: Array.from({ length: installations }, (_, index) => installation(index)),
  indirects: [],
  columns: DEFAULT_COST_COLUMNS,
  market: { adoptedUnitValue: null, subjectArea: null, baseArea: null },
  configured: true,
  typesCaptured: true,
  locked: false,
});
function costBlock(calculation = costs()): Block {
  const input = toCostEngineInput(calculation);
  const trace = new Trace();
  const result = input.ok ? computeCostApproach(input.input, costEngineConfig(calculation), trace) : null;
  return { ...costDocumentBlocks(calculation, result, input.ok ? trace : null)[0], sectionLabel: "IX" };
}
const installationsOf = (block: Block) => block.apartados.find((apartado) => apartado.title.startsWith("C)"))!;
const withApartado = (block: Block, id: string, change: (apartado: Apartado) => Apartado): Block => ({
  ...block,
  apartados: block.apartados.map((apartado) => (apartado.id === id ? change(apartado) : apartado)),
});
const flags = (items: DocumentFlowItem[]) => items.map((item) => [item.id, Boolean(item.startOnNewPage), Boolean(item.keepWithNext), Boolean(item.continuesPrevious)]);

test("10.6 00:42: C) of the cost approach set to start on a new page prints so, and keeps it when the calculation writes it again", () => {
  const block = costBlock();
  const c = installationsOf(block);
  const [table] = c.tables;
  const edited = editGeneratedTable(table, breaking);
  assert.equal(layoutOf(edited).startOnNewPage, true, "kept in the layout of the calculation's table");
  // Written again with another installation: the choice stays.
  const again = installationsOf(costBlock(costs(10))).tables[0];
  const rewritten = applyTableLayout(again, layoutOf(edited));
  assert.equal(tableStartsOnNewPage(ensureTableV2(rewritten)), true);

  const before = documentBlockFlowItems(block);
  const after = documentBlockFlowItems(withApartado(block, c.id, (apartado) => ({ ...apartado, tables: [rewritten, ...apartado.tables.slice(1)] })));
  const changed = flags(after).filter((flag, index) => JSON.stringify(flag) !== JSON.stringify(flags(before)[index]));
  // Only the item of C), with its title, starts a page; everything else as it was.
  assert.equal(changed.length, 1);
  assert.match(String(changed[0][0]), /^ap-/);
  assert.equal(changed[0][1], true);
  assert.equal(after.length, before.length);
});

test("10.6: a table without the choice prints exactly as before (a concluded dictamen does not change)", () => {
  const block = costBlock();
  const same = documentBlockFlowItems(block);
  assert.deepEqual(flags(same), flags(documentBlockFlowItems(structuredClone(block))));
  assert.ok(!flags(same).some(([id, starts]) => starts && String(id) !== `${block.id}:title`));
});

/* ── Own tables, boxes alone, and the title kept with it ── */

/** A table of his own with something written, so it prints. */
function writtenTable(): TableContent {
  const table = ensureTableV2(createTable());
  const [first] = table.columns;
  return asContent({ ...table, rows: table.rows.map((row) => ({ ...row, cells: { ...row.cells, [first.id]: { kind: "value", value: "Partida inventada" } } })) });
}
/** «Recuadro de valores» alone with a row written. */
function writtenBoxes(): TableContent {
  const boxes = ensureTableV2(createConclusionBoxes());
  const own = boxes.schema!.ownBoxes!;
  return asContent({ ...boxes, schema: { ...boxes.schema!, ownBoxes: { ...own, boxRows: { "recuadro-1": { extra: [{ id: "propio-1", label: "Total:", value: "$ 100.00" }] } } } } });
}

/** A block of his own: a concept (unless `concepts` says otherwise) and the tables, each on a row of its own. */
const ownBlock = (tables: TableContent[], extra: Partial<Block> = {}): Block => {
  const concepts = extra.concepts ?? [{ id: "c1", label: "Dato", value: "1", enabled: true }];
  const row = (id: string, type: "concept" | "table", itemId: string) => ({ id, columns: [{ id: `col-${id}`, items: [{ type, id: itemId }] }] });
  return {
    id: "propio", title: "BLOQUE PROPIO", sectionLabel: "", enabled: true, required: false,
    concepts, apartados: [], tables, images: [],
    contentLayout: {
      version: 2,
      rows: [...concepts.map((concept) => row(`r-${concept.id}`, "concept", concept.id)), ...tables.map((table) => row(`r-${table.id}`, "table", table.id))],
    },
    ...extra,
  } as Block;
};

test("10.6: a table of the appraiser's own starts its row on a new page; the boxes alone too", () => {
  const table = writtenTable();
  const boxes = writtenBoxes();
  const plain = documentBlockFlowItems(ownBlock([table, boxes]));
  assert.deepEqual(plain.map((item) => Boolean(item.startOnNewPage)), plain.map(() => false));
  const own = documentBlockFlowItems(ownBlock([breaking(table), boxes]));
  const ownRow = own.findIndex((item) => item.startOnNewPage);
  assert.ok(ownRow > 1, "the row of the table, after the title and the concept");
  const boxed = documentBlockFlowItems(ownBlock([table, breaking(boxes)]));
  assert.ok(boxed.findIndex((item) => item.startOnNewPage) > ownRow, "the row of the boxes, after the table");
});

test("10.6: a table right under the block's title takes the title to the new page, not left alone at the foot", () => {
  const items = documentBlockFlowItems(ownBlock([breaking(writtenTable())], { concepts: [] }));
  assert.equal(items[0].id, "propio:title");
  assert.equal(items[0].startOnNewPage, true);
  assert.equal(items[1].startOnNewPage, undefined);
  // On the pages: something before, then the title and the table together on the next one.
  const before: DocumentFlowItem = { id: "antes", node: null };
  const pages = splitMeasuredDocumentFlowItems([before, ...items].map((item) => ({ item, height: 50 })), 1_000);
  assert.deepEqual(pages.map((page) => page.map((placed) => placed.id)), [["antes"], items.map((item) => item.id)]);
});

/* ── «Recuadros de valores», also the ones saved with the old name ── */

test("10.2 05:42: boxes alone saved as «Recuadro de conclusión» are named «Recuadro de valores» in the editor", () => {
  assert.equal(ensureTableV2(createConclusionBoxes()).title, "Recuadro de valores");
  assert.equal(valueBoxesTitle("Recuadro de conclusión"), "Recuadro de valores");
  assert.equal(valueBoxesTitle("Totales de la obra"), "Totales de la obra", "a name of his own stays");
});
