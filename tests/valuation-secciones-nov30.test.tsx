/**
 * Videos 8.16 and 8.17 of Álvaro (30 Nov 2026): a section that continues the
 * one before, what the save button says, the ready sections of «+ Sección»,
 * dragging columns to the right, the preview that kept the pages of before,
 * «Continuación: …» over a table that goes on to another page, and the names
 * of the markets and the titles of the calculations. Every datum is invented.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { figureColumn, generatedApartado, generatedBlock, generatedTable, textColumn } from "../src/features/valuations/calculation/generated-content";
import { generatedTitleOf, generatedTitlePatch, withAppraiserTitles } from "../src/features/valuations/calculation/generated-titles";
import { marketDocumentBlocks, replaceGeneratedBlocks, withGeneratedBlocks } from "../src/features/valuations/calculation/market-document";
import { COMPARABLE_TYPES, COMPARABLE_TYPE_LABELS, defaultMarketSettings, marketScope, type ComparableType } from "../src/features/valuations/calculation/market-types";
import { documentBlockFlowItems } from "../src/features/valuations/components/document-block-renderer";
import { computeDocumentLayoutKey, splitMeasuredDocumentFlowItems, type DocumentFlowItem } from "../src/features/valuations/components/document-preview-page";
import { startingWhereThePreviousEnded } from "../src/features/valuations/components/report-preview";
import { externalPreviewWindowAction, type ExternalPreviewPayload } from "../src/features/valuations/components/workspace/external-preview-sync";
import { isCalculationTypingField, isDocumentTypingField } from "../src/features/valuations/components/workspace/model/navigation-guard";
import { savedLabel, saveStateOf } from "../src/features/valuations/components/workspace/model/save-status";
import { hydrateBlockMetadata, blockMetadataFromContent } from "../src/features/valuations/metadata";
import type { AppSection, Block } from "../src/features/valuations/model";
import { createInitialSections } from "../src/features/valuations/sections";
import { groupSectionsForPrint } from "../src/features/valuations/services/document-structure";
import { prebuiltSections, withPrebuiltSection } from "../src/features/valuations/services/prebuilt-sections";
import { printsWith } from "../src/features/valuations/services/print-version";
import { removeSection, renameSection } from "../src/features/valuations/services/section-edit-operations";
import { columnDropSide, ensureTableV2, getDisplayColumns, moveTableColumnBeside, type TableV2 } from "../src/features/valuations/services/table";
import { isValuationSave, lastMutationSavedAt, pendingSaves, trackMutation } from "../src/lib/pending-mutations";

/* ── 8.16 00:41: continue where the section before ended ── */

const block = (id: string, extra: Partial<Block> = {}): Block => ({
  id, title: `BLOQUE ${id}`, sectionLabel: "", enabled: true, required: false, concepts: [], apartados: [], tables: [], images: [], ...extra,
});

test("8.16 00:41: a section that continues starts under the one before though its first block asks for a new page; its other breaks stay", () => {
  const concept = { id: "c", label: "Dato", value: "1", enabled: true };
  const items = [block("uno", { pageBreak: "new-page", concepts: [concept] }), block("dos", { pageBreak: "new-page", concepts: [{ ...concept, id: "d" }] })]
    .flatMap((item) => documentBlockFlowItems(item));
  assert.equal(items[0].startOnNewPage, true, "the block's own choice, in a section of its own page");
  const continued = startingWhereThePreviousEnded(items);
  assert.deepEqual(continued.filter((item) => item.startOnNewPage).map((item) => item.id), ["dos:title"]);
  assert.deepEqual(continued.slice(1), items.slice(1));
  // Without a break it is the same list, and a block whose title does not print carries its break on its first content.
  assert.equal(startingWhereThePreviousEnded(continued), continued);
  const untitled = documentBlockFlowItems(block("tres", { pageBreak: "new-page", titleHidden: true, concepts: [concept] }));
  assert.equal(untitled[0].startOnNewPage, true);
  assert.equal(startingWhereThePreviousEnded(untitled)[0].startOnNewPage, false);
  // Every pair of sections joins, the carátula aside; a concluded dictamen keeps the rule it was concluded with.
  const sections = createInitialSections().map((section) => ({ ...section, pageBreak: "continue" as const }));
  assert.deepEqual(groupSectionsForPrint(sections).map((group) => group.length), [1, sections.length - 1]);
  assert.equal(printsWith(1, 2), false);
});

