/**
 * The states of an account and the retention of concluded valuations (the
 * lawyer's documents of 9 Dec 2026; docs/CUENTAS.md) against the local
 * database, with the emails captured in memory: the voluntary closure and its
 * reactivation by the person, a suspension with its notice, deliveries and
 * termination, the identity check, inactivity, and the retention (the
 * acceptance control of matrix 1.12: a fictitious expired valuation gets the
 * warning first, then is suppressed, and its folio stays in the history).
 * Every flow checks that the balance never changes; with the flags off
 * nothing is sent or deleted.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, describe, test, type TestContext } from "node:test";
import { Prisma } from "@prisma/client";
import { accountSuspendedResponse } from "../../src/features/account/standing/account-standing-http";
import { addDays, addMonths } from "../../src/features/account/standing/account-standing-rules";
import {
  AccountStandingError,
  applySuspension,
  endRestriction,
  getAccountStanding,
  getAccountStandingView,
  listAccountRestrictions,
  noticeSuspension,
  recordClosureByEmail,
  recordDelivery,
  recordSuspensionResponse,
  recordTerminationRefund,
  requestAccountClosure,
  terminateAccount,
} from "../../src/features/account/standing/account-standing.service";
import { runInactivity } from "../../src/features/account/standing/inactivity.service";
import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { AUTH_PERMISSIONS } from "../../src/features/auth/model";
import { authenticateWithPassword } from "../../src/features/auth/services/authentication.service";
import { getCurrentSession } from "../../src/features/auth/services/session.service";
import { adjustCredits, getCreditBalance } from "../../src/features/billing/credits.service";
import { runRetention } from "../../src/features/valuations/retention/retention.service";
import { SUPPRESSED_VALUATION_TITLE } from "../../src/features/valuations/retention/valuation-suppression";
import { getEmailService, type AccountNoticeEmailInput } from "../../src/infrastructure/email/email.service";
import { createSecureToken, hashToken } from "../../src/security/tokens/token-hashing";
import { TestCookieJar, createAuthUserFixture, createValuationFixture, prisma, testIp, withCookies } from "./support";

after(async () => {
  await prisma.$disconnect();
});

function captureNotices(t: TestContext) {
  const sent: AccountNoticeEmailInput[] = [];
  t.mock.method(getEmailService(), "sendAccountNotice", async (input: AccountNoticeEmailInput) => {
    sent.push(input);
  });
  return sent;
}

function withFlag(t: TestContext, name: "ACCOUNT_INACTIVITY_ENABLED" | "VALUATION_RETENTION_ENABLED", value: string | undefined) {
  const previous = process.env[name];
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
  t.after(() => {
    if (previous === undefined) delete process.env[name];
    else process.env[name] = previous;
  });
}

async function operator() {
  const fixture = await createAuthUserFixture({ label: "operador" });
  return { id: fixture.userId, organizationId: fixture.organizationId };
}

const noticesOf = (userId: number) => prisma.avisoCorreo.findMany({ where: { IdUsuario: userId }, orderBy: { IdAvisoCorreo: "asc" } });

const login = (email: string, password: string, extra: { reactivate?: boolean } = {}) =>
  withCookies(new TestCookieJar(), () => authenticateWithPassword({ email, password, ip: testIp(), userAgent: "node-test", ...extra }));

/** A browser with a session of the user, to read what getCurrentSession says. */
async function sessionOf(userId: number, organizationId: number) {
  const token = createSecureToken();
  await prisma.sesion.create({
    data: { IdUsuario: userId, IdOrganizacion: organizationId, STokenHash: hashToken(token), DFechaExpiracion: addDays(new Date(), 1) },
  });
  const jar = new TestCookieJar();
  jar.set(AUTH_SESSION_COOKIE, token);
  return withCookies(jar, () => getCurrentSession());
}

