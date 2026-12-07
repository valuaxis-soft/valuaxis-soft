/**
 * The operator's gifts and discounts (Álvaro, 4 Dec 2026; docs/COBRO.md): a
 * gift is an AJUSTE of the credit ledger with its description; a discount
 * lowers what Stripe charges that user for each Avalúo Disponible until the
 * operator removes it, without touching the published price or the Stripe
 * catalog; every action is audited with the operator. Only OPERATOR_EMAILS
 * reach the route. Both apply only to the person's own space (Álvaro, 7 Dec
 * 2026): their personal space or the firm it became, never a firm where they
 * are only a member. Names and emails are invented.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { POST as benefitsRoute } from "../../src/app/api/operador/usuarios/[id]/beneficios/route";
import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import type { AuthUser } from "../../src/features/auth/model";
import { getBillingOverview } from "../../src/features/billing/billing.service";
import { reconcilePackageCheckout, recordOfflinePayment, startPackageCheckout } from "../../src/features/billing/credit-packages.service";
import { discountedUnitPrice } from "../../src/features/billing/credit-rules";
import { getCreditSummary, listCreditMovements } from "../../src/features/billing/credits.service";
import { getOperatorUserBenefits } from "../../src/features/billing/operator-benefits.service";
import { findUnitPackage, unitPriceDto } from "../../src/features/billing/unit-price.service";
import { getEmailService } from "../../src/infrastructure/email/email.service";
import { createSecureToken, hashToken } from "../../src/security/tokens/token-hashing";
import { createFakeBillingGateway } from "../support/fake-billing-gateway";
import { assertLocalDatabase, createAuthUserFixture, prisma, TestCookieJar, withCookies } from "./support";

const previousOperators = process.env.OPERATOR_EMAILS;
const createdPackages: number[] = [];

before(() => assertLocalDatabase());
after(async () => {
  process.env.OPERATOR_EMAILS = previousOperators;
  await prisma.paqueteCreditos.updateMany({ where: { IdPaqueteCreditos: { in: createdPackages } }, data: { BActivo: false, BEsPublico: false } });
  await prisma.$disconnect();
});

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
  const organization = await prisma.organizacion.findUniqueOrThrow({ where: { IdOrganizacion: fixture.organizationId } });
  const user: AuthUser = {
    id: fixture.userId,
    name: label,
    email: fixture.email,
    role: "ADMINISTRADOR",
    permissions: ["SUSCRIPCION_ADMINISTRAR", "FACTURACION_VER"],
    active: true,
    organizationId: organization.IdOrganizacion,
    organizationName: organization.SNombre,
  };
  return { ...fixture, publicId: row.UIdentificadorPublico, organization, user };
}

/** Converts the person's personal space into a firm (team.service saveTeamSettings): they stay as its founder. */
async function convertToFirm(owner: Awaited<ReturnType<typeof person>>, name: string) {
  await prisma.organizacion.update({
    where: { IdOrganizacion: owner.organizationId },
    data: { SNombre: name, STipoAmbito: "TEAM", IdUsuarioPropietario: null, IdUsuarioFundador: owner.userId },
  });
}

/** Makes `member` an active valuer of `owner`'s space, and answers the member acting in it. */
async function joinAsMember(member: Awaited<ReturnType<typeof person>>, owner: Awaited<ReturnType<typeof person>>) {
  const role = await prisma.rol.findUniqueOrThrow({ where: { SClave: "VALUADOR" } });
  await prisma.miembroOrganizacion.create({ data: { IdOrganizacion: owner.organizationId, IdUsuario: member.userId, IdRol: role.IdRol } });
  return { ...member.user, organizationId: owner.organizationId, organizationName: owner.organization.SNombre } satisfies AuthUser;
}

const act = (jar: TestCookieJar, userPublicId: string, body: unknown) =>
  withCookies(jar, async () => {
    const response = await benefitsRoute(
      new Request(`http://localhost/api/operador/usuarios/${userPublicId}/beneficios`, {
        method: "POST",
        headers: { "content-type": "application/json", "user-agent": "Pruebas" },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ id: userPublicId }) },
    );
    return { status: response.status, body: (await response.json()) as { error?: string; data?: Record<string, unknown> } };
  });