/* ── 8.16 27:38: what the save button says ── */

test("8.16 27:38: work not saved is pending, a calculation that saves on its own says «Guardando…» and then «Guardado»", () => {
  const state = (patch: Partial<Parameters<typeof saveStateOf>[0]>) => saveStateOf({ saveStatus: "idle", unsentField: false, calculationSaving: false, savedAt: null, ...patch });
  assert.equal(state({}), "idle");
  assert.equal(state({ saveStatus: "dirty" }), "pending");
  assert.equal(state({ saveStatus: "error", calculationSaving: true }), "pending", "what was not saved comes first");
  assert.equal(state({ unsentField: true, savedAt: 1 }), "pending", "typed and not left yet");
  assert.equal(state({ saveStatus: "saving" }), "saving");
  assert.equal(state({ calculationSaving: true }), "saving");
  assert.equal(state({ saveStatus: "saved", savedAt: 1 }), "saved");
  assert.match(savedLabel(new Date(2026, 10, 30, 10, 52).getTime()), /^Guardado 10:52/);
});

test("8.16 27:38: the saves of the calculations count as such, not the searches; a refused one is not a save", async () => {
  assert.equal(isValuationSave("/avaluos/x/mercado"), true);
  assert.equal(isValuationSave("/avaluos/x/mercado/comparables/7/revision"), true);
  assert.equal(isValuationSave("/avaluos/x/costos"), true);
  assert.equal(isValuationSave("/avaluos/x/mercado/comparables/duplicados"), false);
  assert.equal(isValuationSave("/avaluos/x/mercado/comparables/buscar-ia?tipo=TERRENO_VENTA"), false);
  assert.equal(isValuationSave("/avaluos/x/ia/redaccion"), false);
  assert.equal(isValuationSave("/notificaciones/leidas"), false);
  const before = lastMutationSavedAt();
  await trackMutation("PUT", () => Promise.resolve({ ok: false }), "/avaluos/x/costos");
  assert.equal(lastMutationSavedAt(), before, "refused");
  const saving = trackMutation("PUT", () => Promise.resolve({ ok: true }), "/avaluos/x/costos");
  assert.equal(pendingSaves(), 1);
  await saving;
  assert.equal(pendingSaves(), 0);
  assert.ok(lastMutationSavedAt()! > 0);
});

test("8.16 27:38: a field of a table of the document that waits to be left is pending work too", () => {
  const field = (inside: string[]) => ({ tagName: "TEXTAREA", closest: (selector: string) => (inside.some((item) => selector.includes(item)) ? {} : null) });
  assert.equal(isDocumentTypingField(field(["#valuation-form"])), true);
  assert.equal(isCalculationTypingField(field(["#valuation-form"])), false);
  assert.equal(isDocumentTypingField(field(["#valuation-form", "[role=dialog]"])), false);
  assert.equal(isDocumentTypingField(field([])), false);
});

/* ── 8.16 26:46: the ready sections of «+ Sección» ── */