describe("voluntary closure", () => {
  test("records the request, closes the access, keeps the balance, and the person reactivates it by signing in", async (t) => {
    const sent = captureNotices(t);
    const fixture = await createAuthUserFixture({ label: "baja" });
    await adjustCredits({ organizationId: fixture.organizationId, credits: 7, reason: "Saldo de prueba" });
    const session = await prisma.sesion.create({
      data: { IdUsuario: fixture.userId, IdOrganizacion: fixture.organizationId, STokenHash: randomUUID(), DFechaExpiracion: addDays(new Date(), 1) },
    });

    const now = new Date();
    const result = await requestAccountClosure(
      { id: fixture.userId, name: "baja Prueba", email: fixture.email, organizationId: fixture.organizationId },
      { ip: "10.0.0.1" },
      now,
    );
    assert.equal(result.requestedAt, now.toISOString());

    const [row] = await prisma.suspensionCuenta.findMany({ where: { IdUsuario: fixture.userId } });
    assert.equal(row.STipo, "BAJA");
    assert.equal(row.SOrigen, "USUARIO");
    assert.equal(row.DFechaInicio?.toISOString(), now.toISOString());
    assert.equal(row.DFechaSupresionProgramada?.getUTCFullYear(), now.getUTCFullYear() + 10);
    assert.equal((await prisma.sesion.findUniqueOrThrow({ where: { IdSesion: session.IdSesion } })).BRevocada, true);

    const standing = await getAccountStanding(fixture.userId);
    assert.equal(standing.state, "DADA_DE_BAJA");
    assert.equal(standing.access, false);
    assert.deepEqual(await login(fixture.email, fixture.password as string), { ok: false, reason: "ACCOUNT_CLOSED" });
    // A wrong password does not reveal the closure, nor reactivates.
    assert.deepEqual(await login(fixture.email, "Otra-clave-123!", { reactivate: true }), { ok: false, reason: "INVALID_CREDENTIALS" });

    // The email with the effects, logged with its text and version.
    assert.equal(sent.length, 1);
    assert.match(sent[0].text, /saldo a favor, sin vencimiento/);
    assert.match(sent[0].text, /sección 17\.10/);
    assert.match(sent[0].text, /sección 7\.3 del Aviso de privacidad integral/);
    const [log] = await noticesOf(fixture.userId);
    assert.equal(log.STipo, "BAJA");
    assert.equal(log.SDestinatario, fixture.email);
    assert.equal(log.BEnviado, true);
    assert.equal(log.STexto, sent[0].text);
    assert.equal(log.SIdentificadorEntidad, row.UIdentificadorPublico);

    // Asking again returns the same request.
    await requestAccountClosure({ id: fixture.userId, name: "baja Prueba", email: fixture.email, organizationId: fixture.organizationId });
    assert.equal(await prisma.suspensionCuenta.count({ where: { IdUsuario: fixture.userId } }), 1);
    const listed = (await listAccountRestrictions()).find((entry) => entry.id === row.UIdentificadorPublico);
    assert.equal(listed?.stateLabel, "Dada de baja");
    assert.ok(listed?.arcoAnswerDue, "the twenty business days to answer the cancellation");

    // Terms 14.3: the person reactivates it with the same email and password, whenever they want.
    assert.deepEqual(await login(fixture.email, fixture.password as string, { reactivate: true }), { ok: true, reactivated: true });
    assert.equal((await getAccountStanding(fixture.userId)).state, "ACTIVA");
    const ended = await prisma.suspensionCuenta.findUniqueOrThrow({ where: { IdSuspensionCuenta: row.IdSuspensionCuenta } });
    assert.equal(ended.SMotivoFin, "REACTIVACION");
    assert.equal(ended.IdUsuarioOperadorFin, null);
    assert.deepEqual((ended.JBitacora as Array<{ tipo: string; por: string }>).map((step) => [step.tipo, step.por]), [["REACTIVACION_USUARIO", "USUARIO"]]);
    assert.equal(sent.at(-1)?.subject, "Tu cuenta está activa de nuevo · Valuaxis Soft");
    assert.equal(await getCreditBalance(fixture.organizationId), 7);
  });

  test("a closure asked for by email is recorded by the operator the same way, and the operator may reactivate it", async (t) => {
    captureNotices(t);
    const fixture = await createAuthUserFixture({ label: "baja-correo" });
    const op = await operator();
    const { created, id } = await recordClosureByEmail(op, fixture.email.toUpperCase());
    assert.equal(created, true);
    const row = await prisma.suspensionCuenta.findFirstOrThrow({ where: { IdUsuario: fixture.userId } });
    assert.equal(row.SOrigen, "CORREO");
    assert.equal(row.IdUsuarioOperador, op.id);
    assert.equal((await getAccountStanding(fixture.userId)).access, false);
    await assert.rejects(recordClosureByEmail(op, "nadie-registrado@example.test"), AccountStandingError);
    await endRestriction(op, id, "REACTIVACION");
    assert.equal((await getAccountStanding(fixture.userId)).state, "ACTIVA");
  });
});