/** A one-credit package at $146.55 + 16 % = $170.00, its own catalog row for this test. */
async function unitPackage() {
  const suffix = randomUUID().slice(0, 8);
  const pkg = await prisma.paqueteCreditos.create({
    data: { SClave: `PRUEBA_DESC_${suffix}`, SNombre: `1 avalúo descuento ${suffix}`, ICreditos: 1, NImporte: "146.55", NImpuestoPorcentaje: "16", IOrden: 960 },
  });
  createdPackages.push(pkg.IdPaqueteCreditos);
  return pkg;
}

test("A3: only the operator gifts and discounts; a gift is a «Regalo» movement with its description, audited", async () => {
  const operator = await person("operadora");
  const beneficiary = await person("beneficiario");
  const stranger = await person("ajeno");
  process.env.OPERATOR_EMAILS = operator.email;
  const operatorJar = await signIn(operator.userId, operator.organizationId);
  const strangerJar = await signIn(stranger.userId, stranger.organizationId);

  const gift = { action: "regalo", organizationId: beneficiary.organization.UIdentificadorPublico, credits: 3, description: "Regalo de Valuaxis Soft" };
  assert.equal((await act(strangerJar, beneficiary.publicId, gift)).status, 404, "anyone else does not learn the route exists");
  assert.equal((await getCreditSummary(beneficiary.organizationId)).balance, 0);

  const given = await act(operatorJar, beneficiary.publicId, gift);
  assert.equal(given.status, 200, JSON.stringify(given.body));
  assert.equal(given.body.data?.balance, 3);
  const [movement] = await listCreditMovements(beneficiary.organizationId, 1);
  assert.deepEqual([movement.type, movement.typeLabel, movement.credits, movement.description], ["AJUSTE", "Regalo", 3, "Regalo de Valuaxis Soft"]);

  // A space where the person does not work is refused; so are 0 and more than 100.
  const elsewhere = await act(operatorJar, beneficiary.publicId, { ...gift, organizationId: stranger.organization.UIdentificadorPublico });
  assert.equal(elsewhere.status, 409);
  assert.equal((await act(operatorJar, beneficiary.publicId, { ...gift, credits: 0 })).status, 400);
  assert.equal((await act(operatorJar, beneficiary.publicId, { ...gift, credits: 101 })).status, 400);
  assert.equal((await getCreditSummary(stranger.organizationId)).balance, 0);

  const audit = await prisma.auditoria.findFirst({ where: { IdUsuario: operator.userId, SAccion: "OPERATOR_CREDITS_GIFTED" }, orderBy: { IdAuditoria: "desc" } });
  assert.ok(audit, "the operator's log keeps the gift");
  assert.match(JSON.stringify(audit.JMetadatos), new RegExp(beneficiary.email));

  const page = await getOperatorUserBenefits(beneficiary.publicId);
  assert.deepEqual(page?.gifts.map((item) => [item.credits, item.description, item.operator]), [[3, "Regalo de Valuaxis Soft", operator.email]]);
  assert.equal(page?.spaces[0]?.balance, 3);
});

