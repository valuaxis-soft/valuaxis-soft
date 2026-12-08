/**
 * Semana 10 (videos 10.2 y 10.3 de Álvaro), cálculo: la estructura del
 * enfoque de costos se ve aunque no esté configurado, las instalaciones se
 * vinculan con su tabla en cualquier sección, un renglón agregado con «+ fila»
 * cuenta en el cálculo, la tasa propia del enfoque de ingresos y los botones
 * de los mercados que dicen lo mismo que su interruptor. Datos inventados.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { captureScopeOf, captureSectionOf, installationsTableToLink, linkableTablesAcross, withLinkedCaptureTable, findCaptureTable } from "../src/features/valuations/calculation/construction-capture";
import { costDocumentBlocks } from "../src/features/valuations/calculation/cost-document";
import { DEFAULT_LAND, emptyInstallation, type CostCalculationDto } from "../src/features/valuations/calculation/cost-types";
import { incomeCaptureBlocks, incomeDocumentBlocks, partialIncomeBlocks } from "../src/features/valuations/calculation/income-document";
import { DEFAULT_INCOME, INCOME_METHOD_LABELS, OFFERED_INCOME_METHODS, OWN_RATE_METHOD, OWN_RATE_REASON, toIncomeEngineInput, type IncomeCalculationDto } from "../src/features/valuations/calculation/income-types";
import { incomeInputSchema } from "../src/features/valuations/calculation/income-schemas";
import { OWN_RATE_BLOCK_PREFIX, ownRateStarterBlocks, withOwnRateStarter, withoutUntouchedOwnRateStarter } from "../src/features/valuations/calculation/own-rate-blocks";
import { withTypedRow } from "../src/features/valuations/components/calculation/cost-calculation-panel";
import { addMarketLabel, settledMarkets } from "../src/features/valuations/components/calculation/market-calculation-panel";
import type { AppSection, Block, TableContent } from "../src/features/valuations/model";
import { construccionSection } from "../src/features/valuations/sections/construccion";
import { evaluateFormulaWorld, formulaCellKey } from "../src/features/valuations/services/table-formula-engine";
import { ensureTableV2, type TableV2 } from "../src/features/valuations/services/table";

const tablesOf = (blocks: Block[]) => blocks.flatMap((block) => [...block.tables, ...block.apartados.flatMap((apartado) => apartado.tables)]);

/* ----------------------- 1. Nada del cálculo se oculta ----------------------- */

const unconfiguredCosts = (): CostCalculationDto => ({
  land: { ...DEFAULT_LAND },
  types: [],
  constructions: [],
  installations: [],
  indirects: [],
  market: { adoptedUnitValue: null, subjectArea: null, baseArea: null },
  configured: false,
  typesCaptured: false,
  locked: false,
});

test("costs never configured: the dictamen has its structure (land, constructions, installations) instead of nothing (video 10.2, 05:00)", () => {
  assert.deepEqual(costDocumentBlocks(unconfiguredCosts(), null, null), [], "as before, without asking for the structure");
  const blocks = costDocumentBlocks(unconfiguredCosts(), null, null, { structure: true });
  const ids = tablesOf(blocks).map((table) => table.id);
  for (const part of ["terreno", "instalaciones-partidas"]) assert.ok(ids.some((id) => id.includes(part)), `the table ${part} is there, empty`);
});

/* ------------- 2. Instalaciones vinculadas con su tabla, en cualquier sección ------------- */

const INSTALLATION_HEADERS = ["#", "Tipo", "Descripción", "Unidad", "Cant.", "Edad", "VUT", "VUR", "Conservación", "Mantenimiento"];
const landSection = (): AppSection => {
  const own = {
    version: 2,
    id: "tbl-ie-terreno",
    title: "Tabla configurable",
    columns: INSTALLATION_HEADERS.map((name, index) => ({ id: `c${index}`, name })),
    rows: [["1", "O.C.", "Barda perimetral de block.", "ml", "40", "8", "40", "32", "Bueno", "Bueno"]]
      .map((values, row) => ({ id: `r${row}`, cells: Object.fromEntries(values.map((value, index) => [`c${index}`, { kind: "value" as const, value }])) })),
  } as TableV2;
  return {
    id: "terreno",
    title: "INFO TERRENO",
    enabled: true,
    blocks: [{
      id: "terreno-bloque-iv",
      title: "IV. TERRENO",
      sectionLabel: "",
      enabled: true,
      required: false,
      concepts: [],
      tables: [],
      images: [],
      apartados: [{ id: "iv-1", title: "IV.1 INSTALACIONES ESPECIALES, ELEMENTOS ACCESORIOS Y OBRAS COMPLEMENTARIAS (I.E., E.A., O.C.)", enabled: true, concepts: [], images: [], tables: [own as unknown as TableContent] }],
    }],
  } as unknown as AppSection;
};

