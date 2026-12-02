/**
 * Video 9.3 (05:14 to 13:50 and 24:20): the appraiser sees the formula of
 * every figure the calculation gives, with the cells it reads, and changes
 * it; a formula with the columns of its own row is not circular, waits for an
 * empty cell, follows its row and is taken off whole. Data are invented.
 */
import assert from "node:assert/strict";
import test from "node:test";

import { formulaOfText, collectFormulas, reconcileFormulas, withFormulaTexts } from "../src/features/valuations/calculation/captured-formulas";
import { captureDisplayBlocks } from "../src/features/valuations/calculation/capture-display";
import { normalizeCapture } from "../src/features/valuations/calculation/construction-capture";
import { costCaptureColumns, costDocumentBlocks, costFormulaPlaces } from "../src/features/valuations/calculation/cost-document";
import { costInputSchema } from "../src/features/valuations/calculation/cost-schemas";
import { COST_PERCENT_FIELDS, DEFAULT_LAND, costColumnsOf, costEngineConfig, emptyInstallation, toCostEngineInput, type CostCalculationDto } from "../src/features/valuations/calculation/cost-types";
import { parseFactorInput } from "../src/features/valuations/calculation/factor-input";
import { isPendingFormula, parseDecimal } from "../src/features/valuations/calculation/free-formula";
import { editGeneratedTable } from "../src/features/valuations/calculation/generated-table-layout";
import { marketCaptureColumns, marketDocumentBlocks } from "../src/features/valuations/calculation/market-document";
import { defaultMarketSettings, marketEngineConfig, toMarketEngineInput, withMarketFigure, type ComparableDto, type MarketCalculationDto } from "../src/features/valuations/calculation/market-types";
import { withRowsRenamed, withoutInstallation } from "../src/features/valuations/components/calculation/cost-calculation-panel";
import { conservationWarning } from "../src/features/valuations/components/editor/construction-capture-table";
import { appliedFormulaDraft } from "../src/features/valuations/components/editor/formula-editing";
import { computeCostApproach } from "../src/features/valuations/engine/costs";
import { computeIncomeApproach } from "../src/features/valuations/engine/income";
import { computeMachineryMarket } from "../src/features/valuations/engine/machinery";
import { incomeCaptureBlocks } from "../src/features/valuations/calculation/income-document";
import { DEFAULT_INCOME, incomeEngineConfig, toIncomeEngineInput, type IncomeCalculationDto } from "../src/features/valuations/calculation/income-types";
import { machineryMarketBlocks } from "../src/features/valuations/calculation/machinery-document";
import { DEFAULT_MACHINERY_COST, DEFAULT_MACHINERY_MARKET, emptyOffer, toMachineryMarketEngineInput } from "../src/features/valuations/calculation/machinery-types";
import { computeMarketApproach } from "../src/features/valuations/engine/market";
import { Trace } from "../src/features/valuations/engine/trace";
import type { AppSection, Block, TableContent } from "../src/features/valuations/model";
import { construccionSection } from "../src/features/valuations/sections/construccion";
import { buildFormulaIndex, formulaTextProblem, shiftedFormulaText, withLiveTables, type FormulaIndex } from "../src/features/valuations/services/formula-references";
import { liveFormulaText, liveFormulaWarning, readableFormulaText, resolveCaptureFormulas, resolveLiveFormula, systemFormulaText, withReferencesMoved, withValueAtPath, type LiveFormulaOwner } from "../src/features/valuations/services/live-formulas";
import { appendTableColumn, ensureTableV2, getDisplayColumns, headerGroupOfColumn, moveColumnBesideHeaderGroup, removeTableColumn, type TableV2 } from "../src/features/valuations/services/table";

