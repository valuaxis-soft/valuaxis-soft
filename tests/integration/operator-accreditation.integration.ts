/**
 * The operator's review of accreditations (Álvaro, 22 Dec 2026;
 * docs/ACREDITACION.md): each request that goes to review emails the
 * operators (never the CURP nor the SEP link), the operator finds it in
 * /operador/usuarios and approves, rejects or revokes it from the person's
 * page with the same rules as the script, and the person is notified. Only
 * OPERATOR_EMAILS reach the route. Names, CURPs and folios are invented.
 */
import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { after, before, test } from "node:test";
import QRCode from "qrcode";
import { POST as accreditationRoute } from "../../src/app/api/operador/usuarios/[id]/acreditacion/route";
import { getAccreditation, getOperatorAccreditation, submitAccreditation } from "../../src/features/accreditation/accreditation.service";
import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { PENDING_ACCREDITATION_PARAMS, parseUserDirectoryParams } from "../../src/features/operator/user-directory-params";
import { countUserDirectoryKinds, listUserDirectoryPage } from "../../src/features/operator/user-directory.repository";
import { getEmailService, type AccreditationRequestNoticeInput } from "../../src/infrastructure/email/email.service";
import { createSecureToken, hashToken } from "../../src/security/tokens/token-hashing";
import { assertLocalDatabase, createAuthUserFixture, prisma, TestCookieJar, withCookies } from "./support";

const previousOperators = process.env.OPERATOR_EMAILS;

before(() => assertLocalDatabase());
after(async () => {
  process.env.OPERATOR_EMAILS = previousOperators;
  await prisma.$disconnect();
});

const fakeCurp = () => `XEXX${String(randomInt(0, 1_000_000)).padStart(6, "0")}HNEXXXA4`;
const fakeFolio = () => String(randomInt(100_000_000, 999_999_999));
const qrOf = async (curp: string, folio: string) =>
  new Uint8Array(
    await QRCode.toBuffer(`https://cedulaprofesional.sep.gob.mx/cedula-profesional/validar-folio?curp=${curp}&id=${folio}`, { type: "png", scale: 6 }),
  );

async function signIn(userId: number, organizationId: number) {
  const token = createSecureToken();
  await prisma.sesion.create({
    data: { IdUsuario: userId, IdOrganizacion: organizationId, STokenHash: hashToken(token), DFechaExpiracion: new Date(Date.now() + 3_600_000), DFechaUltimaActividad: new Date() },
  });
  const jar = new TestCookieJar();
  jar.set(AUTH_SESSION_COOKIE, token);
  return jar;
}

async function person(label: string) {
  const fixture = await createAuthUserFixture({ label });
  const row = await prisma.usuario.findUniqueOrThrow({ where: { IdUsuario: fixture.userId }, select: { UIdentificadorPublico: true } });
  return { ...fixture, publicId: row.UIdentificadorPublico, user: { id: fixture.userId, organizationId: fixture.organizationId } };
}

/** The person uploads a constancia (the SEP check is unavailable: it goes to review). */
async function requestReview(applicant: Awaited<ReturnType<typeof person>>) {
  const curp = fakeCurp();
  const folio = fakeFolio();
  const view = await submitAccreditation({ user: applicant.user, bytes: await qrOf(curp, folio) });
  assert.equal(view.status, "EN_REVISION");
  return { curp, folio };
}

const act = (jar: TestCookieJar, userPublicId: string, body: unknown) =>
  withCookies(jar, async () => {
    const response = await accreditationRoute(
      new Request(`http://localhost/api/operador/usuarios/${userPublicId}/acreditacion`, {
        method: "POST",
        headers: { "content-type": "application/json", "user-agent": "Pruebas" },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ id: userPublicId }) },
    );
    return { status: response.status, body: (await response.json()) as { error?: string; data?: Record<string, unknown> } };
  });

const notificationsOf = (userId: number) =>
  prisma.notificacion.findMany({ where: { IdUsuario: userId }, orderBy: { IdNotificacion: "asc" }, select: { STipo: true, STitulo: true, STexto: true } });