test("8.16 26:46: «+ Sección» lists every ready section; a deleted one comes back with what it held, at its place", () => {
  const sections = createInitialSections();
  assert.ok(prebuiltSections(sections).every((entry) => entry.state === "present"));
  const costs = sections.find((section) => section.id === "costos")!;
  const deleted = removeSection(sections.map((section) => (section === costs ? { ...section, blocks: [block("motor-costos-enfoque")] } : section)), "costos");
  assert.equal(prebuiltSections(deleted).find((entry) => entry.key === "COSTOS")!.state, "removed");
  const back = withPrebuiltSection(deleted, "COSTOS");
  assert.equal(back.sectionId, "costos");
  assert.deepEqual(back.sections.map((section) => section.id), sections.map((section) => section.id));
  const restored = back.sections.find((section) => section.id === "costos")!;
  assert.deepEqual([restored.enabled, restored.removed, restored.blocks.map((item) => item.id)], [true, undefined, ["motor-costos-enfoque"]]);
  // One of each: already there, nothing changes.
  assert.equal(withPrebuiltSection(back.sections, "COSTOS").sections, back.sections);
  // Deleted with all its blocks, it takes its structure again.
  const emptied = removeSection(sections.map((section) => (section === costs ? { ...section, blocks: [] } : section)), "costos");
  assert.deepEqual(withPrebuiltSection(emptied, "COSTOS").sections.find((section) => section.id === "costos")!.blocks, costs.blocks);
});

test("8.16 26:46: a hidden ready section is shown, and one the document does not have is added at its place with its template", () => {
  const sections = createInitialSections();
  const hidden = sections.map((section) => (section.id === "indirectos" ? { ...section, enabled: false } : section));
  assert.equal(prebuiltSections(hidden).find((entry) => entry.key === "INDIRECTOS")!.state, "hidden");
  assert.equal(withPrebuiltSection(hidden, "INDIRECTOS").sections.find((section) => section.id === "indirectos")!.enabled, true);
  const without = sections.filter((section) => section.id !== "ingresos");
  assert.equal(prebuiltSections(without).find((entry) => entry.key === "INGRESOS")!.state, "missing");
  const added = withPrebuiltSection(without, "INGRESOS");
  assert.deepEqual(added.sections.map((section) => section.id), sections.map((section) => section.id));
  assert.ok(added.sections.find((section) => section.id === added.sectionId)!.blocks.length > 0);
});

/* ── 8.17 04:10: columns dragged to the right ── */

const FACTORS = "FACTORES DE DEMÉRITO";
const installations = () => ensureTableV2(generatedTable("motor-costos-enfoque-tabla-instalaciones-partidas", "Partidas", [
  figureColumn("P/C"), figureColumn("Ref."), textColumn("Descripción"), figureColumn("Unidad"), figureColumn("Cant."), figureColumn("Edad"),
  figureColumn("Cons.", { group: FACTORS }), figureColumn("FRe", { group: FACTORS }), figureColumn("Indiviso"),
], [["P", "1", "Tinaco", "Pieza", "1", "6", "0.95", "0.95", "100%"]]));
const names = (table: TableV2) => getDisplayColumns(table).map((column) => column.name);
const idOf = (table: TableV2, name: string) => table.columns.find((column) => column.name === name)!.id;
const dropped = (table: TableV2, from: string, to: string, pastMiddle: boolean) =>
  moveTableColumnBeside(table, idOf(table, from), idOf(table, to), columnDropSide(table, idOf(table, from), idOf(table, to), pastMiddle));

test("8.17 04:10: «Unidad» dropped on either half of «Cant.» moves to its place, to the right as to the left", () => {
  const table = installations();
  for (const pastMiddle of [false, true]) {
    const right = dropped(table, "Unidad", "Cant.", pastMiddle);
    assert.deepEqual(names(right).slice(2, 6), ["Descripción", "Cant.", "Unidad", "Edad"]);
    assert.deepEqual(names(dropped(right, "Unidad", "Cant.", pastMiddle)), names(table));
  }
  assert.deepEqual(names(dropped(table, "P/C", "Edad", false)).slice(0, 6), ["Ref.", "Descripción", "Unidad", "Cant.", "Edad", "P/C"]);
  // Past the double header, from the columns before it to the ones after it.
  assert.equal(names(dropped(table, "Edad", "Indiviso", false)).at(-1), "Edad");
});

