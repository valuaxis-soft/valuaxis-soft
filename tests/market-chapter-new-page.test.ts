/**
 * Video 9.5, 15:13: with land and buildings for sale in the same section, the
 * chapter of buildings started on the page where the land's ended; it goes
 * on the next one.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { marketDocumentBlocks, withGeneratedBlocks } from "../src/features/valuations/calculation/market-document";
import { defaultMarketSettings, toMarketEngineInput, type ComparableDto, type ComparableType, type MarketCalculationDto } from "../src/features/valuations/calculation/market-types";
import { DEFAULT_ENGINE_CONFIG } from "../src/features/valuations/engine/config";
import { computeMarketApproach } from "../src/features/valuations/engine/market";
import type { AppSection } from "../src/features/valuations/model";
import { resolvePageBreak } from "../src/features/valuations/services/document-structure";

const comparable = (reference: number, area: number, price: number): ComparableDto => ({
  id: `c-${reference}`, reference, location: `Calle Inventada ${reference}`, area, price,
  landUse: null, shape: null, zone: null, frontage: null, depth: null, topography: null, services: null, notes: null,
  sourceName: "Portal inventado", contactName: null, contactPhone: null, url: null, offerDate: null, photos: [],
  factors: [{ type: "NEGOCIACION", value: 0.95, subjectRating: null, comparableRating: null, justification: null }],
});

const market = (type: ComparableType): MarketCalculationDto => ({
  settings: { ...defaultMarketSettings(type), subjectArea: 200, surfacePower: 6, adoptedUnitValue: 9000 },
  comparables: [comparable(1, 150, 1_300_000), comparable(2, 190, 1_900_000), comparable(3, 210, 2_100_000)],
  locked: false,
});

const blocksOf = (type: ComparableType) => {
  const calculation = market(type);
  const input = toMarketEngineInput(calculation);
  assert.ok(input.ok);
  return marketDocumentBlocks(calculation, computeMarketApproach(input.input, DEFAULT_ENGINE_CONFIG));
};

const empty: AppSection = { id: "mercadoVenta", label: "IX", title: "MERCADO", sourceFile: "", enabled: true, required: false, blocks: [] };
const chapter = (section: AppSection, type: ComparableType) => section.blocks.find((block) => block.id === `motor-mercado-${type.toLowerCase()}-enfoque`)!;

test("the second market of a section starts its chapter on a new page, whichever is calculated first", () => {
  for (const order of [["TERRENO_VENTA", "INMUEBLE_VENTA"], ["INMUEBLE_VENTA", "TERRENO_VENTA"]] as ComparableType[][]) {
    const both = order.reduce((section, type) => withGeneratedBlocks(section, type, blocksOf(type)), empty);
    assert.equal(resolvePageBreak(chapter(both, "TERRENO_VENTA")), "auto", "the first follows the section's own start");
    assert.equal(resolvePageBreak(chapter(both, "INMUEBLE_VENTA")), "new-page");
    // Written again, nothing changes.
    assert.equal(withGeneratedBlocks(both, "INMUEBLE_VENTA", blocksOf("INMUEBLE_VENTA")), both);
  }
});

test("a page break the appraiser chose for the chapter stays", () => {
  const both = ["TERRENO_VENTA", "INMUEBLE_VENTA"].reduce((section, type) => withGeneratedBlocks(section, type as ComparableType, blocksOf(type as ComparableType)), empty);
  const chosen: AppSection = { ...both, blocks: both.blocks.map((block) => (block.id.includes("inmueble_venta") ? { ...block, pageBreak: "continue" as const, startOnNewPage: false } : block)) };
  const again = withGeneratedBlocks(chosen, "INMUEBLE_VENTA", blocksOf("INMUEBLE_VENTA"));
  assert.equal(resolvePageBreak(chapter(again, "INMUEBLE_VENTA")), "continue");
});

test("one market alone keeps the page break it had", () => {
  const alone = withGeneratedBlocks(empty, "TERRENO_VENTA", blocksOf("TERRENO_VENTA"));
  assert.equal(resolvePageBreak(chapter(alone, "TERRENO_VENTA")), "auto");
});
