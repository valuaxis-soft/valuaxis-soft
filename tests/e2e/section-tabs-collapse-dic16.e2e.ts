/**
 * Álvaro, 16 Dec 2026: «una flechita que oculte las pestañas» of the
 * sections, because they take much of the screen. In a browser (E2E_BROWSER
 * or CHROMIUM_PATH; without one it is skipped): the arrow under the list of
 * sections folds the tabs to one thin row that still names the section open,
 * the choice survives a real reload, the list still opens while folded, and
 * the arrow brings the tabs back. `E2E_SHOTS=<carpeta>` keeps the
 * screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright-core";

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

test("la flecha pliega las pestañas de secciones, se recuerda al recargar y las vuelve a mostrar", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Casa inventada pestañas");
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  await context.addInitScript("globalThis.__name = (target) => target");
  const page = await context.newPage();
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });

  const nav = page.locator("nav[data-section-tabs]");
  const strip = page.locator("[data-section-strip]");
  const current = page.locator("[data-section-tabs-current]");
  const hide = page.getByRole("button", { name: "Ocultar pestañas de secciones" });
  const show = page.getByRole("button", { name: "Mostrar pestañas de secciones" });

  await hide.waitFor({ timeout: 180_000 });
  await strip.waitFor({ state: "visible" });
  const expandedHeight = (await nav.boundingBox())!.height;
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/pestanas-desplegadas.png` });

  await hide.click();
  await strip.waitFor({ state: "hidden" });
  await current.waitFor({ state: "visible" });
  assert.equal(await show.getAttribute("aria-expanded"), "false");
  const collapsedHeight = (await nav.boundingBox())!.height;
  assert.ok(collapsedHeight <= 44, `one thin row when folded (${collapsedHeight}px)`);
  assert.ok(collapsedHeight < expandedHeight, `folded is shorter (${collapsedHeight} < ${expandedHeight})`);
  assert.ok((await current.innerText()).trim().length > 0, "the section open is still named");

  await page.reload({ waitUntil: "domcontentloaded" });
  await show.waitFor({ timeout: 180_000 });
  await current.waitFor({ state: "visible" });
  assert.equal(await strip.isVisible(), false, "still folded after the reload");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/pestanas-plegadas.png` });

  // The list of sections (to go to one or reorder them) still opens while folded.
  await page.getByRole("button", { name: "Ir a una sección" }).click();
  await page.locator("[data-section-list]").waitFor({ state: "visible" });
  await page.keyboard.press("Escape");
  await page.locator("[data-section-list]").waitFor({ state: "hidden" });

  await show.click();
  await strip.waitFor({ state: "visible" });
  await current.waitFor({ state: "detached" });
  assert.equal(await hide.getAttribute("aria-expanded"), "true");
  assert.equal(await page.evaluate(() => localStorage.getItem("valuaxis:pestanas-plegadas")), null, "showing them leaves nothing stored");
  await context.close();
});