test("8.13 22:29 stays: into or out of a double header the half under the pointer decides", () => {
  const table = installations();
  assert.equal(columnDropSide(table, idOf(table, "Unidad"), idOf(table, "Cons."), false), "before");
  assert.equal(columnDropSide(table, idOf(table, "Unidad"), idOf(table, "Cons."), true), "after");
  // The column beside it moves into it: where it was, it did not look moved.
  assert.deepEqual(names(dropped(table, "Edad", "Cons.", false)).slice(4, 8), ["Cant.", "Cons.", "Edad", "FRe"]);
  assert.deepEqual(names(dropped(table, "Indiviso", "FRe", true)).slice(5, 9), ["Edad", "Cons.", "Indiviso", "FRe"]);
  assert.equal(columnDropSide(table, idOf(table, "Cons."), idOf(table, "Edad"), true), "after");
  // Within the double header, as anywhere else.
  assert.deepEqual(names(dropped(table, "Cons.", "FRe", false)).slice(6, 8), ["FRe", "Cons."]);
});

/* ── 8.17 05:20: the preview kept the pages of before ── */

test("8.17 05:20: anything that moves what prints makes the preview lay its pages out again", () => {
  const section = (item: Block): Pick<AppSection, "blocks"> => ({ blocks: [item] });
  const base = block("b", { apartados: [generatedApartado("a", "SUBBLOQUE", { tables: [installations() as never] })], concepts: [{ id: "c", label: "Dato", value: "1", enabled: true }] });
  const key = computeDocumentLayoutKey(section(base));
  assert.equal(computeDocumentLayoutKey(section(structuredClone(base))), key);
  const changes: Block[] = [
    { ...base, apartados: [{ ...base.apartados[0], titleHidden: true }] },
    { ...base, titleHidden: true },
    { ...base, concepts: [{ ...base.concepts[0], spacingBefore: 2 }] },
    { ...base, conceptPresentation: { labelGuidePx: 200 } as never },
    { ...base, pageBreak: "continue" },
    { ...base, apartados: [{ ...base.apartados[0], tables: [dropped(installations(), "Unidad", "Cant.", false) as never] }] },
  ];
  for (const changed of changes) assert.notEqual(computeDocumentLayoutKey(section(changed)), key, JSON.stringify(changed).slice(0, 80));
});

test("8.17 05:44: the second screen keeps the newest state when another editor tab of the valuation answers with an older one", () => {
  const payload = { letterhead: {} } as ExternalPreviewPayload;
  const state = (changedAt: number) => ({ type: "preview-state", payload, changedAt });
  const at = (changedAt: number | null) => ({ editorId: null, activeAt: null, changedAt });
  assert.deepEqual(externalPreviewWindowAction(state(20), "w", at(10)), { kind: "show", payload, shown: at(20) });
  assert.deepEqual(externalPreviewWindowAction(state(5), "w", at(10)), { kind: "ignore" });
  assert.deepEqual(externalPreviewWindowAction(state(10), "w", at(10)), { kind: "show", payload, shown: at(10) });
  assert.deepEqual(externalPreviewWindowAction(state(5), "w", null), { kind: "show", payload, shown: at(5) }, "the editor shown went away");
});

/* ── 8.17 00:56 and 02:50: «Continuación: …» ── */

const rows = (count: number) => Array.from({ length: count }, (_, index) => [String(index + 1), `Partida inventada ${index + 1}`]);
const longTable = (id: string, count = 20) => generatedTable(id, id, [figureColumn("Ref."), textColumn("Descripción")], rows(count));

