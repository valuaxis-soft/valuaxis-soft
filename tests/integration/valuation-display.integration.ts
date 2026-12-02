/**
 * How the firm sees its valuations (videos 9.2 and 9.3): its statuses in the
 * counts, the filters, the list and Excel; its names in the list, the search
 * and the notices; the title edited in the editor is the list's; and the
 * memory says when it was started and concluded. Invented data.
 */
import assert from "node:assert/strict";
import { after, test } from "node:test";

import { PUT as putStatus } from "../../src/app/api/avaluos/[id]/estado/route";
import { PUT as putName } from "../../src/app/api/avaluos/[id]/nombre/route";
import { PUT as putIdentity } from "../../src/app/api/organizacion/despacho/identificacion-avaluos/route";
import { PUT as putStatuses } from "../../src/app/api/organizacion/despacho/estados-avaluos/route";
import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { buildValuationListWorkbook } from "../../src/features/dashboard/valuation-list-workbook";
import { getValuationDisplay } from "../../src/features/firm/valuation-display.service";
import { defaultStatusCatalog, toStatusInputs, type StatusItemInput } from "../../src/features/firm/valuation-statuses";
import { notifyValuationEvent } from "../../src/features/notifications/notification-events";
import { saveValuation } from "../../src/features/valuations/actions/save-valuation.action";
import { loadCalculationMemory } from "../../src/features/valuations/memory/calculation-memory.service";
import { listValuationsPage, searchValuations } from "../../src/features/valuations/repositories/valuation-list.repository";
import { countValuationsByStatus } from "../../src/features/valuations/repositories/valuation.repository";
import { changeReviewState, concludeValuation, initializeWorkingVersionStructure } from "../../src/features/valuations/services/valuation-workflow.service";
import { getValuationHistory } from "../../src/features/valuations/services/valuation-history.service";
import { createSecureToken, hashToken } from "../../src/security/tokens/token-hashing";
import ExcelJS from "exceljs";
import { TestCookieJar, createValuationFixture, prisma, withCookies } from "./support";

after(() => prisma.$disconnect());

type Fixture = Awaited<ReturnType<typeof createValuationFixture>>;

async function signIn(fixture: Fixture, role: "ADMINISTRADOR" | "VALUADOR" | "CONSULTA") {
  const rol = await prisma.rol.findUniqueOrThrow({ where: { SClave: role } });
  await prisma.miembroOrganizacion.upsert({
    where: { IdOrganizacion_IdUsuario: { IdOrganizacion: fixture.organizationId, IdUsuario: fixture.user.id } },
    update: { IdRol: rol.IdRol },
    create: { IdOrganizacion: fixture.organizationId, IdUsuario: fixture.user.id, IdRol: rol.IdRol, DFechaModificacion: new Date() },
  });
  const token = createSecureToken();
  await prisma.sesion.create({ data: { IdUsuario: fixture.user.id, IdOrganizacion: fixture.organizationId, STokenHash: hashToken(token), DFechaExpiracion: new Date(Date.now() + 3_600_000), DFechaUltimaActividad: new Date() } });
  const jar = new TestCookieJar();
  jar.set(AUTH_SESSION_COOKIE, token);
  return jar;
}

async function call(jar: TestCookieJar, handler: unknown, body: unknown, id = "") {
  const run = handler as (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
  const response = await withCookies(jar, () => run(new Request("http://localhost/api", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }), { params: Promise.resolve({ id }) }), { request: true });
  return { status: response.status, body: await response.json() as { error?: string; data?: { ownStatus?: string | null; view?: { label: string } } } };
}

const statuses = (...own: StatusItemInput[]) => [...toStatusInputs(defaultStatusCatalog()), ...own];
const visit: StatusItemInput = { own: true, key: "p-visita1", label: "En visita", color: "cian", hidden: false, stage: "en_edicion" };
const set = (id: string, key: string) => prisma.estadoAvaluo.findUniqueOrThrow({ where: { SClave: key } })
  .then((status) => prisma.avaluo.update({ where: { UIdentificadorPublico: id }, data: { IdEstadoAvaluo: status.IdEstadoAvaluo } }));

