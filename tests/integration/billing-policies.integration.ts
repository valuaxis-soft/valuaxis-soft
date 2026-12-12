/**
 * The commercial policies (15 Nov 2026) against the local database: an
 * Avalúo Disponible is consumed when «Crear avalúo» (or «Duplicar») is
 * pressed, never again on concluding or reopening; the free trial of a new
 * account (three for a month, consumed first, expiring); the transition of
 * valuations created before the change (charged on conclusion, once); the
 * block with the charge on; the purchase by unit with its confirmation email
 * and its record; and the price change notice.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test, type TestContext } from "node:test";
import { workAsyncStorage, type WorkStore } from "next/dist/server/app-render/work-async-storage.external";
import { workUnitAsyncStorage, type WorkUnitStore } from "next/dist/server/app-render/work-unit-async-storage.external";
import { POST as postValuation } from "../../src/app/api/avaluos/route";
import { POST as postDuplicate } from "../../src/app/api/avaluos/[id]/duplicar/route";
import { overridePhoneVerificationGateway, overridePhoneVerificationRequired } from "../../src/features/account/phone/phone-verification-provider";
import { confirmPhoneCode } from "../../src/features/account/phone/phone-verification.service";
import { createGoogleUserWithOnboarding } from "../../src/features/auth/services/oauth-onboarding.service";
import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import type { AuthUser } from "../../src/features/auth/model";
import { registerLocalUser } from "../../src/features/auth/services/registration.service";
import { getLegalAcceptanceContext } from "../../src/features/legal/consent.service";
import { parseRegisterInput } from "../../src/features/auth/validations/register.schema";
import { getBillingOverview } from "../../src/features/billing/billing.service";
import { addOneMonth, trialExpiryFor } from "../../src/features/billing/credit-rules";
import { getTrialOffer, releaseTrialForVerifiedPhone } from "../../src/features/billing/trial.service";
import { reconcilePackageCheckout, startPackageCheckout } from "../../src/features/billing/credit-packages.service";
import {
  NoCreditsError,
  consumeCreditOnCreation,
  creditPurchase,
  getCreditSummary,
  grantTrialCredits,
  listCreditMovements,
  setCreditEnforcement,
} from "../../src/features/billing/credits.service";
import {
  PriceNoticeError,
  announcePriceChange,
  applyDuePriceNotice,
  cancelPriceNotice,
  findUnitPackage,
  getActivePriceNotice,
  sendPriceNoticeEmails,
} from "../../src/features/billing/unit-price.service";
import { getValuationCreationCatalogs } from "../../src/features/valuations/services/valuation-catalogs.service";
import {
  ValuationWorkflowError,
  concludeValuation,
  saveValuationSections,
  type SectionPayload,
} from "../../src/features/valuations/services/valuation-workflow.service";
import { getEmailService, type BillingNoticeInput } from "../../src/infrastructure/email/email.service";
import { createSecureToken, hashToken } from "../../src/security/tokens/token-hashing";
import { createFakeBillingGateway } from "../support/fake-billing-gateway";
import { TestCookieJar, assertLocalDatabase, createAuthUserFixture, createValuationFixture, prisma, withCookies } from "./support";
import { legacyReopen } from "./legacy-reopen.helper";

const createdPackages: number[] = [];

/** An invented Mexican mobile number, different on every run. */
const randomPhoneDigits = () => `33${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

before(async () => {
  assertLocalDatabase();
  overridePhoneVerificationRequired(false);
  // A unit price on sale, as production has AVALUO_1; an empty database gets one of these tests.
  if (!(await findUnitPackage())) {
    const pkg = await prisma.paqueteCreditos.create({ data: { SClave: `PRUEBA_UNIDAD_BASE_${randomUUID().slice(0, 8)}`, SNombre: "1 avalúo (prueba)", ICreditos: 1, NImporte: "146.55", IOrden: 999 } });
    createdPackages.push(pkg.IdPaqueteCreditos);
  }
});
after(async () => {
  overridePhoneVerificationRequired(undefined);
  // Nothing of these tests stays on sale or announced in the local database.
  await prisma.paqueteCreditos.updateMany({ where: { IdPaqueteCreditos: { in: createdPackages } }, data: { BActivo: false, BEsPublico: false } });
  await prisma.avisoPrecio.updateMany({ where: { DFechaCancelacion: null, DFechaAplicacion: null }, data: { DFechaCancelacion: new Date() } });
  await prisma.$disconnect();
});

const captureBillingEmails = (t: TestContext) => {
  const sent: BillingNoticeInput[] = [];
  t.mock.method(getEmailService(), "sendBillingNotice", async (input: BillingNoticeInput) => {
    sent.push(input);
  });
  return sent;
};

/** An organization with its administrator, as the route handlers see them. */
async function createAdmin(label: string) {
  const fixture = await createAuthUserFixture({ label });
  const organization = await prisma.organizacion.findUniqueOrThrow({ where: { IdOrganizacion: fixture.organizationId } });
  const user: AuthUser = {
    id: fixture.userId,
    name: label,
    email: fixture.email,
    role: "ADMINISTRADOR",
    permissions: ["SUSCRIPCION_ADMINISTRAR", "FACTURACION_VER", "AVALUO_CONCLUIR", "AVALUO_REABRIR", "AVALUO_EDITAR"],
    active: true,
    organizationId: organization.IdOrganizacion,
    organizationName: organization.SNombre,
  };
  return { user, organization };
}

/** A valuation row as «Crear avalúo» leaves it, with content to conclude; `charged` runs the creation hook. */
async function createValuation(user: AuthUser, options: { charged: boolean; now?: Date }) {
  const [state, appraisalType, propertyType, operationType] = await Promise.all([
    prisma.estadoAvaluo.findUniqueOrThrow({ where: { SClave: "NUEVO" } }),
    prisma.tipoAvaluo.findFirstOrThrow({ where: { BActivo: true } }),
    prisma.tipoInmueble.findFirstOrThrow({ where: { BActivo: true } }),
    prisma.tipoOperacion.findFirstOrThrow({ where: { BActivo: true } }),
  ]);
  const folio = `POL-${randomUUID().slice(0, 8)}`;
  const valuation = await prisma.$transaction(async (tx) => {
    const created = await tx.avaluo.create({
      data: {
        IdOrganizacion: user.organizationId,
        IdUsuarioCreador: user.id,
        IdEstadoAvaluo: state.IdEstadoAvaluo,
        IdTipoAvaluo: appraisalType.IdTipoAvaluo,
        IdTipoInmueble: propertyType.IdTipoInmueble,
        IdTipoOperacion: operationType.IdTipoOperacion,
        SFolio: folio,
        STitulo: "Avalúo de prueba de políticas",
        DFechaModificacion: new Date(),
      },
    });
    if (options.charged) await consumeCreditOnCreation(tx, { organizationId: user.organizationId, valuationId: created.IdAvaluo, folio, userId: user.id, now: options.now });
    return created;
  });
  const sections: SectionPayload[] = [
    {
      id: "costos",
      label: "ENF. COSTOS",
      title: "ENF. COSTOS",
      blocks: [{ id: "bloque-terreno", title: "Terreno", concepts: [{ id: "concepto-valor-unitario", label: "Valor unitario", value: "7,000.00" }], subBlocks: [], tables: [] }],
    },
  ];
  await saveValuationSections({ publicId: valuation.UIdentificadorPublico, organizationId: user.organizationId, user, sections });
  return valuation;
}

const conclude = (user: AuthUser, publicId: string) => concludeValuation({ publicId, organizationId: user.organizationId, user });
const reopen = (user: AuthUser, publicId: string) =>
  legacyReopen({ publicId, organizationId: user.organizationId, user, reason: "Corrección", acceptedText: "Acepto reabrir el avalúo" });
const consumptionsOf = (valuationId: number) => prisma.movimientoCreditos.count({ where: { IdAvaluo: valuationId, STipo: "CONSUMO" } });
const balanceOf = async (organizationId: number, now?: Date) => (await getCreditSummary(organizationId, prisma, now)).balance;
const give = (organizationId: number, credits: number) =>
  prisma.movimientoCreditos.create({ data: { IdOrganizacion: organizationId, STipo: "AJUSTE", ICreditos: credits, SDescripcion: "Saldo de prueba" } });

describe("consumption at creation", () => {
  test("creating consumes one; concluding, reopening and concluding again never consume another", async () => {
    const { user } = await createAdmin("crear-consume");
    await give(user.organizationId, 2);
    const valuation = await createValuation(user, { charged: true });
    assert.equal(await balanceOf(user.organizationId), 1);
    const [movement] = await listCreditMovements(user.organizationId, 1);
    assert.deepEqual([movement.type, movement.typeLabel, movement.valuation?.folio], ["CONSUMO", "Avalúo creado", valuation.SFolio]);

    await conclude(user, valuation.UIdentificadorPublico);
    assert.equal(await balanceOf(user.organizationId), 1, "concluding does not consume");
    await reopen(user, valuation.UIdentificadorPublico);
    await conclude(user, valuation.UIdentificadorPublico);
    assert.equal(await balanceOf(user.organizationId), 1, "reopening and concluding again does not consume");
    assert.equal(await consumptionsOf(valuation.IdAvaluo), 1);
  });

  test("with the charge on and no balance, creating is blocked and nothing is written; off, nothing is blocked", async () => {
    const { user } = await createAdmin("crear-bloqueo");
    await setCreditEnforcement(user.organizationId, true);
    const before = await prisma.avaluo.count({ where: { IdOrganizacion: user.organizationId } });
    await assert.rejects(createValuation(user, { charged: true }), (error: unknown) => {
      assert.ok(error instanceof NoCreditsError);
      assert.match(error.message, /No tienes avalúos disponibles/);
      assert.equal(error.link, "/organizacion/facturacion");
      return true;
    });
    assert.equal(await prisma.avaluo.count({ where: { IdOrganizacion: user.organizationId } }), before, "the valuation rolled back with the refusal");
    assert.equal(await balanceOf(user.organizationId), 0);

    await setCreditEnforcement(user.organizationId, false);
    await createValuation(user, { charged: true });
    assert.equal(await balanceOf(user.organizationId), -1, "without the charge the consumption is recorded and the balance goes negative");
  });
});

describe("«Crear avalúo» and «Duplicar» through their routes", () => {
  type Body = { error?: string; code?: string; link?: string; data?: Record<string, unknown> };
  type Handler = (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;

  async function signIn(fixture: Awaited<ReturnType<typeof createValuationFixture>>) {
    const role = await prisma.rol.findUniqueOrThrow({ where: { SClave: "ADMINISTRADOR" } });
    await prisma.miembroOrganizacion.create({ data: { IdOrganizacion: fixture.organizationId, IdUsuario: fixture.user.id, IdRol: role.IdRol, DFechaModificacion: new Date() } });
    const token = createSecureToken();
    await prisma.sesion.create({
      data: { IdUsuario: fixture.user.id, IdOrganizacion: fixture.organizationId, STokenHash: hashToken(token), DFechaExpiracion: new Date(Date.now() + 3_600_000), DFechaUltimaActividad: new Date() },
    });
    const jar = new TestCookieJar();
    jar.set(AUTH_SESSION_COOKIE, token);
    return jar;
  }

  /** Both routes revalidate and schedule notices with after(): they run inside a request of an action. */
  async function call(jar: TestCookieJar, handler: Handler, path: string, body: unknown, id = "") {
    const request = new Request(`http://localhost${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-real-ip": "203.0.113.71", "user-agent": "Pruebas" },
      body: JSON.stringify(body),
    });
    const response = await withCookies(jar, () => {
      const workStore = { route: "/integration-test", incrementalCache: {}, afterContext: { after: () => undefined } } as unknown as WorkStore;
      const unitStore = { type: "request", phase: "action", cookies: jar, userspaceMutableCookies: jar } as unknown as WorkUnitStore;
      return workAsyncStorage.run(workStore, () => workUnitAsyncStorage.run(unitStore, () => handler(request, { params: Promise.resolve({ id }) })));
    });
    const text = await response.text();
    return { status: response.status, body: (text ? JSON.parse(text) : {}) as Body };
  }

  test("each consumes one at creation; with the charge on and no balance both answer the message and the link to buy", async () => {
    const fixture = await createValuationFixture();
    const jar = await signIn(fixture);
    const catalogs = await getValuationCreationCatalogs(fixture.organizationId);
    const form = {
      title: "Casa de prueba",
      clientName: "Cliente inventado",
      appraisalTypeId: catalogs.appraisalTypes[0].id,
      propertyTypeId: catalogs.propertyTypes[0].id,
      operationTypeId: catalogs.operationTypes[0].id,
    };
    await give(fixture.organizationId, 2);
    await setCreditEnforcement(fixture.organizationId, true);

    const created = await call(jar, postValuation as Handler, "/api/avaluos", form);
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal(await balanceOf(fixture.organizationId), 1);
    const copy = await call(jar, postDuplicate as Handler, `/api/avaluos/${fixture.publicId}/duplicar`, {}, fixture.publicId);
    assert.equal(copy.status, 201, JSON.stringify(copy.body));
    assert.equal(await balanceOf(fixture.organizationId), 0);

    const refused = await call(jar, postValuation as Handler, "/api/avaluos", form);
    assert.equal(refused.status, 409);
    assert.equal(refused.body.code, "NO_CREDITS");
    assert.equal(refused.body.link, "/organizacion/facturacion");
    assert.match(refused.body.error!, /paga uno en este momento/);
    // «Generar nuevo avalúo» offers to pay now (policies v2, section 4): the price with IVA, and whether this user can pay here.
    const terms = refused.body as Body & { price?: number | null; canPay?: boolean };
    assert.equal(typeof terms.price, "number");
    assert.equal(typeof terms.canPay, "boolean");
    const refusedCopy = await call(jar, postDuplicate as Handler, `/api/avaluos/${fixture.publicId}/duplicar`, {}, fixture.publicId);
    assert.equal(refusedCopy.status, 409);
    assert.equal(refusedCopy.body.link, "/organizacion/facturacion");
    assert.equal(await balanceOf(fixture.organizationId), 0, "a refused creation consumes nothing");
  });
});

