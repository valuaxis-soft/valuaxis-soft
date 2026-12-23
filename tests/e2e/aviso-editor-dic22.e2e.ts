/**
 * Álvaro, 22 Dec 2026: the «Documento sin validez oficial» notice fixed over
 * the editor got in the way of editing. In a browser (E2E_BROWSER or
 * CHROMIUM_PATH; without one it is skipped): an unaccredited issuer opens the
 * editor and gets a reminder that pops up and closes, nothing fixed above the
 * document; a reload in the same tab does not repeat it; the preview still
 * carries the whole notice. `E2E_SHOTS=<carpeta>` keeps the screenshots.
 * Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser } from "playwright-core";

import { UNACCREDITED_NOTICE_TITLE } from "../../src/features/accreditation/accreditation-notice";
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

test("el aviso de no acreditado es un recordatorio emergente, no un letrero fijo en el editor", { skip: SKIP, timeout: 300_000 }, async () => {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Casa inventada aviso");
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  await context.addInitScript("globalThis.__name = (target) => target");
  const page = await context.newPage();
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });

  const reminder = page.locator("[data-sonner-toast]", { hasText: UNACCREDITED_NOTICE_TITLE });
  await reminder.waitFor({ state: "visible", timeout: 180_000 });
  assert.ok(await reminder.getByRole("button", { name: "Acreditar mi cédula" }).isVisible());
  assert.equal(await page.locator("[data-unaccredited-editor-alert]").count(), 0, "nothing fixed over the editor");
  if (SHOTS) {
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${SHOTS}/recordatorio.png` });
  }

  await reminder.getByRole("button", { name: /cerrar|close/i }).click();
  await reminder.waitFor({ state: "hidden" });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/editor-sin-letrero.png` });

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Vista previa" }).first().waitFor({ timeout: 180_000 });
  await page.waitForTimeout(3000);
  assert.equal(await reminder.count(), 0, "once per tab");

  await page.getByRole("button", { name: "Vista previa" }).first().click();
  await page.locator("[data-unaccredited-notice]").first().waitFor({ timeout: 60_000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/vista-previa-con-aviso.png` });
  await context.close();
});
