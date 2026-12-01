/**
 * Video 9.3 (00:00): one person editing a valuation at a time. The lock is
 * taken in one statement, so of two at the same instant only one is inside;
 * whoever is not inside cannot write; nobody is left out for ever.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { EDIT_LOCKED_CODE, EDIT_TAB_HEADER, type EditLockRequest } from "../../src/features/edit-lock/edit-lock";
import { currentEditLock, editLockAction, editLockRefusal, editLocksOf } from "../../src/features/edit-lock/edit-lock.service";
import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import type { AuthUser } from "../../src/features/auth/model";
import { DELETE as trashValuation, PUT as putValuation } from "../../src/app/api/avaluos/[id]/route";
import { PUT as putFull } from "../../src/app/api/avaluos/[id]/full/route";
import { PUT as putCosts } from "../../src/app/api/avaluos/[id]/costos/route";
import { POST as concludeRoute } from "../../src/app/api/avaluos/[id]/conclude/route";
import { POST as reviewRoute } from "../../src/app/api/avaluos/[id]/revision/route";
import { POST as lockRoute } from "../../src/app/api/avaluos/[id]/candado/route";
import { createSecureToken, hashToken } from "../../src/security/tokens/token-hashing";
import { TestCookieJar, createAuthUserFixture, createValuationFixture, prisma, withCookies } from "./support";

after(() => prisma.$disconnect());

const target = (id: string) => ({ object: "AVALUO" as const, id });
const request = (headers: Record<string, string> = {}) => new Request("http://localhost/x", { method: "POST", headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/140.0", ...headers } });
const act = (id: string, user: AuthUser, body: EditLockRequest) => editLockAction(target(id), user, body, request());
const refusalOf = async (id: string, user: AuthUser, tab?: string) => {
  const response = await editLockRefusal(request(tab ? { [EDIT_TAB_HEADER]: tab } : {}), target(id), user);
  return response ? { status: response.status, body: await response.json() as { code: string; error: string } } : null;
};
/** Moves the last heartbeat back, as time passing would. */
const age = (id: string, ms: number) => prisma.candadoEdicion.updateMany({ where: { UIdentificador: id }, data: { DFechaLatido: new Date(Date.now() - ms) } });

async function colleagueOf(fixture: Awaited<ReturnType<typeof createValuationFixture>>, permissions: string[] = ["AVALUO_VER", "AVALUO_EDITAR"]): Promise<AuthUser> {
  const other = await createValuationFixture();
  await prisma.usuario.update({ where: { IdUsuario: other.user.id }, data: { SNombre: "Ana", SApellidoPaterno: "Inventada" } });
  return { ...fixture.user, id: other.user.id, permissions: permissions as AuthUser["permissions"] };
}

test("the first one is inside; another person is told who and since when; after leaving, they enter", async () => {
  const fixture = await createValuationFixture();
  const ana = await colleagueOf(fixture);
  const first = await act(fixture.publicId, ana, { action: "entrar", tab: "ana-1" });
  assert.equal(first.state, "inside");

  const denied = await act(fixture.publicId, fixture.user, { action: "entrar", tab: "perito-1" });
  assert.ok(denied.state === "taken");
  assert.deepEqual([denied.holder.name, denied.holder.sameUser, denied.holder.device], ["Ana Inventada", false, "Chrome en Windows"]);
  assert.ok(first.state === "inside" && denied.holder.since === first.since, "since she entered, not since her last heartbeat");
  assert.equal((await currentEditLock(target(fixture.publicId), fixture.user))?.name, "Ana Inventada");
  assert.equal((await editLocksOf([fixture.publicId, randomUUID()], fixture.organizationId)).get(fixture.publicId), "Ana Inventada");
  // «Continuar aquí» is for one's own; it never takes somebody else's.
  assert.equal((await act(fixture.publicId, fixture.user, { action: "continuar", tab: "perito-1" })).state, "taken");

  await act(fixture.publicId, ana, { action: "salir", tab: "ana-1" });
  assert.equal(await currentEditLock(target(fixture.publicId), fixture.user), null);
  assert.equal((await act(fixture.publicId, fixture.user, { action: "entrar", tab: "perito-1" })).state, "inside");
});

