/**
 * The FEd of machinery by the method the appraiser chooses (videos 9.9, 26:14,
 * and 9.11, 05:21), the FEd column taken out (9.11, 07:30) and the «Valor
 * homologado a utilizar» of the machinery market (9.12, 01:01). The values
 * are worked out by hand from each formula; the automobile book gives three
 * of them for its example (IV. ENF. COSTOS: B38, B40 and B43, age 4 of 30,
 * rating 8).
 */
import assert from "node:assert/strict";
import test from "node:test";
import { computeMachineryCost, computeMachineryMarket, customAgeFactor, machineryAgeFactor } from "../src/features/valuations/engine/machinery";
import { machineryMarketBlocks, machineryMarketTableId, MACHINERY_HOMOLOGATION_COLUMNS } from "../src/features/valuations/calculation/machinery-document";
import {
  EMPTY_MACHINERY_ITEM,
  emptyOffer,
  toMachineryCostEngineInput,
  toMachineryMarketEngineInput,
  type MachineryCostDto,
  type MachineryMarketDto,
} from "../src/features/valuations/calculation/machinery-types";
import { machineryInputSchema } from "../src/features/valuations/calculation/machinery-schemas";
import { ensureTableV2 } from "../src/features/valuations/services/table";
import type { Block } from "../src/features/valuations/model";

const close = (actual: number, expected: number, label: string) => assert.ok(Math.abs(actual - expected) < 1e-9, `${label}: ${actual} ≠ ${expected}`);

test("each method gives its formula; the automobile book's three columns for age 4 of 30, rating 8", () => {
  close(machineryAgeFactor(undefined, 4, 30, 0.975), 0.9169344095026019, "Ross-Heidecke, B43 (the default)");
  close(machineryAgeFactor({ method: "rossHeidecke" }, 4, 30, 0.975), 0.9169344095026019, "Ross-Heidecke");
  close(machineryAgeFactor({ method: "linear" }, 4, 30, 0.975), 0.8666666666666667, "línea recta, B40");
  close(machineryAgeFactor({ method: "parabola" }, 4, 30, 0.975), 0.8823529411764706, "1 − E/(E+VUT), B38");
  // 1 − ½ (0.1333 + 0.01778) = 0.924444…
  close(machineryAgeFactor({ method: "rossClassic" }, 4, 30, 0.975), 1 - (4 / 30 + (4 / 30) ** 2) / 2, "Ross clásico");
  close(machineryAgeFactor({ method: "rossClassic" }, 4, 30, 0.975), 0.9244444444444444, "Ross clásico, a mano");
  // (0.10 · 30 + 0.90 · 26) / 30 = 26.4 / 30 = 0.88.
  close(machineryAgeFactor({ method: "indaabin" }, 4, 30, 0.975), 0.88, "INDAABIN");
  assert.equal(machineryAgeFactor({ method: "none" }, 4, 30, 0.975), 1, "the FEd taken out counts as 1");
  // An own formula with E, VUT, VUR and Fcal, as a cell's.
  close(machineryAgeFactor({ method: "custom", expression: "=1-(E/(E+VUT))" }, 4, 30, 0.975), 0.8823529411764706, "own = B38");
  close(machineryAgeFactor({ method: "custom", expression: "=(1-(E/VUT)^1.4)*Fcal" }, 4, 30, 0.975), 0.9169344095026019, "own = B43");
  close(machineryAgeFactor({ method: "custom", expression: "VUR/VUT" }, 4, 30, 0.975), 26 / 30, "own with VUR");
  assert.equal(customAgeFactor("=1-(X/", { age: 4, usefulLife: 30, ratingFactor: 1 }), null);
});

const bookItem: MachineryCostDto["item"] = {
  ...EMPTY_MACHINERY_ITEM, quotedPrice: 25_000, exchangeRate: 17.65, otherFactor: 1, age: 4, usefulLife: 30, rating: 8,
  conservation: 0.975, maintenance: 0.95, technological: 1, economic: 0.8,
};
const cost = (ageFormula?: MachineryCostDto["ageFormula"]): MachineryCostDto => ({ item: bookItem, attachments: [], rounding: null, conservationTwice: true, ageFormula });

