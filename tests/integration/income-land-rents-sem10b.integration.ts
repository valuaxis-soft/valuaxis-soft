/**
 * Video 10.2, 20:42: in a land valuation the rents are «Terrenos en renta»
 * and the income approach said «Completa el mercado de rentas…» although that
 * market was complete: it read only the rents of buildings. Now it reads the
 * rent market that has comparables. Invented data; the figures are the TCH
 * book's (tests/integration/income-methods.integration.ts).
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { ComparableInputPayload } from "../../src/features/valuations/calculation/market-schemas";
import { createComparable, saveMarketSettings } from "../../src/features/valuations/calculation/market.service";
import { DEFAULT_FACTOR_SLOTS, type ComparableFactorDto, type FactorType, type ComparableType } from "../../src/features/valuations/calculation/market-types";
import { getIncomeCalculation, saveIncomeCalculation } from "../../src/features/valuations/calculation/income.service";
import { DEFAULT_INCOME, OWN_RATE_METHOD, OWN_RATE_REASON, toIncomeEngineInput } from "../../src/features/valuations/calculation/income-types";
import { DEFAULT_ENGINE_CONFIG } from "../../src/features/valuations/engine/config";
import { computeIncomeApproach } from "../../src/features/valuations/engine/income";
import { createValuationFixture, prisma } from "./support";

after(() => prisma.$disconnect());

const factor = (type: FactorType, value: number, subjectRating: number | null = null, comparableRating: number | null = null): ComparableFactorDto =>
  ({ type, value, subjectRating, comparableRating, justification: null });
const rent = (location: string, area: number, price: number, better: boolean): ComparableInputPayload => ({
  location, area, price,
  factors: [factor("NEGOCIACION", 0.95), better ? factor("UBICACION", 1 / 0.95, 1, 0.95) : factor("UBICACION", 1)],
  landUse: null, shape: null, zone: null, frontage: null, depth: null, topography: null, services: null,
  notes: null, sourceName: null, contactName: null, contactPhone: null, url: null, offerDate: null,
});

async function rentMarketOf(type: ComparableType) {
  const fixture = await createValuationFixture();
  await saveMarketSettings(fixture.publicId, fixture.user, {
    comparableType: type, subjectArea: 250, baseArea: null, surfacePower: 6,
    adoptedUnitValue: 30, justification: null, additionalAmount: 0, factorSlots: DEFAULT_FACTOR_SLOTS,
  });
  for (const row of [rent("Renta 1", 260, 7800, false), rent("Renta 2", 250, 7600, false), rent("Renta 3", 240, 7000, true), rent("Renta 4", 230, 6900, true)]) {
    await createComparable(fixture.publicId, fixture.user, type, row);
  }
  return fixture;
}

test("the income approach reads «Terrenos en renta» when it is the rent market captured: TCH 7,500 monthly and 700,000", async () => {
  const fixture = await rentMarketOf("TERRENO_RENTA");
  await saveIncomeCalculation(fixture.publicId, fixture.user, {
    ...DEFAULT_INCOME,
    rentableUnits: [{ description: "Terreno", area: null, unitRent: null }],
    ratingColumns: [1, 3, 1, 2, 2, 0, 4],
    rateFromMarket: 0.09,
    rounding: -4,
  });
  const back = await getIncomeCalculation(fixture.publicId, fixture.organizationId);
  assert.equal(back.rentMarket.adoptedUnitRent, 30);
  assert.equal(back.rentMarket.comparables.length, 4);
  const input = toIncomeEngineInput(back);
  assert.ok(input.ok, input.ok ? "" : input.reason);
  const result = computeIncomeApproach(input.input, DEFAULT_ENGINE_CONFIG);
  assert.equal(result.grossMonthlyRent, 7500);
  assert.equal(Math.round(result.unroundedValue * 100) / 100, 701129.03);
  assert.equal(result.value, 700000);
});

test("«Construye tu propia tasa» is saved and its value is not the calculation's", async () => {
  const fixture = await rentMarketOf("INMUEBLE_RENTA");
  await saveIncomeCalculation(fixture.publicId, fixture.user, { ...DEFAULT_INCOME, method: OWN_RATE_METHOD });
  const back = await getIncomeCalculation(fixture.publicId, fixture.organizationId);
  assert.equal(back.method, OWN_RATE_METHOD);
  assert.equal(back.configured, true);
  const input = toIncomeEngineInput(back);
  assert.equal(input.ok, false);
  assert.equal(input.ok ? "" : input.reason, OWN_RATE_REASON);
});