const types = [
  { id: 1, ref: "T-1", description: "Casa", classification: "", quality: "", area: 150, age: 12, usefulLife: 60 },
  // Past its useful life: the age factor takes age + 1.
  { id: 2, ref: "T-2", description: "Bodega", classification: "", quality: "", area: 30, age: 50, usefulLife: 50 },
];
const row = { conservation: 0.975, conservationRating: null, ageFactor: null, otherFactor: 0.9, resultantFactor: null, completion: 0.8, undivided: 0.5 };
const costs = (patch: Partial<CostCalculationDto> = {}): CostCalculationDto => ({
  land: { ...DEFAULT_LAND, subjectArea: 300, referenceArea: 200, unitValue: 4100, factors: { ...DEFAULT_LAND.factors, location: 1.05 } },
  types,
  constructions: [{ ...types[0], ...row, extraFactors: [0.95], unitReplacementCost: 9800 }, { ...types[1], ...row, unitReplacementCost: 4000 }],
  installations: ["1", "2", "3"].map((ref, index) => ({
    ...emptyInstallation(index), ref, description: `Instalación ${ref}`, unit: "lote", quantity: 2, age: 6, usefulLife: 20 + index * 10, conservation: 0.95, unitReplacementCost: 10_000, completion: 0.9,
  })),
  indirects: [{ concept: "Proyecto", percentage: 0.1, base: null }],
  columns: { constructions: { other: "Otro", extra: ["Funcional"] }, installations: { other: "Otro", extra: [] }, showMaintenance: null },
  market: { adoptedUnitValue: null, subjectArea: null, baseArea: null },
  configured: true, typesCaptured: true, locked: false,
  ...patch,
});

function calculated(calculation: CostCalculationDto, capture = true) {
  const input = toCostEngineInput(calculation);
  assert.ok(input.ok);
  const trace = new Trace();
  const result = computeCostApproach(input.input, costEngineConfig(calculation), trace);
  return { result, trace, blocks: costDocumentBlocks(calculation, result, trace, { capture }) };
}
const section = (blocks: Block[]): AppSection => ({ id: "costos", label: "COSTOS", title: "COSTOS", sourceFile: "", enabled: true, required: false, blocks });
const tablesOf = (blocks: Block[]) => blocks.flatMap((block) => [...block.tables, ...block.apartados.flatMap((apartado) => apartado.tables)].map((table) => ({ blockId: block.id, blockTitle: block.title, table })));
/** The index as the editor holds it: the saved pages with the ones being captured over them. */
const indexOf = (saved: Block[], live: Block[]): FormulaIndex => withLiveTables(
  buildFormulaIndex([section(saved)]),
  tablesOf(captureDisplayBlocks(saved, { blocks: live, placeholderIds: [] }).filter((item) => item.capture).map((item) => item.block)),
);

/** Every figure with a formula gives itself when that formula is computed over the figures it reads. */
function everyFormulaGivesItsFigure(index: FormulaIndex, owner: LiveFormulaOwner, rounded = 1e-9) {
  let checked = 0;
  for (const entry of index.tables) {
    for (const tableRow of entry.table.rows) {
      for (const [columnId, cell] of Object.entries(tableRow.cells)) {
        if (cell.kind !== "value" || !cell.calc?.formula || cell.calc.value === null || cell.calc.typed !== undefined) continue;
        const home = { tableId: entry.id, rowId: tableRow.id, columnId };
        const text = systemFormulaText(home, index);
        assert.ok(text, `${entry.name} ${columnId} shows its formula`);
        const live = liveFormulaText(text, index, { home, owner });
        assert.ok(live.ok, `${text}: ${live.ok ? "" : live.message}`);
        const given = parseDecimal(live.text);
        assert.ok(given !== null && Math.abs(given - cell.calc.value) <= rounded * Math.max(1, Math.abs(cell.calc.value)), `${entry.name} ${text} = ${given}, not ${cell.calc.value}`);
        checked += 1;
      }
    }
  }
  return checked;
}

test("costs: every figure of the pages shows the formula it is calculated with, and that formula gives it", () => {
  const { blocks } = calculated(costs());
  const index = indexOf([], blocks);
  const checked = everyFormulaGivesItsFigure(index, "COSTOS");
  // Sup., FRe and the two values of the land; VUR, Edad and FRe of each row and its five figures; base and amount of the indirect.
  assert.equal(checked, 4 + 5 * 3 + 5 * 5 + 2);
  const at = costCaptureColumns(costColumnsOf(costs().columns));
  const fre = (list: "constructions" | "installations", ref: string, refs: string[]) =>
    systemFormulaText({ tableId: at[list].table, rowId: at[list].rows(refs)[refs.indexOf(ref)], columnId: at[list].resultantFactor }, index);
  assert.equal(fre("installations", "2", ["1", "2", "3"]), "=I2*J2*K2");
  assert.equal(fre("constructions", "T-1", ["T-1", "T-2"]), "=G1*H1*I1*J1", "an added factor multiplies it");
  assert.equal(systemFormulaText({ tableId: at.constructions.table, rowId: at.constructions.rows(["T-1", "T-2"])[1], columnId: at.constructions.ageFactor }, index), "=1-(D2/(D2+1))^1.4", "past its useful life");
  // What the document keeps never carries them.
  assert.ok(!JSON.stringify(calculated(costs(), false).blocks).includes("calc"));
});

