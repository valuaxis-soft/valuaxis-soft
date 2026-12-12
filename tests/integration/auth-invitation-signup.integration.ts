import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test, type TestContext } from "node:test";
import { findInvitedOrganization } from "../../src/features/auth/repositories/user.repository";
import { authenticateWithPassword } from "../../src/features/auth/services/authentication.service";
import {
  changePendingEmail,
  consumeEmailVerificationToken,
  createEmailVerificationToken,
  resendVerificationEmail,
} from "../../src/features/auth/services/email-verification.service";
import { requestPasswordRecovery } from "../../src/features/auth/services/password-recovery.service";
import { registerLocalUser } from "../../src/features/auth/services/registration.service";
import { resolveDefaultOrganization } from "../../src/features/auth/services/organization-access.service";
import type { AuthUser } from "../../src/features/auth/model";
import { parseRegisterInput } from "../../src/features/auth/validations/register.schema";
import { EMPTY_REGISTER_VALUES, buildRegisterFormData } from "../../src/features/auth/rules/register-form.rules";
import { getLegalAcceptanceContext } from "../../src/features/legal/consent.service";
import { EmailDeliveryError } from "../../src/infrastructure/email/email.errors";
import { getEmailService } from "../../src/infrastructure/email/email.service";
import { describeInvitation, inviteMember, joinInvitedTeam, resendInvitation, revokeInvitation } from "../../src/features/team/team.service";
import {
  TestCookieJar,
  assertLocalDatabase,
  captureAuthEmails,
  createAuthUserFixture,
  createValuationFixture,
  prisma,
  testIp,
  tokenFromLink,
  withCookies,
} from "./support";

after(() => prisma.$disconnect());

const PASSWORD = "Clave-Inventada-2026!";
let admin: AuthUser;

before(async () => {
  assertLocalDatabase();
  const fixture = await createValuationFixture();
  const adminRole = await prisma.rol.findUniqueOrThrow({ where: { SClave: "ADMINISTRADOR" } });
  await prisma.organizacion.update({ where: { IdOrganizacion: fixture.organizationId }, data: { STipoAmbito: "TEAM" } });
  await prisma.miembroOrganizacion.create({
    data: { IdOrganizacion: fixture.organizationId, IdUsuario: fixture.user.id, IdRol: adminRole.IdRol, DFechaModificacion: new Date() },
  });
  admin = fixture.user;
});

const newEmail = (label = "invitada") => `${label}-${randomUUID().slice(0, 8)}@example.test`;
const tokenOf = (inviteUrl: string) => decodeURIComponent(inviteUrl.split("/organizacion/invitaciones/")[1]);

/** Signs up as the action does, from an invitation's link when `inviteUrl` is given. */
async function signUp(email: string, inviteUrl?: string) {
  const data = buildRegisterFormData(
    { ...EMPTY_REGISTER_VALUES, name: "Invitada", paternalLastName: "Prueba", email, phone: "3312345678", specialty: "Inmuebles", rfc: "PUIN800101AB1", municipality: "Zapopan", state: "Jalisco", password: PASSWORD, confirmPassword: PASSWORD },
    { adult: true, privacy: true, terms: true, commercial: false, newsletter: false, statistics: false },
    { versionIds: [] },
  );
  const parsed = parseRegisterInput(data);
  assert.ok(parsed.ok);
  const legal = await getLegalAcceptanceContext();
  const described = inviteUrl ? await describeInvitation(tokenOf(inviteUrl), null) : null;
  const invitation = described?.state === "pendiente" ? described : null;
  assert.equal(Boolean(invitation), Boolean(inviteUrl));
  const result = await registerLocalUser(
    parsed.data,
    { versions: legal.versions, context: { ip: "203.0.113.9", userAgent: "pruebas", cookieHash: "hash" } },
    invitation,
  );
  assert.ok(result.ok);
  return result;
}

/** What «Confirmar mi correo» does. */
async function confirm(token: string) {
  const verified = await consumeEmailVerificationToken(token);
  assert.ok(verified);
  const invited = await findInvitedOrganization(verified.userId);
  return invited ? joinInvitedTeam(verified.userId, invited) : null;
}

function lastToken(mail: ReturnType<typeof captureAuthEmails>) {
  return tokenFromLink(mail.verification.at(-1)!.verificationUrl);
}