test("without INF. CONSTRUCCIÓN, the installations table of INFO TERRENO is the one the costs link with (video 10.2, 06:22)", () => {
  const sections = [landSection()];
  const scope = captureScopeOf(sections);
  assert.equal([...scope.values()].includes("installations"), false, "not linked yet");
  assert.equal(installationsTableToLink(sections, scope), "tbl-ie-terreno");
  assert.ok(linkableTablesAcross(sections, scope).has("tbl-ie-terreno"), "it is offered to link, out of the construction section");

  const linked = [withLinkedCaptureTable(sections[0], "tbl-ie-terreno", "installations", null)];
  const after = captureScopeOf(linked);
  assert.equal([...after].find(([, kind]) => kind === "installations")?.[0], "tbl-ie-terreno");
  assert.equal(captureSectionOf(linked, "installations", after)?.id, "terreno");
  assert.ok(findCaptureTable(linked[0], "installations", after), "found where it lives, whatever the section");
  assert.equal(installationsTableToLink(linked, after), null, "linked once");
});

test("with INF. CONSTRUCCIÓN, its capture tables stay the ones linked, and a table elsewhere is not taken", () => {
  const construction = { ...construccionSection, id: "construccion" } as unknown as AppSection;
  const sections = [landSection(), construction];
  const scope = captureScopeOf(sections);
  assert.equal(captureSectionOf(sections, "installations", scope)?.id, "construccion");
  assert.equal(installationsTableToLink(sections, scope), null);

  // Deleted («Eliminar sección» keeps it aside, to restore): its tables are no longer the capture, his table of INFO TERRENO is.
  const deleted = [landSection(), { ...construction, removed: true }];
  const without = captureScopeOf(deleted);
  assert.equal([...without.values()].includes("installations"), false);
  assert.equal(installationsTableToLink(deleted, without), "tbl-ie-terreno");
});

test("a row added with the table's own «+ fila» is a row of the calculation, with what was typed (video 10.3, 11:20)", () => {
  const draft = {
    constructions: [],
    installations: [{ ref: "1", description: "", share: "P", unit: "" }, { ref: "2", description: "", share: "P", unit: "" }],
    indirects: [{ concept: "", percentage: "", base: "" }],
  } as never;
  const installations = withTypedRow(draft, "installations", ["C", "9", "Cisterna de 5 m³", "pza", "1", "10", "50"]) as unknown as { installations: Record<string, string>[] };
  assert.deepEqual(installations.installations[1], { ref: "2", description: "Cisterna de 5 m³", share: "C", unit: "pza", quantity: "1", age: "10", usefulLife: "50" });
  assert.deepEqual(installations.installations[0], { ref: "1", description: "", share: "P", unit: "" }, "the rows before it stay");
  const indirects = withTypedRow(draft, "indirects", ["Honorarios", "3", ""]) as unknown as { indirects: Record<string, string>[] };
  assert.deepEqual(indirects.indirects[0], { concept: "Honorarios", percentage: "3", base: "" }, "an empty cell leaves what the row had");
  const installation = emptyInstallation(0);
  assert.equal(installation.conservation, null, "its Cons. starts empty, as one added with the button: the list is the column's");
});

/* --------------------------- 3. Enfoque de ingresos --------------------------- */

const income = (patch: Partial<IncomeCalculationDto> = {}): IncomeCalculationDto => ({
  ...DEFAULT_INCOME,
  rentMarket: { adoptedUnitRent: null, subjectArea: null, comparables: [], homologation: null },
  configured: true,
  locked: false,
  ...patch,
} as IncomeCalculationDto);

test("two methods are offered: Bravo Armejo and «Construye tu propia tasa»; the others are kept for the valuations that use them", () => {
  assert.deepEqual([...OFFERED_INCOME_METHODS], ["tabla", OWN_RATE_METHOD]);
  assert.equal(INCOME_METHOD_LABELS.propia, "Construye tu propia tasa");
  assert.ok(INCOME_METHOD_LABELS.anualidad && INCOME_METHOD_LABELS.mercado, "anualidad and mercado still have their names, to print as before");
  assert.equal(incomeInputSchema.safeParse({ ...DEFAULT_INCOME, method: OWN_RATE_METHOD }).success, true);
  assert.equal(incomeInputSchema.safeParse({ ...DEFAULT_INCOME, method: "anualidad" }).success, true, "a valuation with anualidad still saves");
});

test("with «Construye tu propia tasa» the calculation writes no block: the section is his", () => {
  const own = income({ method: OWN_RATE_METHOD });
  const input = toIncomeEngineInput(own);
  assert.equal(input.ok, false);
  assert.equal(input.ok ? "" : input.reason, OWN_RATE_REASON);
  assert.deepEqual(incomeDocumentBlocks(own, null, OWN_RATE_REASON), []);
  assert.deepEqual(partialIncomeBlocks(own, OWN_RATE_REASON), []);
  assert.deepEqual(incomeCaptureBlocks(own, null), []);
  assert.ok(incomeDocumentBlocks(income(), null, "Falta la renta").length > 0, "Bravo Armejo still prints its structure without a value");
});