describe("transition of valuations created before the change", () => {
  test("one created before and never charged is charged on its first conclusion, once; with the charge on and no balance it cannot conclude", async () => {
    const { user } = await createAdmin("transicion");
    const legacy = await createValuation(user, { charged: false });
    await give(user.organizationId, 1);
    await conclude(user, legacy.UIdentificadorPublico);
    assert.equal(await balanceOf(user.organizationId), 0, "no free pass");
    const [movement] = await listCreditMovements(user.organizationId, 1);
    assert.equal(movement.typeLabel, "Avalúo concluido");
    await reopen(user, legacy.UIdentificadorPublico);
    await conclude(user, legacy.UIdentificadorPublico);
    assert.equal(await consumptionsOf(legacy.IdAvaluo), 1, "no double charge");

    await setCreditEnforcement(user.organizationId, true);
    const another = await createValuation(user, { charged: false });
    await assert.rejects(conclude(user, another.UIdentificadorPublico), /se creó antes del cobro al crear/);
  });

  test("one concluded before the ledger existed is not charged when reopened and concluded again", async () => {
    const { user } = await createAdmin("transicion-antigua");
    const old = await createValuation(user, { charged: false });
    await conclude(user, old.UIdentificadorPublico);
    // As if it had been concluded before migration 040: no consumption row.
    await prisma.movimientoCreditos.deleteMany({ where: { IdAvaluo: old.IdAvaluo } });
    await setCreditEnforcement(user.organizationId, true);
    await reopen(user, old.UIdentificadorPublico);
    await conclude(user, old.UIdentificadorPublico);
    assert.equal(await consumptionsOf(old.IdAvaluo), 0);
    assert.equal(await balanceOf(user.organizationId), 0);
  });
});

