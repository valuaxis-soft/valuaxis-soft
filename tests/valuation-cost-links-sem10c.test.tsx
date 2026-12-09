/**
 * The cost approach and the tables it is linked with (video 10.5, 8 dic
 * 2026): his own table of construction types in INF. CONSTRUCCIÓN is taken
 * on its own, the cost approach offers the tables of any section to link
 * with, a capture is unlinked and linked again, and a table of the
 * calculation deleted from the dictamen comes back to add a row in it.
 * Invented data.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  captureChoices,
  captureOf,
  captureScopeOf,
  installationsTableToLink,
  isCaptureUnlinked,
  typesTableToLink,
  withCaptureLinked,
  withLinkedCaptureTable,
} from "../src/features/valuations/calculation/construction-capture";
import { DEFAULT_LAND, type CostCalculationDto } from "../src/features/valuations/calculation/cost-types";
import { isGeneratedOut, shownAgainPatch } from "../src/features/valuations/calculation/generated-visibility";
import { ConstructionCaptureProvider, CostCaptureLink, type ConstructionCaptureContextValue } from "../src/features/valuations/components/editor/construction-capture-table";
import type { AppSection, Block, TableContent } from "../src/features/valuations/model";
import { construccionSection } from "../src/features/valuations/sections/construccion";

const TYPE_HEADERS = ["Ref.", "Tipo", "Descripción", "Clasificación", "Calidad", "Conservación", "Edad", "VUT", "VUR", "Sup (m²)"];

const table = (id: string, title: string, headers: string[], rows: string[][]): TableContent => ({
  version: 2,
  id,
  title,
  enabled: true,
  columns: headers.map((name, index) => ({ id: `c${index}`, name })),
  rows: rows.map((values, row) => ({ id: `r${row}`, cells: Object.fromEntries(values.map((value, index) => [`c${index}`, { kind: "value", value }])) })),
}) as unknown as TableContent;

const typesTable = (id = "tbl-tipos", rows = [["T-1", "Casa habitación", "Casa Habitación", "Moderno", "Medio", "Regular", "7", "70", "63", "236"]]) =>
  table(id, "Tabla configurable", TYPE_HEADERS, rows);

const block = (id: string, title: string, apartados: Array<{ id: string; title: string; tables: TableContent[] }>, tables: TableContent[] = []): Block => ({
  id, title, sectionLabel: "", enabled: true, required: false, concepts: [], tables, images: [],
  apartados: apartados.map((apartado) => ({ ...apartado, enabled: true, concepts: [], images: [] })),
}) as unknown as Block;

/** INF. CONSTRUCCIÓN as Álvaro's base valuation had it: his «Tabla configurable» in IV.2, not the template's table of types. */
const construction = (types: TableContent[] = [typesTable()]): AppSection => {
  const template = { ...construccionSection, id: "construccion", label: "IV–VI. INF CONSTRUCCIONES" } as unknown as AppSection;
  return {
    ...template,
    blocks: template.blocks.map((item) => ({
      ...item,
      apartados: item.apartados.map((apartado) => (apartado.tables.some((own) => own.id.endsWith("construccion_tipos"))
        ? { ...apartado, title: "IV.2 TIPOS DE CONSTRUCCIONES, CALIDADES Y CLASIFICACIONES", tables: types }
        : apartado)),
    })),
  };
};

const land = (blocks: Block[]): AppSection => ({ id: "terreno", label: "III. INFO TERRENO", title: "INFO TERRENO", enabled: true, blocks } as unknown as AppSection);

test("his own table of types in INF. CONSTRUCCIÓN is the one B) takes, when the valuation has no other (video 10.5, 00:25)", () => {
  const sections = [construction()];
  const scope = captureScopeOf(sections);
  assert.equal([...scope.values()].includes("types"), false, "the template's table is not there");
  assert.equal(typesTableToLink(sections, scope), "tbl-tipos");

  // Linked, it is the capture and is not taken again.
  const linked = sections.map((section) => withLinkedCaptureTable(section, "tbl-tipos", "types", null, scope));
  const after = captureScopeOf(linked);
  assert.equal([...after].find(([, kind]) => kind === "types")?.[0], "tbl-tipos");
  assert.equal(typesTableToLink(linked, after), null);
});