test("a request in review emails every operator with who asked and the link to their page, never the CURP", async (t) => {
  const operator = await person("operadora");
  const second = await person("operador-dos");
  const applicant = await person("solicitante");
  process.env.OPERATOR_EMAILS = `${operator.email}, ${second.email.toUpperCase()}`;
  const sent: AccreditationRequestNoticeInput[] = [];
  t.mock.method(getEmailService(), "sendAccreditationRequestNotice", async (input: AccreditationRequestNoticeInput) => {
    sent.push(input);
  });

  const { curp, folio } = await requestReview(applicant);
  assert.deepEqual(sent.map((item) => item.to).sort(), [operator.email, second.email].sort());
  for (const item of sent) {
    assert.equal(item.requesterEmail, applicant.email);
    assert.equal(item.requesterName, "solicitante Prueba");
    assert.match(item.reviewUrl, new RegExp(`/operador/usuarios/${applicant.publicId}#acreditacion$`));
    const serialized = JSON.stringify(item);
    assert.ok(!serialized.includes(curp), "never the CURP");
    assert.ok(!serialized.includes(folio) && !/sep\.gob\.mx/.test(serialized), "never the SEP link");
  }
});

test("an email that fails does not fail the upload", async (t) => {
  const operator = await person("operadora-caida");
  const applicant = await person("solicitante-caida");
  process.env.OPERATOR_EMAILS = operator.email;
  t.mock.method(getEmailService(), "sendAccreditationRequestNotice", async () => {
    throw new Error("El proveedor de correo no responde");
  });
  t.mock.method(console, "error", () => {});
  await requestReview(applicant);
  assert.equal((await getAccreditation(applicant.userId)).status, "EN_REVISION");
});

test("only the operator reaches the route; anyone else gets 404 and nothing changes", async (t) => {
  t.mock.method(getEmailService(), "sendAccreditationRequestNotice", async () => {});
  const operator = await person("operadora-guardia");
  const stranger = await person("ajeno");
  const applicant = await person("solicitante-guardia");
  process.env.OPERATOR_EMAILS = operator.email;
  await requestReview(applicant);

  const strangerJar = await signIn(stranger.userId, stranger.organizationId);
  const refused = await act(strangerJar, applicant.publicId, { action: "rechazar", reason: "No se pudo verificar la constancia en la SEP." });
  assert.equal(refused.status, 404);
  assert.equal((await getAccreditation(applicant.userId)).status, "EN_REVISION");
  const denied = await prisma.auditoria.count({ where: { IdUsuario: stranger.userId, SAccion: "OPERATOR_ACCESS_DENIED" } });
  assert.equal(denied, 1, "the attempt is audited");

  const operatorJar = await signIn(operator.userId, operator.organizationId);
  assert.equal((await act(operatorJar, "no-es-un-id", { action: "rechazar", reason: "x" })).status, 404);
  assert.equal((await act(operatorJar, applicant.publicId, { action: "rechazar", reason: "  " })).status, 400, "a reason is required");
  assert.equal((await act(operatorJar, applicant.publicId, { action: "aprobar", level: "MAESTRIA", valuationProgram: true })).status, 400, "the program is required");
});

