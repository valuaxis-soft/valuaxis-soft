/**
 * FAL-38: a comparable of the firm is found by the address of its listing or
 * its number in the portal, in the search of a market and in /comparables.
 * FAL-26: «Buscar o ir a…» finds a valuation by its folio or its address.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import type { ComparableInputPayload } from "../../src/features/valuations/calculation/market-schemas";
import { createComparable } from "../../src/features/valuations/calculation/market.service";
import { parseComparableListParams } from "../../src/features/valuations/comparable-base/comparable-list-params";
import { listComparableBase } from "../../src/features/valuations/comparable-base/comparable-base.service";
import { searchComparables } from "../../src/features/valuations/comparable-search/comparable-search.service";
import { searchValuations } from "../../src/features/valuations/repositories/valuation-list.repository";
import { createValuationFixture, prisma } from "./support";

after(() => prisma.$disconnect());

const comparable = (location: string, price: number, extra: Partial<ComparableInputPayload> = {}): ComparableInputPayload => ({
  location, area: 140, price, factors: [],
  landUse: null, shape: "Regular", zone: null, frontage: null, depth: null, topography: "Plano", services: "Completos",
  notes: null, sourceName: "Portal Inventado", contactName: null, contactPhone: null, url: null, offerDate: "2026-05-04",
  ...extra,
});

test("FAL-38: by the number of the listing in its address or in its card, and by its address with or without parameters", async () => {
  const fixture = await createValuationFixture();
  await createComparable(fixture.publicId, fixture.user, "TERRENO_VENTA", comparable("Encino 1, Pueblo Inventado", 1_100_000, { url: "https://www.portal.test/terreno-en-venta-3906277.html?utm_source=correo" }));
  await createComparable(fixture.publicId, fixture.user, "TERRENO_VENTA", comparable("Roble 2, Pueblo Inventado", 1_200_000, { url: "https://otro.test/ver?id=55501&vista=1", listingDetails: { publicationId: "MLM-2093847561" } as ComparableInputPayload["listingDetails"] }));
  await createComparable(fixture.publicId, fixture.user, "TERRENO_VENTA", comparable("Fresno 3, Pueblo Inventado", 1_300_000, { url: "https://otro.test/ver?id=55502&vista=1" }));

  const other = await createValuationFixture();
  const listed = async (q: string, organizationId = fixture.organizationId) =>
    (await listComparableBase(organizationId, parseComparableListParams({ q }))).items.map((item) => item.location).sort();
  const searched = async (text: string) => (await searchComparables(fixture.publicId, fixture.user, { text, type: "TERRENO_VENTA", areaMin: null, areaMax: null, priceMin: null, priceMax: null, limit: 20 })).results;

  assert.deepEqual(await listed("3906277"), ["Encino 1, Pueblo Inventado"], "the number in its address");
  assert.deepEqual(await listed("390627"), [], "not a part of it");
  assert.deepEqual(await listed("mlm-2093847561"), ["Roble 2, Pueblo Inventado"], "the number captured in its card");
  assert.deepEqual(await listed("https://portal.test/terreno-en-venta-3906277.html"), ["Encino 1, Pueblo Inventado"], "its address, without www nor what shares it");
  assert.deepEqual(await listed("https://www.portal.test/terreno-en-venta-3906277.html?gclid=9#mapa"), ["Encino 1, Pueblo Inventado"]);
  assert.deepEqual(await listed("otro.test/ver?id=55502"), ["Fresno 3, Pueblo Inventado"], "the parameter that names the listing counts");
  assert.deepEqual(await listed("https://portal.test/otro-terreno-1.html"), []);
  assert.deepEqual(await listed("Roble Inventado"), ["Roble 2, Pueblo Inventado"], "words, as always");
  assert.deepEqual(await listed("3906277", other.organizationId), [], "never another firm's");

  // In the market's search, from another valuation of the firm.
  // Its own come marked with their market (video 9.5, 12:01), not hidden.
  assert.deepEqual((await searched("3906277")).map((hit) => [hit.comparable.location, hit.inValuation]), [["Encino 1, Pueblo Inventado", ["TERRENO_VENTA"]]], "its own, marked");
  const base = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  const second = await prisma.avaluo.create({
    data: {
      IdOrganizacion: base.IdOrganizacion, IdUsuarioCreador: base.IdUsuarioCreador, IdEstadoAvaluo: base.IdEstadoAvaluo, IdTipoAvaluo: base.IdTipoAvaluo,
      IdTipoInmueble: base.IdTipoInmueble, IdTipoOperacion: base.IdTipoOperacion, SFolio: `TEST-${randomUUID().slice(0, 8)}`, STitulo: "Otro de prueba", DFechaModificacion: new Date(),
    },
  });
  const found = await searchComparables(second.UIdentificadorPublico, fixture.user, { text: "3906277", type: "TERRENO_VENTA", areaMin: null, areaMax: null, priceMin: null, priceMax: null, limit: 20 });
  assert.deepEqual(found.results.map((item) => item.comparable.location), ["Encino 1, Pueblo Inventado"]);
});

test("FAL-26: by folio (the exact one first), title, client or address; only the firm's, never the trash", async () => {
  const fixture = await createValuationFixture();
  const base = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  const prefix = `FOL${randomUUID().slice(0, 6).toUpperCase()}`;
  const create = (folio: string, extra: object = {}) => prisma.avaluo.create({
    data: {
      IdOrganizacion: base.IdOrganizacion, IdUsuarioCreador: base.IdUsuarioCreador, IdEstadoAvaluo: base.IdEstadoAvaluo, IdTipoAvaluo: base.IdTipoAvaluo,
      IdTipoInmueble: base.IdTipoInmueble, IdTipoOperacion: base.IdTipoOperacion, SFolio: folio, STitulo: `Casa ${folio}`, SNombreCliente: "Cliente Inventado", DFechaModificacion: new Date(), ...extra,
    },
  });
  const wanted = await create(`${prefix}-002`);
  await create(`${prefix}-0021`);
  const trashed = await create(`${prefix}-0029`, { BActivo: false, DFechaEliminacion: new Date() });

  const hits = await searchValuations(fixture.organizationId, `${prefix.toLowerCase()}-002`);
  assert.equal(hits[0].id, wanted.UIdentificadorPublico);
  assert.deepEqual(hits.map((hit) => hit.folio).sort(), [`${prefix}-002`, `${prefix}-0021`]);
  assert.ok(!hits.some((hit) => hit.id === trashed.UIdentificadorPublico));
  assert.equal((await searchValuations(fixture.organizationId, `Casa ${prefix}`)).length, 2);

  const property = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId }, select: { SFolio: true } });
  assert.equal((await searchValuations(fixture.organizationId, property.SFolio))[0].folio, property.SFolio);
  const stranger = await createValuationFixture();
  assert.deepEqual(await searchValuations(stranger.organizationId, prefix), []);
});