test("the template's table of types with nothing written gives way to his table that has them; one with types written does not", () => {
  const template = { ...construccionSection, id: "construccion" } as unknown as AppSection;
  const withOwn: AppSection = { ...template, blocks: [...template.blocks, block("propio", "TIPOS DE CONSTRUCCIÓN DEL AVALÚO", [], [typesTable()])] };
  assert.equal(typesTableToLink([withOwn]), "tbl-tipos", "the template's T-1, T-2, T-3 have no data");

  const filled: AppSection = {
    ...withOwn,
    blocks: withOwn.blocks.map((item) => ({
      ...item,
      apartados: item.apartados.map((apartado) => ({
        ...apartado,
        tables: apartado.tables.map((own) => (own.id.endsWith("construccion_tipos")
          ? { ...own, rows: [["T-1", "Departamento", "", "", "", "", "5", "60", "", "80", ""]] } as unknown as TableContent
          : own)),
      })),
    })),
  };
  assert.equal(typesTableToLink([filled]), null, "the capture already lists types: nothing changes");
});

test("a table of types elsewhere is taken only under a title that says so, and never one he unlinked or without types", () => {
  const plain = [construction([]), land([block("datos", "IV. DATOS", [], [typesTable()])])];
  assert.equal(typesTableToLink(plain), null, "INFO TERRENO without a title of types: offered, not taken");
  const titled = [construction([]), land([block("datos", "IV. TIPOS DE CONSTRUCCIÓN", [], [typesTable()])])];
  assert.equal(typesTableToLink(titled), "tbl-tipos");
  const empty = [construction([typesTable("tbl-vacia", [["", "", "", "", "", "", "", "", "", ""]])])];
  assert.equal(typesTableToLink(empty), null, "nothing written: nothing to take");
  const unlinked = [withCaptureLinked(withLinkedCaptureTable(construction(), "tbl-tipos", "types", null), "tbl-tipos", "types", false)];
  assert.equal(typesTableToLink(unlinked), null, "unlinked by him, it stays his");
});

test("his own table of installations in INF. CONSTRUCCIÓN is taken without a title that names them", () => {
  const headers = ["#", "Descripción", "Unidad", "Cant.", "Edad", "VUT"];
  const own = table("tbl-ie", "Tabla configurable", headers, [["1", "Barda perimetral", "ml", "40", "8", "40"]]);
  const section = construction();
  const withoutTemplate: AppSection = {
    ...section,
    blocks: [...section.blocks.map((item) => ({ ...item, apartados: item.apartados.map((apartado) => ({ ...apartado, tables: apartado.tables.filter((other) => !other.id.endsWith("instalaciones_especiales")) })) })),
      block("obras", "VI. OTRAS", [], [own])],
  };
  assert.equal(installationsTableToLink([withoutTemplate]), "tbl-ie");
});

test("the cost approach offers the tables of any section that may hold the capture, with where they are", () => {
  const headers = ["#", "Descripción", "Unidad", "Cant."];
  const sections = [
    construction(),
    land([block("datos", "IV. DATOS", [{ id: "iv-1", title: "IV.1 OBRAS", tables: [table("tbl-ie", "Obras", headers, [["1", "Cisterna", "pza", "1"]])] }])]),
    { id: "costos", label: "VII. ENF. COSTOS", title: "ENF. COSTOS", enabled: true, blocks: [block("costos", "COSTOS", [], [typesTable("tbl-en-costos")])] } as unknown as AppSection,
  ];
  const types = captureChoices(sections, "types");
  assert.deepEqual(types.map((choice) => [choice.id, choice.place]), [["tbl-tipos", "IV–VI. INF CONSTRUCCIONES › DESCRIPCIÓN GENERAL DE LAS CONSTRUCCIONES › IV.2 TIPOS DE CONSTRUCCIONES, CALIDADES Y CLASIFICACIONES"]], "never the calculation's tables");
  const installations = captureChoices(sections, "installations").map((choice) => choice.id);
  assert.ok(installations.includes("tbl-ie"), "his table of INFO TERRENO");
  assert.ok(installations.some((id) => id.endsWith("instalaciones_especiales")), "the template's");
  assert.ok(!installations.includes("tbl-tipos"), "a table of types is not one of installations");
});