const formulaTables = (blocks: Block[]) => tablesOf(blocks).map((table) => ensureTableV2(table));
const setCell = (blocks: Block[], tableId: string, row: number, column: number, value: string): Block[] =>
  JSON.parse(JSON.stringify(blocks), function (this: unknown, key, item) {
    if (item && typeof item === "object" && (item as { id?: string }).id === `${OWN_RATE_BLOCK_PREFIX}-${tableId}` && Array.isArray((item as TableV2).rows)) {
      const table = item as TableV2;
      const rowId = table.rows[row].id;
      const columnId = table.columns[column].id;
      return { ...table, rows: table.rows.map((entry) => (entry.id === rowId ? { ...entry, cells: { ...entry.cells, [columnId]: { kind: "value", value } } } : entry)) };
    }
    return item;
  });

test("the starting blocks of the own rate are ordinary blocks with formulas between their tables: 10,000 a month, 20 % and 9 % give 1,066,666.67", () => {
  const starter = ownRateStarterBlocks();
  assert.ok(starter.every((block) => !block.id.startsWith("motor-")), "not the calculation's: editable and deletable as any block");
  assert.deepEqual(formulaTables(starter).map((table) => table.title), ["Rentas", "Deducciones", "Construcción de la tasa", "Valor por capitalización"]);
  let blocks = setCell(starter, "rentas", 0, 1, "10000");
  ["10", "2", "5", "3", "0"].forEach((rate, row) => { blocks = setCell(blocks, "deducciones", row, 1, rate); });
  ["5", "2", "1", "1"].forEach((rate, row) => { blocks = setCell(blocks, "tasa", row, 1, rate); });
  const tables = formulaTables(blocks);
  const results = evaluateFormulaWorld({ tables: new Map(tables.map((table) => [table.id, table])), concepts: new Map() });
  const value = tables.find((table) => table.title === "Valor por capitalización")!;
  const figures = value.rows.map((row) => {
    const result = results.cells.get(value.id)?.get(formulaCellKey(row.id, value.columns[1].id));
    assert.ok(result?.ok, `the formula of ${row.id} gives a figure`);
    return result.value;
  });
  assert.equal(figures[0], 96000, "120,000 a year less 24,000 of deductions");
  assert.equal(figures[1], 9);
  assert.ok(Math.abs(figures[2] - 1066666.67) < 0.01, `value ${figures[2]}`);
});

test("the starting blocks are put once, and leaving the method takes back only the ones he never touched", () => {
  const section = { id: "ingresos", title: "INGRESOS", enabled: true, blocks: [] } as unknown as AppSection;
  const once = withOwnRateStarter(section);
  assert.equal(once.blocks.length, 1);
  assert.equal(withOwnRateStarter(once), once, "not twice");
  assert.equal(withoutUntouchedOwnRateStarter(once).blocks.length, 0);
  const touched = { ...once, blocks: setCell(once.blocks, "rentas", 0, 1, "8500") };
  assert.equal(withoutUntouchedOwnRateStarter(touched).blocks.length, 1, "what he wrote stays");
});

/* -------------------- 4. Botones de los mercados e interruptor -------------------- */

test("a market not added has its «Agregar…» and its switch off; the one added, its switch on (video 10.3, 07:21)", () => {
  const sales = ["TERRENO_VENTA", "INMUEBLE_VENTA"] as const;
  const allOn = () => true;
  // A land valuation: only land for sale captured. The switch of buildings for sale was on: it goes off.
  assert.deepEqual(settledMarkets(sales, ["TERRENO_VENTA"], allOn), { shown: ["TERRENO_VENTA"], off: ["INMUEBLE_VENTA"] });
  // Nothing captured: the first market, to start from, and the other one off.
  assert.deepEqual(settledMarkets(sales, [], allOn), { shown: ["TERRENO_VENTA"], off: ["INMUEBLE_VENTA"] });
  // A switch already off is left as it is.
  assert.deepEqual(settledMarkets(sales, ["TERRENO_VENTA"], (type) => type === "TERRENO_VENTA").off, []);
  // The rents share one switch: it stays on while one of them is added.
  assert.deepEqual(settledMarkets(["INMUEBLE_RENTA", "TERRENO_RENTA"], ["TERRENO_RENTA"], allOn), { shown: ["TERRENO_RENTA"], off: [] });
});

test("«Agregar…» names the market as its switch does", () => {
  assert.equal(addMarketLabel("INMUEBLE_VENTA"), "Agregar mercado de venta de inmuebles");
  assert.equal(addMarketLabel("TERRENO_VENTA"), "Agregar mercado de venta de terrenos");
  assert.equal(addMarketLabel("TERRENO_RENTA"), "Agregar mercado de renta de terrenos");
  assert.equal(addMarketLabel("INMUEBLE_RENTA", "inmueble"), "Agregar mercado de renta de inmuebles");
  assert.match(addMarketLabel("INMUEBLE_VENTA", "maquinaria"), /^Agregar mercado de /);
});