test("the firm's statuses: only its administrator, recorded, its own; given to a valuation of their stage, and in counts, filter, list and Excel", async () => {
  const fixture = await createValuationFixture();
  const other = await createValuationFixture();
  const appraiser = await signIn(fixture, "VALUADOR");
  assert.equal((await call(appraiser, putStatuses, { statuses: statuses(visit) })).status, 403);
  const admin = await signIn(fixture, "ADMINISTRADOR");
  assert.equal((await call(admin, putStatuses, { statuses: statuses({ ...visit, stage: "terminado" } as never) })).status, 400);
  assert.equal((await call(admin, putStatuses, { statuses: statuses(visit) })).status, 200);
  assert.equal(await prisma.auditoria.count({ where: { IdOrganizacion: fixture.organizationId, SAccion: "VALUATION_STATUSES_SAVE" } }), 1);
  assert.ok(!(await getValuationDisplay(other.organizationId)).statuses.some((item) => item.own), "another firm keeps its own");

  // Not of the stage it is in (Nuevo), nor another firm's valuation.
  assert.equal((await call(admin, putStatus, { status: "p-visita1" }, fixture.publicId)).status, 409);
  assert.equal((await call(admin, putStatus, { status: "en_edicion" }, other.publicId)).status, 404);
  await set(fixture.publicId, "EN_EDICION");
  const given = await call(admin, putStatus, { status: "p-visita1" }, fixture.publicId);
  assert.deepEqual([given.status, given.body.data?.ownStatus, given.body.data?.view?.label], [200, "p-visita1", "En visita"]);
  assert.equal((await call(admin, putStatus, { status: "terminado" }, fixture.publicId)).status, 409, "the stages are not given by hand");

  assert.deepEqual(await countValuationsByStatus(fixture.organizationId), { "p-visita1": 1 });
  const page = (status: string) => listValuationsPage({ organizationId: fixture.organizationId, page: 1, pageSize: 10, status });
  const { items } = await page("p-visita1");
  assert.deepEqual(items.map((item) => [item.statusView.label, item.status]), [["En visita", "en_edicion"]]);
  assert.equal((await page("en_edicion")).total, 0);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await buildValuationListWorkbook({ items, columns: ["nombre", "estado"], sheetName: "Avalúos" }) as never);
  assert.equal(workbook.worksheets[0].getCell("B2").value, "En visita");
  const history = await getValuationHistory(fixture.publicId, fixture.organizationId);
  assert.ok(history?.events.some((event) => event.title === "Cambió el estado a «En visita»" && event.detail === "Antes: «En edición»"));

  // The cycle goes on: in review it is the stage's; back in edición, its own again. Taken away, the stage's.
  await changeReviewState({ publicId: fixture.publicId, organizationId: fixture.organizationId, user: fixture.user, action: "enviar" });
  assert.deepEqual(await countValuationsByStatus(fixture.organizationId), { en_revision: 1 });
  await changeReviewState({ publicId: fixture.publicId, organizationId: fixture.organizationId, user: fixture.user, action: "regresar", note: "Corregir" });
  assert.deepEqual(await countValuationsByStatus(fixture.organizationId), { "p-visita1": 1 });
  assert.equal((await call(admin, putStatuses, { statuses: statuses() })).status, 200);
  assert.deepEqual(await countValuationsByStatus(fixture.organizationId), { en_edicion: 1 });
  // One an old version left reopened is in edición.
  await set(fixture.publicId, "REABIERTO");
  assert.deepEqual(await countValuationsByStatus(fixture.organizationId), { en_edicion: 1 });
  assert.equal((await page("en_edicion")).items[0].statusView.label, "En edición");
});

test("two valuations given a status at once, and a status given while it is concluded: the last says so", async () => {
  const fixture = await createValuationFixture();
  const admin = await signIn(fixture, "ADMINISTRADOR");
  await call(admin, putStatuses, { statuses: statuses(visit, { ...visit, key: "p-espera1", label: "En espera" }) });
  await set(fixture.publicId, "EN_EDICION");
  const answers = await Promise.all(["p-visita1", "p-espera1", "en_edicion"].map((status) => call(admin, putStatus, { status }, fixture.publicId)));
  assert.ok(answers.every((answer) => answer.status === 200));
  const stored = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  assert.ok(["p-visita1", "p-espera1", null].includes(stored.SEstadoPropio));
  await prisma.avaluo.update({ where: { UIdentificadorPublico: fixture.publicId }, data: { BBloqueado: true, DFechaBloqueo: new Date() } });
  assert.equal((await call(admin, putStatus, { status: "p-visita1" }, fixture.publicId)).status, 409);
});