describe("suspension, deliveries and termination", () => {
  test("notice with the cause and five business days, then the suspension without access; deliveries recorded; balance intact", async (t) => {
    const sent = captureNotices(t);
    const fixture = await createAuthUserFixture({ label: "suspension" });
    await adjustCredits({ organizationId: fixture.organizationId, credits: 3, reason: "Saldo de prueba" });
    const op = await operator();
    // Monday 9 Nov 2026, 10:00 in Mexico City. Monday 16 is a day of rest (third Monday of November):
    // the five business days are 10, 11, 12, 13 and 17 Nov.
    const noticedAt = new Date("2026-11-09T16:00:00Z");

    const notice = await noticeSuspension(op, { email: fixture.email, cause: "PRESTAMO", detail: "La cuenta se usó desde dos despachos.", urgent: false }, noticedAt);
    assert.equal(notice.deadline, "2026-11-18T05:59:59.999Z");
    assert.equal(notice.startedAt, null);
    const pendingView = await getAccountStandingView(fixture.userId, noticedAt);
    assert.equal(pendingView.standing.state, "ACTIVA");
    assert.equal(pendingView.pendingNotice?.cause, "PRESTAMO");
    assert.match(sent[0].text, /Préstamo de la cuenta a otra persona\. La cuenta se usó desde dos despachos\./);
    assert.match(sent[0].text, /cinco días hábiles/);

    await assert.rejects(applySuspension(op, notice.id, addDays(noticedAt, 2)), /Todavía corre el plazo/);
    await recordSuspensionResponse(op, notice.id, "Fue un error de mi asistente.", addDays(noticedAt, 1));
    await assert.rejects(recordDelivery(op, notice.id, "Antes de tiempo"), /suspensión en vigor/);

    const startedAt = addDays(noticedAt, 9);
    await applySuspension(op, notice.id, startedAt);
    const standing = await getAccountStanding(fixture.userId, addDays(startedAt, 1));
    assert.equal(standing.state, "SUSPENDIDA");
    assert.equal(standing.access, false);
    assert.deepEqual(await login(fixture.email, fixture.password as string), { ok: false, reason: "ACCOUNT_SUSPENDED" });
    const blocked = await accountSuspendedResponse(fixture.userId);
    assert.equal(blocked?.status, 403);

    // The person asked by email for their reports; the operator delivered them.
    await recordDelivery(op, notice.id, "Reportes y memorias de dos folios, por correo.", addDays(startedAt, 2));
    const row = await prisma.suspensionCuenta.findFirstOrThrow({ where: { IdUsuario: fixture.userId } });
    assert.equal(row.SCausa, "PRESTAMO");
    assert.equal(row.DFechaAviso?.toISOString(), noticedAt.toISOString());
    assert.equal(row.SRespuesta, "Fue un error de mi asistente.");
    assert.equal(row.DFechaInicio?.toISOString(), startedAt.toISOString());
    assert.deepEqual((row.JBitacora as Array<{ tipo: string; detalle: string }>).map((step) => step.tipo), ["ENTREGA"]);

    await endRestriction(op, notice.id, "ACLARADA");
    assert.equal(await accountSuspendedResponse(fixture.userId), null);
    assert.deepEqual((await noticesOf(fixture.userId)).map((log) => log.STipo), ["SUSPENSION_AVISO", "SUSPENSION", "REACTIVACION"]);
    assert.equal(await getCreditBalance(fixture.organizationId), 3);
  });

  test("termination after a suspension: ten days to download only, never recovered, the refund recorded by a person", async (t) => {
    const sent = captureNotices(t);
    const fixture = await createAuthUserFixture({ label: "terminada" });
    await adjustCredits({ organizationId: fixture.organizationId, credits: 5, reason: "Saldo de prueba" });
    const op = await operator();
    const suspension = await noticeSuspension(op, { email: fixture.email, cause: "USO_ILICITO", urgent: true });
    assert.ok(suspension.startedAt);
    // Only a suspension in effect can be terminated.
    const other = await createAuthUserFixture({ label: "sin-suspension" });
    const pending = await noticeSuspension(op, { email: other.email, cause: "PRESTAMO", urgent: false });
    await assert.rejects(terminateAccount(op, pending.id, null), /suspensión en vigor/);

    const now = new Date();
    const terminated = await terminateAccount(op, suspension.id, "Uso del sistema para emitir avalúos de terceros.", now);
    assert.equal(terminated.downloadUntil, addDays(now, 10).toISOString());
    const closedSuspension = await prisma.suspensionCuenta.findUniqueOrThrow({ where: { UIdentificadorPublico: suspension.id } });
    assert.equal(closedSuspension.SMotivoFin, "TERMINACION");
    const standing = await getAccountStanding(fixture.userId, now);
    assert.equal(standing.state, "TERMINADA");
    assert.equal(standing.downloadOnly, true);
    assert.equal(standing.canProduce, false);
    assert.match(sent.at(-1)?.text ?? "", /diez días naturales/);

    // During the ten days it signs in only to consult and download.
    const login1 = await login(fixture.email, fixture.password as string);
    assert.deepEqual(login1, { ok: true });
    const session = await sessionOf(fixture.userId, fixture.organizationId);
    assert.ok(session);
    assert.deepEqual([...session.user.permissions].sort(), [AUTH_PERMISSIONS.exportValuations, AUTH_PERMISSIONS.printValuations, AUTH_PERMISSIONS.viewValuations].sort());
    assert.equal((await accountSuspendedResponse(fixture.userId))?.status, 403);
    // Afterwards, nothing; and it is never recovered.
    assert.equal((await getAccountStanding(fixture.userId, addDays(now, 10))).access, false);
    await assert.rejects(endRestriction(op, terminated.id, "REACTIVACION"), /no se recupera/);

    // The refund is done by a person in Stripe and written down; the balance is never touched by the system.
    await recordTerminationRefund({ id: op.id }, fixture.userId, { amount: "1170.00", reference: "re_prueba_inventada" });
    const row = await prisma.suspensionCuenta.findUniqueOrThrow({ where: { UIdentificadorPublico: terminated.id } });
    assert.deepEqual((row.JBitacora as Array<{ tipo: string; monto: string; referencia: string }>).map((step) => [step.tipo, step.monto, step.referencia]), [
      ["DEVOLUCION", "1170.00", "re_prueba_inventada"],
    ]);
    assert.equal(await getCreditBalance(fixture.organizationId), 5);
    assert.deepEqual((await noticesOf(fixture.userId)).map((log) => log.STipo), ["SUSPENSION", "TERMINACION"]);
  });

  test("a possible identity theft blocks the access at once until the identity is verified", async (t) => {
    const sent = captureNotices(t);
    const fixture = await createAuthUserFixture({ label: "suplantacion" });
    const op = await operator();
    const notice = await noticeSuspension(op, { email: fixture.email, cause: "SUPLANTACION", urgent: false });
    assert.ok(notice.startedAt, "an identity check starts at once");
    assert.equal((await getAccountStanding(fixture.userId)).state, "BLOQUEADA");
    assert.deepEqual(await login(fixture.email, fixture.password as string), { ok: false, reason: "ACCOUNT_IDENTITY_CHECK" });
    assert.match(sent[0].subject, /verificamos tu identidad/);
    await endRestriction(op, notice.id, "ACLARADA", new Date(), { note: "Identificación cotejada por videollamada." });
    assert.equal((await getAccountStanding(fixture.userId)).state, "ACTIVA");
    const row = await prisma.suspensionCuenta.findUniqueOrThrow({ where: { UIdentificadorPublico: notice.id } });
    assert.deepEqual((row.JBitacora as Array<{ tipo: string; detalle: string }>).map((step) => [step.tipo, step.detalle]), [
      ["VERIFICACION_IDENTIDAD", "Identificación cotejada por videollamada."],
    ]);
  });
});

