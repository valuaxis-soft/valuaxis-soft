/**
 * Audio of 15 Dec 2026: a listing one market of the valuation has is not
 * blocked in another («así ya esté en otro cálculo, lo pueden hacer»). Only
 * the market that has it shows it as taken, and a listing found for sale that
 * is used in a market of rents never brings its sale price as the rent. Every
 * place and listing here is invented.
 */
import "./support/no-ai-key";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { comparableFromWebListing, webListingCandidateSchema } from "../src/features/valuations/comparable-search/web-listings";
import { inThisMarket } from "../src/features/valuations/components/calculation/ai-comparable-search";

const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const TODAY = "2026-12-15";
const house = (overrides: Record<string, unknown> = {}) => webListingCandidateSchema.parse({
  title: "Casa Inventada", propertyType: "casa", landArea: 300, builtArea: 220, price: 4_400_000, currency: "MXN",
  neighborhood: "Colonia Inventada", municipality: "Villa Ejemplo", state: "Jalisco", reference: null, portal: "Portal Inventado",
  url: "https://portal-inventado.example/propiedades/casa-inventada-1234567", listingDate: null, notes: null, ...overrides,
});

test("a listing is taken only in the markets that have it: any other market of the valuation may choose it", () => {
  const inLand = { existing: { comparableId: "c", folio: 1, inValuation: true, markets: ["TERRENO_VENTA" as const] } };
  assert.equal(inThisMarket(inLand, "TERRENO_VENTA"), true);
  assert.equal(inThisMarket(inLand, "INMUEBLE_VENTA"), false);
  assert.equal(inThisMarket(inLand, "INMUEBLE_RENTA"), false);
  assert.equal(inThisMarket({ existing: null }, "TERRENO_VENTA"), false);

  const panel = source("src/features/valuations/components/calculation/ai-comparable-search.tsx");
  // The box of a market is turned off by that market's own comparables, never by the valuation's as a whole.
  assert.match(panel, /machinery \? true : !inThisMarket\(candidate, type\)/);
  assert.doesNotMatch(panel, /!candidate\.existing\?\.inValuation/);
  assert.match(panel, /Ya está en este mercado/);
  assert.match(panel, /También está en: \{candidate\.existing\.markets\.map/);
  assert.match(panel, /puedes usarlos aquí, pero su ficha se crea sin precio/);
});

test("a listing found for sale becomes a card of a market of rents without its sale price, which stays in its notes", () => {
  const sale = comparableFromWebListing("INMUEBLE_VENTA", house(), TODAY, null, "VENTA");
  assert.deepEqual([sale.price, sale.area, sale.operationType], [4_400_000, 220, "VENTA"]);
  assert.doesNotMatch(sale.notes ?? "", /se encontró en/);

  const rent = comparableFromWebListing("INMUEBLE_RENTA", house(), TODAY, null, "VENTA");
  assert.deepEqual([rent.price, rent.area, rent.operationType], [null, 220, "RENTA"]);
  assert.match(rent.notes ?? "", /El anuncio se encontró en venta \(MXN 4,400,000\): captura su renta mensual en la ficha si lo publica\./);

  // And the other way: a rent is never a sale price.
  const fromRent = comparableFromWebListing("TERRENO_VENTA", house({ price: 22_000 }), TODAY, null, "RENTA");
  assert.deepEqual([fromRent.price, fromRent.area], [null, 300]);
  assert.match(fromRent.notes ?? "", /El anuncio se encontró en renta \(MXN 22,000\): captura su precio de venta en la ficha si lo publica\./);

  // In dollars neither the pesos nor the dollars are taken as this market's.
  const dollars = comparableFromWebListing("INMUEBLE_RENTA", house({ currency: "USD", price: 250_000 }), TODAY, null, "VENTA");
  assert.equal(dollars.price, null);
  assert.equal(dollars.listingDetails?.priceInCurrency ?? null, null);
  assert.match(dollars.notes ?? "", /se encontró en venta \(USD 250,000\)/);

  // Without knowing what it was found for (a client of before), as always.
  assert.equal(comparableFromWebListing("INMUEBLE_RENTA", house({ price: 22_000 }), TODAY).price, 22_000);
});