test("a capture is unlinked and linked again, and is found linked or not", () => {
  const sections = [withLinkedCaptureTable(construction(), "tbl-tipos", "types", null)];
  assert.equal(captureOf(sections, "types")?.table.id, "tbl-tipos");
  const unlinked = sections.map((section) => withCaptureLinked(section, "tbl-tipos", "types", false));
  const found = captureOf(unlinked, "types");
  assert.equal(found?.table.id, "tbl-tipos", "still the capture of the types, unlinked");
  assert.equal(isCaptureUnlinked(found!.table), true);
  const again = unlinked.map((section) => withCaptureLinked(section, "tbl-tipos", "types", true));
  assert.equal(isCaptureUnlinked(captureOf(again, "types")!.table), false);
  assert.equal(withCaptureLinked(land([]), "tbl-tipos", "types", false).blocks.length, 0, "a section without the table stays as it is");
});

const costs: CostCalculationDto = {
  land: { ...DEFAULT_LAND }, types: [], constructions: [], installations: [], indirects: [],
  market: { adoptedUnitValue: null, subjectArea: null, baseArea: null }, configured: false, typesCaptured: false, locked: false,
};
const linkContext = (patch: Partial<ConstructionCaptureContextValue>): ConstructionCaptureContextValue => ({
  tables: new Map(), linkable: new Set(), linkInstallations: () => undefined, linkTypes: () => undefined, conservation: new Map(),
  pickConservation: () => undefined, costs, setExcludedTypes: async () => undefined, active: true,
  captures: { types: null, installations: null }, choices: { types: [], installations: [] },
  linkFromCosts: async () => undefined, setCaptureLinked: () => undefined,
  ...patch,
});
const renderLink = (kind: "types" | "installations", value: ConstructionCaptureContextValue) =>
  renderToStaticMarkup(createElement(ConstructionCaptureProvider, { value }, createElement(CostCaptureLink, { kind, readOnly: false })));

test("B) and C) offer to link with a table when they have none, and show the same link the table shows when they have one (video 10.5, 00:50)", () => {
  assert.match(renderLink("types", linkContext({})), /Vincular con la tabla de construcciones/);
  assert.match(renderLink("installations", linkContext({})), /Vincular con la tabla de instalaciones especiales, elementos accesorios y obras complementarias/);
  const own = typesTable();
  const linked = withLinkedCaptureTable(construction([own]), own.id, "types", null);
  const capture = captureOf([linked], "types")!;
  const html = renderLink("types", linkContext({ captures: { types: { table: capture.table, sectionId: "construccion", sectionName: "IV–VI. INF CONSTRUCCIONES" }, installations: null } }));
  assert.match(html, /Vinculado con Costos/);
  assert.doesNotMatch(html, /Vincular con/, "linked, and no other table to pick");
  assert.equal(renderLink("types", linkContext({ active: false })), "", "a concluded valuation has nothing to link");
});

test("a table of the calculation whose subbloque was deleted from the dictamen comes back with it (video 10.5, 01:40)", () => {
  const partidas = table("motor-costos-tabla-instalaciones-partidas", "Partidas de instalaciones especiales", ["Ref."], []);
  const costs = { ...block("motor-costos", "ENFOQUE FÍSICO O DE COSTOS", [{ id: "motor-costos-instalaciones", title: "C) INSTALACIONES ESPECIALES", tables: [partidas] }]), removedApartados: ["motor-costos-instalaciones"] } as Block;
  const patch = shownAgainPatch(costs, "motor-costos-instalaciones", partidas.id);
  assert.ok(patch);
  const shown = { ...costs, ...patch };
  assert.equal(isGeneratedOut(shown, "apartado", "removed", "motor-costos-instalaciones"), false);
  assert.equal(shown.apartados[0].enabled, true);

  const tableOut = { ...costs, removedApartados: undefined, removedTables: [partidas.id] } as Block;
  const back = { ...tableOut, ...shownAgainPatch(tableOut, "motor-costos-instalaciones", partidas.id) };
  assert.equal(isGeneratedOut(back, "table", "removed", partidas.id), false, "a table deleted alone comes back too");
  assert.equal(shownAgainPatch({ ...costs, removedApartados: undefined } as Block, "motor-costos-instalaciones", partidas.id), null, "nothing deleted: nothing changes");
});