test("twenty requests at the same instant: exactly one is inside", async () => {
  const fixture = await createValuationFixture();
  const ana = await colleagueOf(fixture);
  for (let round = 0; round < 3; round += 1) {
    const answers = await Promise.all(Array.from({ length: 20 }, (_, index) =>
      act(fixture.publicId, index % 2 ? ana : fixture.user, { action: "entrar", tab: `pestana-${round}-${index}` })));
    assert.equal(answers.filter((answer) => answer.state === "inside").length, 1);
    assert.equal(answers.filter((answer) => answer.state === "taken").length, 19);
    await prisma.candadoEdicion.deleteMany({ where: { UIdentificador: fixture.publicId } });
  }
  // Also over an expired one, where they all find the same row.
  await act(fixture.publicId, ana, { action: "entrar", tab: "vieja" });
  await age(fixture.publicId, 5 * 60_000);
  const answers = await Promise.all(Array.from({ length: 12 }, (_, index) => act(fixture.publicId, index % 2 ? ana : fixture.user, { action: "entrar", tab: `nueva-${index}` })));
  assert.equal(answers.filter((answer) => answer.state === "inside").length, 1);
});

test("two minutes without a heartbeat free it; heartbeats keep it, however long", async () => {
  const fixture = await createValuationFixture();
  const ana = await colleagueOf(fixture);
  const entered = await act(fixture.publicId, ana, { action: "entrar", tab: "ana-1" });
  await age(fixture.publicId, 100_000);
  assert.equal((await act(fixture.publicId, fixture.user, { action: "entrar", tab: "perito-1" })).state, "taken", "a slow network is not leaving");
  const beat = await act(fixture.publicId, ana, { action: "latir", tab: "ana-1" });
  assert.deepEqual(beat, { state: "inside", since: entered.state === "inside" ? entered.since : "", changed: false });

  await age(fixture.publicId, 125_000);
  assert.equal(await currentEditLock(target(fixture.publicId), fixture.user), null);
  // Asleep and back with nobody meanwhile: she goes on, and nothing changed.
  const back = await act(fixture.publicId, ana, { action: "latir", tab: "ana-1" });
  assert.ok(back.state === "inside" && back.changed === false);
  // Asleep, and somebody was inside meanwhile: what her page shows may be old.
  await age(fixture.publicId, 125_000);
  assert.equal((await act(fixture.publicId, fixture.user, { action: "entrar", tab: "perito-1" })).state, "inside");
  const still = await act(fixture.publicId, ana, { action: "latir", tab: "ana-1" });
  assert.equal(still.state, "taken", "while somebody is inside, not even her heartbeat");
  await act(fixture.publicId, fixture.user, { action: "salir", tab: "perito-1" });
  const late = await act(fixture.publicId, ana, { action: "latir", tab: "ana-1" });
  assert.ok(late.state === "inside" && late.changed);
});

test("a reload does not find itself inside, and nobody slips in between; closing the tab frees it in seconds", async () => {
  const fixture = await createValuationFixture();
  const ana = await colleagueOf(fixture);
  const entered = await act(fixture.publicId, ana, { action: "entrar", tab: "antes" });
  // The page goes away (sendBeacon).
  await act(fixture.publicId, ana, { action: "salir", tab: "antes", leaving: true });
  assert.equal((await act(fixture.publicId, fixture.user, { action: "entrar", tab: "perito-1" })).state, "taken", "a reload keeps its place");
  const again = await act(fixture.publicId, ana, { action: "entrar", tab: "despues", previous: "antes" });
  assert.ok(again.state === "inside" && entered.state === "inside");
  assert.deepEqual([again.since, again.changed], [entered.since, false]);
  // What the page sent on its way out (keepalive) arrives late and is saved; a beacon that arrives late frees nothing.
  assert.equal(await refusalOf(fixture.publicId, ana, "antes"), null);
  await act(fixture.publicId, ana, { action: "salir", tab: "antes", leaving: true });
  assert.ok(await currentEditLock(target(fixture.publicId), fixture.user));
  // The beacon was lost: the same tab comes back all the same.
  assert.equal((await act(fixture.publicId, ana, { action: "entrar", tab: "tercera", previous: "despues" })).state, "inside");
  // Closed: seconds later it is free for anyone.
  await act(fixture.publicId, ana, { action: "salir", tab: "tercera", leaving: true });
  await age(fixture.publicId, 9_000);
  assert.equal((await act(fixture.publicId, fixture.user, { action: "entrar", tab: "perito-1" })).state, "inside");
});

