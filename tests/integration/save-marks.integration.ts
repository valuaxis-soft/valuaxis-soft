/**
 * B4: two tabs, or two people, on the same valuation. The second save of a
 * part read before the first one is refused with who and when, never written
 * over; saved knowingly, it is. A save that fails leaves no mark.
 *
 * QA of 30 Nov 2026 on 16bd336: the marks locked the version, so saving the
 * market waited for a document save and failed past 5 s. Saving a part never
 * waits for another, and the marks never make a save fail.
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
import { costInputSchema } from "../../src/features/valuations/calculation/cost-schemas";
import { saveCostCalculation } from "../../src/features/valuations/calculation/cost.service";
import { incomeInputSchema } from "../../src/features/valuations/calculation/income-schemas";
import { saveIncomeCalculation } from "../../src/features/valuations/calculation/income.service";
import { comparableInputSchema, marketSettingsSchema } from "../../src/features/valuations/calculation/market-schemas";
import { createComparable, saveMarketSettings } from "../../src/features/valuations/calculation/market.service";
import { createInitialSections } from "../../src/features/valuations/sections";
import { writeVersionSections } from "../../src/features/valuations/services/valuation-workflow/save-sections";
import type { SectionPayload } from "../../src/features/valuations/services/valuation-workflow.service";
import { comparablePayload, costPayload, incomePayload, marketPayload } from "../e2e/support";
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
  assert.equal(first.status, 200);
  assert.ok(first.mark > opened);
  // The same tab goes on without a question, its autosaves too, whatever base it says.
  assert.equal((await save(fixture, "A", first.mark)).status, 200);

  const other = await save(fixture, "B", opened);
  assert.deepEqual([other.status, other.written, other.body.code, other.body.conflict?.sameUser], [409, false, "STALE_SAVE", true]);
  assert.match(other.body.error ?? "", /otra pestaña/);
  // «Guardar lo mío de todos modos»: over exactly what it was told about.
  const mine = await save(fixture, "B", other.body.conflict!.mark);
  assert.equal(mine.status, 200);

  const other2 = await createValuationFixture();
  await prisma.usuario.update({ where: { IdUsuario: other2.user.id }, data: { SNombre: "Ana", SApellidoPaterno: "Inventada" } });
  const colleague = { ...fixture.user, id: other2.user.id };
  const theirs = await save(fixture, "C", await read(fixture), { user: colleague });
  assert.equal(theirs.status, 200);
  const late = await save(fixture, "B", mine.mark);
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
  const before = await read(fixture, "INGRESOS");
  assert.ok(before > 0);
  // The precision, the only writer of the version's configuration while it is worked on, and the marks do not touch each other.
  await saveCalculationPrecision(fixture.publicId, fixture.user, { ...NEW_VALUATION_PRECISION });
  assert.equal(await read(fixture, "INGRESOS"), before);
});

test("not of the firm, not a valuation, or concluded: no mark, and the save answers as always", async () => {
  const fixture = await working();
  const stranger = await createValuationFixture();
  assert.equal((await save({ ...fixture, user: stranger.user }, "A", 0)).status, 200, "what saves decides (404)");
  assert.equal(await read(fixture), 0, "and writes no mark on another firm's valuation");
  assert.equal((await save({ ...fixture, publicId: randomUUID() }, "A", 0)).status, 200);
});

/* ------------------------------------------------------------------ */
/*  Saving a part never waits for another                              */
/* ------------------------------------------------------------------ */

/** Through the marks, as the routes save it; how long it took. */
async function timed(fixture: Fixture, key: string, run: () => Promise<unknown>, tab = "A", base: number | null = 0) {
  const started = Date.now();
  const request = new Request("http://localhost/x", { method: "PUT", headers: { [SAVE_TAB_HEADER]: tab, ...(base === null ? {} : { [SAVE_BASE_HEADER]: String(base) }) } });
  const response = await withSaveMark({ request, publicId: fixture.publicId, user: fixture.user, key }, async () => {
    await run();
    return NextResponse.json({ data: true });
  });
  return { key, status: response.status, ms: Date.now() - started };
}

const market = (fixture: Fixture, base: number | null = 0, tab = "A") =>
  timed(fixture, "MERCADO:TERRENO_VENTA", () => saveMarketSettings(fixture.publicId, fixture.user, marketSettingsSchema.parse(marketPayload)), tab, base);
const costs = (fixture: Fixture) => timed(fixture, "COSTOS", () => saveCostCalculation(fixture.publicId, fixture.user, costInputSchema.parse(costPayload)));
const income = (fixture: Fixture) => timed(fixture, "INGRESOS", () => saveIncomeCalculation(fixture.publicId, fixture.user, incomeInputSchema.parse(incomePayload)));
const comparable = async (fixture: Fixture) => {
  const started = Date.now();
  await createComparable(fixture.publicId, fixture.user, "TERRENO_VENTA", comparableInputSchema.parse(comparablePayload));
  return { key: "comparable", status: 200, ms: Date.now() - started };
};

/** A lock held past the 5 s of a calculation's transaction would fail it. */
const HELD_MS = 8_000;
const NORMAL_MS = 4_000;

