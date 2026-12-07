/**
 * The machinery cost approach captured in the dictamen's own tables, like the
 * firm's Excel (video 9.9, 04:15–10:17): the quotation options with an X,
 * «No aplica» as exchange rate of a national quotation, the V.R.N. por
 * indexación (book: US$25,000, índices 31.40 de 1966 y 309.52 de 2025, T.C.
 * 17.65), and the structure of the approaches written also before a result
 * (videos 9.9, 12:38 and 9.12, 04:35: «V. TERRENO» and «VI. RESUMEN DEL
 * ENFOQUE DE COSTOS» printed empty). Also the subject's lives taken from
 * «Datos» (video 9.11, 00:00), the characteristics without numeric warnings
 * (9.9, 18:08) and the calculated concepts only of the block (9.12, 03:00).
 */
import assert from "node:assert/strict";
import test from "node:test";
import { computeMachineryCost } from "../src/features/valuations/engine/machinery";
import {
  machineryCostBlocks,
  machineryCostTableId,
  machineryMarketBlocks,
  machineryMarketTableId,
  MACHINERY_INDEXATION_APARTADO_ID,
  exchangeRateText,
} from "../src/features/valuations/calculation/machinery-document";
import {
  EMPTY_MACHINERY_ITEM,
  EMPTY_MACHINERY_INDEXATION,
  NOT_APPLICABLE_TEXT,
  appliedExchangeRate,
  machineryCostFigures,
  emptyOffer,
  toMachineryCostEngineInput,
  type MachineryCostDto,
  type MachineryMarketDto,
} from "../src/features/valuations/calculation/machinery-types";
import { machineryInputSchema } from "../src/features/valuations/calculation/machinery-schemas";
import { findMachinerySubjectLife, subjectWithLife } from "../src/features/valuations/calculation/machinery-subject-life";
import { generatedConceptContainers } from "../src/features/valuations/components/editor/generated-concepts";
import { ensureTableV2, insertTableRow, numericCellProblem, setCellFormula, setColumnHidden } from "../src/features/valuations/services/table";
import { buildFormulaIndex, compileFormula } from "../src/features/valuations/services/formula-references";
import { applyValuationFormulas } from "../src/features/valuations/services/valuation-formulas";
import { editGeneratedTable, sourceOf as sourceOfTable } from "../src/features/valuations/calculation/generated-table-layout";
import type { AppSection, Block, Concept, TableContent } from "../src/features/valuations/model";