test("A3: a 30 % discount makes Stripe charge $119.00 per avalúo to that user, until the operator removes it; the catalog never changes", async (t) => {
  t.mock.method(getEmailService(), "sendBillingNotice", async () => undefined);
  const operator = await person("operador");
  const friend = await person("amigo");
  const other = await person("otro");
  process.env.OPERATOR_EMAILS = operator.email;
  const jar = await signIn(operator.userId, operator.organizationId);
  const pkg = await unitPackage();
  const fake = createFakeBillingGateway();

  assert.equal((await act(jar, friend.publicId, { action: "descuento", percent: 100 })).status, 400);
  assert.equal((await act(jar, friend.publicId, { action: "descuento", percent: 30.3 })).status, 400);
  const set = await act(jar, friend.publicId, { action: "descuento", percent: 30, reason: "Amigo del despacho" });
  assert.equal(set.status, 200, JSON.stringify(set.body));

  // What the page shows before paying is what Stripe charges.
  const overview = await getBillingOverview(friend.organizationId, fake.gateway, new Date(), friend.userId);
  assert.equal(overview.credits.discount?.percent, 30);
  // The overview prices the database's unit package, which need not be this test's (the local seed sells
  // EJEMPLO_1_AVALUO at $150 + IVA), so it is checked against that package with the same 30 %.
  const listUnit = unitPriceDto((await findUnitPackage())!);
  const discounted = discountedUnitPrice(listUnit, 30);
  assert.equal(overview.credits.discount?.listTotal, listUnit.total);
  assert.equal(overview.credits.unitPrice?.total, discounted.total);
  assert.equal((overview.credits.unitPrice!.subtotal * 100 + overview.credits.unitPrice!.tax * 100) / 100, discounted.total);
  assert.equal((await getBillingOverview(other.organizationId, fake.gateway, new Date(), other.userId)).credits.unitPrice?.total, listUnit.total, "nobody else's price changes");
  // This test's package ($170.00) is $119.00 with the 30 %.
  assert.equal(discountedUnitPrice(unitPriceDto(pkg), 30).total, 119);

  const started = await startPackageCheckout(friend.user, pkg.UIdentificadorPublico, fake.gateway, 2);
  const sessionId = started.url.split("/").pop()!;
  const session = (await fake.gateway.retrieveCheckoutSession(sessionId))!;
  assert.deepEqual(
    [session.amountTotal, session.metadata.precio_unitario, session.metadata.descuento_porcentaje, session.metadata.precio_lista],
    [23800, "119.00", "30", "170.00"],
  );
  const pricesBefore = fake.writes.filter((write) => write.startsWith("price.")).length;
  fake.payPurchase(sessionId);
  const credited = await reconcilePackageCheckout(fake.gateway, sessionId, { organizationId: friend.organizationId });
  assert.ok(credited.applied && credited.credited);
  const [purchase] = await listCreditMovements(friend.organizationId, 1);
  assert.deepEqual([purchase.purchase?.unitPrice, purchase.purchase?.amount], [119, 238]);
  assert.match(purchase.description ?? "", /30 % de descuento/);
  const stripePrice = await prisma.paqueteCreditos.findUniqueOrThrow({ where: { IdPaqueteCreditos: pkg.IdPaqueteCreditos } });
  assert.equal(stripePrice.NImporte.toFixed(2), "146.55", "the published price stays");
  assert.equal((await fake.gateway.retrievePrice(stripePrice.SIdentificadorExterno!))?.unitAmount, 17000, "the Stripe catalog price stays");

  // Someone else buying is charged the published price.
  const otherSession = (await fake.gateway.retrieveCheckoutSession((await startPackageCheckout(other.user, pkg.UIdentificadorPublico, fake.gateway, 1)).url.split("/").pop()!))!;
  assert.equal(otherSession.amountTotal, 17000);
  assert.equal(fake.writes.filter((write) => write.startsWith("price.")).length, pricesBefore, "no price was created for the discount");

  // A transfer registered in the friend's name takes the discount too.
  const transfer = await recordOfflinePayment({ organizationId: friend.organizationId, credits: 1, method: "TRANSFERENCIA", reference: `REF-${randomUUID().slice(0, 8)}`, buyerUserId: friend.userId });
  assert.equal(transfer.purchase.amount, discounted.total, "a transfer is priced from the unit package");

  // Changing it keeps the history; removing it brings back the published price.
  assert.equal((await act(jar, friend.publicId, { action: "descuento", percent: 40 })).status, 200);
  assert.equal((await act(jar, friend.publicId, { action: "quitar-descuento" })).status, 200);
  assert.equal((await act(jar, friend.publicId, { action: "quitar-descuento" })).status, 409);
  const history = await prisma.descuentoUsuario.findMany({ where: { IdUsuario: friend.userId }, orderBy: { IdDescuentoUsuario: "asc" } });
  assert.deepEqual(
    history.map((row) => [row.NPorcentaje.toNumber(), row.DFechaFin !== null, row.SOtorgadoPor, row.SRetiradoPor]),
    [
      [30, true, operator.email, operator.email],
      [40, true, operator.email, operator.email],
    ],
  );
  const after = (await fake.gateway.retrieveCheckoutSession((await startPackageCheckout(friend.user, pkg.UIdentificadorPublico, fake.gateway, 1)).url.split("/").pop()!))!;
  assert.equal(after.amountTotal, 17000);
  assert.equal(after.metadata.descuento_porcentaje, undefined);

  const actions = await prisma.auditoria.findMany({ where: { IdUsuario: operator.userId, SAccion: { startsWith: "OPERATOR_DISCOUNT_" } }, orderBy: { IdAuditoria: "asc" } });
  assert.deepEqual(actions.map((row) => row.SAccion), ["OPERATOR_DISCOUNT_SET", "OPERATOR_DISCOUNT_SET", "OPERATOR_DISCOUNT_REMOVED"]);
});