test("the operator finds the request, approves it with the grade, and the person is notified", async (t) => {
  t.mock.method(getEmailService(), "sendAccreditationRequestNotice", async () => {});
  const operator = await person("operadora-aprueba");
  const applicant = await person("solicitante-aprueba");
  process.env.OPERATOR_EMAILS = operator.email;
  const { curp } = await requestReview(applicant);

  // /operador/usuarios: «Acreditación en revisión», the oldest first.
  const search = { ...parseUserDirectoryParams({}), ...PENDING_ACCREDITATION_PARAMS, q: applicant.email };
  const { items } = await listUserDirectoryPage(search, 25);
  assert.deepEqual(items.map((item) => [item.email, item.accreditation]), [[applicant.email, "EN_REVISION"]]);
  assert.ok(items[0].accreditationRequestedAt instanceof Date);
  assert.equal((await countUserDirectoryKinds({ q: applicant.email })).inReview, 1);

  // The page shows the SEP link only while in review.
  const before = await getOperatorAccreditation(applicant.publicId);
  assert.equal(before?.status, "EN_REVISION");
  assert.ok(before?.verificationUrl?.includes(curp));

  const jar = await signIn(operator.userId, operator.organizationId);
  // The same rule as the script: a licenciatura, or a program not in valuation, does not approve.
  const licenciatura = await act(jar, applicant.publicId, { action: "aprobar", level: "LICENCIATURA", program: "Ingeniería Civil", valuationProgram: false });
  assert.equal(licenciatura.status, 409);
  assert.match(licenciatura.body.error ?? "", /licenciatura o ingeniería.*Recházala con ese motivo/);
  const otherField = await act(jar, applicant.publicId, { action: "aprobar", level: "MAESTRIA", program: "Maestría en Administración", valuationProgram: false });
  assert.equal(otherField.status, 409);
  assert.match(otherField.body.error ?? "", /no es en valuación/);
  assert.equal((await getAccreditation(applicant.userId)).status, "EN_REVISION");

  // «¿Es de valuación?»: the operator confirms a program in valuation whose name does not say so.
  const approved = await act(jar, applicant.publicId, { action: "aprobar", level: "ESPECIALIDAD", program: "Especialidad en Avalúos de Bienes", valuationProgram: true });
  assert.equal(approved.status, 200, JSON.stringify(approved.body));
  const row = await prisma.acreditacionUsuario.findUniqueOrThrow({ where: { IdUsuario: applicant.userId } });
  assert.equal(row.SEstado, "ACREDITADO");
  assert.equal(row.SUrlVerificacion, null, "approving erases the SEP link");
  assert.equal(row.SNivelAcademico, "ESPECIALIDAD");
  assert.equal(row.SProgramaAcademico, "Especialidad en Avalúos de Bienes");
  assert.equal(row.BProgramaValuacion, true);
  assert.equal(row.SResueltoPor, `operadora-aprueba Prueba (${operator.email})`);
  assert.equal((await getOperatorAccreditation(applicant.publicId))?.verificationUrl, null);

  const [notice] = await notificationsOf(applicant.userId);
  assert.deepEqual([notice.STipo, notice.STitulo], ["ACREDITACION_APROBADA", "Tu acreditación profesional fue aprobada"]);
  const audit = await prisma.auditoria.findFirstOrThrow({ where: { IdUsuario: operator.userId, SAccion: "OPERATOR_ACCREDITATION_APPROVE" } });
  assert.equal(audit.SResultado, "ACREDITADO");
  assert.equal(audit.SIdentificadorEntidad, applicant.publicId);

  // Approved is final: approving or rejecting again is refused.
  assert.equal((await act(jar, applicant.publicId, { action: "rechazar", reason: "x" })).status, 409);

  // Revoking: the notice comes back and the person hears it with the reason.
  const revoked = await act(jar, applicant.publicId, { action: "revocar", reason: "La constancia no corresponde al titular de la cuenta." });
  assert.equal(revoked.status, 200, JSON.stringify(revoked.body));
  const afterRevoke = await prisma.acreditacionUsuario.findUniqueOrThrow({ where: { IdUsuario: applicant.userId } });
  assert.equal(afterRevoke.SEstado, "RECHAZADO");
  assert.ok(afterRevoke.DFechaRevocacion);
  assert.equal(afterRevoke.SMotivo, "Revocada: La constancia no corresponde al titular de la cuenta.");
  const notices = await notificationsOf(applicant.userId);
  assert.equal(notices.at(-1)?.STitulo, "Tu acreditación profesional fue revocada");
});

test("the operator rejects with a reason: the person is notified with it and can upload again", async (t) => {
  t.mock.method(getEmailService(), "sendAccreditationRequestNotice", async () => {});
  const operator = await person("operadora-rechaza");
  const applicant = await person("solicitante-rechaza");
  process.env.OPERATOR_EMAILS = operator.email;
  await requestReview(applicant);

  const jar = await signIn(operator.userId, operator.organizationId);
  const rejected = await act(jar, applicant.publicId, { action: "rechazar", reason: "No se pudo verificar la constancia en la SEP." });
  assert.equal(rejected.status, 200, JSON.stringify(rejected.body));
  const view = await getAccreditation(applicant.userId);
  assert.deepEqual([view.status, view.reason], ["RECHAZADO", "No se pudo verificar la constancia en la SEP."]);
  const row = await prisma.acreditacionUsuario.findUniqueOrThrow({ where: { IdUsuario: applicant.userId } });
  assert.equal(row.SUrlVerificacion, null);
  const [notice] = await notificationsOf(applicant.userId);
  assert.equal(notice.STipo, "ACREDITACION_RECHAZADA");
  assert.match(notice.STexto ?? "", /Motivo: No se pudo verificar la constancia en la SEP\./);
  assert.equal(await prisma.auditoria.count({ where: { IdUsuario: operator.userId, SAccion: "OPERATOR_ACCREDITATION_REJECT" } }), 1);
  assert.equal((await act(jar, applicant.publicId, { action: "revocar", reason: "x" })).status, 409, "only an accreditation is revoked");

  await requestReview(applicant);
  assert.equal((await getAccreditation(applicant.userId)).status, "EN_REVISION");
});
