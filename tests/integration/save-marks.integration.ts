/**
 * B4: two tabs, or two people, on the same valuation. The second save of a
 * part read before the first one is refused with who and when, never written
 * over; saved knowingly, it is. A save that fails leaves no mark.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { NextResponse } from "next/server";

import { saveCalculationPrecision } from "../../src/features/valuations/calculation/calculation-precision.service";
import { NEW_VALUATION_PRECISION } from "../../src/features/valuations/calculation/calculation-precision";
import { markedResponse, withSaveMark } from "../../src/features/valuations/services/save-marks.service";
import { SAVE_BASE_HEADER, SAVE_MARK_HEADER, SAVE_TAB_HEADER } from "../../src/features/valuations/services/save-marks";
import { initializeWorkingVersionStructure } from "../../src/features/valuations/services/valuation-workflow.service";
import { createValuationFixture, prisma } from "./support";

after(() => prisma.$disconnect());

async function working() {
  const fixture = await createValuationFixture();
  const avaluo = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  await initializeWorkingVersionStructure({ avaluoId: avaluo.IdAvaluo, userId: fixture.user.id });
  return fixture;
}

type Fixture = Awaited<ReturnType<typeof working>>;

async function save(fixture: Fixture, tab: string, base: number | null, options: { user?: Fixture["user"]; key?: string; fail?: "throw" | "answer"; wait?: number } = {}) {
  let written = false;
  const request = new Request("http://localhost/x", { method: "PUT", headers: { [SAVE_TAB_HEADER]: tab, ...(base === null ? {} : { [SAVE_BASE_HEADER]: String(base) }) } });
  const response = await withSaveMark({ request, publicId: fixture.publicId, user: options.user ?? fixture.user, key: options.key ?? "DOCUMENTO" }, async () => {
    if (options.wait) await new Promise((resolve) => setTimeout(resolve, options.wait));
    if (options.fail === "throw") throw new Error("no se pudo");
    if (options.fail === "answer") return NextResponse.json({ error: "x" }, { status: 400 });
    written = true;
    return NextResponse.json({ data: true });
  });
  return { status: response.status, written, mark: Number(response.headers.get(SAVE_MARK_HEADER)), body: await response.json() as { code?: string; error?: string; conflict?: { mark: number; name: string; sameUser: boolean } } };
}

const read = async (fixture: Fixture, key = "DOCUMENTO") =>
  Number((await markedResponse(async () => null, { publicId: fixture.publicId, organizationId: fixture.organizationId, key })).headers.get(SAVE_MARK_HEADER));

test("two tabs of one person, then two people: the older one is told, and may write over it knowingly", async () => {
  const fixture = await working();
  const opened = await read(fixture);
  const first = await save(fixture, "A", opened);
  assert.deepEqual([first.status, first.mark], [200, opened + 1]);
  // The same tab goes on without a question, its autosaves too, whatever base it says.
  assert.equal((await save(fixture, "A", first.mark)).status, 200);

  const other = await save(fixture, "B", opened);
  assert.deepEqual([other.status, other.written, other.body.code, other.body.conflict?.sameUser], [409, false, "STALE_SAVE", true]);
  assert.match(other.body.error ?? "", /otra pestaña/);
  // «Guardar lo mío de todos modos»: over exactly what it was told about.
  assert.equal((await save(fixture, "B", other.body.conflict!.mark)).status, 200);

  const other2 = await createValuationFixture();
  await prisma.usuario.update({ where: { IdUsuario: other2.user.id }, data: { SNombre: "Ana", SApellidoPaterno: "Inventada" } });
  const colleague = { ...fixture.user, id: other2.user.id };
  const theirs = await save(fixture, "C", await read(fixture), { user: colleague });
  assert.equal(theirs.status, 200);
  const late = await save(fixture, "B", other.body.conflict!.mark + 1);
  assert.deepEqual([late.status, late.body.conflict?.name, late.body.conflict?.sameUser], [409, "Ana Inventada", false]);
});

test("at the same instant, only one is written", async () => {
  const fixture = await working();
  const opened = await read(fixture);
  const results = await Promise.all([save(fixture, "A", opened, { wait: 60 }), save(fixture, "B", opened, { wait: 60 })]);
  assert.deepEqual(results.map((item) => item.status).sort(), [200, 409]);
  assert.equal(results.filter((item) => item.written).length, 1);
});

test("each part has its own mark; one that fails leaves none; without a base it saves as always", async () => {
  const fixture = await working();
  assert.equal((await save(fixture, "A", 0, { key: "INGRESOS" })).status, 200);
  assert.equal((await save(fixture, "B", 0, { key: "COSTOS" })).status, 200, "another part");
  await assert.rejects(save(fixture, "A", 0, { key: "CONCLUSION", fail: "throw" }));
  assert.equal((await save(fixture, "A", 0, { key: "CONCLUSION", fail: "answer" })).status, 400);
  assert.equal(await read(fixture, "CONCLUSION"), 0);
  assert.equal((await save(fixture, "B", 0, { key: "CONCLUSION" })).status, 200, "nobody saved it");
  assert.equal((await save(fixture, "C", null, { key: "INGRESOS" })).status, 200);
  // The precision of the calculation is kept beside the marks, and the marks beside it.
  await saveCalculationPrecision(fixture.publicId, fixture.user, { ...NEW_VALUATION_PRECISION });
  assert.equal(await read(fixture, "INGRESOS"), 2);
});

test("not of the firm, not a valuation, or concluded: no mark, and the save answers as always", async () => {
  const fixture = await working();
  const stranger = await createValuationFixture();
  assert.equal((await save({ ...fixture, user: stranger.user }, "A", 0)).status, 200, "what saves decides (404)");
  assert.equal(await read(fixture), 0, "and writes no mark on another firm's valuation");
  assert.equal((await save({ ...fixture, publicId: randomUUID() }, "A", 0)).status, 200);
});