describe("free trial", () => {
  test("a new registration opens its trial with its expiry, thirty days later, and gets the three only once the phone is verified", async (t) => {
    t.mock.method(getEmailService(), "sendVerificationEmail", async () => undefined);
    const form = new FormData();
    const fields = {
      name: "Prueba",
      paternalLastName: "Gratuita",
      email: `prueba-${randomUUID().slice(0, 8)}@example.test`,
      password: "Clave-Segura-2026!",
      confirmPassword: "Clave-Segura-2026!",
      phone: "3312345678",
      rfc: "GAPA800101AB1",
      municipality: "Zapopan",
      state: "Jalisco",
      specialty: "Inmuebles",
      adultDeclaration: "on",
      consentPrivacy: "on",
      consentTerms: "on",
    };
    for (const [key, value] of Object.entries(fields)) form.set(key, value);
    const parsed = parseRegisterInput(form);
    assert.ok(parsed.ok);
    const startedAt = new Date();
    // As the registration action calls it: with the legal versions in force and where the acceptance came from.
    const legal = await getLegalAcceptanceContext();
    const result = await registerLocalUser(parsed.data, { versions: legal.versions, context: { ip: "203.0.113.72", userAgent: "pruebas", cookieHash: "hash-de-prueba" } });
    assert.ok(result.ok);
    const membership = await prisma.miembroOrganizacion.findFirstOrThrow({ where: { IdUsuario: result.userId } });
    const before = await getCreditSummary(membership.IdOrganizacion);
    assert.deepEqual([before.balance, before.trial], [0, null], "nothing is credited before the SMS");
    const offer = await getTrialOffer(membership.IdOrganizacion);
    assert.equal(offer?.state, "pending");
    const expected = trialExpiryFor(startedAt).getTime();
    assert.ok(Math.abs(new Date(offer!.expiresAt).getTime() - expected) < 60_000, "thirty days after registering, shown from the sign-up on");

    assert.equal(await releaseTrialForVerifiedPhone({ userId: result.userId, phone: `+52${randomPhoneDigits()}` }), "granted");
    const summary = await getCreditSummary(membership.IdOrganizacion);
    assert.deepEqual([summary.balance, summary.paid, summary.trial?.granted, summary.trial?.available], [3, 0, 3, 3]);
    assert.ok(Math.abs(summary.trial!.expiresAt.getTime() - expected) < 60_000, "the credited trial keeps the same expiry");
    const [grant] = await listCreditMovements(membership.IdOrganizacion, 1);
    assert.equal(grant.typeLabel, "Prueba gratuita");
    // The profile keeps the RFC, municipality and state, and so does the log of the sign-up (JFormulario).
    const user = await prisma.usuario.findUniqueOrThrow({ where: { IdUsuario: result.userId }, select: { JPerfilProfesional: true } });
    assert.deepEqual(
      [(user.JPerfilProfesional as Record<string, unknown>).rfc, (user.JPerfilProfesional as Record<string, unknown>).municipio, (user.JPerfilProfesional as Record<string, unknown>).estado],
      ["GAPA800101AB1", "Zapopan", "Jalisco"],
    );
    const log = await prisma.bitacoraConsentimiento.findFirstOrThrow({ where: { IdUsuario: result.userId }, select: { JFormulario: true } });
    assert.deepEqual(
      [(log.JFormulario as Record<string, unknown>).rfc, (log.JFormulario as Record<string, unknown>).municipio, (log.JFormulario as Record<string, unknown>).estado],
      ["GAPA800101AB1", "Zapopan", "Jalisco"],
    );
  });

  test("A2: every user gets their own three: the firm's lead keeps theirs as a team, and each appraiser who joins gets three apart", async (t) => {
    t.mock.method(getEmailService(), "sendVerificationEmail", async () => undefined);
    const legal = await getLegalAcceptanceContext();
    const register = async (label: string, invitation: { organizationPublicId: string; organizationName: string } | null = null) => {
      const form = new FormData();
      const fields = {
        name: label,
        paternalLastName: "Inventado",
        email: `${label.toLowerCase()}-${randomUUID().slice(0, 8)}@example.test`,
        password: "Clave-Segura-2026!",
        confirmPassword: "Clave-Segura-2026!",
        phone: randomPhoneDigits(),
        rfc: "GAPA800101AB1",
        municipality: "Guadalajara",
        state: "Jalisco",
        specialty: "Inmuebles",
        adultDeclaration: "on",
        consentPrivacy: "on",
        consentTerms: "on",
      };
      for (const [key, value] of Object.entries(fields)) form.set(key, value);
      const parsed = parseRegisterInput(form);
      assert.ok(parsed.ok);
      const result = await registerLocalUser(parsed.data, { versions: legal.versions, context: { ip: "203.0.113.73", userAgent: "pruebas", cookieHash: "hash-de-prueba" } }, invitation);
      assert.ok(result.ok);
      const own = await prisma.organizacion.findFirstOrThrow({ where: { IdUsuarioPropietario: result.userId } });
      // The three are released by the SMS (policies v2, 2.1): each with a number of its own.
      assert.equal(await releaseTrialForVerifiedPhone({ userId: result.userId, phone: `+52${randomPhoneDigits()}` }), "granted");
      return { userId: result.userId, organization: own };
    };
    const trialOf = async (organizationId: number) => {
      const summary = await getCreditSummary(organizationId);
      return [summary.balance, summary.trial?.granted, summary.trial?.available];
    };

    // The lead registers and turns the personal space into the firm (as «Equipo» does): the three stay with the firm.
    const lead = await register("Encargado");
    assert.deepEqual(await trialOf(lead.organization.IdOrganizacion), [3, 3, 3]);
    await prisma.organizacion.update({
      where: { IdOrganizacion: lead.organization.IdOrganizacion },
      data: { STipoAmbito: "TEAM", IdUsuarioPropietario: null, IdUsuarioFundador: lead.userId },
    });
    assert.deepEqual(await trialOf(lead.organization.IdOrganizacion), [3, 3, 3]);

    // Two appraisers register from the firm's invitation: each one gets three of their own, and the firm is not given more.
    const invitation = { organizationPublicId: lead.organization.UIdentificadorPublico, organizationName: lead.organization.SNombre };
    const first = await register("Valuadora", invitation);
    const second = await register("Valuador", invitation);
    for (const appraiser of [first, second]) {
      assert.notEqual(appraiser.organization.IdOrganizacion, lead.organization.IdOrganizacion);
      assert.deepEqual(await trialOf(appraiser.organization.IdOrganizacion), [3, 3, 3], "three per account, once its phone is verified");
    }
    assert.deepEqual(await trialOf(lead.organization.IdOrganizacion), [3, 3, 3]);
  });

  test("trial ones are consumed before paid ones; unused ones expire thirty days after registering, paid ones never", async () => {
    const { user } = await createAdmin("prueba-orden");
    const registeredAt = new Date("2026-11-01T18:00:00Z");
    const expiry = trialExpiryFor(registeredAt);
    const during = new Date(expiry.getTime() - 60_000);
    const later = new Date(expiry.getTime() + 24 * 3_600_000);
    await prisma.$transaction((tx) => grantTrialCredits(tx, user.organizationId, registeredAt));
    await prisma.$transaction((tx) => grantTrialCredits(tx, user.organizationId, registeredAt));
    await give(user.organizationId, 2);

    let summary = await getCreditSummary(user.organizationId, prisma, during);
    assert.deepEqual([summary.balance, summary.paid, summary.trial?.available], [5, 2, 3], "granted once, whoever calls twice");

    const first = await createValuation(user, { charged: true, now: during });
    const [movement] = await listCreditMovements(user.organizationId, 1);
    assert.equal(movement.typeLabel, "Avalúo creado (prueba)");
    summary = await getCreditSummary(user.organizationId, prisma, during);
    assert.deepEqual([summary.balance, summary.paid, summary.trial?.available], [4, 2, 2], "the trial went first; the paid ones are intact");
    assert.equal(await consumptionsOf(first.IdAvaluo), 1);

    // After the thirty days: the two unused trial ones no longer count, the paid ones do.
    summary = await getCreditSummary(user.organizationId, prisma, later);
    assert.deepEqual([summary.balance, summary.paid, summary.trial?.available, summary.trial?.pendingExpiry], [2, 2, 0, 2]);

    // The next ledger write records the expiry and consumes a paid one.
    await createValuation(user, { charged: true, now: later });
    const [consumption, expiryRow] = await listCreditMovements(user.organizationId, 2);
    assert.deepEqual([consumption.typeLabel, expiryRow.typeLabel, expiryRow.credits], ["Avalúo creado", "Vencimiento de la prueba", -2]);
    summary = await getCreditSummary(user.organizationId, prisma, new Date(later.getTime() + 365 * 24 * 3_600_000));
    assert.deepEqual([summary.balance, summary.paid, summary.trial?.pendingExpiry], [1, 1, 0], "a year later the paid one is still there");
    const raw = await prisma.movimientoCreditos.aggregate({ where: { IdOrganizacion: user.organizationId }, _sum: { ICreditos: true } });
    assert.equal(raw._sum.ICreditos, 1, "the ledger's sum and the balance agree once the expiry is written");
  });
});

