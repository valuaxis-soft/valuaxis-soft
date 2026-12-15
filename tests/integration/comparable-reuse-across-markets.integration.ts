/**
 * Audio of 15 Dec 2026, against the local database: houses found with «Buscar
 * con IA» were added to «Terrenos en venta» by mistake and could not be chosen
 * from «Inmuebles en venta» («Ya está en este avalúo»). A comparable one
 * market of the valuation has can be added to another: each market keeps its
 * own capture, price and factors, taking it out of one leaves the other, and
 * a price of the other operation (a sale, in a market of rents) is never
 * taken. In the same market it is still added once. No AI is called: the
 * search is kept in the history beforehand. Every place and listing here is
 * invented.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import type { ComparableInputPayload } from "../../src/features/valuations/calculation/market-schemas";
import {
  createComparable, deleteComparable, getMarketCalculation, reuseComparable, updateComparable,
} from "../../src/features/valuations/calculation/market.service";
import { comparableFormValues, type ComparableType } from "../../src/features/valuations/calculation/market-types";
import { addFoundComparables, searchComparables } from "../../src/features/valuations/comparable-search/comparable-search.service";
import { recordWebSearch } from "../../src/features/valuations/comparable-search/web-search-history";
import { candidateInputOf, type WebListingCandidate } from "../../src/features/valuations/comparable-search/web-listings";
import { addWebListings, webSearchSetup } from "../../src/features/valuations/comparable-search/web-search.service";
import { ValuationWorkflowError } from "../../src/features/valuations/services/valuation-workflow/errors";
import { valuationPins } from "../../src/features/maps/server/subject-location.service";
import { createValuationFixture, prisma } from "./support";

after(() => prisma.$disconnect());

type Fixture = Awaited<ReturnType<typeof createValuationFixture>>;
const HOUSE = { key: "CASA_HABITACION", label: "Casa habitación", class: "INMUEBLE" as const };
const site = `https://portal-${randomUUID().slice(0, 8)}.example`;

const house = (name: string, overrides: Partial<WebListingCandidate> = {}): WebListingCandidate => {
  const url = `${site}/propiedades/${name}-${randomUUID().slice(0, 8)}`;
  return {
    key: url.replace("https://", ""), title: `Casa ${name}`, propertyType: "casa", operation: "VENTA", landArea: 300, builtArea: 220, price: 4_400_000, currency: "MXN",
    unitValue: null, neighborhood: "Colonia Inventada", municipality: "Villa Ejemplo", state: "Jalisco", reference: null, portal: "Portal Inventado", url, listingDate: null, notes: null,
    street: null, streetNumber: null, subdivision: null, postalCode: null, bedrooms: 3, bathrooms: 2, parking: null, levels: null, floor: null, age: null,
    frontage: null, depth: null, frontCount: null, landUse: null, topography: null, services: null, shape: null, conservation: null, amenities: null,
    publicationId: null, brand: null, model: null, year: null, mileage: null, hours: null,
    urlConfirmed: true, pageRead: true, listedInPage: false, verifiedFields: [], ...overrides,
  };
};

/** The houses as a search made from «Terrenos en venta» found them, kept in the valuation's history. */
async function foundFromLand(fixture: Fixture, candidates: WebListingCandidate[]) {
  const valuation = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId }, select: { IdAvaluo: true, IdVersionTrabajo: true, IdVersionFinal: true } });
  await recordWebSearch({
    valuation, organizationId: fixture.organizationId, userId: fixture.user.id,
    search: {
      type: "TERRENO_VENTA", target: "market", request: "Casas en venta en la colonia Inventada, Villa Ejemplo", previous: [], kind: HOUSE, count: 5, marketNote: null,
      discards: { listingPage: 0, unpublished: 0, extra: 0, other: 0 }, searches: 1, elapsedSeconds: 1, candidates,
    },
  });
}

const comparablesOf = async (fixture: Fixture, type: ComparableType) => (await getMarketCalculation(fixture.publicId, fixture.organizationId, type)).comparables;
const marked = async (fixture: Fixture, type: ComparableType) =>
  (await webSearchSetup(fixture.publicId, fixture.user, type)).history[0].candidates.map((candidate) => candidate.existing?.markets ?? null);

