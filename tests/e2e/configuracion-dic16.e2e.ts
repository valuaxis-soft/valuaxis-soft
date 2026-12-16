/**
 * QA of 16 Dec 2026 in a browser (E2E_BROWSER or CHROMIUM_PATH; without one
 * it is skipped):
 *  - the options of a «Lista» concept typed in its ⋮ menu are kept when the
 *    menu is closed with Esc, as with Tab;
 *  - «Marco de las tablas» chosen in «Configuración» is still there after a
 *    real reload;
 *  - «Vista en 2 pantallas» remembered, the editor opened again without its
 *    window: no red «Revisa el bloqueo de ventanas emergentes», but a button
 *    «Abrir la segunda pantalla» that opens it with one click. Headless Chrome
 *    has no popup blocker, so the page gets Chrome's rule: window.open
 *    without a click in the last seconds gives null.
 * `E2E_SHOTS=<carpeta>` keeps the screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { BASE_URL, createValuation, createWorld, prisma, waitForServer, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
const SHOTS = process.env.E2E_SHOTS;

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
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

const POPUP_BLOCKER = `(() => {
  let gesture = -Infinity;
  for (const type of ["pointerdown", "keydown", "click"]) window.addEventListener(type, (event) => { if (event.isTrusted) gesture = performance.now(); }, true);
  const open = window.open.bind(window);
  window.open = (...args) => (performance.now() - gesture < 5000 ? open(...args) : null);
})();`;

async function editor(title: string): Promise<{ context: BrowserContext; page: Page; id: string; origin: string }> {
  const actor = world.a.valuador;
  const id = await createValuation(actor, title);
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1500, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  await context.addInitScript("globalThis.__name = (target) => target");
  await context.addInitScript(POPUP_BLOCKER);
  const page = await context.newPage();
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  return { context, page, id, origin };
}

test("lista: las opciones escritas en el menú ⋮ se conservan al cerrarlo con Esc", { skip: SKIP, timeout: 300_000 }, async () => {
  const { context, page } = await editor("Casa inventada lista");
  await page.getByText("VI. CONSIDERACIONES", { exact: true }).first().click({ timeout: 180_000 });
  const menu = page.getByRole("button", { name: "Opciones del concepto" }).nth(1);
  await menu.click({ timeout: 60_000 });
  await page.getByLabel("Tipo de dato").first().selectOption("list");
  const options = page.getByLabel("Opciones de la lista");
  await options.fill("Bueno\nRegular\nMalo");
  await page.keyboard.press("Escape");
  await options.waitFor({ state: "detached" });
  await menu.click();
  assert.equal(await options.inputValue(), "Bueno\nRegular\nMalo");
  await shoot(page, "lista-esc");
  await context.close();
});

test("«Marco de las tablas» sigue elegido después de recargar la página", { skip: SKIP, timeout: 300_000 }, async () => {
  const { context, page, id } = await editor("Casa inventada marco");
  await page.getByText("Configuración", { exact: true }).first().click({ timeout: 180_000 });
  const frame = page.locator("#document-table-frame");
  if (!(await frame.isVisible())) await page.locator("[data-config-fold=formato] > button").first().click();
  await frame.selectOption("medium");
  const saved = page.waitForResponse((response) => response.url().includes(`/api/avaluos/${id}/full`) && response.request().method() === "PUT", { timeout: 60_000 });
  await page.keyboard.press("Control+s");
  assert.equal((await saved).status(), 200);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByText("Configuración", { exact: true }).first().click({ timeout: 180_000 });
  if (!(await frame.isVisible())) await page.locator("[data-config-fold=formato] > button").first().click();
  assert.equal(await frame.inputValue(), "medium");
  await shoot(page, "marco-tras-recargar");
  await context.close();
});

test("«Vista en 2 pantallas» recordada: sin error de ventanas emergentes, un clic la abre", { skip: SKIP, timeout: 300_000 }, async () => {
  const { context, page, id, origin } = await editor("Casa inventada dos pantallas");
  await page.getByText("Configuración", { exact: true }).first().waitFor({ timeout: 180_000 });
  await page.waitForTimeout(3000);
  await page.getByLabel("Formulario y vista").first().click({ force: true });
  const opened = context.waitForEvent("page", { timeout: 30_000 });
  await page.getByLabel("Vista en 2 pantallas").first().click({ force: true });
  const firstWindow = await opened;

  // F5 with the window open: it shows the editor again, and nothing is said.
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(6000);
  assert.equal(await page.getByText(/bloqueo de ventanas emergentes/).count(), 0);
  assert.equal(await page.getByRole("button", { name: "Abrir la segunda pantalla" }).count(), 0);

  // The editor opened again later, its window gone: one click opens it.
  await page.close();
  if (!firstWindow.isClosed()) await firstWindow.close();
  const again = await context.newPage();
  await again.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });
  const offer = again.getByRole("button", { name: "Abrir la segunda pantalla" });
  await offer.waitFor({ timeout: 60_000 });
  assert.equal(await again.getByText(/bloqueo de ventanas emergentes/).count(), 0);
  await shoot(again, "dos-pantallas-oferta");
  const reopened = context.waitForEvent("page", { timeout: 30_000 });
  await offer.click();
  assert.ok(await reopened);
  await context.close();
});