test("the same person elsewhere: one place at a time, «Continuar aquí» moves it and pauses the other", async () => {
  const fixture = await createValuationFixture();
  const { user, publicId } = fixture;
  await act(publicId, user, { action: "entrar", tab: "oficina" });
  const second = await act(publicId, user, { action: "entrar", tab: "casa" });
  assert.ok(second.state === "taken" && second.holder.sameUser);
  assert.equal((await act(publicId, user, { action: "continuar", tab: "casa" })).state, "inside");
  const paused = await act(publicId, user, { action: "latir", tab: "oficina" });
  assert.ok(paused.state === "taken" && paused.holder.sameUser);
  const refused = await refusalOf(publicId, user, "oficina");
  assert.deepEqual([refused?.status, refused?.body.code], [409, EDIT_LOCKED_CODE]);
  assert.match(refused!.body.error, /otra pestaña o equipo/);
  assert.equal(await refusalOf(publicId, user, "casa"), null);
  // Going on elsewhere reloads that page: the one left paused does not take it back meanwhile with its heartbeat.
  await act(publicId, user, { action: "salir", tab: "casa", leaving: true });
  assert.equal((await act(publicId, user, { action: "latir", tab: "oficina" })).state, "taken");
  assert.equal((await act(publicId, user, { action: "entrar", tab: "casa-2", previous: "casa" })).state, "inside");
  // Two «Continuar aquí» at once: one is inside at the end, the other is told.
  await Promise.all([act(publicId, user, { action: "continuar", tab: "uno-1" }), act(publicId, user, { action: "continuar", tab: "dos-2" })]);
  const beats = await Promise.all([act(publicId, user, { action: "latir", tab: "uno-1" }), act(publicId, user, { action: "latir", tab: "dos-2" })]);
  assert.deepEqual(beats.map((beat) => beat.state).sort(), ["inside", "taken"]);
});

test("an administrator lets it go: it is recorded, and the page left out does not take it back by itself", async () => {
  const fixture = await createValuationFixture();
  const ana = await colleagueOf(fixture);
  const admin: AuthUser = { ...fixture.user, permissions: ["AVALUO_VER", "AVALUO_EDITAR", "USUARIO_ADMINISTRAR"] as unknown as AuthUser["permissions"] };
  await act(fixture.publicId, ana, { action: "entrar", tab: "ana-1" });
  assert.equal((await act(fixture.publicId, admin, { action: "liberar", tab: "admin-1" })).state, "inside");
  await act(fixture.publicId, admin, { action: "salir", tab: "admin-1" });
  const beat = await act(fixture.publicId, ana, { action: "latir", tab: "ana-1" });
  assert.deepEqual(beat, { state: "released", by: "Perito" });
  assert.equal((await refusalOf(fixture.publicId, ana, "ana-1"))?.status, 409);
  const audit = await prisma.auditoria.findFirstOrThrow({ where: { SIdentificadorEntidad: fixture.publicId, SAccion: "VALUATION_LOCK_RELEASE" } });
  assert.equal((audit.JMetadatos as { liberado?: string }).liberado, "Ana Inventada");
  // Asking for it, she enters again.
  assert.equal((await act(fixture.publicId, ana, { action: "entrar", tab: "ana-1" })).state, "inside");
  assert.equal(await refusalOf(fixture.publicId, ana, "ana-1"), null);
});

