/**
 * Account and billing requests of Álvaro (4-5 Dec 2026), in a browser:
 *
 * - A3: the operator sees registered, accredited and phone-verified users,
 *   gifts Avalúos Disponibles and gives a discount from a user's page; the
 *   user sees the gift in «Movimientos» and the discounted price before paying.
 * - A1: concluding needs the verified phone: the conclude dialog says so, with
 *   «Verificar mi teléfono», and lets conclude once the phone is verified. The
 *   card «Verifica tu teléfono» shows on the list, not over the editor (N3).
 * - A6: a constancia another account already uploaded is refused.
 *
 * Needs a Chromium (E2E_BROWSER or CHROMIUM_PATH) and a server started with
 * OPERATOR_EMAILS including E2E_OPERATOR_EMAIL (operador-e2e@example.test by
 * default) and Twilio pointing to the fake of tests/support (TWILIO_* and
 * TWILIO_API_BASE_URL; code 123456). Skipped without a browser. E2E_SHOTS=<dir>
 * keeps the screenshots. All the data is invented.
 */
import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";
import QRCode from "qrcode";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { createSecureToken, hashToken } from "../../src/security/tokens/token-hashing";
import { BASE_URL, call, createValuation, createWorld, prisma, waitForServer, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
const SHOTS = process.env.E2E_SHOTS;
const OPERATOR_EMAIL = process.env.E2E_OPERATOR_EMAIL ?? "operador-e2e@example.test";
const ORIGIN = BASE_URL.replace("127.0.0.1", "localhost");

let world: World;
let browser: Browser | null = null;
const createdPackages: number[] = [];

/** The operator: the account with OPERATOR_EMAIL, created once, with a personal space and a fresh session. */
async function operatorToken() {
  const [userState, adminRole, orgState] = await Promise.all([
    prisma.estadoUsuario.findUniqueOrThrow({ where: { SClave: "ACTIVO" } }),
    prisma.rol.findUniqueOrThrow({ where: { SClave: "ADMINISTRADOR" } }),
    prisma.estadoOrganizacion.findUniqueOrThrow({ where: { SClave: "ACTIVA" } }),
  ]);
  let user = await prisma.usuario.findFirst({ where: { SCorreo: OPERATOR_EMAIL } });
  user ??= await prisma.usuario.create({
    data: { IdEstadoUsuario: userState.IdEstadoUsuario, SNombre: "Operadora", SApellidoPaterno: "Inventada", SCorreo: OPERATOR_EMAIL, BCorreoVerificado: true, DFechaVerificacionCorreo: new Date() },
  });
  let membership = await prisma.miembroOrganizacion.findFirst({ where: { IdUsuario: user.IdUsuario, BActivo: true } });
  if (!membership) {
    const suffix = randomUUID().slice(0, 8);
    const organization = await prisma.organizacion.create({
      data: { IdEstadoOrganizacion: orgState.IdEstadoOrganizacion, IdUsuarioPropietario: user.IdUsuario, SNombre: `Operación ${suffix}`, SSlug: `operacion-${suffix}`, STipoAmbito: "PERSONAL" },
    });
    membership = await prisma.miembroOrganizacion.create({ data: { IdOrganizacion: organization.IdOrganizacion, IdUsuario: user.IdUsuario, IdRol: adminRole.IdRol } });
  }
  const token = createSecureToken();
  await prisma.sesion.create({
    data: { IdUsuario: user.IdUsuario, IdOrganizacion: membership.IdOrganizacion, STokenHash: hashToken(token), DFechaExpiracion: new Date(Date.now() + 3_600_000), DFechaUltimaActividad: new Date() },
  });
  return token;
}

async function signedIn(token: string): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser!.newContext({ viewport: { width: 1440, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: token, url: ORIGIN }]);
  return { context, page: await context.newPage() };
}

const shot = async (page: Page, name: string, fullPage = true) => {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage });
};