describe("free trial released by SMS (policies v2, 2.1)", () => {
  const legalContext = { ip: "203.0.113.74", userAgent: "pruebas", cookieHash: "hash-de-prueba" };
  async function registerByEmail(label: string) {
    const form = new FormData();
    const fields = {
      name: label,
      paternalLastName: "Inventado",
      email: `${label.toLowerCase()}-${randomUUID().slice(0, 8)}@example.test`,
      password: "Clave-Segura-2026!",
      confirmPassword: "Clave-Segura-2026!",
      phone: randomPhoneDigits(),
      rfc: "GAPA800101AB1",
      municipality: "Tlaquepaque",
      state: "Jalisco",
      specialty: "Inmuebles",
      adultDeclaration: "on",
      consentPrivacy: "on",
      consentTerms: "on",
    };
    for (const [key, value] of Object.entries(fields)) form.set(key, value);
    const parsed = parseRegisterInput(form);
    assert.ok(parsed.ok, JSON.stringify(parsed.fieldErrors));
    const legal = await getLegalAcceptanceContext();
    const result = await registerLocalUser(parsed.data, { versions: legal.versions, context: legalContext });
    assert.ok(result.ok);
    const organization = await prisma.organizacion.findFirstOrThrow({ where: { IdUsuarioPropietario: result.userId } });
    return { userId: result.userId, organizationId: organization.IdOrganizacion };
  }
  async function registerByGoogle(label: string) {
    const provider = await prisma.proveedorIdentidad.findUniqueOrThrow({ where: { SClave: "GOOGLE" } });
    const email = `${label.toLowerCase()}-${randomUUID().slice(0, 8)}@example.test`;
    const created = await prisma.$transaction((tx) =>
      createGoogleUserWithOnboarding(tx, { provider: "google", providerUserId: randomUUID(), email, emailVerified: true, name: label, givenName: label, familyName: "Inventado" }, provider.IdProveedorIdentidad),
    );
    const organization = await prisma.organizacion.findFirstOrThrow({ where: { IdUsuarioPropietario: created.user.IdUsuario } });
    return { userId: created.user.IdUsuario, organizationId: organization.IdOrganizacion };
  }
  /** Twilio stands in with a gateway that accepts any code: what is tested is what the platform does after it. */
  const acceptingGateway = { sendCode: async () => undefined, checkCode: async () => true };
  const verify = (account: { userId: number; organizationId: number }, phone: string) =>
    confirmPhoneCode({ user: { id: account.userId, organizationId: account.organizationId }, phone, code: "123456" });

  test("the same number in two sign-ups (email and Google) gives one trial, even after the first account changes its number", async (t) => {
    t.mock.method(getEmailService(), "sendVerificationEmail", async () => undefined);
    overridePhoneVerificationGateway(acceptingGateway);
    t.after(() => overridePhoneVerificationGateway(undefined));
    const phone = `+52${randomPhoneDigits()}`;

    const first = await registerByEmail("Primera");
    const granted = await verify(first, phone);
    assert.equal(granted.trial, "granted");
    assert.equal((await getCreditSummary(first.organizationId)).trial?.available, 3);

    // The first account moves to another number: the first one is free to verify elsewhere, but its trial was given.
    await verify(first, `+52${randomPhoneDigits()}`);
    const second = await registerByGoogle("Segunda");
    assert.equal((await getTrialOffer(second.organizationId))?.state, "pending");
    const denied = await verify(second, phone);
    assert.equal(denied.verified, true, "the phone is verified all the same");
    assert.equal(denied.trial, "denied");
    assert.deepEqual([(await getCreditSummary(second.organizationId)).balance, (await getTrialOffer(second.organizationId))?.state], [0, "denied"]);

    // The record keeps the number, the date and the result of each account.
    const rows = await prisma.pruebaGratuita.findMany({ where: { IdUsuario: { in: [first.userId, second.userId] } }, orderBy: { IdPruebaGratuita: "asc" } });
    assert.deepEqual(rows.map((row) => [row.SEstado, row.STelefono, row.DFechaVerificacion !== null]), [["OTORGADA", phone, true], ["NEGADA", phone, true]]);
    const audit = await prisma.auditoria.findFirstOrThrow({ where: { IdUsuario: second.userId, SAccion: "TELEFONO_VERIFICADO" }, orderBy: { IdAuditoria: "desc" } });
    assert.equal((audit.JMetadatos as { prueba?: string } | null)?.prueba, "denied");

    // A fresh number of its own, within the thirty days, releases it after all.
    assert.equal((await verify(second, `+52${randomPhoneDigits()}`)).trial, "granted");
    assert.equal((await getCreditSummary(second.organizationId)).trial?.available, 3);
  });

  test("verified after the thirty days nothing is released; an account from before the policies v2 is left as it was", async (t) => {
    t.mock.method(getEmailService(), "sendVerificationEmail", async () => undefined);
    const late = await registerByEmail("Tardia");
    const afterExpiry = new Date(trialExpiryFor(new Date()).getTime() + 60_000);
    assert.equal(await releaseTrialForVerifiedPhone({ userId: late.userId, phone: `+52${randomPhoneDigits()}`, now: afterExpiry }), "lapsed");
    assert.equal((await getCreditSummary(late.organizationId)).trial, null);
    assert.equal((await getTrialOffer(late.organizationId, afterExpiry))?.state, "lapsed");

    const { user } = await createAdmin("cuenta-previa");
    assert.equal(await releaseTrialForVerifiedPhone({ userId: user.id, phone: `+52${randomPhoneDigits()}` }), "unchanged");
    assert.equal(await getTrialOffer(user.organizationId), null);
  });
});