describe("inactivity", () => {
  test("off by default: --apply only counts", async (t) => {
    const sent = captureNotices(t);
    withFlag(t, "ACCOUNT_INACTIVITY_ENABLED", undefined);
    const fixture = await createAuthUserFixture({ label: "inactiva-apagada" });
    await prisma.usuario.update({ where: { IdUsuario: fixture.userId }, data: { DFechaCreacion: addMonths(new Date(), -4) } });
    const result = await runInactivity({ apply: true, userIds: [fixture.userId] });
    assert.deepEqual(result, { reviewed: 1, notices: 1, disabled: 0, withdrawn: 0, failedEmails: 0, applied: false });
    assert.equal(sent.length, 0);
    assert.equal(await prisma.suspensionCuenta.count({ where: { IdUsuario: fixture.userId } }), 0);
  });

  test("email fifteen days before the three months, inactive without access at the three months, reactivated with the request's date", async (t) => {
    const sent = captureNotices(t);
    withFlag(t, "ACCOUNT_INACTIVITY_ENABLED", "true");
    const fixture = await createAuthUserFixture({ label: "inactiva" });
    await adjustCredits({ organizationId: fixture.organizationId, credits: 4, reason: "Saldo de prueba" });
    const createdAt = addDays(addMonths(new Date(), -3), 15);
    // The day the notice falls due, counted from the account as the rule counts it:
    // going back three months and forward again does not land on today when the
    // months are of different lengths (1 Oct + 3 months - 15 days is 17 Dec, not 16).
    const now = addDays(addMonths(createdAt, 3), -15);
    await prisma.usuario.update({ where: { IdUsuario: fixture.userId }, data: { DFechaCreacion: createdAt } });

    // A day earlier it is not due; a dry run counts and writes nothing.
    assert.equal((await runInactivity({ apply: true, userIds: [fixture.userId], now: addDays(now, -1) })).notices, 0);
    assert.equal((await runInactivity({ apply: false, userIds: [fixture.userId], now })).notices, 1);
    assert.equal(sent.length, 0);

    const first = await runInactivity({ apply: true, userIds: [fixture.userId], now });
    assert.equal(first.notices, 1);
    assert.match(sent[0].text, /no podrás entrar a tu cuenta/);
    assert.equal((await getAccountStanding(fixture.userId, now)).state, "ACTIVA");
    // The next day nothing repeats.
    assert.deepEqual(await runInactivity({ apply: true, userIds: [fixture.userId], now: addDays(now, 1) }), {
      reviewed: 1, notices: 0, disabled: 0, withdrawn: 0, failedEmails: 0, applied: true,
    });

    const threeMonths = addMonths(createdAt, 3);
    assert.equal((await runInactivity({ apply: true, userIds: [fixture.userId], now: addDays(threeMonths, -1) })).disabled, 0);
    assert.equal((await runInactivity({ apply: true, userIds: [fixture.userId], now: threeMonths })).disabled, 1);
    const row = await prisma.suspensionCuenta.findFirstOrThrow({ where: { IdUsuario: fixture.userId } });
    assert.equal(row.STipo, "INACTIVIDAD");
    assert.equal(row.DFechaAviso?.toISOString(), now.toISOString());
    assert.equal(row.DFechaInicio?.toISOString(), threeMonths.toISOString());
    const inactive = await getAccountStanding(fixture.userId, threeMonths);
    assert.equal(inactive.state, "INACTIVA");
    assert.equal(inactive.access, false);
    assert.match(sent[1].text, /doce horas naturales/);

    const requestedAt = addDays(threeMonths, 1);
    await endRestriction(await operator(), row.UIdentificadorPublico, "REACTIVACION", addDays(threeMonths, 1), { requestedAt });
    assert.equal((await getAccountStanding(fixture.userId)).state, "ACTIVA");
    const ended = await prisma.suspensionCuenta.findUniqueOrThrow({ where: { IdSuspensionCuenta: row.IdSuspensionCuenta } });
    assert.equal(ended.SMotivoFin, "REACTIVACION");
    // The records of Terms 14.1: the notice, the inactivation, the request and the reactivation.
    assert.deepEqual((ended.JBitacora as Array<{ tipo: string; fecha: string }>).map((step) => [step.tipo, step.fecha]), [["SOLICITUD_REACTIVACION", requestedAt.toISOString()]]);
    assert.ok(ended.DFechaAviso && ended.DFechaInicio && ended.DFechaFin);
    // The reactivation restarts the count: no new notice the day after.
    assert.equal((await runInactivity({ apply: true, userIds: [fixture.userId], now: addDays(threeMonths, 2) })).notices, 0);
    assert.deepEqual((await noticesOf(fixture.userId)).map((log) => log.STipo), ["INACTIVIDAD", "INHABILITACION", "REACTIVACION"]);
    assert.equal(await getCreditBalance(fixture.organizationId), 4);
  });

  test("a valuation created after the notice withdraws it", async (t) => {
    captureNotices(t);
    withFlag(t, "ACCOUNT_INACTIVITY_ENABLED", "true");
    const valuation = await createValuationFixture({ precision: "shown" });
    const userId = valuation.user.id;
    await prisma.usuario.update({ where: { IdUsuario: userId }, data: { DFechaCreacion: addMonths(new Date(), -6), BCorreoVerificado: true, DFechaVerificacionCorreo: new Date() } });
    await prisma.avaluo.update({ where: { UIdentificadorPublico: valuation.publicId }, data: { DFechaCreacion: addMonths(new Date(), -5) } });
    const now = new Date();
    assert.equal((await runInactivity({ apply: true, userIds: [userId], now })).notices, 1);
    await prisma.avaluo.update({ where: { UIdentificadorPublico: valuation.publicId }, data: { DFechaCreacion: addDays(now, 2) } });
    assert.equal((await runInactivity({ apply: true, userIds: [userId], now: addDays(now, 3) })).withdrawn, 1);
    const row = await prisma.suspensionCuenta.findFirstOrThrow({ where: { IdUsuario: userId } });
    assert.equal(row.SMotivoFin, "ACTIVIDAD");
    assert.equal(row.DFechaInicio, null);
  });
});