before(async () => {
  if (SKIP) return;
  await waitForServer(60_000);
  world = await createWorld();
  browser = await chromium.launch({ executablePath: browserPath, headless: true });
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  // The unit price on sale ($170.00 with IVA), when the local database has none.
  const onSale = await prisma.paqueteCreditos.findFirst({ where: { BActivo: true, BEsPublico: true, ICreditos: 1 } });
  if (!onSale) {
    const pkg = await prisma.paqueteCreditos.create({ data: { SClave: `E2E_UNIDAD_${randomUUID().slice(0, 8)}`, SNombre: "1 avalúo", ICreditos: 1, NImporte: "146.55", NImpuestoPorcentaje: "16", IOrden: 1 } });
    createdPackages.push(pkg.IdPaqueteCreditos);
  }
});
after(async () => {
  await browser?.close();
  if (createdPackages.length) await prisma.paqueteCreditos.updateMany({ where: { IdPaqueteCreditos: { in: createdPackages } }, data: { BActivo: false, BEsPublico: false } });
  await prisma.$disconnect();
});

test("A3: el operador regala avalúos y da un descuento; el usuario ve el regalo y su precio con descuento", { skip: SKIP, timeout: 180_000 }, async () => {
  const friend = world.a.admin;
  const friendRow = await prisma.usuario.update({
    where: { IdUsuario: friend.userId },
    data: { SNombre: "Amigo", SApellidoPaterno: `Inventado ${world.suffix}`, STelefono: `+5233${String(randomInt(10_000_000, 99_999_999))}`, BTelefonoVerificado: true },
  });
  const { context, page } = await signedIn(await operatorToken());

  await page.goto(`${ORIGIN}/operador/usuarios?q=${encodeURIComponent(world.suffix)}`);
  const kinds = page.locator("[data-user-kinds]");
  await kinds.getByText("Registrados").waitFor();
  assert.ok(await kinds.getByText("Teléfono verificado").isVisible());
  assert.ok(await page.locator("[data-phone-verified='true']").first().isVisible(), "the phone column says «Verificado»");
  await shot(page, "a3-01-operador-usuarios-conteos");

  await page.locator("[data-user-benefits-link]", { hasText: "Amigo" }).click();
  await page.waitForURL(`**/operador/usuarios/${friendRow.UIdentificadorPublico}`);
  await page.locator("[data-gift-form]").waitFor();
  await shot(page, "a3-02-pagina-del-usuario-antes");

  const gift = page.locator("[data-gift-form]");
  await gift.getByLabel("Cuántos avalúos").fill("3");
  await gift.getByLabel("Descripción que verá el usuario").fill("Regalo de Valuaxis Soft por ser cliente fundador");
  await gift.getByRole("button", { name: "Regalar 3 avalúos" }).click();
  await page.getByText(/Regalaste 3 avalúos/).waitFor();
  await page.locator(`[data-space-balance]`).first().filter({ hasText: "3" }).waitFor();

  const discount = page.locator("[data-discount-form]");
  await discount.getByLabel("Porcentaje de descuento").fill("30");
  await discount.getByLabel("Motivo (solo lo ves tú)").fill("Amigo del despacho");
  await discount.getByRole("button", { name: "Aplicar descuento" }).click();
  await page.locator("[data-active-discount='30']").waitFor();
  await page.getByText("Descuento de 30 %").first().waitFor();
  await shot(page, "a3-03-regalo-y-descuento-aplicados");
  await context.close();

  const user = await signedIn(friend.token);
  await user.page.goto(`${ORIGIN}/organizacion/facturacion`);
  await user.page.locator("[data-user-discount='30']").waitFor();
  assert.match((await user.page.locator("[data-user-discount]").textContent()) ?? "", /pagas \$119\.00 en lugar de \$170\.00/);
  assert.ok(await user.page.getByText("Regalo de Valuaxis Soft por ser cliente fundador").isVisible());
  await shot(user.page, "a3-04-usuario-ve-regalo-y-precio-con-descuento");
  await user.context.close();
});