test("the cost item's FEd follows the method; the default is the book's W41", () => {
  const value = (dto: MachineryCostDto) => {
    const input = toMachineryCostEngineInput(dto);
    assert.ok(input.ok);
    return computeMachineryCost(input.input).item;
  };
  close(value(cost()).value, 299806.6053710301, "W41, Ross-Heidecke");
  // V.R.N. 441,250 × FEd × FCo 0.975 × FMt 0.95 × FOe 0.8.
  close(value(cost({ method: "linear" })).value, 441_250 * (26 / 30) * 0.975 * 0.95 * 0.8, "línea recta");
  close(value(cost({ method: "parabola" })).value, 441_250 * (1 - 4 / 34) * 0.975 * 0.95 * 0.8, "parábola");
  // Without Ross-Heidecke the rating is not needed.
  assert.ok(toMachineryCostEngineInput({ ...cost({ method: "linear" }), item: { ...bookItem, rating: null } }).ok);
  assert.equal(toMachineryCostEngineInput({ ...cost(), item: { ...bookItem, rating: null } }).ok, false);
  assert.equal(toMachineryCostEngineInput(cost({ method: "custom", expression: "=1-(" })).ok, false, "an own formula that does not read");
});

const market = (patch: Partial<MachineryMarketDto> = {}): MachineryMarketDto => ({
  offerLevel: null, usefulLife: 30, rounding: -4, characteristics: [],
  // The automobile book's offers C1–C3 (V. ENF. MERCADO), FCo, FMt, FOt, FOe.
  offers: [
    { ...emptyOffer(0), price: 379_000, age: 8, rating: 10, conservation: 0.9, maintenance: 0.95 },
    { ...emptyOffer(1), price: 445_000, age: 7, rating: 7, conservation: 0.5, technological: 0.95 },
    { ...emptyOffer(2), price: 390_000, age: 9, rating: 8, conservation: 0.8, maintenance: 0.95 },
  ],
  ...patch,
});
const compute = (dto: MachineryMarketDto) => {
  const input = toMachineryMarketEngineInput(dto);
  assert.ok(input.ok, input.ok ? "" : input.reason);
  return computeMachineryMarket(input.input);
};

test("the offers' FEd follows the method; the book's by default (AR81–AR83)", () => {
  const book = compute(market());
  [0.8428348594768899, 0.8000624075730579, 0.794293251209032].forEach((value, index) => close(book.offers[index].ageFactor, value, `AR${81 + index}`));
  const linear = compute(market({ ageFormula: { method: "linear" } }));
  [22 / 30, 23 / 30, 21 / 30].forEach((value, index) => close(linear.offers[index].ageFactor, value, `línea recta C${index + 1}`));
  // C1: 379,000 × 22/30 × 0.9 × 0.95.
  close(linear.offers[0].value, 379_000 * (22 / 30) * 0.9 * 0.95, "V.N.R. C1 en línea recta");
});