const comparable = (id: string, reference: number, patch: Partial<ComparableDto> = {}): ComparableDto => ({
  id, reference, location: `Calle ${reference}`, area: 200 + reference * 10, price: 2_000_000 + reference * 50_000,
  landUse: null, shape: null, zone: null, frontage: null, depth: null, topography: null, services: null, notes: null,
  sourceName: null, contactName: null, contactPhone: null, url: null, offerDate: null, photos: [],
  factors: [{ type: "NEGOCIACION", value: 0.95, subjectRating: null, comparableRating: null, justification: null }],
  ...patch,
});
function market(patch: Partial<MarketCalculationDto["settings"]> = {}) {
  const calculation: MarketCalculationDto = {
    settings: { ...defaultMarketSettings("TERRENO_VENTA"), subjectArea: 260, surfacePower: 3, ...patch },
    comparables: [comparable("c-a", 1), comparable("c-b", 2)], locked: false,
  };
  const input = toMarketEngineInput(calculation);
  assert.ok(input.ok);
  const result = computeMarketApproach(input.input, marketEngineConfig(calculation.settings));
  return { calculation, result, blocks: marketDocumentBlocks(calculation, result, { capture: true }) };
}

test("market: the unit value, Sup., FRe and the homologated value show their formulas, and what is typed over them follows", () => {
  const { calculation, blocks, result } = market();
  assert.equal(everyFormulaGivesItsFigure(indexOf([], blocks), "MERCADO:TERRENO_VENTA"), 2 * (1 + 4));
  const typed = withMarketFigure(calculation.settings, "c-a", "resultant", { value: 1.5, formula: "=3/2" });
  const changed = market(typed);
  const [first, second] = changed.result.homologation.comparables;
  assert.equal(first.resultantFactor, 1.5);
  assert.equal(first.homologatedUnitValue, 1.5 * first.unitValue, "the homologated value takes it");
  assert.equal(second.resultantFactor, result.homologation.comparables[1].resultantFactor);
  assert.equal(changed.result.homologation.stats.mean, (first.homologatedUnitValue + second.homologatedUnitValue) / 2, "and the mean");
  const back = withMarketFigure(typed as never, "c-a", "resultant", { value: null, formula: null });
  assert.deepEqual([back.figures, back.formulas], [{}, {}]);
  assert.deepEqual(Object.keys(marketCaptureColumns(calculation).homologation.figures), ["unitValue", "resultant", "homologated"]);
});

test("costs: a figure typed over enters what comes after it, is saved and is the memory's", () => {
  const rounding = { land: null, constructions: null, installations: null, physicalValue: null };
  const before = calculated(costs({ rounding })).result;
  const changed = costs({ rounding, installations: costs().installations.map((item, index) => (index === 0 ? { ...item, figures: { vnr: 5000 } } : item)) });
  const { result, trace } = calculated(changed);
  const own = calculated(costs()).trace.find("costos.instalaciones.1.vnrParcial")!.value;
  assert.ok(Math.abs(result.physicalValue - (before.physicalValue - own + 5000 + (5000 - own) * 0.1)) < 1e-6, "C, the indirects on B + C and the physical value");
  assert.deepEqual([trace.find("costos.instalaciones.1.vnrParcial")!.formula, trace.find("costos.instalaciones.1.vnrParcial")!.inputs.formula], ["capturado por el valuador", own]);
  const parsed = costInputSchema.parse({ ...changed, columns: changed.columns, installations: changed.installations });
  assert.deepEqual(parsed.installations[0].figures, { vnr: 5000 });
  assert.equal(costInputSchema.safeParse({ ...changed, installations: [{ ...changed.installations[0], figures: { otra: 1 } }] }).success, false);
});

