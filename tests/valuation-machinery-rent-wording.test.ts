/**
 * Videos 9.9 (25:08) and 9.11 (16:53–18:54): the rent market and the income
 * approach of a machinery or vehicle valuation speak of equipment and of
 * rentable units, not of buildings, land, surfaces or m². A real estate
 * valuation prints exactly as before.
 */
import assert from "node:assert/strict";
import { test } from "node:test";

import { factorJustificationBlocks } from "../src/features/valuations/calculation/factor-justification-document";
import { MACHINERY_RENT_TYPES, comparableTypeLabel, valuedGoodsOf } from "../src/features/valuations/calculation/goods-wording";
import { goodsReason, incomeCaptureBlocks, incomeDocumentBlocks } from "../src/features/valuations/calculation/income-document";
import { DEFAULT_INCOME, toIncomeEngineInput, type IncomeCalculationDto } from "../src/features/valuations/calculation/income-types";
import { defaultOfferIntro, marketDocumentBlocks, marketPageLabels } from "../src/features/valuations/calculation/market-document";
import { defaultMarketSettings, type ComparableDto, type MarketCalculationDto } from "../src/features/valuations/calculation/market-types";
import type { Block } from "../src/features/valuations/model";

/** An invented excavator for rent: «area» is its rentable units. */
const comparable: ComparableDto = {
  id: "c-1", reference: 1, location: "Zona Industrial Inventada, Villa Ejemplo, Jalisco", area: 1, price: 45_000,
  landUse: null, shape: null, zone: null, frontage: null, depth: null, topography: null, services: null, notes: null,
  sourceName: "Rentas Ejemplo", contactName: null, contactPhone: null, url: null, offerDate: null, photos: [], factors: [],
};
const rent: MarketCalculationDto = { settings: { ...defaultMarketSettings("INMUEBLE_RENTA"), subjectArea: 1 }, comparables: [comparable], locked: false };

/** Every text of a list of blocks a reader sees: titles, apartados, column names, cells, notes and boxes (not their ids). */
function textsOf(blocks: Block[]): string {
  return JSON.stringify(blocks, (key, value) => (/^(id|rowId|columnId|zoneId|tableId)$/.test(key) ? undefined : value));
}

test("the rent market of a machine is «Equipo o maquinaria en renta» with units, not m²", () => {
  const blocks = marketDocumentBlocks(rent, null, { capture: true, goods: "maquinaria" });
  assert.equal(blocks[0].title, "MERCADO DE RENTAS (EQUIPO O MAQUINARIA EN RENTA)");
  assert.deepEqual(blocks[0].apartados.map((apartado) => apartado.title), [
    "BIENES SIMILARES EN RENTA",
    "DATOS DE COMPARABLES (EQUIPO O MAQUINARIA EN RENTA)",
    "HOMOLOGACIÓN (EQUIPO O MAQUINARIA EN RENTA)",
  ]);
  const text = textsOf(blocks);
  assert.ok(!/inmueble|terreno|m²|superficie/i.test(text), "nothing of real estate in a machine's rent market");
  assert.match(text, /Unidades rentables del sujeto/);
  assert.match(text, /\$\/unidad\/mes/);
  assert.equal(defaultOfferIntro("INMUEBLE_RENTA", "maquinaria"), "Nivel de oferta observada durante la investigación de mercado de rentas de equipo o maquinaria.");
  assert.equal(marketPageLabels("INMUEBLE_RENTA", "maquinaria").adopted, "Renta homologada a utilizar");
});

test("a vehicle's rent market is «Vehículos en renta»; a real estate one prints as before", () => {
  assert.equal(marketDocumentBlocks(rent, null, { capture: true, goods: "vehiculo" })[0].title, "MERCADO DE RENTAS (VEHÍCULOS EN RENTA)");
  const before = marketDocumentBlocks(rent, null, { capture: true });
  assert.deepEqual(marketDocumentBlocks(rent, null, { capture: true, goods: "inmueble" }), before);
  assert.equal(before[0].title, "MERCADO DE RENTAS (INMUEBLES EN RENTA)");
  assert.equal(before[0].apartados[0].title, "INMUEBLES SIMILARES EN RENTA");
  assert.match(textsOf(before), /Superficie rentable del sujeto \(m²\)/);
});

test("the market's name in the «Estás en» bar, and a machine has one rent market (no land)", () => {
  assert.equal(comparableTypeLabel("INMUEBLE_RENTA", valuedGoodsOf(true)), "Equipo o maquinaria en renta");
  assert.equal(comparableTypeLabel("INMUEBLE_RENTA", valuedGoodsOf(true, true)), "Vehículos en renta");
  assert.equal(comparableTypeLabel("INMUEBLE_RENTA", valuedGoodsOf(false, true)), "Inmuebles en renta");
  assert.deepEqual(MACHINERY_RENT_TYPES, ["INMUEBLE_RENTA"]);
});

const income = (units: IncomeCalculationDto["rentableUnits"]) => ({
  ...DEFAULT_INCOME, method: "tabla", rentableUnits: units,
  deductions: [], ratingColumns: [0, 1, 1, 2, 2, 1, 1], appliedRate: 0.1, rateFromMarket: null, weightedRate: null, rounding: null,
  rentMarket: { adoptedUnitRent: null, subjectArea: null, comparables: [], homologation: null, concludedMonthlyRent: null }, configured: true, locked: false,
}) as IncomeCalculationDto;

test("the income approach of a machine rents units: «Unidades rentables» and $/unidad/mes", () => {
  const calculation = income([{ description: "Superficie rentable", area: 2, unitRent: 30_000 }]);
  const input = toIncomeEngineInput(calculation);
  assert.ok(input.ok);
  const machine = textsOf(incomeCaptureBlocks(calculation, null, { goods: "maquinaria" }));
  assert.ok(!/superficie|m²/i.test(machine), "no surfaces in a machine's income approach");
  assert.match(machine, /Unidades rentables/);
  assert.match(machine, /\/unidad\/mes/);
  // A real estate valuation, as before.
  const building = textsOf(incomeCaptureBlocks(calculation, null));
  assert.match(building, /Superficie rentable/);
  assert.match(building, /\/m²\/mes/);
});

test("why the income value is missing, in the machine's words", () => {
  const calculation = income([{ description: "", area: null, unitRent: null }]);
  const input = toIncomeEngineInput(calculation);
  assert.ok(!input.ok);
  assert.equal(input.reason, "Captura la superficie rentable.");
  assert.equal(goodsReason(input.reason, "maquinaria"), "Captura las unidades rentables.");
  assert.equal(goodsReason(input.reason, "inmueble"), input.reason);
  const printed = textsOf(incomeDocumentBlocks(calculation, null, input.reason, { goods: "vehiculo" }));
  assert.match(printed, /Captura las unidades rentables/);
  assert.ok(!/superficie/i.test(printed));
});

test("the annex of factors names the machine's rent market so", () => {
  const blocks = factorJustificationBlocks([{ ...rent, settings: { ...rent.settings, factorSlots: rent.settings.factorSlots } }], null, { goods: "maquinaria" });
  const titles = blocks.flatMap((block) => block.apartados.map((apartado) => apartado.title));
  assert.ok(titles.every((title) => !/inmueble/i.test(title)), titles.join(", "));
});