test("8.17 00:56: the tables of a subbloque know the title they are under; concepts and images do not", () => {
  const item = generatedBlock("motor-x", "ENFOQUE", {
    apartados: [generatedApartado("a", "C) INSTALACIONES", { concepts: [{ id: "c", label: "Dato", value: "1", enabled: true }], tables: [longTable("t1"), longTable("t2")] })],
  });
  const items = documentBlockFlowItems(item);
  assert.deepEqual(items.map((entry) => entry.continuation), [
    undefined, undefined, { title: "C) INSTALACIONES", followsTable: false }, { title: "C) INSTALACIONES", followsTable: true },
  ]);
  // A subbloque that prints no title is under its block's; a block that prints none has nothing to repeat.
  const untitled = { ...item, apartados: [{ ...item.apartados[0], titleHidden: true }] };
  assert.equal(documentBlockFlowItems(untitled).at(-1)!.continuation!.title, "ENFOQUE");
  assert.equal(documentBlockFlowItems({ ...untitled, titleHidden: true }).at(-1)!.continuation, undefined);
});

test("8.17 00:56: a table that goes on to another page has its title over it, with its room; so does a second table that opens one", () => {
  const table = { leadHeight: 40, headerHeight: 30, rowHeights: Array.from({ length: 40 }, () => 20), tailHeight: 50 };
  const item = (id: string, followsTable: boolean, splits = true): DocumentFlowItem => ({
    id, node: null, continuation: { title: "C) INSTALACIONES", followsTable }, ...(splits ? { renderTableFragment: () => null } : {}),
  });
  const place = (continuationHeight?: number) => splitMeasuredDocumentFlowItems([
    { item: { id: "antes", node: null }, height: 360 },
    { item: item("t1", false), height: 890, table, continuationHeight },
    { item: item("t2", true, false), height: 560, continuationHeight },
  ], 600).map((page) => page.map((entry) => [entry.id, entry.fragment?.from ?? null, entry.fragment?.to ?? null, Boolean(entry.continued)]));
  assert.deepEqual(place(24), [
    [["antes", null, null, false], ["t1", 0, 10, false]],
    // 600 − 24 of title − 30 of header: 27 rows, one less than without the title.
    [["t1", 10, 37, true]],
    [["t1", 37, 40, true]],
    [["t2", null, null, true]],
  ]);
  // A dictamen concluded before (no heights measured) prints as it was concluded.
  assert.deepEqual(place(undefined).flat().filter((entry) => entry[3]), []);
});

/* ── 8.17 00:10 and 02:03: names of the markets, titles of the calculations ── */

test("8.17 00:10: every market is named alike in its titles, for sale and for rent", () => {
  assert.deepEqual(COMPARABLE_TYPES.map(marketScope).sort(), ["(INMUEBLES EN RENTA)", "(INMUEBLES EN VENTA)", "(TERRENOS EN RENTA)", "(TERRENOS EN VENTA)"]);
  for (const type of COMPARABLE_TYPES) {
    const [page] = marketDocumentBlocks({ settings: defaultMarketSettings(type), comparables: [], locked: false }, null, { capture: true });
    const scope = `(${COMPARABLE_TYPE_LABELS[type].toUpperCase()})`;
    assert.ok(page.title.endsWith(scope), page.title);
    assert.deepEqual(page.apartados.slice(1).map((apartado) => apartado.title), [`DATOS DE COMPARABLES ${scope}`, `HOMOLOGACIÓN ${scope}`]);
  }
});

const calculated = (title = "ENFOQUE FÍSICO O DE COSTOS") => generatedBlock("motor-costos-enfoque", title, {
  apartados: [generatedApartado("motor-costos-enfoque-terreno", "A) TERRENO EN ESTUDIO", { tables: [longTable("motor-t", 3)] }),
    generatedApartado("motor-costos-enfoque-instalaciones", "C) INSTALACIONES", { tables: [longTable("motor-i", 3)] })],
});
const section = (blocks: Block[]): AppSection => ({ id: "costos", label: "", title: "COSTOS", sourceFile: "", enabled: true, required: false, blocks });
const rewritten = (current: Block, next: Block) => replaceGeneratedBlocks(section([current]), (item) => item.id.startsWith("motor-costos"), [next]).blocks[0];

