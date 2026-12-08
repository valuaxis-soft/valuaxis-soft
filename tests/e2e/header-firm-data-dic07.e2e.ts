/**
 * Video 10.1 (7 Dec 2026), in a browser (E2E_BROWSER or CHROMIUM_PATH;
 * without one it is skipped): «Datos del despacho» saves with an RFC that is
 * not a real one (or none); the header of a valuation shows the firm's new
 * data; a field of «Encabezado del documento» emptied stays empty while it is
 * written again; and the name and the RFC the header prints are listed there,
 * each with its switch. `E2E_SHOTS=<carpeta>` keeps the screenshots (prefixed
 * with `E2E_SHOT_PREFIX`, «despues» by default). Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { BASE_URL, call, createValuation, createWorld, prisma, waitForServer, type Actor, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
const SHOTS = process.env.E2E_SHOTS;
const PREFIX = process.env.E2E_SHOT_PREFIX ?? "despues";

let world: World;
let browser: Browser | null = null;

before(async () => {
  if (SKIP) return;
  await waitForServer();
  world = await createWorld();
  browser = await chromium.launch({ executablePath: browserPath, headless: true });
});
after(async () => {
  await browser?.close();
  await prisma.$disconnect();
});

const shoot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${PREFIX}-${name}.png` });
};

async function open(actor: Actor, path: string): Promise<Page> {
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}${path}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  return page;
}

/** The valuation's «Configuración» tab with «Encabezado del documento» unfolded. */
async function openHeaderSettings(actor: Actor, id: string): Promise<Page> {
  const page = await open(actor, `/workspace?id=${id}`);
  await page.locator('[data-edit-lock="dentro"]').waitFor({ state: "attached", timeout: 120_000 });
  // The form and the preview side by side: the header of its pages shows what prints.
  await page.locator('[aria-label="Formulario y vista"]:visible, [title="Formulario y vista"]:visible').first().click({ timeout: 120_000 });
  await page.getByRole("tab", { name: "Configuración" }).click();
  const fold = page.locator('[data-config-fold="encabezado"]').first();
  await fold.waitFor();
  if ((await fold.locator("button[aria-expanded]").first().getAttribute("aria-expanded")) !== "true") {
    await fold.locator("button[aria-expanded]").first().click();
  }
  await page.getByLabel("Dirección del encabezado").waitFor();
  return page;
}

const ADDRESS = "Av. Inventada 100, Col. Centro, Ciudad Ficticia";
const NEW_ADDRESS = "Calle Nueva 5, Col. Prueba";