describe("a trial valuation concluded after the trial expired (policies v2, 2.3 and 4)", () => {
  async function trialValuation(label: string) {
    const { user } = await createAdmin(label);
    const registeredAt = new Date(Date.now() - 31 * 24 * 3_600_000);
    const during = new Date(registeredAt.getTime() + 24 * 3_600_000);
    await prisma.$transaction((tx) => grantTrialCredits(tx, user.organizationId, registeredAt));
    const valuation = await createValuation(user, { charged: true, now: during });
    return { user, valuation };
  }
  const overruns = (valuationId: number) => prisma.movimientoCreditos.count({ where: { IdAvaluo: valuationId, STipo: "AJUSTE", JMetadatos: { path: ["kind"], equals: "TRIAL_OVERRUN" } } });
  const concludeWith = (user: AuthUser, publicId: string, confirmExpiredTrialCharge = false) =>
    concludeValuation({ publicId, organizationId: user.organizationId, user, confirmExpiredTrialCharge });

  test("the price is confirmed first, a paid one is applied once and the same file is never charged again", async () => {
    const { user, valuation } = await trialValuation("prueba-vencida");
    await give(user.organizationId, 2);
    const paidBefore = (await getCreditSummary(user.organizationId)).paid;

    await assert.rejects(concludeWith(user, valuation.UIdentificadorPublico), (error: unknown) => {
      assert.ok(error instanceof ValuationWorkflowError);
      assert.equal(error.code, "EXPIRED_TRIAL_CHARGE");
      assert.equal(error.details?.requiresPayment, false);
      assert.match(error.message, /venció el .+ h\. Para concluir este avalúo se aplica un avalúo pagado/);
      return true;
    });
    assert.equal(await overruns(valuation.IdAvaluo), 0, "nothing is charged before the confirmation");

    await concludeWith(user, valuation.UIdentificadorPublico, true);
    assert.equal(await overruns(valuation.IdAvaluo), 1);
    assert.equal((await getCreditSummary(user.organizationId)).paid, paidBefore - 1);
    const [movement] = await listCreditMovements(user.organizationId, 1);
    assert.equal(movement.typeLabel, "Avalúo de prueba concluido tras vencer");

    // Concluding again, or a second charge written by hand: never twice for the same file.
    assert.deepEqual(await concludeWith(user, valuation.UIdentificadorPublico, true), { id: valuation.UIdentificadorPublico, alreadyConcluded: true });
    await assert.rejects(
      prisma.movimientoCreditos.create({
        data: { IdOrganizacion: user.organizationId, STipo: "AJUSTE", ICreditos: -1, IdAvaluo: valuation.IdAvaluo, SDescripcion: "Segundo cobro", JMetadatos: { kind: "TRIAL_OVERRUN" } },
      }),
      /Unique constraint/,
    );
    assert.equal(await overruns(valuation.IdAvaluo), 1);
    assert.equal(await consumptionsOf(valuation.IdAvaluo), 1, "the creation's consumption stays the only one");
  });

  test("with the charge on and nothing paid, the user pays first; concluded within the trial nothing is charged", async () => {
    const { user, valuation } = await trialValuation("prueba-vencida-sin-saldo");
    await setCreditEnforcement(user.organizationId, true);
    await assert.rejects(concludeWith(user, valuation.UIdentificadorPublico, true), (error: unknown) => {
      assert.ok(error instanceof ValuationWorkflowError);
      assert.equal(error.code, "EXPIRED_TRIAL_CHARGE");
      assert.equal(error.details?.requiresPayment, true);
      return true;
    });
    assert.equal(await overruns(valuation.IdAvaluo), 0);
    await give(user.organizationId, 1);
    await concludeWith(user, valuation.UIdentificadorPublico, true);
    assert.equal(await overruns(valuation.IdAvaluo), 1);
    assert.equal(await balanceOf(user.organizationId), 0);

    const { user: onTime } = await createAdmin("prueba-a-tiempo");
    await prisma.$transaction((tx) => grantTrialCredits(tx, onTime.organizationId, new Date()));
    const inTime = await createValuation(onTime, { charged: true });
    await conclude(onTime, inTime.UIdentificadorPublico);
    assert.equal(await overruns(inTime.IdAvaluo), 0);
    assert.equal((await getCreditSummary(onTime.organizationId)).trial?.available, 2);
  });
});