/** A concluded valuation with what a real one carries: content with an image, a comparable with the advertiser's contact, a cover file, a subject property and its credit consumption. */
async function concludedValuationFixture(concludedAt: Date) {
  const valuation = await createValuationFixture();
  const { user, organizationId } = valuation;
  const avaluo = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: valuation.publicId }, include: { organizacion: true } });
  const versionId = avaluo.IdVersionTrabajo ?? (await prisma.versionAvaluo.create({
    data: { IdAvaluo: avaluo.IdAvaluo, IdUsuarioCreador: user.id, IdEstadoVersionAvaluo: (await prisma.estadoVersionAvaluo.findFirstOrThrow()).IdEstadoVersionAvaluo, INumeroVersion: 1 },
  })).IdVersionAvaluo;
  const [fileType, relationType, comparableType, source, operation, publicationState] = await Promise.all([
    prisma.tipoArchivo.findUniqueOrThrow({ where: { SClave: "OTRO" } }),
    prisma.tipoRelacionArchivo.findUniqueOrThrow({ where: { SClave: "AVALUO" } }),
    prisma.tipoComparable.findUniqueOrThrow({ where: { SClave: "TERRENO_VENTA" } }),
    // No migration seeds the listing sources; the app creates them as it captures (market.service), and so does the test.
    prisma.fuenteInmobiliaria.upsert({ where: { SNombre: "Anuncio de prueba" }, create: { SNombre: "Anuncio de prueba" }, update: {} }),
    prisma.tipoOperacion.findFirstOrThrow({ where: { BActivo: true } }),
    prisma.estadoPublicacion.findUniqueOrThrow({ where: { SClave: "ACTIVA" } }),
  ]);
  const file = (key: string) =>
    prisma.archivo.create({
      data: {
        IdOrganizacion: organizationId, IdUsuarioCarga: user.id, IdTipoArchivo: fileType.IdTipoArchivo, SBucket: "local",
        SClaveObjeto: key, SNombreOriginal: "foto.jpg", STipoMime: "image/jpeg", ITamanoBytes: BigInt(10), SChecksum: randomUUID(),
      },
    });

  // An editor image referenced from the content, as the editor saves it.
  const editorKey = `uploads/2026-01/${randomUUID()}.jpg`;
  const editorFile = await file(editorKey);
  await prisma.cargaArchivo.create({
    data: { IdUsuario: user.id, IdOrganizacion: organizationId, IdArchivo: editorFile.IdArchivo, SIdentificadorCarga: editorKey, BCompletada: true, DFechaFinalizacion: new Date() },
  });
  const section = await prisma.seccionDocumento.create({ data: { IdVersionAvaluo: versionId, SClave: "DATOS", SNombre: "Datos generales" } });
  const nodeType = await prisma.tipoNodoDocumento.findFirstOrThrow({ where: { BActivo: true } });
  await prisma.nodoDocumento.create({
    data: {
      IdSeccionDocumento: section.IdSeccionDocumento,
      IdTipoNodoDocumento: nodeType.IdTipoNodoDocumento,
      SClave: "foto",
      STitulo: "Fotografía",
      JConfiguracion: { kind: "image", src: `/api/archivos/imagen?key=${encodeURIComponent(editorKey)}` } satisfies Prisma.JsonObject,
    },
  });
  // The cover image, under the valuation's folder and related to it.
  const coverKey = `organizaciones/${avaluo.organizacion.UIdentificadorPublico}/avaluos/${avaluo.UIdentificadorPublico}/caratula/imagen-principal/${randomUUID()}.jpg`;
  const cover = await file(coverKey);
  await prisma.relacionArchivo.create({
    data: { IdArchivo: cover.IdArchivo, IdTipoRelacionArchivo: relationType.IdTipoRelacionArchivo, SEntidad: "AVALUO_PRUEBA", SIdentificadorEntidad: avaluo.UIdentificadorPublico },
  });

  // A comparable with the advertiser's contact, only in this valuation.
  const property = (name: string) => prisma.propiedad.create({ data: { IdOrganizacion: organizationId, IdTipoInmueble: avaluo.IdTipoInmueble, SNombre: name } });
  const listed = await property("Terreno anunciado");
  const publication = await prisma.publicacionPropiedad.create({
    data: {
      IdPropiedad: listed.IdPropiedad, IdFuenteInmobiliaria: source.IdFuenteInmobiliaria, IdTipoOperacion: operation.IdTipoOperacion,
      IdEstadoPublicacion: publicationState.IdEstadoPublicacion, SURL: "https://example.test/anuncio", SNombreContacto: "Anunciante Inventado", STelefonoContacto: "3300000000",
    },
  });
  const comparableData = (propertyId: number) => ({
    IdPropiedad: propertyId, IdUsuarioSeleccion: user.id, IdTipoComparable: comparableType.IdTipoComparable,
    JPropiedadSnapshot: {}, JDireccionSnapshot: {}, JUbicacionSnapshot: {}, JPublicacionSnapshot: { contacto: "Anunciante Inventado" },
  });
  await prisma.comparableAvaluo.create({ data: { ...comparableData(listed.IdPropiedad), IdAvaluo: avaluo.IdAvaluo, IdVersionAvaluo: versionId, IdPublicacionPropiedad: publication.IdPublicacionPropiedad } });
  // Another comparable whose property the firm's base also keeps: the property stays.
  const shared = await property("Terreno de la base");
  await prisma.comparableAvaluo.create({ data: { ...comparableData(shared.IdPropiedad), IdAvaluo: avaluo.IdAvaluo, IdVersionAvaluo: versionId } });
  await prisma.comparableAvaluo.create({ data: { ...comparableData(shared.IdPropiedad), IdOrganizacion: organizationId } });
  const subject = await property("Inmueble valuado");

  await prisma.avaluo.update({
    where: { IdAvaluo: avaluo.IdAvaluo },
    data: {
      BBloqueado: true, DFechaBloqueo: concludedAt, DFechaConclusion: concludedAt, IdVersionFinal: versionId, IdVersionTrabajo: null,
      IdPropiedadSujeto: subject.IdPropiedad, SNombreCliente: "Cliente Inventado",
    },
  });
  // The PDF kept in storage when the dictamen was downloaded: the heavy copy the retention removes.
  const exportKey = `organizaciones/${avaluo.organizacion.UIdentificadorPublico}/avaluos/${avaluo.UIdentificadorPublico}/exportaciones/pdf/${randomUUID()}.pdf`;
  const exportFile = await file(exportKey);
  await prisma.relacionArchivo.create({
    data: { IdArchivo: exportFile.IdArchivo, IdTipoRelacionArchivo: relationType.IdTipoRelacionArchivo, SEntidad: "AVALUO_DICTAMEN_PDF", SIdentificadorEntidad: avaluo.UIdentificadorPublico },
  });
  const exportRow = await prisma.exportacionAvaluo.create({
    data: {
      IdAvaluo: avaluo.IdAvaluo, IdVersionAvaluo: versionId, IdUsuario: user.id, IdArchivo: exportFile.IdArchivo,
      STipoExportacion: "DICTAMEN", SFormato: "PDF", SEstado: "COMPLETADA", DFechaSolicitud: concludedAt, DFechaInicio: concludedAt, DFechaFinalizacion: concludedAt,
    },
  });
  await adjustCredits({ organizationId, credits: 5, reason: "Saldo de prueba" });
  await prisma.movimientoCreditos.create({
    data: { IdOrganizacion: organizationId, STipo: "CONSUMO", ICreditos: -1, IdAvaluo: avaluo.IdAvaluo, IdUsuario: user.id, SDescripcion: "Avalúo de prueba concluido" },
  });
  return {
    valuationId: avaluo.IdAvaluo, publicId: avaluo.UIdentificadorPublico, organizationId, userId: user.id, versionId,
    editorKey, coverKey, listedPropertyId: listed.IdPropiedad, publicationId: publication.IdPublicacionPropiedad,
    sharedPropertyId: shared.IdPropiedad, subjectPropertyId: subject.IdPropiedad,
    exportKey, exportId: exportRow.IdExportacionAvaluo,
  };
}