test("a listing «Terrenos en venta» has is marked with its market, and «Inmuebles en venta» takes it too: one number, two captures", async () => {
  const fixture = await createValuationFixture();
  const [one, two] = [house("uno"), house("dos", { price: 5_100_000, builtArea: 260 })];
  await foundFromLand(fixture, [one, two]);

  // The mistake of the audio: the houses go into the market of land.
  const inLand = await addWebListings(fixture.publicId, fixture.user, "TERRENO_VENTA", [one, two].map(candidateInputOf), HOUSE);
  assert.deepEqual([inLand.created, inLand.skipped], [2, 0]);
  // The dialog of any market is told which markets have each listing: it blocks only its own.
  assert.deepEqual(await marked(fixture, "INMUEBLE_VENTA"), [["TERRENO_VENTA"], ["TERRENO_VENTA"]]);

  const inBuildings = await addWebListings(fixture.publicId, fixture.user, "INMUEBLE_VENTA", [candidateInputOf(one)], HOUSE);
  assert.deepEqual([inBuildings.created, inBuildings.reused, inBuildings.skipped], [1, 0, 0]);
  const [land] = (await comparablesOf(fixture, "TERRENO_VENTA")).filter((item) => item.url === one.url);
  const [building] = await comparablesOf(fixture, "INMUEBLE_VENTA");
  assert.equal(building.url, one.url);
  assert.notEqual(building.id, land.id, "each market has its own capture");
  assert.equal(building.folio, land.folio, "the same listing keeps one number in the firm's base");
  // Each market measures it its way: by its land there, by its construction here.
  assert.deepEqual([land.area, land.price], [300, 4_400_000]);
  assert.deepEqual([building.area, building.landArea, building.price], [220, 300, 4_400_000]);
  assert.deepEqual(await marked(fixture, "INMUEBLE_RENTA"), [["TERRENO_VENTA", "INMUEBLE_VENTA"], ["TERRENO_VENTA"]]);
  // One listing in two markets is one comparable obtained with AI of the 25, not two.
  assert.deepEqual([inBuildings.quota.used, inBuildings.quota.cards], [2, 2]);

  // In the same market, still once.
  const again = await addWebListings(fixture.publicId, fixture.user, "INMUEBLE_VENTA", [candidateInputOf(one)], HOUSE);
  assert.deepEqual([again.created, again.skipped], [0, 1]);
  assert.equal((await comparablesOf(fixture, "INMUEBLE_VENTA")).length, 1);

  // The factors and the price of one market are not the other's.
  await updateComparable(fixture.publicId, fixture.user, building.id, {
    ...comparableFormValues(building), price: 4_250_000,
    factors: [{ type: "ZONA", value: 0.9, subjectRating: null, comparableRating: null, justification: "Zona inventada" }],
  });
  const [landAfter] = (await comparablesOf(fixture, "TERRENO_VENTA")).filter((item) => item.url === one.url);
  assert.deepEqual([landAfter.price, landAfter.factors.filter((factor) => factor.type === "ZONA").length], [4_400_000, 0]);
  const [buildingAfter] = await comparablesOf(fixture, "INMUEBLE_VENTA");
  assert.deepEqual([buildingAfter.price, buildingAfter.factors.find((factor) => factor.type === "ZONA")?.value], [4_250_000, 0.9]);

  // A pin put in one capture reaches the other (one number): the map of comparables draws one pin per market, on the same point.
  await updateComparable(fixture.publicId, fixture.user, building.id, { ...comparableFormValues(buildingAfter), latitude: 20.7051, longitude: -102.3432 });
  const { IdVersionTrabajo } = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId }, select: { IdVersionTrabajo: true } });
  assert.deepEqual(
    (await valuationPins(IdVersionTrabajo)).map((pin) => [pin.type, pin.point]),
    [["TERRENO_VENTA", [20.7051, -102.3432]], ["INMUEBLE_VENTA", [20.7051, -102.3432]]],
  );

  // Taking it out of the market it was put in by mistake leaves the other.
  await deleteComparable(fixture.publicId, fixture.user, land.id);
  assert.deepEqual((await comparablesOf(fixture, "TERRENO_VENTA")).map((item) => item.url), [two.url]);
  assert.deepEqual((await comparablesOf(fixture, "INMUEBLE_VENTA")).map((item) => [item.url, item.price]), [[one.url, 4_250_000]]);
  assert.deepEqual(await marked(fixture, "TERRENO_VENTA"), [["INMUEBLE_VENTA"], ["TERRENO_VENTA"]]);
});