const close = (actual: number, expected: number, label: string, tolerance = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} ≠ ${expected}`);

const item: MachineryCostDto["item"] = {
  ...EMPTY_MACHINERY_ITEM, quotedPrice: 25_000, exchangeRate: 17.65, otherFactor: 1, age: 4, usefulLife: 30, rating: 8,
  conservation: 0.975, maintenance: 0.95, technological: 1, economic: 0.8,
};
const cost = (patch: Partial<MachineryCostDto> = {}): MachineryCostDto => ({ item, attachments: [], rounding: null, conservationTwice: true, ...patch });
const engine = (dto: MachineryCostDto) => {
  const input = toMachineryCostEngineInput(dto);
  assert.ok(input.ok, input.ok ? "" : input.reason);
  return computeMachineryCost(input.input);
};
const tablesOf = (blocks: Block[]) => blocks.flatMap((block) => [...block.tables, ...block.apartados.flatMap((apartado) => apartado.tables)]);
const tableOf = (blocks: Block[], id: string) => {
  const table = tablesOf(blocks).find((item) => item.id === id);
  assert.ok(table, `table ${id}`);
  return ensureTableV2(table as TableContent);
};

test("V.R.N. por indexación: the book's 25,000 × 309.52 / 31.40 × 17.65", () => {
  const indexation = { ...EMPTY_MACHINERY_INDEXATION, price: 25_000, originYear: "1966", originIndex: 31.4, currentYear: "2025", currentIndex: 309.52 };
  assert.ok(machineryInputSchema.safeParse({ cost: cost({ indexation }) }).success);
  const result = engine(cost({ indexation }));
  close(result.item.indexation!.factor, 9.857324840764331, "factor de indexación (9.86)");
  close(result.item.indexation!.adjustedPrice, 246_433.1210191083, "precio ajustado a la fecha (USD)");
  close(result.item.quotedMxn, 4_349_544.59, "V.R.N. ajustado en pesos", 0.01);
  assert.ok(result.trace.find("meh.bien.indexacion.factor"), "the memoria shows the factor");
  // Turned off, the quotation is the one captured.
  close(engine(cost({ indexation: { ...indexation, enabled: false } })).item.quotedMxn, 441_250, "sin indexación");
  // Without its indices it does not calculate and says what is missing.
  const missing = toMachineryCostEngineInput(cost({ indexation: { ...indexation, originIndex: null } }));
  assert.equal(missing.ok, false);
  assert.match(missing.ok ? "" : missing.reason, /índices de costo/);
  // Its table with the Excel's columns and formulas, in V.R.N.
  const blocks = machineryCostBlocks(cost({ indexation }), result, { capture: true });
  assert.ok(blocks[0].apartados.some((apartado) => apartado.id === MACHINERY_INDEXATION_APARTADO_ID));
  const table = tableOf(blocks, machineryCostTableId("indexacion"));
  assert.deepEqual(table.columns.map((column) => column.name).slice(0, 7), ["Precio de venta sugerido por fabricante", "Año de origen", "Índice de costo de origen", "Año actual", "Índice de costo actual", "Factor de Indexación", "Precio ajustado a la fecha"]);
  // Without indexation the dictamen does not print its table.
  assert.equal(machineryCostBlocks(cost(), engine(cost()))[0].apartados.some((apartado) => apartado.id === MACHINERY_INDEXATION_APARTADO_ID), false);
});

test("«No aplica» as exchange rate: a national quotation counts at 1 and prints «No aplica»", () => {
  for (const text of ["No aplica", "no aplica.", "N/A", "NA"]) assert.ok(NOT_APPLICABLE_TEXT.test(text), text);
  assert.equal(NOT_APPLICABLE_TEXT.test("17.65"), false);
  const national = { ...item, quotedPrice: 441_250, exchangeRate: 0, exchangeRateApplies: false };
  assert.equal(appliedExchangeRate(national), 1);
  close(engine(cost({ item: national })).item.quotedMxn, 441_250, "V.R.N. en pesos");
  assert.equal(exchangeRateText(national), "No aplica");
  assert.equal(exchangeRateText(item), "17.6500");
  const parsed = machineryInputSchema.safeParse({ cost: cost({ item: national }) });
  assert.ok(parsed.success);
  assert.equal(parsed.data.cost?.item.exchangeRateApplies, false, "kept when saved");
});

test("the quotation options print with an X on the chosen one, plain in the dictamen and as a table being captured", () => {
  const chosen = cost({ item: { ...item, quotationKind: "Usado Igual" } });
  const result = engine(chosen);
  const printed = tableOf(machineryCostBlocks(chosen, result), machineryCostTableId("cotizacion"));
  assert.equal(printed.schema?.plain, true);
  const marks = Object.values(printed.rows[0].cells).map((cell) => (cell.kind === "value" ? cell.value : ""));
  assert.deepEqual(marks.map((mark) => mark.includes("X")), [false, true, false, false]);
  // In the editor it is a table, where each option is clicked (the editor leaves plain tables out).
  const captured = tableOf(machineryCostBlocks(chosen, result, { capture: true }), machineryCostTableId("cotizacion"));
  assert.notEqual(captured.schema?.plain, true);
  // None chosen, the dictamen leaves it out.
  assert.equal(tablesOf(machineryCostBlocks(cost(), engine(cost()))).some((table) => table.id === machineryCostTableId("cotizacion")), false);
});

test("the cost approach writes its structure before a result: the template's empty «TERRENO» and «RESUMEN» go away", () => {
  const empty = cost({ item: { ...EMPTY_MACHINERY_ITEM } });
  assert.deepEqual(machineryCostBlocks(empty, null), [], "nothing without a result unless asked for its structure");
  const structure = machineryCostBlocks(empty, null, { structure: true });
  assert.equal(structure.length, 1);
  const ids = tablesOf(structure).map((table) => table.id);
  // Attachments only when there are some; being captured, always (to add the first).
  for (const name of ["identificacion", "estado", "vrn-unitario", "vrn-instalado", "vnr"] as const) {
    assert.ok(ids.includes(machineryCostTableId(name)), name);
  }
  // The value box only with a result.
  assert.equal(JSON.stringify(structure).includes("VALOR FÍSICO DEL BIEN"), false);
  assert.ok(JSON.stringify(machineryCostBlocks(cost(), engine(cost()), { structure: true })).includes("VALOR FÍSICO DEL BIEN"));
  // The market too, before the first offer.
  const market: MachineryMarketDto = { offerLevel: null, usefulLife: 30, rounding: -4, characteristics: [], offers: [] };
  assert.equal(machineryMarketBlocks(market, item, null).length, 0);
  assert.equal(machineryMarketBlocks(market, item, null, { structure: true }).length, 1);
});

test("Características técnicas: brand, location and figures in one column never warn as numeric", () => {
  const market: MachineryMarketDto = {
    offerLevel: null, usefulLife: 30, rounding: -4, characteristics: [],
    offers: [
      { ...emptyOffer(0), brand: "Marca Inventada", location: "Ciudad Ficticia", price: 379_000, age: 3 },
      { ...emptyOffer(1), brand: "Marca Inventada", location: "Ciudad Ficticia", price: 445_000, age: 2 },
      { ...emptyOffer(2), brand: "Marca Inventada", location: "Ciudad Ficticia", price: 390_000, age: 4 },
    ],
  };
  const table = tableOf(machineryMarketBlocks(market, item, null, { capture: true }), machineryMarketTableId("caracteristicas"));
  for (const column of table.columns.slice(1)) {
    for (const row of table.rows) assert.equal(numericCellProblem(table, column.id, row.cells[column.id]), null, `${column.name} · ${JSON.stringify(row.cells[column.id])}`);
  }
});

test("the subject's age and useful life come from «Datos» when the cost capture has none", () => {
  const concept = (label: string, value: string): Concept => ({ id: label, label, value, type: "text" } as Concept);
  const sections = [{
    id: "datos", enabled: true,
    blocks: [{ id: "vida", concepts: [], apartados: [{ id: "a", concepts: [concept("Edad cronológica", "4 años"), concept("Vida útil total", "30"), concept("Vida útil remanente", "26")] }] }],
  }] as unknown as AppSection[];
  const life = findMachinerySubjectLife(sections);
  assert.deepEqual(life, { age: 4, usefulLife: 30 });
  const subject = subjectWithLife({ ...EMPTY_MACHINERY_ITEM }, life);
  assert.equal(subject.age, 4);
  assert.equal(subject.usefulLife, 30);
  // What the cost capture has stays.
  assert.equal(subjectWithLife({ ...EMPTY_MACHINERY_ITEM, age: 5 }, life).age, 5);
  // The characteristics print them for the subject: Edad 4, V.U.T. 30, V.U.R. 26.
  const market: MachineryMarketDto = { offerLevel: null, usefulLife: 30, rounding: -4, characteristics: [], offers: [{ ...emptyOffer(0), price: 379_000, age: 3 }] };
  const table = tableOf(machineryMarketBlocks(market, subject, null, { capture: true }), machineryMarketTableId("caracteristicas"));
  const subjectColumn = table.columns[1].id;
  const text = (cell: (typeof table.rows)[number]["cells"][string]) => (cell?.kind === "value" ? cell.value : "");
  const values = table.rows.map((row) => text(row.cells[subjectColumn]));
  assert.ok(values.includes("4") && values.includes("30") && values.includes("26"), values.join(" | "));
});

test("the calculated concepts editor lists the block's only: a subbloque's are the appraiser's", () => {
  const own = { id: "c-1", label: "", value: "", type: "text" } as Concept;
  const block = { id: "b", concepts: [], apartados: [{ id: "datos", title: "DATOS DE COMPARABLES (VEHÍCULOS EN VENTA)", concepts: [own], tables: [], images: [] }] } as unknown as Block;
  assert.deepEqual(generatedConceptContainers(block), [], "no empty «—» concept under the subbloque's title");
  const withResult = { ...block, concepts: [{ id: "r", label: "Dispersión", value: "1.2", type: "text" } as Concept] } as Block;
  assert.deepEqual(generatedConceptContainers(withResult).map(({ container }) => container.id), ["b"]);
});

test("video 9.16, obs. 15–16: with only the quotation, the V.R.N. and the installed value print; the FEd waits for the age", () => {
  // Invented: a national quotation of $525,000 (T.C. 1), 5 % customs and 5 % freight, no age yet.
  const partial = cost({ item: { ...EMPTY_MACHINERY_ITEM, quotedPrice: 525_000, exchangeRate: 1, otherFactor: 1, customs: 0.05, freight: 0.05 } });
  assert.equal(toMachineryCostEngineInput(partial).ok, false, "the engine still waits for the age");
  const figures = machineryCostFigures(partial);
  close(figures.quotedMxn ?? NaN, 525_000, "cotización en MXN");
  close(figures.newReplacementValue ?? NaN, 525_000, "V.R.N. unitario");
  close(figures.expensesRate ?? NaN, 0.1, "suma de gastos");
  close(figures.installedValue ?? NaN, 577_500, "V.R.N. instalado");
  assert.equal(figures.ageFactor, undefined);
  assert.equal(figures.value, undefined);

  const blocks = machineryCostBlocks(partial, null, { capture: true });
  const value = (cell: unknown) => (cell && typeof cell === "object" && (cell as { kind?: string }).kind === "value" ? (cell as { value: string }).value.replace(/\s+/g, "") : "");
  const unit = tableOf(blocks, machineryCostTableId("vrn-unitario"));
  const unitRow = unit.columns.map((column) => value(unit.rows[0].cells[column.id]));
  assert.equal(unitRow[6], "$525,000.00", unitRow.join(" | "));
  assert.equal(unitRow[8], "$525,000.00", unitRow.join(" | "));
  const installed = tableOf(blocks, machineryCostTableId("vrn-instalado"));
  const first = installed.columns.map((column) => value(installed.rows[0].cells[column.id]));
  assert.equal(first[first.length - 1], "$577,500.00", first.join(" | "));
  const second = installed.columns.map((column) => value(installed.rows[1].cells[column.id]));
  assert.equal(second[0], "$26,250.00", second.join(" | "));
  assert.equal(second[1], "$26,250.00", second.join(" | "));
  assert.equal(second[6], "$52,500.00", second.join(" | "));
  // Every numeric cell reads as a figure: no red «—» while the age is missing.
  for (const column of installed.columns) for (const row of installed.rows) assert.equal(numericCellProblem(installed, column.id, row.cells[column.id]), null, `${column.name}`);
});

test("video 9.16, obs. 18: a row of the appraiser's own reads the V.R.N. unitario of the other table, also before the age and with its columns hidden", () => {
  // Invented: US$25,000 at 17.65 = $441,250.00; 5 % of it in a row added under «V.R.N. instalado del bien».
  const partial = cost({ item: { ...EMPTY_MACHINERY_ITEM, quotedPrice: 25_000, exchangeRate: 17.65, otherFactor: 1, customs: 0.05, freight: 0.05 } });
  const blocks = machineryCostBlocks(partial, null, { structure: true });
  const sections: AppSection[] = [{ id: "costos", label: "COSTOS", title: "COSTOS", sourceFile: "", enabled: true, required: false, blocks }];
  const replace = (id: string, change: (table: TableContent) => TableContent) => {
    for (const block of blocks) for (const holder of [block, ...block.apartados]) holder.tables = holder.tables.map((table) => (table.id === id ? change(table) : table));
  };
  // As in his video: the calculation's columns of the unit table hidden.
  replace(machineryCostTableId("vrn-unitario"), (table) => {
    const v2 = ensureTableV2(table);
    return setColumnHidden(setColumnHidden(v2, v2.columns[6].id, true), v2.columns[8].id, true) as unknown as TableContent;
  });
  const index = buildFormulaIndex(sections);
  for (const text of ["=A1*[V.R.N. unitario del bien]!I1", "=A1*[V.R.N. unitario del bien]!G1"]) {
    replace(machineryCostTableId("vrn-instalado"), (table) => editGeneratedTable(sourceOfTable(table) as unknown as TableContent, (shown) => {
      const withRow = insertTableRow(ensureTableV2(shown), 2);
      const compiled = compileFormula(text, { index, table: withRow });
      assert.ok(compiled.ok, text);
      return setCellFormula(withRow, withRow.rows[2].id, withRow.columns[0].id, compiled.formula) as unknown as TableContent;
    }));
    const computed = applyValuationFormulas(sections)[0].blocks
      .flatMap((block) => [...block.tables, ...block.apartados.flatMap((apartado) => apartado.tables)])
      .find((table) => table.id === machineryCostTableId("vrn-instalado"));
    const v2 = ensureTableV2(computed as TableContent);
    const result = v2.formulaResults?.[`${v2.rows[2].id}:${v2.columns[0].id}`];
    assert.deepEqual(result?.ok ? { ok: true, value: result.value } : result, { ok: true, value: 22_062.5 }, `${text}: ${JSON.stringify(result)}`);
  }
});
