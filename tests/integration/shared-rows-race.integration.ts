/**
 * Rows several people write at the same moment, with real concurrency (30 Nov
 * 2026): the source of a listing and its id in the portal, shared by every
 * firm, and the firm's settings on their first save. Each used to end in a
 * P2002 («un dato que debe ser único está repetido») for one of them.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { writeFirmField } from "../../src/features/firm/firm-field";
import type { ComparableInputPayload } from "../../src/features/valuations/calculation/market-schemas";
import { createComparable, importComparables, updateComparable } from "../../src/features/valuations/calculation/market.service";
import { createBaseComparable } from "../../src/features/valuations/comparable-base/comparable-base-write.service";
import { createValuationFixture, prisma } from "./support";

after(() => prisma.$disconnect());

/** Enough rounds for the race to show: before the fix every round of two firms failed. */
const ROUNDS = 8;

const comparable = (sourceName: string, publicationId: string | null = null): ComparableInputPayload => ({
  location: "Calle Ficticia 1, Arandas", area: 150, price: 1_000_000, factors: [],
  landUse: null, shape: null, zone: null, frontage: null, depth: null, topography: null, services: null,
  notes: null, sourceName, contactName: null, contactPhone: null, url: "https://portal.example/anuncio", offerDate: "2026-11-20",
  ...(publicationId ? { listingDetails: { publicationId } } : {}),
});

const newSource = () => `Portal ${randomUUID()}`;

test("two firms that save a comparable of a new source at once both keep it, with one source", async () => {
  const [one, two] = [await createValuationFixture(), await createValuationFixture()];
  for (let round = 0; round < ROUNDS; round += 1) {
    const source = newSource();
    await Promise.all([
      createBaseComparable(one.user, "TERRENO_VENTA", comparable(source)),
      createComparable(two.publicId, two.user, "TERRENO_VENTA", comparable(source)),
    ]);
    const stored = await prisma.fuenteInmobiliaria.findMany({ where: { SNombre: source }, select: { _count: { select: { publicaciones: true } } } });
    assert.deepEqual(stored.map((row) => row._count.publicaciones), [2]);
  }
});

test("the same listing captured by two firms at once is kept by both; its id stays with one publication", async () => {
  const [one, two] = [await createValuationFixture(), await createValuationFixture()];
  for (let round = 0; round < ROUNDS; round += 1) {
    const source = newSource();
    const publicationId = randomUUID();
    // Half of the rounds with a source that already exists, so only the id is disputed.
    if (round % 2) await prisma.fuenteInmobiliaria.create({ data: { SNombre: source } });
    await Promise.all([one, two].map((firm) => createBaseComparable(firm.user, "TERRENO_VENTA", comparable(source, publicationId))));
    const publications = await prisma.publicacionPropiedad.findMany({ where: { fuenteInmobiliaria: { SNombre: source } }, select: { SIdentificadorExterno: true } });
    assert.deepEqual(publications.map((row) => row.SIdentificadorExterno).sort(), [publicationId, null].sort());
  }
});

test("editing two comparables to the same new source at once", async () => {
  const firms = [await createValuationFixture(), await createValuationFixture()];
  const ids = await Promise.all(firms.map((firm) => createComparable(firm.publicId, firm.user, "TERRENO_VENTA", { ...comparable("Captura manual"), url: null })));
  for (let round = 0; round < ROUNDS; round += 1) {
    const source = newSource();
    await Promise.all(firms.map((firm, index) => updateComparable(firm.publicId, firm.user, ids[index], comparable(source, "ANUNCIO-1"))));
  }
});

test("two imports of the same listings in opposite order do not wait for each other forever", async () => {
  const [one, two] = [await createValuationFixture(), await createValuationFixture()];
  for (let round = 0; round < 3; round += 1) {
    const rows = Array.from({ length: 6 }, () => comparable(newSource(), randomUUID()));
    const [first, second] = await Promise.all([
      importComparables(one.publicId, one.user, "TERRENO_VENTA", rows),
      importComparables(two.publicId, two.user, "TERRENO_VENTA", [...rows].reverse()),
    ]);
    assert.deepEqual([first, second], [6, 6]);
  }
});

test("the first save of a setting of the firm by two people at once: both succeed, one row", async () => {
  const firm = await createValuationFixture();
  for (let round = 0; round < ROUNDS; round += 1) {
    const key = `PRUEBA_${randomUUID().slice(0, 8)}`;
    const definition = { key, name: "Prueba", description: "Prueba", section: "COMPARABLES" };
    await Promise.all([1, 2].map((value) => prisma.$transaction((tx) => writeFirmField(tx, firm.organizationId, definition, { value }))));
    const rows = await prisma.campoPersonalizado.findMany({ where: { IdOrganizacion: firm.organizationId, SClave: key }, select: { JConfiguracion: true } });
    assert.equal(rows.length, 1);
    assert.ok([1, 2].includes((rows[0].JConfiguracion as { value: number }).value));
  }
  // Once saved, it is updated; after being taken out, it is created again.
  const definition = { key: "PRUEBA_UNO", name: "Prueba", description: "Prueba", section: "COMPARABLES" };
  await writeFirmField(prisma, firm.organizationId, definition, { value: 1 });
  await prisma.campoPersonalizado.updateMany({ where: { IdOrganizacion: firm.organizationId, SClave: "PRUEBA_UNO" }, data: { BActivo: false, DFechaEliminacion: new Date() } });
  await writeFirmField(prisma, firm.organizationId, definition, { value: 2 });
  await writeFirmField(prisma, firm.organizationId, definition, { value: 3 });
  const alive = await prisma.campoPersonalizado.findMany({ where: { IdOrganizacion: firm.organizationId, SClave: "PRUEBA_UNO", DFechaEliminacion: null }, select: { JConfiguracion: true } });
  assert.deepEqual(alive.map((row) => row.JConfiguracion), [{ value: 3 }]);
});
