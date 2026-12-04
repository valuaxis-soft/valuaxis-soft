/**
 * «Buscar con IA», videos 9.4, 9.5 and 9.10 (3 dic 2026), against the local
 * database with a fake in place of the provider: the history of every market
 * of the valuation, usable from another market of the same operation; the
 * listings left out because they are likely expired, out of the range asked
 * for or a page of results; and a vehicle's brand, model, year and km in its
 * card. Every place and listing here is invented.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, afterEach, test } from "node:test";

import { overrideAiGateway, overrideAiWebSearch } from "../../src/features/ai/ai-gateway-provider";
import { getMarketCalculation } from "../../src/features/valuations/calculation/market.service";
import { candidateInputOf } from "../../src/features/valuations/comparable-search/web-listings";
import {
  addWebListings, addWebListingsToMachinery, startWebSearch, webSearchSetup, webSearchStatus, type WebSearchStatusDto,
} from "../../src/features/valuations/comparable-search/web-search.service";
import { createFakeAiGateway } from "../support/fake-ai-gateway";
import { createValuationFixture, prisma } from "./support";

overrideAiGateway(null);
afterEach(() => {
  overrideAiGateway(null);
  overrideAiWebSearch(undefined);
});
after(async () => {
  overrideAiGateway(undefined);
  await prisma.$disconnect();
});

type Fixture = Awaited<ReturnType<typeof createValuationFixture>>;
type Type = "TERRENO_VENTA" | "INMUEBLE_VENTA" | "INMUEBLE_RENTA";
const origin = { ip: "203.0.113.41", userAgent: "Pruebas" };
const site = `https://portal-${randomUUID().slice(0, 8)}.example`;
const listing = (path: string, overrides: Record<string, unknown> = {}) => ({
  title: `Casa ${path}`, propertyType: "casa", operation: "venta", landArea: 300, builtArea: 400, price: 9_000_000, currency: "MXN",
  neighborhood: "Inventada", municipality: "Villa Ejemplo", state: "Jalisco", addressOrReference: "", portal: "Portal Ejemplo",
  url: `${site}/propiedades/${path}-1234567`, urlKind: "anuncio", pageStatus: "sin_abrir", listingDate: "", notes: "",
  street: "", streetNumber: "", subdivision: "", postalCode: "", bedrooms: null, bathrooms: null, halfBaths: null, parking: null, levels: null, floor: "",
  age: null, frontage: null, depth: null, frontCount: null, landUse: "", topography: "", services: "", shape: "", conservation: "", amenities: "",
  contactName: "", agency: "", contactPhone: "", publicationId: "", brand: "", model: "", year: null, mileage: null, hours: null,
  ...overrides,
});

function turnOn(answer: unknown, resultAges?: Record<string, string | null>) {
  const fake = createFakeAiGateway({ webSearch: { answer, resultAges, queries: ["casas Villa Ejemplo"] } });
  overrideAiGateway(fake.gateway);
  overrideAiWebSearch(true);
  return fake;
}

async function search(fixture: Fixture, text: string, extra: { type?: Type; target?: "market" | "machinery"; kind?: { key: string; label: string; class: "INMUEBLE" | "MAQUINARIA" } | null } = {}) {
  const { jobId } = await startWebSearch(fixture.publicId, fixture.user, {
    type: extra.type ?? "TERRENO_VENTA", text, previous: [], knownUrls: [], count: 5, kind: extra.kind ?? null, target: extra.target,
  }, origin);
  for (let attempt = 0; attempt < 400; attempt += 1) {
    const status: WebSearchStatusDto = webSearchStatus(fixture.publicId, fixture.user, jobId);
    if (status.status !== "running") return status;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("The search did not end.");
}

test("9.5: the houses searched from «Terrenos en venta» are in the history of «Inmuebles en venta» and become its comparables there", async () => {
  turnOn({ marketNote: "", candidates: [listing("casa-uno"), listing("casa-dos")] });
  const fixture = await createValuationFixture();
  const house = { key: "CASA_HABITACION", label: "Casa habitación", class: "INMUEBLE" as const };
  const found = await search(fixture, "Casas en venta en la colonia Inventada, Villa Ejemplo", { type: "TERRENO_VENTA", kind: house });
  assert.equal(found.status, "done");
  if (found.status !== "done") return;
  assert.equal(found.candidates.length, 2);

  const other = await webSearchSetup(fixture.publicId, fixture.user, "INMUEBLE_VENTA");
  assert.equal(other.history.length, 1, "the search made from the land market is seen from the other market");
  assert.equal(other.history[0].type, "TERRENO_VENTA");
  assert.equal(other.history[0].kind?.key, "CASA_HABITACION");
  assert.equal(other.quota.used, 2);
  // A rent market sees it too, to know it was spent; the dialog does not let it be used there.
  assert.equal((await webSearchSetup(fixture.publicId, fixture.user, "INMUEBLE_RENTA")).history.length, 1);

  const added = await addWebListings(fixture.publicId, fixture.user, "INMUEBLE_VENTA", other.history[0].candidates.slice(0, 1).map(candidateInputOf), house);
  assert.equal(added.created, 1);
  const inmuebles = await getMarketCalculation(fixture.publicId, fixture.organizationId, "INMUEBLE_VENTA");
  assert.equal(inmuebles.comparables.length, 1);
  assert.equal(inmuebles.comparables[0].url, found.candidates[0].url);
  // Using it spent nothing more: the listing was counted when it was found.
  assert.equal(added.quota.used, 2);
});

test("9.4: a search leaves out the listing likely expired, the one out of the range asked for and the page of results, and says so", async () => {
  const expired = listing("vencido");
  turnOn({
    marketNote: "",
    candidates: [
      listing("en-rango", { landArea: 300, builtArea: 400 }),
      expired,
      listing("chica", { builtArea: 120 }),
      listing("lista", { url: "https://www.inmuebles24.com/casas-en-venta-en-villa-ejemplo.html" }),
    ],
  }, { [expired.url]: "April 30, 2025" });
  const fixture = await createValuationFixture();
  const found = await search(fixture, "Casas en venta en Villa Ejemplo, de 250 a 600 m² de construcción", { type: "INMUEBLE_VENTA" });
  assert.equal(found.status, "done");
  if (found.status !== "done") return;
  assert.deepEqual(found.candidates.map((item) => item.title), ["Casa en-rango"]);
  assert.deepEqual(
    { stale: found.discards.stale, outOfRange: found.discards.outOfRange, listingPage: found.discards.listingPage },
    { stale: 1, outOfRange: 1, listingPage: 1 },
  );
  // Only what was shown counts against the 25 of the valuation.
  assert.equal(found.quota.used, 1);
  const usage = await prisma.auditoria.findFirstOrThrow({ where: { SIdentificadorEntidad: fixture.publicId, SAccion: "AI_COMPARABLE_SEARCH" } });
  const metadata = usage.JMetadatos as Record<string, unknown>;
  assert.deepEqual([metadata.discardedStale, metadata.discardedOutOfRange, metadata.reported], [1, 1, 4]);
});

test("9.10: a vehicle found with AI keeps its brand, model, year and km in its card of the firm's base; an accessory is left out", async () => {
  turnOn({
    marketNote: "",
    candidates: [
      listing("jimny", {
        title: "Auto inventado 1.5 GLX AT", propertyType: "automóvil", landArea: null, builtArea: null, price: 369_900,
        brand: "Marca Inventada", model: "Modelo 1.5 GLX AT", year: 2021, mileage: 94_900,
      }),
      listing("portaplacas", { title: "Portaplacas para Auto inventado", propertyType: "accesorio", landArea: null, builtArea: null, price: 350 }),
    ],
  });
  const fixture = await createValuationFixture();
  const car = { key: "AUTOMOVIL", label: "Automóvil", class: "MAQUINARIA" as const };
  const found = await search(fixture, "Auto inventado 2021 en venta en Villa Ejemplo, Jalisco", { type: "INMUEBLE_VENTA", target: "machinery", kind: car });
  assert.equal(found.status, "done");
  if (found.status !== "done") return;
  assert.deepEqual(found.candidates.map((item) => [item.brand, item.model, item.year, item.mileage]), [["Marca Inventada", "Modelo 1.5 GLX AT", 2021, 94_900]]);
  assert.equal(found.discards.foreign, 1);
  const { items } = await addWebListingsToMachinery(fixture.publicId, fixture.user, "INMUEBLE_VENTA", found.candidates.map(candidateInputOf), car);
  const card = await prisma.comparableAvaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: items[0].comparableId }, select: { JPropiedadSnapshot: true } });
  const machine = (card.JPropiedadSnapshot as { machinery?: Record<string, unknown> }).machinery;
  assert.deepEqual(
    { brand: machine?.brand, model: machine?.model, year: machine?.year, meterKind: machine?.meterKind, meterReading: machine?.meterReading },
    { brand: "Marca Inventada", model: "Modelo 1.5 GLX AT", year: 2021, meterKind: "ODOMETRO", meterReading: 94_900 },
  );
});