describe("purchase by unit", () => {
  async function createUnitPackage() {
    const suffix = randomUUID().slice(0, 8).toUpperCase();
    const pkg = await prisma.paqueteCreditos.create({
      data: { SClave: `PRUEBA_UNIDAD_${suffix}`, SNombre: `1 avalúo de prueba ${suffix}`, ICreditos: 1, NImporte: "146.55", NImpuestoPorcentaje: "16", IOrden: 950 },
    });
    createdPackages.push(pkg.IdPaqueteCreditos);
    return pkg;
  }

  test("3 by card: Stripe charges 3 × $170.00, the ledger keeps price, amount, method and reference, and the email says the balance", async (t) => {
    const sent = captureBillingEmails(t);
    const fake = createFakeBillingGateway();
    const pkg = await createUnitPackage();
    const { user, organization } = await createAdmin("compra-unidad");
    await prisma.organizacion.update({ where: { IdOrganizacion: organization.IdOrganizacion }, data: { SCorreo: "despacho-compra@example.test" } });

    const started = await startPackageCheckout(user, pkg.UIdentificadorPublico, fake.gateway, 3);
    const sessionId = started.url.split("/").pop()!;
    const session = (await fake.gateway.retrieveCheckoutSession(sessionId))!;
    assert.deepEqual([session.amountTotal, session.metadata.creditos, session.metadata.cantidad, session.metadata.precio_unitario], [51000, "3", "3", "170.00"]);
    fake.payPurchase(sessionId);

    const first = await reconcilePackageCheckout(fake.gateway, sessionId, { organizationId: user.organizationId });
    assert.ok(first.applied && first.credited);
    assert.equal(first.balance, 3);
    const again = await reconcilePackageCheckout(fake.gateway, sessionId, { organizationId: user.organizationId });
    assert.ok(again.applied && !again.credited);

    assert.equal(sent.length, 1, "one confirmation per payment, however many times it is reconciled");
    assert.equal(sent[0].to, "despacho-compra@example.test");
    assert.match(sent[0].lines.join(" "), /abonamos 3 avalúos disponibles/);
    assert.match(sent[0].lines.join(" "), /Tu saldo es de 3 avalúos disponibles/);
    assert.deepEqual(
      sent[0].details.filter((detail) => ["Total pagado", "Forma de pago", "Referencia"].includes(detail.label)).map((detail) => detail.value),
      ["$510.00 MXN (IVA incluido, sin comisiones)", "Tarjeta (Stripe)", sessionId],
    );

    const [purchase] = await listCreditMovements(user.organizationId, 1);
    assert.deepEqual(purchase.purchase, { quantity: 3, unitPrice: 170, amount: 510, method: "TARJETA", methodLabel: "Tarjeta (Stripe)", reference: sessionId });
    const audit = await prisma.auditoria.findFirst({ where: { IdOrganizacion: user.organizationId, SAccion: "BILLING_PURCHASE_CONFIRMATION_SENT" } });
    assert.ok(audit, "the email sent is recorded");
  });

  test("a quantity outside 1 to 100 is refused before anything reaches Stripe", async () => {
    const fake = createFakeBillingGateway();
    const pkg = await createUnitPackage();
    const { user } = await createAdmin("compra-cantidad");
    for (const quantity of [0, 101, 1.5]) {
      await assert.rejects(startPackageCheckout(user, pkg.UIdentificadorPublico, fake.gateway, quantity), /de 1 a 100/);
    }
    assert.equal(fake.writes.filter((write) => write.startsWith("checkout")).length, 0);
  });

  test("only Stripe takes payments: no way to record a transfer, and one recorded before still reads as it was paid", async () => {
    const service = await import("../../src/features/billing/credit-packages.service");
    assert.equal("recordOfflinePayment" in service, false, "there is no service that credits a transfer or a deposit");
    // A transfer from before the policies of 9 Dec 2026, written as the old command wrote it.
    const { user } = await createAdmin("transferencia-historica");
    const pkg = await createUnitPackage();
    const reference = `SPEI-${randomUUID().slice(0, 8)}`;
    await creditPurchase({
      organizationId: user.organizationId,
      packageId: pkg.IdPaqueteCreditos,
      credits: 2,
      provider: "TRANSFERENCIA",
      reference,
      description: "Compra de 2 avalúos disponibles por transferencia",
      purchase: { quantity: 2, unitPrice: 170, amount: 340, method: "TRANSFERENCIA" },
    });
    assert.equal((await getCreditSummary(user.organizationId)).balance, 2, "what was paid that way is kept");
    const [movement] = await listCreditMovements(user.organizationId, 1);
    assert.deepEqual([movement.purchase?.methodLabel, movement.purchase?.reference], ["Transferencia", reference]);
  });

  test("the overview shows the unit price, the balance split, no bank data and no plans on offer", async () => {
    const { user } = await createAdmin("resumen-politicas");
    await prisma.$transaction((tx) => grantTrialCredits(tx, user.organizationId));
    const overview = await getBillingOverview(user.organizationId, null);
    assert.ok(overview.credits.unitPrice, "a unit price is on sale in the local catalog");
    assert.equal(overview.credits.maxQuantity, 100);
    assert.deepEqual([overview.credits.balance, overview.credits.paid, overview.credits.trial?.available], [3, 0, 3]);
    assert.equal(overview.subscriptionsOffered, false);
    assert.equal("bankTransfer" in overview, false, "no bank account is published (commercial policies 5.1)");
  });
});

