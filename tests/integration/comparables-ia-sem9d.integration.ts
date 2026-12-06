/**
 * Comparables with AI, 6 dic 2026, against the local database with a fake in
 * place of the AI provider: «Pegar anuncio» with only its link (R6), which
 * counts against the 25 listings with AI of the valuation, and «Buscar
 * comparables» › «En la base del despacho» of the machinery panel (video
 * 9.17, obs. 5), which only shows machinery and vehicles. Every place,
 * listing and person is invented.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, afterEach, test } from "node:test";

import { AiAssistError } from "../../src/features/ai/ai-assist.service";
import { overrideAiGateway } from "../../src/features/ai/ai-gateway-provider";
import type { ComparableInputPayload } from "../../src/features/valuations/calculation/market-schemas";
import { createBaseComparable } from "../../src/features/valuations/comparable-base/comparable-base-write.service";
import { readListingFromLink } from "../../src/features/valuations/comparable-search/listing-link.service";
import { machineryBaseQuerySchema, searchMachineryBase } from "../../src/features/valuations/comparable-search/machinery-base-search";
import { machineryMapQuery } from "../../src/features/valuations/comparable-search/map-query";
import { parseComparableListParams } from "../../src/features/valuations/comparable-base/comparable-list-params";
import { listComparablePins } from "../../src/features/maps/base-map/base-map.service";
import { LINK_READING_ORIGIN } from "../../src/features/valuations/comparable-search/web-search-history";
import { aiComparableQuota } from "../../src/features/valuations/comparable-search/web-search.service";
import { findValuation } from "../../src/features/valuations/calculation/access";
import { createFakeAiGateway } from "../support/fake-ai-gateway";
import { createValuationFixture, prisma } from "./support";

overrideAiGateway(null);
afterEach(() => overrideAiGateway(null));
after(async () => {
  overrideAiGateway(undefined);
  await prisma.$disconnect();
});

const origin = { ip: "203.0.113.41", userAgent: "Pruebas" };
const PAGE = `Portal Ejemplo › Casas en venta › Villa Ejemplo
Casa en venta en Fraccionamiento Inventado, Villa Ejemplo, Jalisco. Precio $2,350,000. 3 recámaras, 2 plantas, jardín. Terreno 160 m2, construcción 185 m2.
Acepta crédito Infonavit. Informes con Rosa Ficticia. ID del anuncio EB-XX0003.
Otros anuncios que te pueden interesar: Casa en venta en otra colonia, $9,999,999.`;

const quotaOf = async (fixture: Awaited<ReturnType<typeof createValuationFixture>>) =>
  aiComparableQuota(prisma, await findValuation(prisma, fixture.publicId, fixture.user.organizationId));

test("R6: «Pegar anuncio» with only the link reads the page the provider opened, and counts one listing with AI", async () => {
  const fixture = await createValuationFixture();
  const url = `https://portal-${randomUUID().slice(0, 8)}.example/anuncio/casa-1`;
  const fake = createFakeAiGateway({
    pageFetch: { text: PAGE },
    extraction: { price: "$2,350,000", bedrooms: "3 recámaras", levels: "2 plantas", financing: "Acepta crédito Infonavit", contactName: "Rosa Ficticia", columns: [{ column: "Jardín", value: "jardín" }] },
  });
  overrideAiGateway(fake.gateway);
  const reading = await readListingFromLink(fixture.publicId, fixture.user, { url, type: "INMUEBLE_VENTA", target: "market", columns: [{ key: "custom:jardin", label: "Jardín" }] }, origin);
  assert.deepEqual(fake.fetched, [url], "the provider opens the appraiser's link, nothing else");
  assert.equal(reading.proposal.price?.amount, 2_350_000);
  assert.equal(reading.proposal.url?.value, url);
  assert.equal(reading.proposal.financing?.value, "Acepta crédito Infonavit");
  assert.deepEqual(reading.proposal.columns, [{ key: "custom:jardin", value: "jardín", evidence: "jardín" }]);
  assert.match(reading.listingText, /^Portal Ejemplo/, "the page's text is the evidence the card keeps");
  // The extraction read the page between its tags, with the card's own columns.
  const extraction = fake.prompts.find((item) => item.kind === "extract");
  assert.match(extraction?.prompt.user ?? "", /<columnas>\n- Jardín\n<\/columnas>\n<anuncio>\nPortal Ejemplo/);
  assert.deepEqual(reading.quota, { used: 1, cap: 25, cards: 0 });
  const rows = await prisma.busquedaComparable.findMany({ where: { IdAvaluo: (await findValuation(prisma, fixture.publicId, fixture.user.organizationId)).IdAvaluo } });
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].JFiltros, { origen: LINK_READING_ORIGIN, type: "INMUEBLE_VENTA", target: "market", url }, "only the link is kept, never the page");
  const audit = await prisma.auditoria.findFirst({ where: { SIdentificadorEntidad: fixture.publicId, SAccion: "AI_LISTING_LINK" }, orderBy: { IdAuditoria: "desc" } });
  assert.ok(audit, "who read it and what it cost is recorded");
  assert.equal(JSON.stringify(audit?.JMetadatos ?? {}).includes("Rosa"), false, "and nothing of the listing");
});

test("R6: a page the portal does not let open is not counted, and the appraiser reads to paste the text", async () => {
  const fixture = await createValuationFixture();
  overrideAiGateway(createFakeAiGateway({ pageFetch: { failure: "url_not_allowed" } }).gateway);
  await assert.rejects(
    readListingFromLink(fixture.publicId, fixture.user, { url: "https://portal-grande.example/anuncio/2", type: "INMUEBLE_VENTA", target: "market" }, origin),
    (error: unknown) => error instanceof AiAssistError && error.status === 422 && /pégalo en «Texto del anuncio»/.test(error.message),
  );
  overrideAiGateway(createFakeAiGateway({ pageFetch: { text: "Cargando…" } }).gateway);
  await assert.rejects(
    readListingFromLink(fixture.publicId, fixture.user, { url: "https://portal-js.example/anuncio/3", type: "INMUEBLE_VENTA", target: "market" }, origin),
    (error: unknown) => error instanceof AiAssistError && error.status === 422 && /casi no tiene texto/.test(error.message),
  );
  assert.equal((await quotaOf(fixture)).used, 0);
});

test("N4: a link that opens a page which is not a listing is not counted, and the appraiser is told so", async () => {
  const fixture = await createValuationFixture();
  const notAListing = `Example Domain
This domain is for use in documentation examples without needing permission. Avoid use in operations.
Learn more`;
  // The model finds nothing of a good: at most the page's own words as other facts.
  const fake = createFakeAiGateway({ pageFetch: { text: notAListing }, extraction: { otherFacts: ["This domain is for use in documentation examples"] } });
  overrideAiGateway(fake.gateway);
  await assert.rejects(
    readListingFromLink(fixture.publicId, fixture.user, { url: "https://example.com/", type: "INMUEBLE_VENTA", target: "market" }, origin),
    (error: unknown) => error instanceof AiAssistError && error.status === 422 && /no es un anuncio/.test(error.message) && /No se contó entre los 25 anuncios con IA/.test(error.message),
  );
  assert.deepEqual(fake.fetched, ["https://example.com/"]);
  assert.equal((await quotaOf(fixture)).used, 0, "the 25 listings with AI stay as they were");
  const audit = await prisma.auditoria.findFirst({ where: { SIdentificadorEntidad: fixture.publicId, SAccion: "AI_LISTING_LINK" }, orderBy: { IdAuditoria: "desc" } });
  assert.equal((audit?.JMetadatos as { listing?: number } | null)?.listing, 0, "the reading is recorded as not a listing");
});

test("R6: a valuation with its 25 listings with AI reads no more links", async () => {
  const fixture = await createValuationFixture();
  const fake = createFakeAiGateway({ pageFetch: { text: PAGE }, extraction: { price: "$2,350,000" } });
  overrideAiGateway(fake.gateway);
  const valuation = await findValuation(prisma, fixture.publicId, fixture.user.organizationId);
  await prisma.busquedaComparable.create({
    data: {
      IdOrganizacion: fixture.user.organizationId, IdAvaluo: valuation.IdAvaluo, IdVersionAvaluo: valuation.IdVersionTrabajo!, IdUsuario: fixture.user.id,
      IdTipoBusquedaGeografica: (await prisma.tipoBusquedaGeografica.findFirstOrThrow()).IdTipoBusquedaGeografica,
      ILimiteResultados: 25, ITotalResultados: 25, JFiltros: { origen: "IA_WEB", type: "INMUEBLE_VENTA", request: "casas", candidates: [] },
    },
  });
  await assert.rejects(
    readListingFromLink(fixture.publicId, fixture.user, { url: "https://portal.example/anuncio/4", type: "INMUEBLE_VENTA", target: "market" }, origin),
    (error: unknown) => error instanceof Error && /ya tiene los 25 anuncios/.test(error.message),
  );
  assert.deepEqual(fake.fetched, [], "the provider is not called");
});

function card(location: string, extra: Partial<ComparableInputPayload> = {}): ComparableInputPayload {
  return {
    location, area: null, price: 455_000, factors: [],
    landUse: null, shape: null, zone: null, frontage: null, depth: null, topography: null, services: null,
    notes: null, sourceName: "Portal Ejemplo", contactName: null, contactPhone: null, url: null, offerDate: "2026-12-01",
    ...extra,
  };
}

test("9.17.5: «En la base del despacho» of the machinery panel finds the firm's machines and vehicles by brand or model, never its houses", async () => {
  const firm = await createValuationFixture();
  const marker = randomUUID().slice(0, 6);
  const vehicle = await createBaseComparable(firm.user, "INMUEBLE_VENTA", card(`Tlaquepaque ${marker}`, {
    propertyDetails: { kind: "AUTOMOVIL", kindLabel: "Automóvil", assetClass: "MAQUINARIA" },
    machinery: { brand: `Marca${marker}`, model: "Modelo Inventado", year: 2021 },
  }));
  await createBaseComparable(firm.user, "INMUEBLE_VENTA", card(`Casa Marca${marker} 12, Arandas`, { area: 150, propertyDetails: { kind: "CASA_HABITACION", assetClass: "INMUEBLE" } }));
  const byBrand = await searchMachineryBase(firm.publicId, firm.user, { q: `marca${marker}`, operacion: "", page: "1" });
  assert.deepEqual(byBrand.items.map((item) => item.id), [vehicle.id], "the house that says the same word is not machinery");
  assert.equal(byBrand.items[0].year, 2021);
  assert.equal(byBrand.items[0].brandModel, `Marca${marker} Modelo Inventado`, "the list tells one machine from another");
  const byModel = await searchMachineryBase(firm.publicId, firm.user, { q: "modelo inventado", operacion: "VENTA", page: "1" });
  assert.ok(byModel.items.some((item) => item.id === vehicle.id));
  const all = await searchMachineryBase(firm.publicId, firm.user, { q: "", operacion: "", page: "1" });
  assert.ok(all.items.every((item) => item.assetClass === "MAQUINARIA"));
  // Another firm's valuation is not found, and its base is not searched from it.
  const other = await createValuationFixture();
  await assert.rejects(searchMachineryBase(firm.publicId, other.user, { q: "", operacion: "", page: "1" }));
});

test("9.17.5 (QA of 6 dic 2026): the machinery search filters by kind, brand and year, and its map shows the same machines", async () => {
  const firm = await createValuationFixture();
  const marker = randomUUID().slice(0, 6);
  const at = { latitude: 20.6597, longitude: -103.3496 };
  const old = await createBaseComparable(firm.user, "INMUEBLE_VENTA", card(`Zapopan ${marker} uno`, {
    ...at, propertyDetails: { kind: "MAQUINARIA_CONSTRUCCION", kindLabel: "Maquinaria de construcción", assetClass: "MAQUINARIA" },
    machinery: { brand: `Grua${marker}`, model: "Retro 1", year: 2012 },
  }));
  const recent = await createBaseComparable(firm.user, "INMUEBLE_VENTA", card(`Zapopan ${marker} dos`, {
    ...at, propertyDetails: { kind: "MAQUINARIA_CONSTRUCCION", kindLabel: "Maquinaria de construcción", assetClass: "MAQUINARIA" },
    machinery: { brand: `Grua${marker}`, model: "Retro 2", year: 2021 },
  }));
  const car = await createBaseComparable(firm.user, "INMUEBLE_RENTA", card(`Zapopan ${marker} tres`, {
    ...at, propertyDetails: { kind: "AUTOMOVIL", kindLabel: "Automóvil", assetClass: "MAQUINARIA" },
    machinery: { brand: `Auto${marker}`, model: "Sedán", year: 2021 },
  }));
  const ids = async (query: Parameters<typeof searchMachineryBase>[2]) =>
    (await searchMachineryBase(firm.publicId, firm.user, { q: marker, operacion: "", page: "1", ...query })).items.map((item) => item.id).sort();
  assert.deepEqual(await ids({}), [old.id, recent.id, car.id].sort(), "the words alone find the three");
  assert.deepEqual(await ids({ tipoBien: "MAQUINARIA_CONSTRUCCION" }), [old.id, recent.id].sort(), "by kind");
  assert.deepEqual(await ids({ marca: `auto${marker}` }), [car.id], "by brand, without case");
  assert.deepEqual(await ids({ anioDesde: "2015" }), [recent.id, car.id].sort(), "from a year");
  assert.deepEqual(await ids({ anioHasta: "2015" }), [old.id], "up to a year");
  assert.deepEqual(await ids({ marca: `grua${marker}`, anioDesde: "2020", anioHasta: "2022", operacion: "VENTA" }), [recent.id], "all together");
  assert.throws(() => machineryBaseQuerySchema.parse({ anioDesde: "21" }), "a year is four digits");

  // The map of the window reads the same filters: only the machinery, with the kind, brand and years.
  const pinsOf = async (filters: Parameters<typeof machineryMapQuery>[0]) => {
    // As the route reads it: a key given twice («tipo») is a list.
    const searched = new URLSearchParams(machineryMapQuery(filters));
    const record: Record<string, string | string[]> = {};
    for (const key of new Set(searched.keys())) record[key] = searched.getAll(key).length > 1 ? searched.getAll(key) : searched.get(key)!;
    const params = parseComparableListParams(record);
    const pins = await listComparablePins(firm.user.organizationId, params);
    return pins.pins.map((pin) => pin.id).filter((id) => [old.id, recent.id, car.id].includes(id)).sort();
  };
  const all = { q: marker, operation: "" as const, kind: "", brand: "", yearMin: "", yearMax: "" };
  assert.deepEqual(await pinsOf(all), [old.id, recent.id, car.id].sort(), "every machine with a place");
  assert.deepEqual(await pinsOf({ ...all, brand: `Grua${marker}`, yearMin: "2020" }), [recent.id]);
  assert.deepEqual(await pinsOf({ ...all, operation: "RENTA" }), [car.id], "the operation chooses the layers");
});