describe("retention of concluded valuations (matrix 1.12; Terms 14.5)", () => {
  test("acceptance: a fictitious expired valuation gets the warning email first, then is suppressed, and its folio stays in the history", async (t) => {
    const sent = captureNotices(t);
    const deleted: string[] = [];
    const storage = { deleteObject: async (key: string) => void deleted.push(key) };
    const now = new Date();
    const fixture = await concludedValuationFixture(addMonths(now, -13));
    const scope = { valuationIds: [fixture.valuationId], storage };
    const balance = await getCreditBalance(fixture.organizationId);
    assert.equal(balance, 4);
    const before = await prisma.avaluo.findUniqueOrThrow({ where: { IdAvaluo: fixture.valuationId } });

    // Flag off: --apply only counts; nothing sent, nothing deleted.
    withFlag(t, "VALUATION_RETENTION_ENABLED", undefined);
    assert.deepEqual(await runRetention({ apply: true, now, ...scope }), {
      reviewed: 1, warnings: 1, suppressed: 0, blocked: 0, failedEmails: 0, filesDeleted: 0, fileErrors: 0, deferred: 0, applied: false,
    });
    assert.equal(sent.length, 0);
    assert.equal(await prisma.versionAvaluo.count({ where: { IdAvaluo: fixture.valuationId } }), 1);

    // On: the warning first, even though the retention already expired; nothing suppressed yet.
    withFlag(t, "VALUATION_RETENTION_ENABLED", "true");
    const warned = await runRetention({ apply: true, now, ...scope });
    assert.equal(warned.warnings, 1);
    assert.equal(warned.suppressed, 0);
    assert.equal(sent.length, 1);
    assert.match(sent[0].subject, /Descarga o respalda el avalúo TEST-/);
    assert.match(sent[0].text, /Memoria de cálculo con las fichas de los Comparables/);
    assert.doesNotMatch(sent[0].text, /Cliente Inventado/);
    const [log] = await noticesOf(fixture.userId);
    assert.equal(log.STipo, "GUARDA_POR_VENCER");
    assert.equal(log.SIdentificadorEntidad, fixture.publicId);
    // Idempotent: the same day again sends nothing and deletes nothing.
    assert.deepEqual({ ...(await runRetention({ apply: true, now, ...scope })), applied: true }, {
      reviewed: 1, warnings: 0, suppressed: 0, blocked: 0, failedEmails: 0, filesDeleted: 0, fileErrors: 0, deferred: 0, applied: true,
    });
    // Twenty-nine days after the warning, still kept.
    assert.equal((await runRetention({ apply: true, now: addDays(now, 29), ...scope })).suppressed, 0);
    assert.equal(await prisma.versionAvaluo.count({ where: { IdAvaluo: fixture.valuationId } }), 1);

    // Thirty days after the warning: suppressed, without a second email.
    const later = addDays(now, 30);
    const dry = await runRetention({ apply: false, now: later, ...scope });
    assert.equal(dry.suppressed, 1);
    assert.equal(await prisma.versionAvaluo.count({ where: { IdAvaluo: fixture.valuationId } }), 1);
    const result = await runRetention({ apply: true, now: later, ...scope });
    assert.deepEqual({ suppressed: result.suppressed, blocked: result.blocked, warnings: result.warnings }, { suppressed: 1, blocked: 0, warnings: 0 });
    assert.equal(sent.length, 1);

    // The history of the account: folio, conclusion date and type of property, without third-party data.
    const row = await prisma.avaluo.findUniqueOrThrow({ where: { IdAvaluo: fixture.valuationId } });
    assert.equal(row.DFechaSupresion?.toISOString(), later.toISOString());
    assert.equal(row.SFolio, before.SFolio);
    assert.equal(row.DFechaConclusion?.toISOString(), before.DFechaConclusion?.toISOString());
    assert.equal(row.IdTipoInmueble, before.IdTipoInmueble);
    assert.equal(row.STitulo, SUPPRESSED_VALUATION_TITLE);
    assert.equal(row.SNombreCliente, null);
    assert.equal(row.SNombrePropio, null);
    assert.equal(row.BActivo, false);
    // The folio cannot be reused: the row that holds it stays.
    assert.equal(await prisma.avaluo.count({ where: { IdOrganizacion: fixture.organizationId, SFolio: before.SFolio } }), 1);
    // Everything else is gone: content, comparables with the advertiser's contact, properties, files (database and storage).
    assert.equal(await prisma.versionAvaluo.count({ where: { IdAvaluo: fixture.valuationId } }), 0);
    assert.equal(await prisma.seccionDocumento.count({ where: { IdVersionAvaluo: fixture.versionId } }), 0);
    assert.equal(await prisma.comparableAvaluo.count({ where: { IdAvaluo: fixture.valuationId } }), 0);
    assert.equal(await prisma.publicacionPropiedad.count({ where: { IdPublicacionPropiedad: fixture.publicationId } }), 0);
    assert.equal(await prisma.propiedad.count({ where: { IdPropiedad: { in: [fixture.listedPropertyId, fixture.subjectPropertyId] } } }), 0);
    assert.equal(await prisma.propiedad.count({ where: { IdPropiedad: fixture.sharedPropertyId } }), 1, "the firm's base keeps its property");
    assert.equal(await prisma.exportacionAvaluo.count({ where: { IdAvaluo: fixture.valuationId } }), 0);
    assert.equal(await prisma.archivo.count({ where: { SClaveObjeto: { in: [fixture.editorKey, fixture.coverKey, fixture.exportKey] } } }), 0);
    assert.deepEqual([...deleted].sort(), [fixture.coverKey, fixture.editorKey, fixture.exportKey].sort());
    // Each suppression is in the audit; the ledger and the email log stay as they were.
    const audit = await prisma.auditoria.findMany({ where: { SEntidad: "Avaluo", SIdentificadorEntidad: fixture.publicId, SAccion: "VALUATION_RETENTION_SUPPRESSED" } });
    assert.equal(audit.length, 1);
    assert.equal(await prisma.movimientoCreditos.count({ where: { IdAvaluo: fixture.valuationId } }), 1);
    assert.equal(await getCreditBalance(fixture.organizationId), balance);
    assert.equal((await noticesOf(fixture.userId)).length, 1);

    // Done once: the next run has nothing to do.
    assert.equal((await runRetention({ apply: true, now: addDays(later, 1), ...scope })).reviewed, 0);
  });

  test("a valuation within its retention, or never concluded, is left alone", async (t) => {
    const sent = captureNotices(t);
    withFlag(t, "VALUATION_RETENTION_ENABLED", "true");
    const now = new Date();
    const fixture = await concludedValuationFixture(addMonths(now, -2));
    const open = await createValuationFixture();
    const openRow = await prisma.avaluo.findUniqueOrThrow({ where: { UIdentificadorPublico: open.publicId } });
    // Created long ago and never concluded: it has no retention.
    await prisma.avaluo.update({ where: { IdAvaluo: openRow.IdAvaluo }, data: { DFechaCreacion: addMonths(now, -30) } });
    const result = await runRetention({
      apply: true, now: addMonths(now, 20), valuationIds: [openRow.IdAvaluo], storage: { deleteObject: async () => undefined },
    });
    assert.deepEqual({ reviewed: result.reviewed, warnings: result.warnings, suppressed: result.suppressed }, { reviewed: 0, warnings: 0, suppressed: 0 });
    const within = await runRetention({ apply: true, now, valuationIds: [fixture.valuationId], storage: { deleteObject: async () => undefined } });
    assert.deepEqual({ warnings: within.warnings, suppressed: within.suppressed }, { warnings: 0, suppressed: 0 });
    assert.equal(sent.length, 0);
    assert.equal(await prisma.versionAvaluo.count({ where: { IdAvaluo: fixture.valuationId } }), 1);
  });

  test("a warning that could not be sent does not count: no suppression until one goes out", async (t) => {
    withFlag(t, "VALUATION_RETENTION_ENABLED", "true");
    t.mock.method(getEmailService(), "sendAccountNotice", async () => {
      throw new Error("SMTP caído");
    });
    const now = new Date();
    const fixture = await concludedValuationFixture(addMonths(now, -13));
    const scope = { valuationIds: [fixture.valuationId], storage: { deleteObject: async () => undefined } };
    assert.equal((await runRetention({ apply: true, now, ...scope })).failedEmails, 1);
    const later = await runRetention({ apply: true, now: addDays(now, 40), ...scope });
    assert.equal(later.suppressed, 0);
    assert.equal(later.warnings, 1, "it tries the warning again");
    assert.equal(await prisma.versionAvaluo.count({ where: { IdAvaluo: fixture.valuationId } }), 1);
  });

  test("in batches: what does not fit waits for the next run", async (t) => {
    captureNotices(t);
    withFlag(t, "VALUATION_RETENTION_ENABLED", "true");
    const now = new Date();
    const first = await concludedValuationFixture(addMonths(now, -13));
    const second = await concludedValuationFixture(addMonths(now, -13));
    const scope = { valuationIds: [first.valuationId, second.valuationId], storage: { deleteObject: async () => undefined }, batchSize: 1 };
    const run = await runRetention({ apply: true, now, ...scope });
    assert.deepEqual({ warnings: run.warnings, deferred: run.deferred }, { warnings: 1, deferred: 1 });
    assert.equal((await runRetention({ apply: true, now, ...scope })).warnings, 1);
  });

  test("an image another valuation of the firm still uses is kept, in the database and in storage", async (t) => {
    captureNotices(t);
    withFlag(t, "VALUATION_RETENTION_ENABLED", "true");
    const deleted: string[] = [];
    const now = new Date();
    const fixture = await concludedValuationFixture(addMonths(now, -13));
    // A copy of the valuation (as «Duplicar» leaves it) whose content points to the same image.
    const copy = await prisma.avaluo.findUniqueOrThrow({ where: { IdAvaluo: fixture.valuationId } });
    const copyRow = await prisma.avaluo.create({
      data: {
        IdOrganizacion: copy.IdOrganizacion, IdUsuarioCreador: copy.IdUsuarioCreador, IdEstadoAvaluo: copy.IdEstadoAvaluo, IdTipoAvaluo: copy.IdTipoAvaluo,
        IdTipoInmueble: copy.IdTipoInmueble, IdTipoOperacion: copy.IdTipoOperacion, SFolio: `${copy.SFolio}-C`, STitulo: "Copia", IdAvaluoOrigen: copy.IdAvaluo,
      },
    });
    const version = await prisma.versionAvaluo.create({
      data: { IdAvaluo: copyRow.IdAvaluo, IdUsuarioCreador: copy.IdUsuarioCreador, IdEstadoVersionAvaluo: (await prisma.estadoVersionAvaluo.findFirstOrThrow({ where: { BActivo: true } })).IdEstadoVersionAvaluo, INumeroVersion: 1 },
    });
    const section = await prisma.seccionDocumento.create({ data: { IdVersionAvaluo: version.IdVersionAvaluo, SClave: "DATOS", SNombre: "Datos generales" } });
    await prisma.nodoDocumento.create({
      data: {
        IdSeccionDocumento: section.IdSeccionDocumento,
        IdTipoNodoDocumento: (await prisma.tipoNodoDocumento.findFirstOrThrow({ where: { BActivo: true } })).IdTipoNodoDocumento,
        SClave: "foto",
        STitulo: "Fotografía",
        JConfiguracion: { kind: "image", src: `/api/archivos/imagen?key=${encodeURIComponent(fixture.editorKey)}` },
      },
    });

    const storage = { deleteObject: async (key: string) => void deleted.push(key) };
    await runRetention({ apply: true, now, valuationIds: [fixture.valuationId], storage });
    const result = await runRetention({ apply: true, now: addDays(now, 30), valuationIds: [fixture.valuationId], storage });
    assert.equal(result.suppressed, 1);
    assert.equal(await prisma.archivo.count({ where: { SClaveObjeto: fixture.editorKey } }), 1);
    assert.deepEqual([...deleted].sort(), [fixture.coverKey, fixture.exportKey].sort());
  });
});