test("concluded or another firm's: no lock", async () => {
  const fixture = await createValuationFixture();
  const stranger = await createValuationFixture();
  assert.equal((await act(fixture.publicId, stranger.user, { action: "entrar", tab: "otro-1" })).state, "closed");
  assert.equal(await currentEditLock(target(fixture.publicId), fixture.user), null);
  await act(fixture.publicId, fixture.user, { action: "entrar", tab: "perito-1" });
  // Another firm neither reads it nor is refused by it: its own checks answer.
  assert.equal(await currentEditLock(target(fixture.publicId), stranger.user), null);
  await prisma.avaluo.update({ where: { UIdentificadorPublico: fixture.publicId }, data: { BBloqueado: true, DFechaBloqueo: new Date(), DFechaConclusion: new Date() } });
  assert.equal((await act(fixture.publicId, fixture.user, { action: "latir", tab: "perito-1" })).state, "closed");
  assert.equal((await act("no-es-un-id", fixture.user, { action: "entrar", tab: "perito-1" })).state, "closed");
  assert.equal(await refusalOf("no-es-un-id", fixture.user, "perito-1"), null);
});

test("the routes refuse whoever is not inside: nothing is written", async () => {
  const owner = await createAuthUserFixture();
  const fixture = await createValuationFixture();
  await prisma.avaluo.update({ where: { UIdentificadorPublico: fixture.publicId }, data: { IdOrganizacion: owner.organizationId, STitulo: "Título de antes" } });
  const jar = new TestCookieJar();
  const token = createSecureToken();
  await prisma.sesion.create({ data: { IdUsuario: owner.userId, IdOrganizacion: owner.organizationId, STokenHash: hashToken(token), DFechaExpiracion: new Date(Date.now() + 3_600_000), DFechaUltimaActividad: new Date() } });
  jar.set(AUTH_SESSION_COOKIE, token);
  const ana: AuthUser = { ...(await colleagueOf(fixture)), organizationId: owner.organizationId };
  assert.equal((await act(fixture.publicId, ana, { action: "entrar", tab: "ana-1" })).state, "inside");

  const params = { params: Promise.resolve({ id: fixture.publicId }) };
  const call = async (handler: (request: Request, context: typeof params) => Promise<Response>, method: string, body: unknown, tab = "perito-1") => {
    const response = await withCookies(jar, () => handler(new Request("http://localhost/api", { method, body: JSON.stringify(body), headers: { "content-type": "application/json", [EDIT_TAB_HEADER]: tab } }), params), { request: true });
    return { status: response.status, body: await response.json().catch(() => ({})) as { code?: string; error?: string; data?: { state?: string } } };
  };
  for (const [handler, method, body] of [
    [putFull, "PUT", { sections: [], title: "Otro" }],
    [putValuation, "PUT", { title: "Otro" }],
    [putCosts, "PUT", {}],
    [concludeRoute, "POST", {}],
    [reviewRoute, "POST", { action: "enviar" }],
    [trashValuation, "DELETE", {}],
  ] as const) {
    const answer = await call(handler as never, method, body);
    assert.deepEqual([handler.name, answer.status, answer.body.code], [handler.name, 409, EDIT_LOCKED_CODE]);
    assert.match(answer.body.error ?? "", /Ana Inventada está dentro de este avalúo desde/);
  }
  const untouched = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  assert.deepEqual([untouched.STitulo, untouched.BActivo], ["Título de antes", true]);

  // The lock's own route: denied, and once she leaves, inside and saving.
  assert.equal((await call(lockRoute as never, "POST", { action: "entrar", tab: "perito-1" })).body.data?.state, "taken");
  assert.equal((await call(lockRoute as never, "POST", { action: "volar", tab: "perito-1" })).status, 400);
  await act(fixture.publicId, ana, { action: "salir", tab: "ana-1" });
  assert.equal((await call(lockRoute as never, "POST", { action: "entrar", tab: "perito-1" })).body.data?.state, "inside");
  assert.equal((await call(putValuation as never, "PUT", { title: "Otro" })).status, 200);
});