test("a house found for sale is added to the market of rents too, without its sale price as the rent", async () => {
  const fixture = await createValuationFixture();
  const one = house("renta");
  await foundFromLand(fixture, [one]);
  await addWebListings(fixture.publicId, fixture.user, "INMUEBLE_VENTA", [candidateInputOf(one)], HOUSE);

  const added = await addWebListings(fixture.publicId, fixture.user, "INMUEBLE_RENTA", [candidateInputOf(one)], HOUSE);
  assert.deepEqual([added.created, added.skipped], [1, 0]);
  const [sale] = await comparablesOf(fixture, "INMUEBLE_VENTA");
  const [rent] = await comparablesOf(fixture, "INMUEBLE_RENTA");
  assert.equal(rent.folio, sale.folio);
  assert.equal(sale.price, 4_400_000);
  assert.equal(rent.price, null, "a sale price is never a monthly rent");
  assert.equal(rent.operationType, "RENTA");
  assert.match(rent.notes ?? "", /El anuncio se encontró en venta \(MXN 4,400,000\): captura su renta mensual en la ficha si lo publica/);

  // The appraiser writes the rent the listing gives: the sale's price stays.
  await updateComparable(fixture.publicId, fixture.user, rent.id, { ...comparableFormValues(rent), price: 22_000, factors: [] });
  assert.equal((await comparablesOf(fixture, "INMUEBLE_RENTA"))[0].price, 22_000);
  assert.equal((await comparablesOf(fixture, "INMUEBLE_VENTA"))[0].price, 4_400_000);
});

function captured(location: string, area: number, price: number, extra: Partial<ComparableInputPayload> = {}): ComparableInputPayload {
  return {
    location, area, price, factors: [],
    landUse: null, shape: "Regular", zone: null, frontage: null, depth: null, topography: "Plano", services: "Completos",
    notes: null, sourceName: "Portal Inventado", contactName: null, contactPhone: null, url: null, offerDate: "2026-12-01",
    ...extra,
  };
}

test("«Buscar comparables» and the map: a comparable of one market goes to another of the valuation, once each, and a sale never brings its price to a rent", async () => {
  const fixture = await createValuationFixture();
  const marker = `m${randomUUID().slice(0, 6)}`;
  await createComparable(fixture.publicId, fixture.user, "TERRENO_VENTA", captured(`Calle Inventada 5, col. ${marker}, Villa Ejemplo`, 300, 4_400_000, {
    factors: [{ type: "ZONA", value: 1.1, subjectRating: null, comparableRating: null, justification: "Zona inventada" }],
  }));
  const [land] = await comparablesOf(fixture, "TERRENO_VENTA");

  await reuseComparable(fixture.publicId, fixture.user, "INMUEBLE_VENTA", land.id);
  const [building] = await comparablesOf(fixture, "INMUEBLE_VENTA");
  assert.deepEqual([building.folio, building.price, building.factors.length], [land.folio, 4_400_000, 0], "the same operation keeps its price; the factors stay behind");

  // The list of «Buscar comparables» marks the markets that have it and, chosen for another, adds it there: a rent of land, without the sale price.
  const [hit] = (await searchComparables(fixture.publicId, fixture.user, {
    text: marker, type: "TERRENO_RENTA", areaMin: null, areaMax: null, priceMin: null, priceMax: null, limit: 20, filters: { types: ["TERRENO_VENTA", "INMUEBLE_VENTA"] },
  })).results;
  assert.deepEqual([[...(hit.inValuation ?? [])].sort(), hit.comparable.price], [["INMUEBLE_VENTA", "TERRENO_VENTA"], 4_400_000]);
  assert.deepEqual(await addFoundComparables(fixture.publicId, fixture.user, "TERRENO_RENTA", { results: [hit] }), { added: 1, skipped: 0 });
  const [landRent] = await comparablesOf(fixture, "TERRENO_RENTA");
  assert.deepEqual([landRent.folio, landRent.price, landRent.operationType], [land.folio, null, "RENTA"]);
  // Chosen again for the market that now has it, it is not added twice, though it came without the price it is known by.
  assert.deepEqual(await addFoundComparables(fixture.publicId, fixture.user, "TERRENO_RENTA", { results: [hit] }), { added: 0, skipped: 1 });
  assert.equal((await comparablesOf(fixture, "TERRENO_RENTA")).length, 1);


  await reuseComparable(fixture.publicId, fixture.user, "INMUEBLE_RENTA", land.id);
  const [rent] = await comparablesOf(fixture, "INMUEBLE_RENTA");
  assert.deepEqual([rent.folio, rent.price, rent.operationType], [land.folio, null, "RENTA"]);

  // Not twice in the same market.
  await assert.rejects(
    () => reuseComparable(fixture.publicId, fixture.user, "INMUEBLE_VENTA", land.id),
    (error: unknown) => error instanceof ValuationWorkflowError && error.status === 409 && /ya está en inmuebles en venta de este avalúo/.test(error.message),
  );
  // The land market keeps its capture and its factor.
  const [landAfter] = await comparablesOf(fixture, "TERRENO_VENTA");
  assert.deepEqual([landAfter.price, landAfter.factors.find((factor) => factor.type === "ZONA")?.value], [4_400_000, 1.1]);
});