test("without the FEd column the FRe is the product of the other factors, and an own age factor goes in as one more", () => {
  const none = market({ ageFormula: { method: "none" }, offers: market().offers.map((offer) => ({ ...offer, rating: null })) });
  const result = compute(none);
  close(result.offers[0].resultantFactor, 0.9 * 0.95, "FRe C1 = FCo × FMt");
  const withOwn = compute({
    ...none,
    factorColumns: [{ key: "xedad", label: "FEd propio" }, { key: "conservation", label: "FCo" }, { key: "maintenance", label: "FMt" }, { key: "technological", label: "FOt" }, { key: "economic", label: "FOe" }],
    offers: none.offers.map((offer) => ({ ...offer, extraFactors: { xedad: 0.8 } })),
  });
  close(withOwn.offers[0].resultantFactor, 0.8 * 0.9 * 0.95, "the own age factor multiplies the FRe");
  const table = ensureTableV2((machineryMarketBlocks(none, EMPTY_MACHINERY_ITEM, result)[0] as Block).apartados.flatMap((item) => item.tables).find((item) => item.id === machineryMarketTableId("homologacion"))!);
  assert.equal(table.columns.some((column) => column.id === MACHINERY_HOMOLOGATION_COLUMNS.age), false, "no FEd column");
  assert.equal(table.schema?.notes?.some((note) => note.label === "Factor de edad (FEd):") ?? false, false, "no note of a method");
  // Being captured, the FRe and the value read the columns where they now are: FCo is G … FOe J, the FRe K.
  const captured = ensureTableV2((machineryMarketBlocks(none, EMPTY_MACHINERY_ITEM, result, { capture: true })[0] as Block).apartados.flatMap((item) => item.tables).find((item) => item.id === machineryMarketTableId("homologacion"))!);
  const read = (columnId: string) => [...JSON.stringify(captured.rows[0].cells[columnId]).matchAll(/"columnId":"([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(read(MACHINERY_HOMOLOGATION_COLUMNS.resultant), ["col-8", "col-9", "col-10", "col-11"], "FRe = FCo · FMt · FOt · FOe");
  assert.deepEqual(read(MACHINERY_HOMOLOGATION_COLUMNS.value), [MACHINERY_HOMOLOGATION_COLUMNS.resultant, MACHINERY_HOMOLOGATION_COLUMNS.onSite], "value = FRe · puesto en sitio");
});

test("the dictamen says under the homologation which formula gave the FEd, with its name", () => {
  const notes = (dto: MachineryMarketDto) => {
    const block = machineryMarketBlocks(dto, EMPTY_MACHINERY_ITEM, compute(dto))[0] as Block;
    const table = ensureTableV2(block.apartados.flatMap((item) => item.tables).find((item) => item.id === machineryMarketTableId("homologacion"))!);
    return table.schema?.notes?.filter((note) => note.label === "Factor de edad (FEd):").map((note) => note.text);
  };
  assert.deepEqual(notes(market()), [
    "Ross-Heidecke (exponente 1.4) con la calificación de conservación. FEd = [1 − (E / VUT)^1.4] × Fcal, donde E = edad, VUT = vida útil total, Fcal = factor de la calificación de conservación.",
  ]);
  assert.deepEqual(notes(market({ ageFormula: { method: "parabola" } })), ["Parábola ajustada. FEd = 1 − E / (E + VUT), donde E = edad, VUT = vida útil total."]);
  assert.deepEqual(notes(market({ ageFormula: { method: "custom", expression: "=VUR/VUT" } })), ["Fórmula propia del valuador. FEd = VUR/VUT, donde E = edad, VUT = vida útil total."]);
});

test("«Valor homologado a utilizar»: the median until the appraiser types one; it is rounded and the additional amount added", () => {
  const book = compute(market());
  assert.equal(book.adopted, book.median);
  const adopted = compute(market({ adoptedValue: 247_000, additionalAmount: 500 }));
  assert.equal(adopted.adopted, 247_000);
  // ROUND(247,000, −4) = 250,000, plus 500.
  assert.equal(adopted.value, 250_500);
  assert.equal(compute(market({ adoptedValue: 252_000, rounding: null })).value, 252_000);
  assert.equal(adopted.adoptedOutsideLimits, false);
  // Outside ±30 % of the mean and the median it only warns: the value is the one typed.
  const outside = compute(market({ adoptedValue: 2_000_000 }));
  assert.equal(outside.adoptedOutsideLimits, true);
  assert.equal(outside.value, 2_000_000);
  const block = machineryMarketBlocks(market({ adoptedValue: 247_000 }), EMPTY_MACHINERY_ITEM, compute(market({ adoptedValue: 247_000 })))[0] as Block;
  const table = ensureTableV2(block.apartados.flatMap((item) => item.tables).find((item) => item.id === machineryMarketTableId("homologacion"))!);
  const box = table.schema?.summaryBoxes?.find((item) => item.id === "valor");
  assert.deepEqual(box?.rows.slice(0, 2).map((row) => [row.label, row.value]), [["Valor homologado a utilizar:", "$ 247,000.00"], ["VALOR COMPARATIVO DE MERCADO:", "$ 250,000.00"]]);
});

test("the API takes the method and the adopted value; an unknown method is refused", () => {
  const sent = { market: { ...market({ ageFormula: { method: "custom", expression: "=1-(E/(E+VUT))" }, adoptedValue: 700_000 }) } };
  assert.ok(machineryInputSchema.safeParse(sent).success);
  assert.equal(machineryInputSchema.safeParse({ market: { ...market(), ageFormula: { method: "otra" } } }).success, false);
  assert.ok(machineryInputSchema.safeParse({ cost: { ...cost({ method: "linear" }) } }).success);
});