describe("price change notice", () => {
  test("announced at least a month ahead, shown and emailed once; applied on its date without touching what was paid", async (t) => {
    const sent = captureBillingEmails(t);
    // Notices left by an earlier interrupted run would block a new one.
    await prisma.avisoPrecio.updateMany({ where: { DFechaCancelacion: null, DFechaAplicacion: null }, data: { DFechaCancelacion: new Date() } });
    const now = new Date();
    const tooSoon = new Date(now.getTime() + 20 * 24 * 3_600_000);
    await assert.rejects(announcePriceChange({ newPrice: "190", effectiveAt: tooSoon, now, apply: true }), PriceNoticeError);

    const effectiveAt = new Date(addOneMonth(now).getTime() + 24 * 3_600_000);
    const dryRun = await announcePriceChange({ newPrice: "190", effectiveAt, now, apply: false });
    assert.equal(dryRun.recorded, false);
    assert.equal(await getActivePriceNotice(now), null, "a simulation records nothing");

    const announced = await announcePriceChange({ newPrice: "190", effectiveAt, now, apply: true });
    assert.ok(announced.recorded);
    await assert.rejects(announcePriceChange({ newPrice: "200", effectiveAt, now, apply: true }), /Ya hay un cambio pendiente/);
    const shown = await getActivePriceNotice(now);
    assert.deepEqual([shown?.id, shown?.newPrice, shown?.effectiveAt], [announced.notice.UIdentificadorPublico, 190, effectiveAt.toISOString()]);
    const overview = await getBillingOverview((await createAdmin("aviso-banner")).user.organizationId, null, now);
    assert.equal(overview.priceNotice?.newPrice, 190, "Plan y facturación shows the banner");

    // Everyone active gets it; here, two users of this test (the local database has thousands).
    const recipients = await Promise.all(["aviso-a", "aviso-b"].map(async (label) => {
      const fixture = await createAuthUserFixture({ label });
      return { IdUsuario: fixture.userId, SCorreo: fixture.email, SNombre: label };
    }));
    const emails = await sendPriceNoticeEmails(announced.notice.UIdentificadorPublico, { recipients });
    assert.deepEqual(emails, { sent: 2, failed: 0, alreadySent: false });
    assert.deepEqual(sent.map((email) => email.to), recipients.map((user) => user.SCorreo));
    const audits = await prisma.auditoria.count({ where: { SAccion: "BILLING_PRICE_NOTICE_EMAILED", SIdentificadorEntidad: announced.notice.UIdentificadorPublico } });
    assert.equal(audits, 2, "each email is recorded with its recipient");
    assert.match(sent[0].lines[0], /\$190\.00 MXN con IVA incluido/);
    assert.match(sent[0].lines[1], /ya pagaste no cambian/);
    assert.deepEqual(await sendPriceNoticeEmails(announced.notice.UIdentificadorPublico, { recipients }), { sent: 0, failed: 0, alreadySent: true }, "never twice");

    // Applied on its date, to a package of this test (the local catalog's price stays as it is).
    const { user } = await createAdmin("aviso-pagado");
    await give(user.organizationId, 4);
    const pkg = await prisma.paqueteCreditos.create({
      data: { SClave: `PRUEBA_AVISO_${randomUUID().slice(0, 8)}`, SNombre: "Unidad del aviso", ICreditos: 1, NImporte: "146.55", BActivo: false, BEsPublico: false },
    });
    createdPackages.push(pkg.IdPaqueteCreditos);
    await prisma.avisoPrecio.update({ where: { IdAvisoPrecio: announced.notice.IdAvisoPrecio }, data: { SClavePaquete: pkg.SClave } });
    assert.equal(await applyDuePriceNotice(new Date(effectiveAt.getTime() - 1)), null, "not before its date");
    const applied = await applyDuePriceNotice(new Date(effectiveAt.getTime() + 1));
    assert.equal(applied?.UIdentificadorPublico, announced.notice.UIdentificadorPublico);
    assert.equal(await applyDuePriceNotice(new Date(effectiveAt.getTime() + 2)), null, "applied once");
    const repriced = await prisma.paqueteCreditos.findUniqueOrThrow({ where: { IdPaqueteCreditos: pkg.IdPaqueteCreditos } });
    assert.equal(repriced.NImporte.toFixed(2), "163.79", "$190.00 with IVA");
    assert.equal(await getActivePriceNotice(new Date(effectiveAt.getTime() + 1)), null, "the banner goes once it applies");
    assert.equal(await balanceOf(user.organizationId), 4, "what was paid is untouched");
  });

  test("a cancelled notice is not shown", async () => {
    await prisma.avisoPrecio.updateMany({ where: { DFechaCancelacion: null, DFechaAplicacion: null }, data: { DFechaCancelacion: new Date() } });
    const now = new Date();
    const announced = await announcePriceChange({ newPrice: "185", effectiveAt: new Date(addOneMonth(now).getTime() + 3_600_000), now, apply: true });
    assert.ok(announced.recorded);
    await cancelPriceNotice(announced.notice.UIdentificadorPublico);
    assert.equal(await getActivePriceNotice(now), null);
  });
});