test("an invited person signs up, confirms the email and is in the firm with the role, without opening the link again", async (t) => {
  const mail = captureAuthEmails(t);
  const email = newEmail();
  const sent = await inviteMember(admin, { email, role: "VALUADOR" });
  const { userId } = await signUp(email, sent.inviteUrl);
  assert.equal(mail.verification[0].joinsTeam, (await prisma.organizacion.findUniqueOrThrow({ where: { IdOrganizacion: admin.organizationId } })).SNombre);

  // Not a member until the email is proven: the link alone joins nobody.
  assert.equal(await joinInvitedTeam(userId, (await findInvitedOrganization(userId))!), null);
  assert.equal(await prisma.miembroOrganizacion.count({ where: { IdUsuario: userId, IdOrganizacion: admin.organizationId } }), 0);

  const joined = await confirm(lastToken(mail));
  assert.equal(joined?.organizationId, admin.organizationId);
  assert.equal(joined?.roleLabel, "Valuador");
  const access = await resolveDefaultOrganization(userId);
  assert.equal(access?.organizationId, admin.organizationId);
  assert.equal(access?.role, "VALUADOR");
  const row = await prisma.invitacionOrganizacion.findUniqueOrThrow({ where: { UIdentificadorPublico: sent.id } });
  assert.equal(row.IdUsuarioAceptante, userId);
  assert.ok(row.DFechaAceptacion);

  // And the next sign-in opens the firm.
  const jar = new TestCookieJar();
  const login = await withCookies(jar, () => authenticateWithPassword({ email, password: PASSWORD, ip: testIp() }), { request: true });
  assert.equal(login.ok, true);
  const session = await prisma.sesion.findFirstOrThrow({ where: { IdUsuario: userId }, orderBy: { IdSesion: "desc" } });
  assert.equal(session.IdOrganizacion, admin.organizationId);
});

test("an invitation resent before confirming still lets the person in, with the role of the new one", async (t) => {
  const mail = captureAuthEmails(t);
  const email = newEmail();
  const first = await inviteMember(admin, { email, role: "REVISOR" });
  const { userId } = await signUp(email, first.inviteUrl);
  await resendInvitation(admin, first.id);
  assert.equal((await confirm(lastToken(mail)))?.roleLabel, "Revisor");
  assert.equal((await resolveDefaultOrganization(userId))?.role, "REVISOR");
});

test("a cancelled invitation does not stop the confirmation: the account keeps its own space", async (t) => {
  const mail = captureAuthEmails(t);
  const email = newEmail();
  const sent = await inviteMember(admin, { email, role: "VALUADOR" });
  const { userId } = await signUp(email, sent.inviteUrl);
  await revokeInvitation(admin, sent.id);
  assert.equal(await confirm(lastToken(mail)), null);
  assert.equal((await prisma.usuario.findUniqueOrThrow({ where: { IdUsuario: userId } })).BCorreoVerificado, true);
  assert.notEqual((await resolveDefaultOrganization(userId))?.organizationId, admin.organizationId);
});

test("the invitation lapses with the authority of who sent it", async (t) => {
  const mail = captureAuthEmails(t);
  const email = newEmail();
  const sent = await inviteMember(admin, { email, role: "ADMINISTRADOR" });
  await signUp(email, sent.inviteUrl);
  const membership = { IdOrganizacion: admin.organizationId, IdUsuario: admin.id };
  await prisma.miembroOrganizacion.updateMany({ where: membership, data: { BActivo: false } });
  try {
    assert.equal(await confirm(lastToken(mail)), null);
  } finally {
    await prisma.miembroOrganizacion.updateMany({ where: membership, data: { BActivo: true } });
  }
});

test("an account of another email never takes the invitation, though its profile names the firm", async () => {
  const organization = await prisma.organizacion.findUniqueOrThrow({ where: { IdOrganizacion: admin.organizationId } });
  await inviteMember(admin, { email: newEmail(), role: "VALUADOR" });
  const other = await createAuthUserFixture({ label: "ajena" });
  assert.equal(await joinInvitedTeam(other.userId, organization.UIdentificadorPublico), null);
  assert.equal(await prisma.miembroOrganizacion.count({ where: { IdUsuario: other.userId, IdOrganizacion: admin.organizationId } }), 0);
});

test("a malformed link describes no invitation", async () => {
  for (const token of ["", "corto", "x".repeat(300), "y".repeat(43)]) assert.deepEqual(await describeInvitation(token, null), { state: "invalida" });
});

test("a sign-up whose email could not go out says so, and the account exists", async (t: TestContext) => {
  t.mock.method(getEmailService(), "sendVerificationEmail", async () => {
    throw new EmailDeliveryError("sin servicio");
  });
  const result = await signUp(newEmail("sincorreo"));
  assert.equal(result.emailSent, false);
});