test("a document save of 8 s under way: the market, the costs, the income and a comparable are saved in their normal time", async () => {
  const fixture = await working();
  const opened = await read(fixture);
  let written!: () => void;
  const holding = new Promise<void>((resolve) => { written = resolve; });
  // The real rows of a document, and its transaction open 8 s more.
  const document = timed(fixture, "DOCUMENTO", () => prisma.$transaction(async (tx) => {
    const { IdVersionTrabajo } = await tx.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId }, select: { IdVersionTrabajo: true } });
    await writeVersionSections(tx, IdVersionTrabajo!, createInitialSections() as unknown as SectionPayload[]);
    written();
    await new Promise((resolve) => setTimeout(resolve, HELD_MS));
  }, { timeout: 60_000 }), "A", opened);
  await holding;
  // A tab that opens now has not read that document, however soon it is saved.
  const openedMeanwhile = await read(fixture);
  const rounds = [];
  for (const run of [market, costs, income, comparable]) rounds.push(await run(fixture));
  for (const result of rounds) {
    assert.equal(result.status, 200, result.key);
    assert.ok(result.ms < NORMAL_MS, `${result.key} took ${result.ms} ms`);
  }
  const stale = await save(fixture, "B", openedMeanwhile);
  assert.deepEqual([stale.status, stale.written, stale.body.code], [409, false, "STALE_SAVE"], "the same part, while it is being saved");
  assert.equal((await document).status, 200);
  assert.equal((await save(fixture, "C", openedMeanwhile)).status, 409, "opened while the document was being saved: it never saw it");
  assert.equal((await save(fixture, "C", await read(fixture))).status, 200);
});

test("with the version's row held as a child insert holds it (KEY SHARE), and even for update, a claim does not wait", async () => {
  const fixture = await working();
  const { IdVersionTrabajo } = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId }, select: { IdVersionTrabajo: true } });
  let held!: () => void;
  const holding = new Promise<void>((resolve) => { held = resolve; });
  let release!: () => void;
  const released = new Promise<void>((resolve) => { release = resolve; });
  const lock = prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT 1 FROM "devpware_versiones_avaluos" WHERE "IdVersionAvaluo" = ${IdVersionTrabajo} FOR KEY SHARE`;
    held();
    await released;
  }, { timeout: 30_000 });
  await holding;
  const result = await market(fixture);
  release();
  await lock;
  assert.equal(result.status, 200);
  assert.ok(result.ms < NORMAL_MS, `the market took ${result.ms} ms`);

  // The marks alone: neither the version nor the valuation's row is waited for.
  const strict = prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT 1 FROM "devpware_versiones_avaluos" WHERE "IdVersionAvaluo" = ${IdVersionTrabajo} FOR UPDATE`;
    await tx.$executeRaw`SELECT 1 FROM "devpware_avaluos" WHERE "UIdentificadorPublico" = ${fixture.publicId}::uuid FOR UPDATE`;
    const marked = await save(fixture, "A", 0, { key: "COSTOS" });
    assert.deepEqual([marked.status, marked.mark > 0], [200, true]);
  }, { timeout: 4_000 });
  await strict;
});

test("saves of every part interleaved, several times, from one tab: all are saved, none is asked", async () => {
  const fixture = await working();
  const results = await Promise.all([1, 2, 3].flatMap(() => ["DOCUMENTO", "COSTOS", "INGRESOS", "CONCLUSION"].map((key) => save(fixture, "A", 0, { key, wait: 50 }))));
  assert.deepEqual(results.map((item) => item.status), results.map(() => 200));
  const left = await rowsOf(fixture);
  assert.deepEqual(left.filter((row) => !row.BTerminado), [], "no claim is left");
  const pruned = await save(fixture, "A", 0);
  assert.equal(pruned.status, 200);
  assert.equal((await rowsOf(fixture)).filter((row) => row.SParte === "DOCUMENTO").length, 1, "one mark per part is kept");
});

async function rowsOf(fixture: Fixture) {
  const { IdAvaluo } = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId }, select: { IdAvaluo: true } });
  return prisma.guardadoParte.findMany({ where: { IdAvaluo } });
}

test("a process that dies in the middle leaves its claim: it counts a while, then says nothing, and is swept", async () => {
  const fixture = await working();
  const { IdAvaluo } = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId }, select: { IdAvaluo: true } });
  const claim = await prisma.guardadoParte.create({ data: { IdAvaluo, SParte: "DOCUMENTO", SPestana: "muerta", IdUsuario: fixture.user.id } });
  const asked = await save(fixture, "B", 0);
  assert.equal(asked.status, 409);
  assert.equal((await save(fixture, "B", asked.body.conflict!.mark)).status, 200, "and may go on knowingly");
  await prisma.guardadoParte.update({ where: { IdGuardadoParte: claim.IdGuardadoParte }, data: { DFechaGuardado: new Date(Date.now() - 10 * 60_000) } });
  assert.equal((await save(fixture, "B", 0)).status, 200, "past its time");
  assert.equal(await prisma.guardadoParte.findUnique({ where: { IdGuardadoParte: claim.IdGuardadoParte } }), null);
});

test("the marks never make a save fail: without them it is saved, and it is logged", async (t) => {
  const fixture = await working();
  const logged = t.mock.method(console, "error", () => {});
  // A name the database refuses: every statement of the marks fails.
  const key = "COSTOS\u0000";
  const result = await save(fixture, "A", 0, { key });
  assert.deepEqual([result.status, result.written, result.mark], [200, true, 0]);
  await assert.rejects(save(fixture, "A", 0, { key, fail: "throw" }), /no se pudo/);
  assert.equal((await save(fixture, "A", 0, { key, fail: "answer" })).status, 400);
  const panel = await markedResponse(async () => null, { publicId: fixture.publicId, organizationId: fixture.organizationId, key });
  assert.deepEqual([panel.status, panel.headers.get(SAVE_MARK_HEADER)], [200, null]);
  assert.ok(logged.mock.calls.some((call) => call.arguments[0] === "[SAVE_MARKS]"));
});