test("7 Dec: gifts go only to the person's own space; a firm where they are only a member is refused, their converted firm is not", async () => {
  const operator = await person("operadora");
  const member = await person("valuadora");
  const titular = await person("titular");
  process.env.OPERATOR_EMAILS = operator.email;
  const jar = await signIn(operator.userId, operator.organizationId);
  await convertToFirm(titular, `Despacho Prueba ${randomUUID().slice(0, 6)}`);
  await joinAsMember(member, titular);

  const page = await getOperatorUserBenefits(member.publicId);
  assert.deepEqual(
    page?.spaces.map((space) => [space.publicId, space.own]),
    [
      [member.organization.UIdentificadorPublico, true],
      [titular.organization.UIdentificadorPublico, false],
    ],
    "the page marks which space is the member's own",
  );

  const gift = { action: "regalo", organizationId: titular.organization.UIdentificadorPublico, credits: 2, description: "Regalo de Valuaxis Soft" };
  const refused = await act(jar, member.publicId, gift);
  assert.equal(refused.status, 409);
  assert.match(refused.body.error ?? "", /solo al espacio propio/);
  assert.equal((await getCreditSummary(titular.organizationId)).balance, 0, "the firm got nothing");

  assert.equal((await act(jar, member.publicId, { ...gift, organizationId: member.organization.UIdentificadorPublico })).status, 200, "their personal space takes it");
  const toFounder = await act(jar, titular.publicId, gift);
  assert.equal(toFounder.status, 200, "the titular's converted firm is their own space");
  assert.equal(toFounder.body.data?.balance, 2);
  assert.deepEqual((await getOperatorUserBenefits(titular.publicId))?.spaces.map((space) => space.own), [true]);
});

test("7 Dec: the discount applies only when buying for the person's own space, including the firm it became", async (t) => {
  t.mock.method(getEmailService(), "sendBillingNotice", async () => undefined);
  const operator = await person("operador");
  const member = await person("valuador");
  const titular = await person("titular");
  process.env.OPERATOR_EMAILS = operator.email;
  const jar = await signIn(operator.userId, operator.organizationId);
  const pkg = await unitPackage();
  const fake = createFakeBillingGateway();
  await convertToFirm(titular, `Despacho Prueba ${randomUUID().slice(0, 6)}`);
  const memberInFirm = await joinAsMember(member, titular);
  assert.equal((await act(jar, member.publicId, { action: "descuento", percent: 30 })).status, 200);
  assert.equal((await act(jar, titular.publicId, { action: "descuento", percent: 30 })).status, 200);
  const listUnit = unitPriceDto((await findUnitPackage())!);
  const discounted = discountedUnitPrice(listUnit, 30);
  const checkoutTotal = async (buyer: AuthUser) =>
    (await fake.gateway.retrieveCheckoutSession((await startPackageCheckout(buyer, pkg.UIdentificadorPublico, fake.gateway, 1)).url.split("/").pop()!))!;

  // In the firm where they are only a member: the published price, no discount shown or charged.
  const firmOverview = await getBillingOverview(titular.organizationId, fake.gateway, new Date(), member.userId);
  assert.equal(firmOverview.credits.discount, null);
  assert.equal(firmOverview.credits.unitPrice?.total, listUnit.total);
  const firmSession = await checkoutTotal(memberInFirm);
  assert.equal(firmSession.amountTotal, 17000);
  assert.equal(firmSession.metadata.descuento_porcentaje, undefined);
  const firmTransfer = await recordOfflinePayment({ organizationId: titular.organizationId, credits: 1, method: "TRANSFERENCIA", reference: `REF-${randomUUID().slice(0, 8)}`, buyerUserId: member.userId });
  assert.equal(firmTransfer.purchase.amount, listUnit.total);

  // In their personal space the same person keeps the discount.
  assert.equal((await getBillingOverview(member.organizationId, fake.gateway, new Date(), member.userId)).credits.discount?.percent, 30);
  assert.equal((await checkoutTotal(member.user)).amountTotal, 11900);

  // The titular's converted firm is their own space: the discount applies there.
  const titularOverview = await getBillingOverview(titular.organizationId, fake.gateway, new Date(), titular.userId);
  assert.equal(titularOverview.credits.discount?.percent, 30);
  assert.equal(titularOverview.credits.unitPrice?.total, discounted.total);
  assert.equal((await checkoutTotal(titular.user)).amountTotal, 11900);
  const titularTransfer = await recordOfflinePayment({ organizationId: titular.organizationId, credits: 1, method: "TRANSFERENCIA", reference: `REF-${randomUUID().slice(0, 8)}`, buyerUserId: titular.userId });
  assert.equal(titularTransfer.purchase.amount, discounted.total);
});