test("names: the firm's combination and a name of its own, in the list, the search and the notices", async () => {
  const fixture = await createValuationFixture();
  await prisma.avaluo.update({ where: { UIdentificadorPublico: fixture.publicId }, data: { STitulo: "Casa Los Fresnos", SNombreCliente: "Constructora Inventada" } });
  const reader = await signIn(fixture, "CONSULTA");
  assert.equal((await call(reader, putName, { name: "x" }, fixture.publicId)).status, 403);
  const appraiser = await signIn(fixture, "VALUADOR");
  assert.equal((await call(appraiser, putIdentity, { parts: ["cliente"] })).status, 403);
  const admin = await signIn(fixture, "ADMINISTRADOR");
  const first = async () => (await listValuationsPage({ organizationId: fixture.organizationId, page: 1, pageSize: 5 })).items[0];
  assert.equal((await first()).name, "Casa Los Fresnos");
  assert.equal((await call(admin, putIdentity, { parts: ["cliente", "titulo"] })).status, 200);
  assert.equal((await first()).name, "Constructora Inventada · Casa Los Fresnos");

  assert.equal((await call(appraiser, putName, { name: " La  buena " }, fixture.publicId)).status, 200);
  assert.deepEqual([(await first()).name, (await first()).automaticName], ["La buena", "Constructora Inventada · Casa Los Fresnos"]);
  assert.equal((await listValuationsPage({ organizationId: fixture.organizationId, page: 1, pageSize: 5, q: "buena" })).total, 1);
  assert.deepEqual((await searchValuations(fixture.organizationId, "la buena")).map((hit) => hit.name), ["La buena"]);
  const stranger = await createValuationFixture();
  assert.equal((await call(await signIn(stranger, "ADMINISTRADOR"), putName, { name: "x" }, fixture.publicId)).status, 404);

  const someone = await createValuationFixture();
  await notifyValuationEvent("concluido", fixture.publicId, { id: someone.user.id, name: "Ana Inventada", organizationId: fixture.organizationId });
  const notice = await prisma.notificacion.findFirstOrThrow({ where: { IdOrganizacion: fixture.organizationId }, orderBy: { IdNotificacion: "desc" } });
  assert.match(notice.STexto ?? "", /«La buena»/);
  // Emptied, it goes back to the firm's.
  await call(admin, putName, { name: "" }, fixture.publicId);
  assert.equal((await first()).name, "Constructora Inventada · Casa Los Fresnos");
});

test("the «Título del bien» of the editor is the list's; emptied it stays; a copy keeps its «(copia)» until it is retitled", async () => {
  const fixture = await createValuationFixture();
  const jar = await signIn(fixture, "ADMINISTRADOR");
  const save = (title?: string) => withCookies(jar, () => saveValuation({ id: fixture.publicId, client: "Cliente", ...(title === undefined ? {} : { title }) }), { request: true });
  const stored = async () => (await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } })).STitulo;
  assert.equal((await save("Casa Los Fresnos, final")).ok, true);
  assert.equal(await stored(), "Casa Los Fresnos, final");
  await save();
  assert.equal(await stored(), "Casa Los Fresnos, final");
  await prisma.avaluo.update({ where: { UIdentificadorPublico: fixture.publicId }, data: { STitulo: "Casa (copia)" } });
  await save("Casa");
  assert.equal(await stored(), "Casa (copia)");
  await save("Casa 2");
  assert.equal(await stored(), "Casa 2");
});

test("the memory says when it was started and concluded and by whom; one concluded before print rules 3 is as it was", async () => {
  const fixture = await createValuationFixture();
  const row = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  await initializeWorkingVersionStructure({ avaluoId: row.IdAvaluo, userId: fixture.user.id });
  const draft = (await loadCalculationMemory(fixture.user, fixture.publicId)).memory.record;
  assert.deepEqual(draft, { startedAt: row.DFechaCreacion.toISOString(), startedBy: "Perito", concludedAt: null, concludedBy: "" });

  await concludeValuation({ publicId: fixture.publicId, organizationId: fixture.organizationId, user: fixture.user } as never);
  const concluded = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: fixture.publicId } });
  const { memory } = await loadCalculationMemory(fixture.user, fixture.publicId);
  assert.deepEqual([memory.record?.concludedAt, memory.record?.concludedBy], [concluded.DFechaConclusion?.toISOString(), "Perito"]);

  await prisma.versionAvaluo.update({ where: { IdVersionAvaluo: concluded.IdVersionFinal! }, data: { JConfiguracionCalculo: { dictamenPrintVersion: 2 } } });
  assert.equal("record" in (await loadCalculationMemory(fixture.user, fixture.publicId)).memory, false);
});