test("A1: concluir pide el teléfono verificado de quien concluye; verificado, ya deja concluir", { skip: SKIP, timeout: 240_000 }, async () => {
  const appraiser = world.a.valuador;
  await prisma.usuario.update({ where: { IdUsuario: appraiser.userId }, data: { STelefono: null, BTelefonoVerificado: false } });
  const valuationId = await createValuation(world.a.admin, "Avalúo para concluir E2E");
  const { context, page } = await signedIn(appraiser.token);

  // N3 (QA of 6 dic 2026): «Verifica tu teléfono» stays on the other private pages, never over the editor's controls.
  await page.goto(`${ORIGIN}/avaluos`);
  await page.locator("[data-phone-reminder]").waitFor();
  await page.goto(`${ORIGIN}/workspace?id=${valuationId}`);
  await page.locator('[data-edit-lock="dentro"]').waitFor({ state: "attached", timeout: 120_000 });
  await page.waitForTimeout(1_000);
  assert.equal(await page.locator("[data-phone-reminder]").count(), 0, "the editor shows no phone card; the conclude dialog asks for it");
  await page.getByRole("button", { name: "Concluir", exact: true }).first().click();
  const block = page.locator("[data-phone-conclusion-block]");
  await block.waitFor();
  assert.ok(await page.getByRole("button", { name: "Concluir avalúo" }).isDisabled());
  await shot(page, "a1-01-dialogo-concluir-pide-telefono", false);

  await block.getByRole("link", { name: "Verificar mi teléfono" }).click();
  await page.waitForURL("**/cuenta**");
  await page.locator("[data-phone-required]").waitFor();
  assert.match((await page.locator("[data-phone-required]").textContent()) ?? "", /Para concluir avalúos necesitas tu teléfono verificado/);
  await shot(page, "a1-02-mi-cuenta-telefono-requerido-para-concluir");

  // Verified with the code (the fake Twilio answers 123456).
  const phone = `+5255${String(randomInt(10_000_000, 99_999_999))}`;
  assert.equal((await call(appraiser, "POST", "/api/cuenta/telefono/codigo", { json: { phone, channel: "sms" } })).status, 200);
  assert.equal((await call(appraiser, "POST", "/api/cuenta/telefono/verificar", { json: { phone, code: "123456" } })).status, 200);

  await page.goto(`${ORIGIN}/workspace?id=${valuationId}`);
  await page.getByRole("button", { name: "Concluir", exact: true }).first().click();
  await page.getByRole("button", { name: "Concluir avalúo" }).waitFor();
  await page.waitForTimeout(1500);
  assert.equal(await block.count(), 0, "verified, the dialog no longer holds back");
  await shot(page, "a1-03-dialogo-concluir-con-telefono-verificado", false);
  await context.close();
});

test("A6: una constancia ya subida por otra cuenta se rechaza", { skip: SKIP, timeout: 120_000 }, async () => {
  const curp = `XEXX${String(randomInt(0, 1_000_000)).padStart(6, "0")}HNEXXXA4`;
  const folio = String(randomInt(100_000_000, 999_999_999));
  const qr = await QRCode.toBuffer(`https://cedulaprofesional.sep.gob.mx/cedula-profesional/validar-folio?curp=${curp}&id=${folio}`, { type: "png", scale: 6 });
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(qr)], { type: "image/png" }), "qr.png");
  assert.equal((await call(world.b.admin, "POST", "/api/cuenta/acreditacion", { form })).status, 200, "the first account keeps it");

  const { context, page } = await signedIn(world.a.revisor.token);
  await page.goto(`${ORIGIN}/cuenta#acreditacion`);
  await page.locator("input[type=file]").setInputFiles({ name: "constancia-qr.png", mimeType: "image/png", buffer: qr });
  await page.getByText(/Esta constancia ya está registrada en otra cuenta/).waitFor();
  // The toast is fixed to the window: the visible part, once it finished entering.
  await page.waitForTimeout(700);
  await shot(page, "a6-01-constancia-de-otra-cuenta-rechazada", false);
  assert.equal(await prisma.acreditacionUsuario.count({ where: { IdUsuario: world.a.revisor.userId } }), 0);
  await context.close();
});