test("machinery and income: their figures show their formulas too, and a rent typed over enters the income", () => {
  const offer = { ...emptyOffer(0), price: 900_000, fees: 0.02, installation: 0.01, age: 4, usefulLife: 15, rating: 8, maintenance: 0.95 };
  const machinery = { ...DEFAULT_MACHINERY_MARKET, offers: [offer, { ...offer, ref: "C2", price: 800_000, age: 20 }] };
  const compute = (market: typeof machinery) => {
    const input = toMachineryMarketEngineInput(market);
    assert.ok(input.ok);
    return computeMachineryMarket(input.input);
  };
  const result = compute(machinery);
  const pages = machineryMarketBlocks(machinery, DEFAULT_MACHINERY_COST.item, result, { capture: true });
  assert.equal(everyFormulaGivesItsFigure(indexOf([], pages), "MAQUINARIA"), 2 * 5);
  const typed = compute({ ...machinery, offers: [{ ...offer, figures: { resultant: 0.5 } }, machinery.offers[1]] });
  assert.equal(typed.offers[0].value, 0.5 * typed.offers[0].adjustedPrice);

  const income: IncomeCalculationDto = {
    ...DEFAULT_INCOME, rentableUnits: [{ description: "Local", area: 100, unitRent: 150 }, { description: "Bodega", area: 40, unitRent: 90 }], deductions: [], appliedRate: 0.08,
    rentMarket: { adoptedUnitRent: null, concludedMonthlyRent: null, subjectArea: null, comparables: [], homologation: null }, configured: true, locked: false,
  } as IncomeCalculationDto;
  const rent = (value: IncomeCalculationDto) => {
    const input = toIncomeEngineInput(value);
    assert.ok(input.ok);
    return computeIncomeApproach(input.input, incomeEngineConfig(value));
  };
  assert.equal(everyFormulaGivesItsFigure(indexOf([], incomeCaptureBlocks(income, rent(income))), "INGRESOS"), 2);
  assert.equal(rent(income).grossMonthlyRent, 100 * 150 + 40 * 90);
  const changed = { ...income, rentableUnits: [{ ...income.rentableUnits[0], monthlyRent: 20_000 }, income.rentableUnits[1]] };
  assert.equal(rent(changed).grossMonthlyRent, 20_000 + 40 * 90);
  assert.match(JSON.stringify(incomeCaptureBlocks(changed, rent(changed))), /\$20,000\.00/);
});

/** The pages with a column of the appraiser's at the end of the installations («Columna 15»), and what he writes in it. */
function withOwnColumn(calculation: CostCalculationDto, values: string[]) {
  const at = costCaptureColumns(costColumnsOf(calculation.columns));
  let ownId = "";
  const saved = calculated(calculation, false).blocks.map((block) => ({
    ...block,
    apartados: block.apartados.map((apartado) => ({
      ...apartado,
      tables: apartado.tables.map((table) => (table.id !== at.installations.table ? table : editGeneratedTable(table, (current) => {
        const added = appendTableColumn(ensureTableV2(current), "Columna 15");
        ownId = added.columns.find((column) => column.name === "Columna 15")!.id;
        return { ...added, rows: added.rows.map((item, index) => ({ ...item, cells: { ...item.cells, [ownId]: { kind: "value", value: values[index] ?? "" } } })) } as unknown as TableContent;
      }))),
    })),
  }));
  return { saved, ownId, at };
}