test("10.1: the firm's data save with an RFC that is not real; the header follows them, empties and lists the name and the RFC", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.admin;
  // A valuation of before the change: it never wrote the firm's data, so it follows them.
  const earlier = await createValuation(actor, "Encabezado anterior E2E");

  // 1. «Datos del despacho» with an RFC that is not a real one: it saves (it said «Escribe un RFC válido.»).
  const firm = await open(actor, "/organizacion/despacho");
  await firm.getByLabel("RFC").waitFor({ timeout: 60_000 });
  await firm.getByLabel("RFC").fill("ABC123");
  await firm.getByLabel("Dirección").fill(ADDRESS);
  await firm.getByLabel("Teléfono").fill("3312345678");
  await shoot(firm, "1-despacho-rfc-ficticio-antes-de-guardar");
  await firm.getByRole("button", { name: "Guardar datos del despacho" }).click();
  await firm.waitForTimeout(2_000);
  await shoot(firm, "1-despacho-guardado");
  const saved = await prisma.organizacion.findUniqueOrThrow({ where: { IdOrganizacion: actor.organizationId }, select: { SDireccion: true, SRFC: true } });
  assert.equal(saved.SDireccion, ADDRESS, "the address is saved");
  assert.equal(saved.SRFC, "ABC123", "the RFC is saved as written");
  // And with no RFC at all.
  await firm.getByLabel("RFC").fill("");
  await firm.getByRole("button", { name: "Guardar datos del despacho" }).click();
  await firm.waitForTimeout(1_500);
  assert.equal((await prisma.organizacion.findUniqueOrThrow({ where: { IdOrganizacion: actor.organizationId }, select: { SRFC: true } })).SRFC, null);
  await call(actor, "PUT", "/api/organizacion/despacho", { json: { rfc: "XAXX010101000", address: ADDRESS, phone: "3312345678", validityMonths: 6, folioPrefix: "E2E" } });
  await firm.context().close();

  // 2. A new valuation and one of before show the firm's new data.
  const id = await createValuation(actor, "Encabezado nuevo E2E");
  const page = await openHeaderSettings(actor, id);
  assert.equal(await page.getByLabel("Dirección del encabezado").inputValue(), ADDRESS);
  await shoot(page, "2-avaluo-nuevo-toma-datos-del-despacho");
  const older = await openHeaderSettings(actor, earlier);
  assert.equal(await older.getByLabel("Dirección del encabezado").inputValue(), ADDRESS, "a valuation that never wrote it follows the firm");
  await older.context().close();

  // 3. Every datum the header prints is listed, with its switch: the name and the RFC too.
  assert.equal(await page.getByLabel("RFC", { exact: true }).inputValue(), "XAXX010101000");
  assert.ok(await page.getByLabel("Nombre o razón social").isVisible());
  const header = page.locator("[data-document-preview-header]").first();
  assert.match(await header.innerText(), /RFC XAXX010101000/);
  await page.getByRole("checkbox", { name: "Imprimir el RFC" }).click();
  await page.waitForTimeout(600);
  assert.doesNotMatch(await header.innerText(), /RFC/, "the RFC hidden prints nothing");
  await shoot(page, "3-rfc-oculto-en-el-encabezado");

  // 4. The address emptied stays empty while it is written again (it refilled with the firm's at once).
  const address = page.getByLabel("Dirección del encabezado");
  await address.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(600);
  await shoot(page, "4-direccion-vaciada");
  assert.equal(await address.inputValue(), "", "the emptied field stays empty");
  assert.ok(await page.getByText("Vacía: no se imprime en el encabezado.").isVisible(), "and says it prints nothing");
  await page.keyboard.type(NEW_ADDRESS);
  await page.waitForTimeout(600);
  assert.equal(await address.inputValue(), NEW_ADDRESS);
  assert.match(await header.innerText(), new RegExp(NEW_ADDRESS));
  await shoot(page, "4-direccion-nueva-escrita");
  // «Usar la del despacho» brings the firm's back.
  await page.getByRole("button", { name: "Usar la del despacho" }).first().click();
  await page.waitForTimeout(600);
  assert.equal(await address.inputValue(), ADDRESS);
  await shoot(page, "4-direccion-del-despacho-otra-vez");
  // The phone, emptied, stays empty too.
  const phone = page.getByLabel("Teléfono", { exact: true });
  await phone.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(600);
  assert.equal(await phone.inputValue(), "");

  // Saved and opened again, the valuation keeps it all: the RFC hidden, the phone empty, the firm's address.
  await page.keyboard.press("ControlOrMeta+s");
  await page.waitForFunction(() => !document.querySelector("[data-save-state='dirty'], [data-save-state='saving']"), undefined, { timeout: 30_000 }).catch(() => undefined);
  await page.waitForTimeout(2_500);
  const reopened = page;
  await reopened.reload({ waitUntil: "domcontentloaded" });
  await reopened.locator('[data-edit-lock="dentro"]').waitFor({ state: "attached", timeout: 120_000 });
  await reopened.getByRole("tab", { name: "Configuración" }).click();
  await reopened.getByLabel("Dirección del encabezado").waitFor();
  assert.equal(await reopened.getByRole("checkbox", { name: "Imprimir el RFC" }).getAttribute("aria-checked"), "false");
  assert.equal(await reopened.getByLabel("Teléfono", { exact: true }).inputValue(), "");
  assert.equal(await reopened.getByLabel("Dirección del encabezado").inputValue(), ADDRESS);
  const reopenedHeader = reopened.locator("[data-document-preview-header]").first();
  assert.doesNotMatch(await reopenedHeader.innerText(), /RFC|3312345678|Teléfono pendiente/);
  await shoot(reopened, "5-guardado-y-abierto-otra-vez");
  await reopened.context().close();
});
