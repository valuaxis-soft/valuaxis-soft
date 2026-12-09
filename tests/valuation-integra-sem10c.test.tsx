/**
 * What the four branches of week 10c (videos 10.4–10.6 of Álvaro, 8 Dec 2026)
 * leave to be settled together: the notice «¿Vincularlo?» shows a datum in
 * hectares as the concept shows it, and a table that starts on a new page
 * beside another (or beside its boxes, or in a pair of subbloques) takes the
 * whole row with it. Every datum is invented.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { documentBlockFlowItems } from "../src/features/valuations/components/document-block-renderer";
import { splitMeasuredDocumentFlowItems } from "../src/features/valuations/components/document-preview-page";
import { conceptPreview } from "../src/features/valuations/components/editor/concept-creation-control";
import { linkSuggestionNotice } from "../src/features/valuations/components/editor/concept-link-actions";
import { createConclusionBoxes, createTable } from "../src/features/valuations/components/workspace/model/content-factories";
import type { Apartado, AppSection, Block, Concept, TableContent } from "../src/features/valuations/model";
import { suggestLink } from "../src/features/valuations/services/concept-link-suggestions";
import { ensureTableV2, setTableStartsOnNewPage, type TableV2 } from "../src/features/valuations/services/table";

/* ── «¿Vincularlo?» with hectares ── */

const surface = (id: string, label: string, value: string): Concept => ({
  id, label, value, enabled: true, type: "number", valueFormat: "ha-a-ca", labelKey: `${id}-label`, valueKey: `${id}-value`,
});

const terrainSections = (concepts: Concept[]): AppSection[] => [{
  id: "terreno", title: "INFO TERRENO", label: "", enabled: true,
  blocks: [{ id: "superficies", title: "SUPERFICIES", sectionLabel: "", enabled: true, required: false, concepts, apartados: [], tables: [], images: [] } as Block],
} as unknown as AppSection];

test("10.3 + 10.4: the notice «¿Vincularlo?» shows a surface in hectares as the concept shows it, not the number kept", () => {
  const sections = terrainSections([surface("sup-escrituras", "Superficie del terreno", "0.38575"), surface("sup-nueva", "Superficie del terreno", "")]);
  const suggestion = suggestLink(sections, "sup-nueva", "title");
  assert.equal(suggestion?.source.id, "sup-escrituras");
  const notice = linkSuggestionNotice(suggestion!);
  assert.match(notice.title, /Este dato ya existe en «INFO TERRENO › .*Superficie del terreno»\. ¿Vincularlo\?/);
  assert.match(notice.description, /Ahí dice «00-38-57\.50 ha»\./);
  assert.doesNotMatch(notice.description, /0\.38575/);
  // «Vincular con…» and «Usar concepto existente» list it the same way; a text is listed as written, without its marks.
  assert.equal(conceptPreview(suggestion!.source), "00-38-57.50 ha");
  assert.equal(conceptPreview({ value: "<b>Parcela</b>  inventada" }), "Parcela inventada");
});

/* ── «Iniciar en nueva página» beside another table ── */

const breaking = (table: TableContent) => setTableStartsOnNewPage(ensureTableV2(table), true) as unknown as TableContent;

function writtenTable(id: string): TableContent {
  const table = ensureTableV2(createTable());
  const [first] = table.columns;
  return { ...table, id, rows: table.rows.map((row) => ({ ...row, cells: { ...row.cells, [first.id]: { kind: "value", value: "Partida inventada" } } })) } as unknown as TableContent;
}
function writtenBoxes(id: string): TableContent {
  const boxes = ensureTableV2(createConclusionBoxes()) as TableV2;
  const own = boxes.schema!.ownBoxes!;
  return { ...boxes, id, schema: { ...boxes.schema!, ownBoxes: { ...own, boxRows: { "recuadro-1": { extra: [{ id: "propio-1", label: "Total:", value: "$ 100.00" }] } } } } } as unknown as TableContent;
}