test("FRe =Cons*Edad*Otro*Columna15 is no circular reference: it waits for the empty cell, calculates when it is filled and is copied along its column", () => {
  const calculation = costs();
  const empty = withOwnColumn(calculation, []);
  const { at } = empty;
  const rows = at.installations.rows(["1", "2", "3"]);
  const home = (index: number) => ({ tableId: at.installations.table, rowId: rows[index], columnId: at.installations.resultantFactor });
  const index = indexOf(empty.saved, calculated(calculation).blocks);
  const letters = getDisplayColumns(index.tableById.get(at.installations.table)!.table).map((column) => column.name);
  assert.equal(letters[14], "Columna 15", "O");

  // Empty: kept, and the field counts as if nothing was typed.
  const waiting = liveFormulaText("=I1*J1*K1*O1", index, { home: home(0), owner: "COSTOS", pending: true });
  assert.ok(waiting.ok);
  assert.ok(isPendingFormula(waiting.text));
  assert.equal(formulaOfText(waiting.text), null);
  assert.equal(parseDecimal(waiting.text), null, "never a zero");
  assert.equal(readableFormulaText(waiting.text, index, home(0)), "=I1*J1*K1*O1");
  assert.match(liveFormulaWarning(resolveLiveFormula(waiting.text, index, "COSTOS", home(0)).problems)!, /O1 está vacía: la fórmula se queda escrita/);
  const refused = liveFormulaText("=I1*J1*K1*O1", index, { home: home(0), owner: "COSTOS" });
  assert.ok(!refused.ok && /O1 está vacía/.test(refused.message), "where it cannot wait, it says what is missing");
  // It is saved and read back as it was written.
  const formulas = collectFormulas({ resultantFactor: waiting.text, otherFactor: "1" }, { resultantFactor: null, otherFactor: 1 });
  assert.deepEqual(formulas, { resultantFactor: waiting.text });
  assert.deepEqual(reconcileFormulas({ next: { resultantFactor: null }, sent: formulas, previous: {}, previousFormulas: {} }), { ok: true, formulas });
  assert.deepEqual(withFormulaTexts({ resultantFactor: "" }, formulas), { resultantFactor: waiting.text });

  // Filled: it takes the number, with the decimals of the figures it reads.
  const filled = withOwnColumn(calculation, ["2", "0.5"]);
  const filledIndex = withLiveTables(buildFormulaIndex([section(filled.saved)]), tablesOf(captureDisplayBlocks(filled.saved, { blocks: calculated(calculation).blocks, placeholderIds: [] }).map((item) => item.block)));
  const text = waiting.text.replaceAll(encodeURIComponent(empty.ownId), encodeURIComponent(filled.ownId));
  const resolved = resolveLiveFormula(text, filledIndex, "COSTOS", home(0));
  assert.deepEqual([resolved.changed, resolved.problems], [true, []]);
  const fre = calculated(calculation).trace.find("costos.instalaciones.1.factorResultante")!.value;
  assert.ok(Math.abs(parseDecimal(resolved.text)! - fre * 2) < 1e-11);
  // The copy of the next row reads its own row.
  const copy = liveFormulaText(shiftedFormulaText("=I1*J1*K1*O1", { rows: 1 }), filledIndex, { home: home(1), owner: "COSTOS", pending: true });
  assert.ok(copy.ok);
  const second = calculated(calculation).trace.find("costos.instalaciones.2.factorResultante")!.value;
  assert.ok(Math.abs(parseDecimal(copy.text)! - second * 0.5) < 1e-11);

  // The column deleted (video 9.3, 11:16): #REF!, as Excel; the cell gives no value to the calculation until it is corrected.
  const without = filled.saved.map((block) => ({ ...block, apartados: block.apartados.map((apartado) => ({ ...apartado, tables: apartado.tables.map((table) => (table.id === at.installations.table ? editGeneratedTable(table, (current) => removeTableColumn(ensureTableV2(current), filled.ownId) as unknown as TableContent) : table)) })) }));
  const broken = resolveLiveFormula(resolved.text, indexOf(without, calculated(calculation).blocks), "COSTOS", home(0));
  assert.deepEqual(broken.problems.map((problem) => [problem.kind, problem.last]), [["broken", null]]);
  assert.equal(parseDecimal(broken.text), null, "no number is kept");
  assert.ok(isPendingFormula(broken.text), "the field counts as empty: the FRe of the system enters the calculation");
  assert.match(liveFormulaWarning(broken.problems)!, /#REF!.*se borró la columna.*No da ningún valor.*bórrala/);
  // Undone, the column is read again with its number.
  const undone = resolveLiveFormula(broken.text, filledIndex, "COSTOS", home(0));
  assert.deepEqual([undone.changed, undone.problems], [true, []]);
  assert.ok(Math.abs(parseDecimal(undone.text)! - fre * 2) < 1e-11);
});

test("only what is calculated with the cell is circular: itself, what comes after it, and a column of his own that reads it", () => {
  const calculation = costs();
  const { saved, at } = withOwnColumn(calculation, ["1", "1", "1"]);
  const rows = at.installations.rows(["1", "2", "3"]);
  const home = { tableId: at.installations.table, rowId: rows[0], columnId: at.installations.resultantFactor };
  const index = indexOf(saved, calculated(calculation).blocks);
  const typed = (text: string) => liveFormulaText(text, index, { home, owner: "COSTOS", pending: true });
  for (const text of ["=L1*2", "=[Valor de las instalaciones especiales]!J1", "=[Valor de las instalaciones especiales]!H1"]) {
    const result = typed(text);
    assert.ok(!result.ok && /Referencia circular/.test(result.message), text);
  }
  for (const text of ["=L2*2", "=J1", "=[Tipos de construcción]!J1", "=[Valor de las instalaciones especiales]!F1"]) assert.ok(typed(text).ok, text);
  // A field outside the tables keeps the rule of before: what its calculation produces is not followed.
  const outside = liveFormulaText("=[Partidas de instalaciones especiales]!L1", index, { owner: "COSTOS" });
  assert.ok(outside.ok);
  assert.deepEqual(resolveLiveFormula(outside.text, index, "COSTOS").problems.map((problem) => problem.kind), ["circular"]);
});

test("a formula follows its row and the columns the calculation moves", () => {
  const calculation = costs();
  const at = costCaptureColumns(costColumnsOf(calculation.columns));
  const rows = at.installations.rows(["1", "2", "3"]);
  const index = indexOf([], calculated(calculation).blocks);
  const home = { tableId: at.installations.table, rowId: rows[2], columnId: at.installations.resultantFactor };
  const own = liveFormulaText("=I3*J3*2", index, { home, owner: "COSTOS" });
  assert.ok(own.ok);
  // The second installation out: the third is the second, and its formula reads its row.
  const renumbered = costs({ installations: withoutInstallation(calculation.installations, 1) });
  const next = indexOf([], calculated(renumbered).blocks);
  const place = costFormulaPlaces(renumbered)("installations.1.resultantFactor")!;
  assert.equal(readableFormulaText(own.text, next, place), "=I2*J2*2");
  assert.deepEqual(resolveLiveFormula(own.text, next, "COSTOS", place).problems, []);
  // One that reads another row follows it too.
  const other = liveFormulaText("=L3", index, { home: { ...home, rowId: rows[0] }, owner: "COSTOS" });
  assert.ok(other.ok);
  const draft = { land: {}, constructions: [], indirects: [], installations: [{ resultantFactor: other.text }] };
  const moved = withRowsRenamed(draft, "installations", ["1", "3"], ["1", "2"]) as typeof draft;
  assert.equal(readableFormulaText(moved.installations[0].resultantFactor, next, costFormulaPlaces(renumbered)("installations.0.resultantFactor")), "=L2");
  assert.equal(withReferencesMoved("=2+3", (cell) => cell), "=2+3");
  // The server reads it again by the cell of its path, and a figure typed over takes its value.
  const update = resolveCaptureFormulas({ "installations.0.resultantFactor": other.text.replace(/\|[^}]*\}/, "|0.1}") }, index, "COSTOS", COST_PERCENT_FIELDS, costFormulaPlaces(calculation));
  assert.deepEqual(Object.keys(update.values), ["installations.0.resultantFactor"]);
  assert.deepEqual(withValueAtPath<unknown>({ installations: [{}] }, "installations.0.figures.vnr", 7), { installations: [{ figures: { vnr: 7 } }] });
  assert.deepEqual(withValueAtPath<unknown>({ otherFactor: 2 }, "otherFactor", null), { otherFactor: 1 });
});