test("resending sends only to an account still to be verified, and the previous link stops working", async (t) => {
  const mail = captureAuthEmails(t);
  const email = newEmail("reenvio");
  await signUp(email);
  const first = lastToken(mail);
  await resendVerificationEmail(email);
  assert.equal(mail.verification.length, 2);
  assert.equal(await consumeEmailVerificationToken(first), null);
  assert.ok(await consumeEmailVerificationToken(lastToken(mail)));

  await resendVerificationEmail(email);
  await resendVerificationEmail(newEmail("nadie"));
  const google = await createAuthUserFixture({ password: null, verified: false, label: "google" });
  await resendVerificationEmail(google.email);
  assert.equal(mail.verification.length, 2);
});

test("correcting the address asks for the password and every link of the previous one stops working", async (t) => {
  const mail = captureAuthEmails(t);
  const wrong = newEmail("equivocada");
  const { userId } = await signUp(wrong);
  const oldVerification = lastToken(mail);
  await requestPasswordRecovery(wrong);
  const right = newEmail("correcta");
  const ip = testIp();

  assert.deepEqual(await changePendingEmail({ currentEmail: wrong, newEmail: right, password: "Otra-Clave-1!", ip }), { ok: false, reason: "INVALID_CREDENTIALS" });
  assert.equal((await prisma.usuario.findUniqueOrThrow({ where: { IdUsuario: userId } })).SCorreo, wrong);

  const taken = await createAuthUserFixture({ label: "ocupada" });
  assert.deepEqual(await changePendingEmail({ currentEmail: wrong, newEmail: taken.email, password: PASSWORD, ip }), { ok: false, reason: "EMAIL_ALREADY_REGISTERED" });

  assert.deepEqual(await changePendingEmail({ currentEmail: wrong, newEmail: right, password: PASSWORD, ip }), { ok: true, emailSent: true });
  assert.equal(mail.verification.at(-1)!.to, right);
  assert.equal(await consumeEmailVerificationToken(oldVerification), null);
  assert.equal(await prisma.tokenRecuperacionContrasena.count({ where: { IdUsuario: userId, BUtilizado: false, DFechaRevocacion: null } }), 0);
  const identity = await prisma.identidadUsuario.findFirstOrThrow({ where: { IdUsuario: userId } });
  assert.equal(identity.SIdentificadorProveedor, right);
  const account = await prisma.usuario.findUniqueOrThrow({ where: { IdUsuario: userId } });
  assert.equal(account.SCorreo, right);
  assert.equal(account.BCorreoVerificado, false);
  // The evidence of the acceptance stays as it was written.
  assert.equal((await prisma.bitacoraConsentimiento.findFirstOrThrow({ where: { IdUsuario: userId } })).SCorreo, wrong);

  assert.ok(await consumeEmailVerificationToken(lastToken(mail)));
  assert.deepEqual(await changePendingEmail({ currentEmail: right, newEmail: newEmail(), password: PASSWORD, ip }), { ok: false, reason: "EMAIL_ALREADY_VERIFIED" });
});

test("guessing the password of a pending account locks the address out, as signing in does", async (t) => {
  captureAuthEmails(t);
  const email = newEmail("fuerza");
  await signUp(email);
  const ip = testIp();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    assert.deepEqual(await changePendingEmail({ currentEmail: email, newEmail: newEmail(), password: "Mala-Clave-1!", ip }), { ok: false, reason: "INVALID_CREDENTIALS" });
  }
  assert.deepEqual(await changePendingEmail({ currentEmail: email, newEmail: newEmail(), password: PASSWORD, ip }), { ok: false, reason: "ACCOUNT_BLOCKED" });
});

test("a token proves only the address it was sent to", async (t) => {
  const mail = captureAuthEmails(t);
  const account = await createAuthUserFixture({ verified: false, label: "cambio" });
  await createEmailVerificationToken({ userId: account.userId, email: account.email, name: "Cambio" });
  // As a change of address committed between reading the token and using it.
  await prisma.usuario.update({ where: { IdUsuario: account.userId }, data: { SCorreo: newEmail("otra") } });
  assert.equal(await consumeEmailVerificationToken(lastToken(mail)), null);
  assert.equal((await prisma.usuario.findUniqueOrThrow({ where: { IdUsuario: account.userId } })).BCorreoVerificado, false);
});