/** A concept on its row, then the two tables side by side on one row (two columns), as «Al lado de la tabla» leaves them. */
const sideBySide = (left: TableContent, right: TableContent): Block => ({
  id: "propio", title: "BLOQUE PROPIO", sectionLabel: "", enabled: true, required: false,
  concepts: [{ id: "c1", label: "Dato", value: "1", enabled: true }], apartados: [], tables: [left, right], images: [],
  contentLayout: {
    version: 2,
    rows: [
      { id: "r-c1", columns: [{ id: "col-c1", items: [{ type: "concept", id: "c1" }] }] },
      { id: "r-tablas", columns: [{ id: "col-izq", items: [{ type: "table", id: left.id }] }, { id: "col-der", items: [{ type: "table", id: right.id }] }] },
    ],
  },
} as Block);

const starting = (items: ReturnType<typeof documentBlockFlowItems>) => items.filter((item) => item.startOnNewPage).map((item) => item.id);

test("10.6 + 10.2: a table that starts on a new page beside its boxes takes the whole row to the next page, once", () => {
  const plain = documentBlockFlowItems(sideBySide(writtenTable("tabla"), writtenBoxes("recuadros")));
  assert.deepEqual(starting(plain), []);
  for (const block of [
    sideBySide(breaking(writtenTable("tabla")), writtenBoxes("recuadros")),
    sideBySide(writtenTable("tabla"), breaking(writtenBoxes("recuadros"))),
    sideBySide(breaking(writtenTable("tabla")), breaking(writtenBoxes("recuadros"))),
  ]) {
    const items = documentBlockFlowItems(block);
    assert.equal(items.length, plain.length, "the row stays one item: the two sides print together");
    const opening = starting(items);
    assert.equal(opening.length, 1, "one break, for the row");
    const at = items.findIndex((item) => item.id === opening[0]);
    assert.ok(at > items.findIndex((item) => String(item.id).includes("c1")), "after the concept, which stays where it was");
    // On the pages: the title and the concept on the first, the two tables together at the top of the next.
    const pages = splitMeasuredDocumentFlowItems(items.map((item) => ({ item, height: 50 })), 1_000);
    assert.equal(pages.length, 2);
    assert.deepEqual(pages[1].map((placed) => placed.id), items.slice(at).map((item) => item.id));
  }
});

const subBlock = (id: string, tables: TableContent[]): Apartado => ({
  id, title: `Subbloque ${id}`, enabled: true, concepts: [], tables, images: [],
  contentLayout: { version: 2, rows: tables.map((table) => ({ id: `r-${table.id}`, columns: [{ id: `col-${table.id}`, items: [{ type: "table", id: table.id }] }] })) },
} as unknown as Apartado);

test("10.6 + 10.2: a table that starts on a new page in one of two subbloques side by side takes the pair to the next page", () => {
  const pair = (left: TableContent): Block => ({
    id: "par", title: "BLOQUE CON PAR", sectionLabel: "", enabled: true, required: false,
    concepts: [{ id: "c1", label: "Dato", value: "1", enabled: true }], tables: [], images: [],
    apartados: [subBlock("a", [left]), subBlock("b", [writtenTable("tabla-b")])],
    contentLayout: { version: 2, rows: [{ id: "r-c1", columns: [{ id: "col-c1", items: [{ type: "concept", id: "c1" }] }] }] },
    blockFlow: {
      version: 2,
      rows: [
        { id: "bf-c1", items: [{ type: "content-row", rowId: "r-c1" }] },
        { id: "bf-par", items: [{ type: "apartado", apartadoId: "a" }, { type: "apartado", apartadoId: "b" }] },
      ],
    },
  } as Block);
  assert.deepEqual(starting(documentBlockFlowItems(pair(writtenTable("tabla-a")))), []);
  const items = documentBlockFlowItems(pair(breaking(writtenTable("tabla-a"))));
  assert.deepEqual(starting(items), ["pair-par-bf-par"]);
});