test("8.17 03:51: the titles of a calculation's block and subbloques are the appraiser's, and stay on recalculation and reload", () => {
  let item = calculated();
  item = { ...item, ...generatedTitlePatch(item, "Enfoque de costos ") };
  assert.equal(item.title, "Enfoque de costos ", "as it is typed, its spaces too");
  item = { ...item, ...generatedTitlePatch(item, "Instalaciones del inmueble", "motor-costos-enfoque-instalaciones") };
  const again = rewritten(item, { ...calculated("ENFOQUE DE COSTOS (NUEVO)"), concepts: [{ id: "x", label: "Nuevo", value: "1", enabled: true }] });
  assert.equal(again.title, "Enfoque de costos ");
  assert.deepEqual(again.apartados.map((apartado) => apartado.title), ["A) TERRENO EN ESTUDIO", "Instalaciones del inmueble"]);
  assert.equal(generatedTitleOf(again), "ENFOQUE DE COSTOS (NUEVO)", "the calculation's, to go back to");
  // Saved and read again, with its ids in lower case.
  const saved = JSON.parse(JSON.stringify(blockMetadataFromContent(again)));
  assert.deepEqual(hydrateBlockMetadata({ kind: "block", payload: saved }).ownTitles, again.ownTitles);
  // Without a result the installations leave the page for a while: their name waits.
  const without = { ...calculated(), apartados: calculated().apartados.slice(0, 1) };
  const gone = rewritten(again, without);
  assert.equal(rewritten(gone, calculated()).apartados[1].title, "Instalaciones del inmueble");
  // Empty gives the calculation's back.
  const emptied = { ...again, ...generatedTitlePatch(again, " ", "motor-costos-enfoque-instalaciones") };
  assert.equal(emptied.apartados[1].title, "C) INSTALACIONES");
  assert.deepEqual(Object.keys(emptied.ownTitles!), ["*"]);
  const blank = { ...again, ...generatedTitlePatch(again, "") };
  assert.equal(withAppraiserTitles(calculated(), blank).title, "ENFOQUE FÍSICO O DE COSTOS");
});

test("8.17 00:10: a valuation already worked takes the new names of its markets, and keeps the ones the appraiser gave", () => {
  const type: ComparableType = "INMUEBLE_RENTA";
  const calculation = { settings: defaultMarketSettings(type), comparables: [], locked: false };
  const written = marketDocumentBlocks(calculation, null, { capture: true });
  const market = (title: string, homologation: string): AppSection => ({
    ...section([{ ...written[0], title, apartados: written[0].apartados.map((apartado) => (/homologacion$/.test(apartado.id) ? { ...apartado, title: homologation } : apartado)) }]),
    id: "mercadoRentas",
  });
  const updated = withGeneratedBlocks(market("MERCADO DE RENTAS", "HOMOLOGACIÓN (RENTAS)"), type, written).blocks[0];
  assert.equal(updated.title, "MERCADO DE RENTAS (INMUEBLES EN RENTA)");
  assert.equal(updated.apartados.at(-1)!.title, "HOMOLOGACIÓN (INMUEBLES EN RENTA)");
  assert.equal(updated.ownTitles, undefined);
  // Renamed before there was a note of it (video 8.7): it stays, and can go back to the calculation's.
  const own = withGeneratedBlocks(market("RENTAS DE LA ZONA", "HOMOLOGACIÓN (RENTAS)"), type, written).blocks[0];
  assert.equal(own.title, "RENTAS DE LA ZONA");
  assert.equal(generatedTitleOf(own), "MERCADO DE RENTAS (INMUEBLES EN RENTA)");
});

test("renaming a section titled as a calculation's block renames the block for good", () => {
  const renamed = renameSection([{ ...section([calculated("COSTOS")]), id: "costos" }], "costos", "COSTO DE REPOSICIÓN");
  assert.equal(rewritten(renamed[0].blocks[0], calculated("COSTOS")).title, "COSTO DE REPOSICIÓN");
});
