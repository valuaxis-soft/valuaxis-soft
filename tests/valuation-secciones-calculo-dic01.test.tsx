/**
 * The calculation sections of videos 9.2 (28:40) and 9.3 (9:27–35:15), 1 Dec
 * 2026: their subbloques and tables are hidden, deleted, named and numbered as
 * any subbloque's, also before the first result, and stay so when the
 * calculation writes them again. Invented data.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { captureDisplayBlocks } from "../src/features/valuations/calculation/capture-display";
import { figureColumn, generatedApartado, generatedBlock, generatedTable, textColumn } from "../src/features/valuations/calculation/generated-content";
import { generatedVisibilityPatch, pendingBlock, withPendingSettings } from "../src/features/valuations/calculation/generated-visibility";
import { replaceGeneratedBlocks } from "../src/features/valuations/calculation/market-document";
import { MarketOfferLevel } from "../src/features/valuations/components/calculation/market-offer-level";
import { blockToolbarState } from "../src/features/valuations/components/editor/block-toolbar";
import { DocumentTable } from "../src/features/valuations/components/document-table";
import { documentBlockFlowItems } from "../src/features/valuations/components/document-block-renderer";
import { GeneratedTableEditor } from "../src/features/valuations/components/editor/generated-table-editor";
import { TableEditorItem } from "../src/features/valuations/components/editor/table-editor";
import { ReportPreview } from "../src/features/valuations/components/report-preview";
import { buildSectionsPayload } from "../src/features/valuations/components/workspace/model/save-payload";
import { blockMetadataFromContent, hydrateBlockMetadata, hydrateSectionMetadata, sectionMetadataFromContent } from "../src/features/valuations/metadata";
import type { AppSection, Block, TableContent } from "../src/features/valuations/model";
import { apartadoDisplayLabel, getBlockFlowApartadoOrder } from "../src/features/valuations/services/visible-numbering";

const P = "motor-prueba-enfoque";
const table = (name: string, value = "1") => generatedTable(`${P}-tabla-${name}`, name, [textColumn("Dato"), figureColumn("Cifra")], [[name, value]]);
const written = (value = "1") => generatedBlock(P, "ENFOQUE DE PRUEBA", {
  apartados: [
    generatedApartado(`${P}-uno`, "PRIMERO", { tables: [table("uno", value)] }),
    generatedApartado(`${P}-dos`, "SEGUNDO", { tables: [table("dos", value), table("resultado", value)] }),
    generatedApartado(`${P}-tres`, "TERCERO", { tables: [table("tres", value)] }),
  ],
});
const sectionOf = (blocks: Block[], extra: Partial<AppSection> = {}): AppSection =>
  ({ id: "ingresos", label: "XI", title: "INGRESOS", sourceFile: "", enabled: true, required: false, blocks, ...extra });
const write = (section: AppSection, value: string) => replaceGeneratedBlocks(section, (block) => block.id.startsWith("motor-prueba"), [written(value)]);
const out = (block: Block, ...args: [kind: "apartado" | "table", id: string, state: "hidden" | "removed", out: boolean]): Block => ({ ...block, ...generatedVisibilityPatch(block, ...args) });
const numbers = (block: Block) => block.apartados.map((apartado) => apartadoDisplayLabel({ sectionLabel: "XI" }, getBlockFlowApartadoOrder(block), apartado.id));
const printed = (block: Block) => documentBlockFlowItems({ ...block, sectionLabel: "XI" }, { renderTitleBar: true })
  .map((item) => renderToStaticMarkup(createElement("div", null, item.node))).join("");

test("a subbloque hidden or deleted leaves the dictamen and its number, stays out when the calculation writes again, and comes back", () => {
  let block = out(written(), "apartado", `${P}-dos`, "hidden", true);
  assert.deepEqual(numbers(block), ["XI.1", "", "XI.2"]);
  assert.doesNotMatch(printed(block), /SEGUNDO/);
  block = write(sectionOf([block]), "2").blocks[0];
  assert.equal(block.apartados[1].enabled, false);
  assert.match(JSON.stringify(block.apartados[1].tables), /"2"/, "its figures are the calculation's");
  block = out(block, "apartado", `${P}-tres`, "removed", true);
  block = write(sectionOf([block]), "3").blocks[0];
  assert.deepEqual(numbers(block), ["XI.1", "", ""]);
  block = out(out(block, "apartado", `${P}-tres`, "removed", false), "apartado", `${P}-dos`, "hidden", false);
  assert.deepEqual(numbers(block), ["XI.1", "XI.2", "XI.3"]);
  assert.deepEqual([block.hiddenApartados, block.removedApartados], [undefined, undefined]);
  // Deleted ids come back saved in lower case.
  assert.equal(out(block, "apartado", `${P}-UNO`, "hidden", true).apartados[0].enabled, false);
});

test("a table hidden or deleted leaves the dictamen alone; with every table of a subbloque out, its title and number go too", () => {
  let block = out(written(), "table", `${P}-tabla-resultado`, "hidden", true);
  block = write(sectionOf([block]), "2").blocks[0];
  assert.deepEqual(block.apartados[1].tables.map((item) => item.enabled !== false), [true, false]);
  assert.doesNotMatch(printed(block), /resultado/);
  assert.match(printed(block), /XI\.2[\s\S]*SEGUNDO/);
  block = out(block, "table", `${P}-tabla-dos`, "removed", true);
  assert.deepEqual(numbers(block), ["XI.1", "", "XI.2"]);
  block = write(sectionOf([block]), "3").blocks[0];
  assert.deepEqual(numbers(block), ["XI.1", "", "XI.2"]);
  block = out(block, "table", `${P}-tabla-dos`, "removed", false);
  assert.deepEqual(numbers(block), ["XI.1", "XI.2", "XI.3"]);
});

test("what the appraiser set on a subbloque's toolbar stays when the calculation writes it again", () => {
  const before = written();
  const set: Block = { ...before, apartados: before.apartados.map((item, index) => (index === 1 ? { ...item, titleHidden: true, pageBreak: "new-page" as const } : item)) };
  const after = write(sectionOf([set]), "2").blocks[0];
  assert.equal(after.apartados[1].titleHidden, true);
  assert.equal(after.apartados[1].pageBreak, "new-page");
  assert.equal(after.apartados[0].titleHidden, undefined);
});

test("a block the dictamen does not have yet is named and hidden, and its first result takes it", () => {
  let pending = withPendingSettings(undefined, P, { title: "MI ENFOQUE", ownTitles: { "*": { title: "MI ENFOQUE", original: "ENFOQUE DE PRUEBA" }, [`${P}-uno`]: { title: "MIO", original: "PRIMERO" } } });
  pending = withPendingSettings(pending, P, generatedVisibilityPatch(pendingBlock(written(), pending), "apartado", `${P}-dos`, "hidden", true));
  pending = withPendingSettings(pending, P, generatedVisibilityPatch(pendingBlock(written(), pending), "table", `${P}-tabla-tres`, "removed", true));
  assert.deepEqual(Object.keys(pending?.[P] ?? {}).sort(), ["hiddenApartados", "ownTitles", "removedTables", "title"], "never its contents");
  // Saved and read back with the section.
  const stored = hydrateSectionMetadata(JSON.parse(JSON.stringify(sectionMetadataFromContent({ pendingBlocks: pending })))).pendingBlocks;
  assert.deepEqual(stored, pending);
  // The editor shows it so before there is a result.
  const [shown] = captureDisplayBlocks([], { blocks: [written()], placeholderIds: [] }, stored);
  assert.equal(shown.pending, true);
  assert.equal(shown.block.title, "MI ENFOQUE");
  assert.deepEqual(shown.block.apartados.map((item) => [item.title, item.enabled]), [["MIO", true], ["SEGUNDO", false], ["TERCERO", false]]);
  // And the first result prints it so, which keeps it from then on.
  const section = write(sectionOf([], { pendingBlocks: stored }), "1");
  assert.equal(section.blocks[0].title, "MI ENFOQUE");
  assert.deepEqual(section.blocks[0].apartados.map((item) => [item.title, item.enabled]), [["MIO", true], ["SEGUNDO", false], ["TERCERO", false]]);
  assert.equal(section.pendingBlocks, undefined);
  assert.equal(write(section, "2").blocks[0].apartados[0].title, "MIO");
});

test("what is not known is not read from the settings of the pending blocks", () => {
  const read = hydrateSectionMetadata({ pendingBlocks: { x: { tables: [{}], hiddenTables: ["t", 3], enabled: "no" }, y: "nada", z: {} } }).pendingBlocks;
  assert.deepEqual(read, { x: { hiddenTables: ["t"] } });
});

test("the lists of what is hidden or deleted are saved and read back with the block", () => {
  const lists = { removedApartados: ["a"], hiddenApartados: ["b"], hiddenTables: ["c"], removedTables: ["d"] };
  const back = hydrateBlockMetadata(JSON.parse(JSON.stringify(blockMetadataFromContent({ enabled: true, ...lists }))));
  assert.deepEqual([back.removedApartados, back.hiddenApartados, back.hiddenTables, back.removedTables], [["a"], ["b"], ["c"], ["d"]]);
  const none = blockMetadataFromContent({ enabled: true });
  assert.equal("hiddenTables" in none, false, "nothing of it in a block without them");
});

test("a pending block is hidden and named; moving it and adding to it wait for its first result, and say so", () => {
  const state = blockToolbarState({ kind: "generated", pending: true });
  assert.deepEqual([state.visibility.enabled, state.move.enabled, state.add.enabled, state.subblock.enabled], [true, false, false, false]);
  assert.match(state.move.reason ?? "", /cuando el cálculo tenga resultado/);
  assert.equal(blockToolbarState({ kind: "generated" }).move.enabled, true);
});

test("every table has its eye and its trash: the calculation's too, and the hidden one says so", () => {
  const html = renderToStaticMarkup(createElement(GeneratedTableEditor, { table: table("uno"), readOnly: false, capture: true, onUpdate: () => undefined, onHiddenChange: () => undefined, onRemove: () => undefined }));
  assert.match(html, /data-hide-table="motor-prueba-enfoque-tabla-uno"/);
  assert.match(html, /title="Ocultar la tabla en el dictamen"/);
  assert.match(html, /title="Eliminar tabla"/);
  const own: TableContent = { ...table("uno"), id: "mia", enabled: false };
  const hidden = renderToStaticMarkup(createElement(TableEditorItem, { table: own, readOnly: false, onAddColumn: () => undefined, onAddRow: () => undefined, onRemove: () => undefined, onUpdate: () => undefined }));
  assert.match(hidden, /data-table-hidden/);
  assert.match(hidden, /title="Mostrar la tabla en el dictamen"/);
  assert.match(renderToStaticMarkup(createElement(DocumentTable, { table: table("uno"), variant: "report" })), /uno/);
});

test("a table hidden is saved hidden", () => {
  const block: Block = { ...written(), tables: [{ ...table("propia"), id: "mia", enabled: false }], apartados: [] };
  const [saved] = buildSectionsPayload([sectionOf([block])]);
  assert.equal(saved.blocks[0].tables[0].enabled, false);
});

test("the offer level is edited as before, with a trash for each option and no legend of its own", () => {
  const html = renderToStaticMarkup(createElement(MarketOfferLevel, { labels: ["ALTA", "BAJA"], mark: 1, intro: null, defaultIntro: "Nivel inventado.", readOnly: false, onChange: () => undefined }));
  assert.match(html, /aria-label="Eliminar ALTA"/);
  assert.doesNotMatch(html, /<legend/);
  assert.match(html, /\( X \)/);
});

test("the preview of a section that prints nothing says so instead of staying blank", () => {
  const props = {
    caratula: {
      tituloInmueble: "", numeroAvaluo: "", folio: "", direccionEmpresa: "", telefonoEmpresa: "", correoEmpresa: "", solicitante: "", propietario: "", objeto: "",
      proposito: "", firmas: [], valorTotal: "", valorConLetra: "", fechaAvaluo: "", mesesVigencia: null, fechaVigencia: "",
    },
    letterhead: { name: "Despacho inventado", legalName: null, rfc: null, address: null, phone: null, email: null, logoUrl: null },
    meta: { folio: "", client: "", postalCode: "", location: "", valuationKind: "venta", propertyKind: "casa" },
    principalCoverImage: null,
  };
  const empty = renderToStaticMarkup(createElement(ReportPreview, { ...props, section: sectionOf([]) }));
  assert.match(empty, /data-preview-empty/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(ReportPreview, { ...props, section: sectionOf([{ ...written(), sectionLabel: "XI" }]) })), /data-preview-empty/);
});