test("a formula with #REF! says what happened, not that it is badly written", () => {
  assert.match(formulaTextProblem("=I1*J1*#REF!")!, /lee algo que ya no existe \(#REF!\).*bórralo/);
});

test("a formula copied along moves its cells, but the parts fixed with $ and the concepts", () => {
  assert.equal(shiftedFormulaText("=I1*$J$1+J$1*[Valores]!F2-[Superficie total]", { rows: 2 }), "=I3*$J$1+J$1*[Valores]!F4-[Superficie total]");
  assert.equal(shiftedFormulaText("=SUMA(A1:A3)*LN(B2)", { columns: 1 }), "=SUMA(B1:B3)*LN(C2)");
  assert.equal(shiftedFormulaText("=A1", { rows: -1 }), "=#REF!");
});

test("an erased formula is taken off, whole or down to its «=»", () => {
  assert.equal(appliedFormulaDraft({ text: "", initial: "=I1*J1*#REF!" }), "");
  assert.equal(appliedFormulaDraft({ text: "=", initial: "=I1*J1*#REF!" }), "");
  assert.equal(appliedFormulaDraft({ text: "=", initial: "" }), null);
});

test("homologation: a factor that waits for an empty cell counts as 1 and keeps its formula", () => {
  const waiting = "=0.9*{t:tabla:@:col-9|}";
  assert.deepEqual(parseFactorInput(waiting), { kind: "value", value: 1, formula: waiting });
});

test("a column dropped on the title of a double header stays out of it, beside it; nothing is doubled", () => {
  const { blocks } = calculated(costs(), false);
  const at = costCaptureColumns(costColumnsOf(costs().columns));
  const table = ensureTableV2(tablesOf(blocks).find((item) => item.table.id === at.installationValues.table)!.table) as TableV2;
  const group = table.schema!.headerGroups![0];
  const resultant = "col-8";
  const names = (value: TableV2) => getDisplayColumns(value).map((column) => column.id);
  const before = moveColumnBesideHeaderGroup(table, resultant, group.id, "before");
  assert.deepEqual(names(before), ["col-1", "col-2", "col-3", "col-4", "col-5", "col-8", "col-6", "col-7", "col-9", "col-10"]);
  assert.equal(headerGroupOfColumn(before, resultant), undefined);
  assert.deepEqual(before.schema!.headerGroups!.map((item) => item.title), table.schema!.headerGroups!.map((item) => item.title));
  // Taken out of a group it was in, by its title's row.
  const out = moveColumnBesideHeaderGroup(table, "col-6", group.id, "after");
  assert.deepEqual([headerGroupOfColumn(out, "col-6"), headerGroupOfColumn(out, "col-7")?.id], [undefined, group.id]);
  assert.equal(new Set(names(out)).size, 10);
});

test("construcciones: an emptied # takes the number of its place again, not the next one of the list", () => {
  const found = construccionSection.blocks.flatMap((block) => block.apartados.flatMap((apartado) => apartado.tables)).find((table) => table.id.toLowerCase().endsWith("instalaciones_especiales"))!;
  const base = ensureTableV2(found);
  const columns = getDisplayColumns(base);
  const description = columns.find((column) => /descripci/i.test(column.name))!.id;
  const reference = columns[0].id;
  const rows = ["1", "2", "3", "4"].map((ref, index) => ({ id: `fila-${index}`, cells: { ...Object.fromEntries(columns.map((column) => [column.id, { kind: "value" as const, value: "" }])), [reference]: { kind: "value" as const, value: ref }, [description]: { kind: "value" as const, value: `Instalación ${ref}` } } }));
  const withoutRef = { ...base, rows: rows.map((item, index) => (index === 2 ? { ...item, cells: { ...item.cells, [reference]: { kind: "value" as const, value: "" } } } : item)) } as unknown as TableContent;
  const normalized = ensureTableV2(normalizeCapture(withoutRef, null));
  assert.deepEqual(normalized.rows.map((item) => (item.cells[reference] as { value: string }).value), ["1", "2", "3", "4"]);
});

test("a yellow conservation says what each side has and whether it is a state of the criterion", () => {
  const text = conservationWarning("Reparaciones Mayores", "1", "Nuevo", { kind: "ROSS_HEIDECKE", name: "", options: [] });
  assert.match(text, /Aquí dice «Reparaciones Mayores» y en Costos la 1 está como «Nuevo»/);
  assert.match(text, /no es un estado del criterio de Costos \(Ross-Heidecke: Nuevo, Regular/);
  assert.match(text, /elige el estado en la flecha/);
});
