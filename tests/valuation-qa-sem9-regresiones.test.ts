import assert from "node:assert/strict";
import test from "node:test";

import { MARKET_TEMPLATE_BLOCK_IDS, RENT_TEMPLATE_BLOCK_IDS, marketDocumentBlocks, withGeneratedBlocks } from "../src/features/valuations/calculation/market-document";
import { COMPARABLE_TYPES, defaultMarketSettings, isRentComparableType, type MarketCalculationDto } from "../src/features/valuations/calculation/market-types";
import { resequenceSections } from "../src/features/valuations/components/workspace/model/section-numbering";
import type { AppSection } from "../src/features/valuations/model";
import { createInitialSections } from "../src/features/valuations/sections";
import { getCanonicalSectionKey } from "../src/features/valuations/sections/section-registry";

/** What the server answers for a market nobody added to the valuation (market.service.ts). */
const notAdded = (type: (typeof COMPARABLE_TYPES)[number]): MarketCalculationDto =>
  ({ settings: defaultMarketSettings(type), comparables: [], locked: false, configured: false });

/** What the calculation sync writes on opening, for every market (use-calculation-document-sync, `syncAll`). */
function syncedOnOpen(sections: AppSection[], calculations: MarketCalculationDto[], goods?: "maquinaria" | "vehiculo") {
  return calculations.reduce((current, calculation) => {
    const type = calculation.settings.comparableType;
    const [sectionKey, placeholders] = isRentComparableType(type) ? ["MERCADO_RENTAS", RENT_TEMPLATE_BLOCK_IDS] : ["MERCADO_VENTA", MARKET_TEMPLATE_BLOCK_IDS];
    return current.map((section) => getCanonicalSectionKey(section.id) === sectionKey
      ? withGeneratedBlocks(section, type, marketDocumentBlocks(calculation, null, goods ? { goods } : {}), { placeholderIds: placeholders })
      : section);
  }, sections);
}

test("QA 4 dic: a market nobody added writes no chapter, so a new valuation opens as it was and keeps its numbering", () => {
  const before = resequenceSections(createInitialSections());
  const after = syncedOnOpen(before, COMPARABLE_TYPES.map(notAdded));
  // Not a block changed: nothing to save on opening («Cambios pendientes» on a new valuation).
  assert.equal(after.length, before.length);
  after.forEach((section, index) => assert.equal(section, before[index], `${section.id} changed on opening`));
  // Also in a machinery valuation, where they printed land columns under «VEHÍCULOS EN VENTA».
  const machinery = syncedOnOpen(before, COMPARABLE_TYPES.map(notAdded), "vehiculo");
  machinery.forEach((section, index) => assert.equal(section, before[index]));
});

test("QA 4 dic: an added market still prints its structure while empty (video 9.9, 12:38), and only that one", () => {
  const before = resequenceSections(createInitialSections());
  const added: MarketCalculationDto = { ...notAdded("INMUEBLE_RENTA"), configured: true };
  const after = syncedOnOpen(before, [notAdded("TERRENO_VENTA"), notAdded("INMUEBLE_VENTA"), added, notAdded("TERRENO_RENTA")]);
  const rent = after.find((section) => getCanonicalSectionKey(section.id) === "MERCADO_RENTAS");
  const chapters = rent?.blocks.filter((block) => /-enfoque$/.test(block.id)).map((block) => block.title) ?? [];
  assert.equal(chapters.length, 1);
  assert.match(chapters[0], /INMUEBLES EN RENTA/);
  assert.doesNotMatch(JSON.stringify(rent), /TERRENOS EN RENTA/);
});
