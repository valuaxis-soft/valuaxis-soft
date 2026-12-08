/**
 * Audio and screenshot of Álvaro (7 Dec 2026) in a browser (E2E_BROWSER or
 * CHROMIUM_PATH; without one it is skipped), «Resumen de valores»:
 * 1. The market turned on in «Agregar al informe valuatorio» is in the resumen
 *    at once, before the document is saved (it read «Sin calcular»), under the
 *    name the appraiser gave its row.
 * 2. «El valor concluido lleva el nombre de la fila del resumen» shows: on, the
 *    concluded value is named as the row in the block and in «Cómo se
 *    concluye»; off, it takes back its own name.
 * `E2E_SHOTS=<carpeta>` keeps the screenshots. Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { DEFAULT_FACTOR_SLOTS } from "../../src/features/valuations/calculation/market-types";
import { BASE_URL, call, comparablePayload, costPayload, createValuation, createWorld, describeCall, marketPayload, prisma, waitForServer, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";
const SHOTS = process.env.E2E_SHOTS;
const ROW = "Valor por enfoque de mercado (inmuebles en venta)";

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

const ok = (label: string, response: Awaited<ReturnType<typeof call>>) => assert.ok(response.status < 300, describeCall(label, response));

/** Costs of $300,000 and a market of houses for sale of $7,788,000. */
async function valuation() {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Conclusión con nombres E2E");
  ok("costos", await call(actor, "PUT", `/api/avaluos/${id}/costos`, { json: costPayload }));
  ok("mercado", await call(actor, "PUT", `/api/avaluos/${id}/mercado`, {
    json: { ...marketPayload, comparableType: "INMUEBLE_VENTA", subjectArea: 200, adoptedUnitValue: 38_940, factorSlots: DEFAULT_FACTOR_SLOTS },
  }));
  for (const [index, [area, price]] of [[200, 7_800_000], [210, 8_100_000], [190, 7_500_000], [205, 7_950_000]].entries()) {
    ok("comparable", await call(actor, "POST", `/api/avaluos/${id}/mercado/comparables?tipo=INMUEBLE_VENTA`, { json: { ...comparablePayload, location: `Casa Inventada ${index + 1}`, area, price } }));
  }
  return id;
}

const tab = (page: Page, name: RegExp) => page.getByRole("tab", { name }).first().click({ timeout: 180_000 });
const marketSwitch = (page: Page) => page.getByRole("switch", { name: "Agregar al informe valuatorio: mercado de venta de inmuebles" });
/** Turns the market's switch, once its section has settled, and waits for it to read so. */
async function turnMarket(page: Page, on: boolean) {
  await tab(page, /MERCADO VENTA/);
  await marketSwitch(page).waitFor({ timeout: 90_000 });
  await page.waitForTimeout(2_000);
  await marketSwitch(page).click();
  await page.waitForFunction((wanted) => [...document.querySelectorAll('[role="switch"]')]
    .some((element) => element.getAttribute("aria-label") === "Agregar al informe valuatorio: mercado de venta de inmuebles" && element.getAttribute("aria-checked") === wanted), String(on), { timeout: 30_000 });
}
const marketFigure = (page: Page) => page.locator('[data-summary-source="mercado-inmuebles"] [data-summary-value]');
/** The concluded value's name in the block, as the editor holds it. */
const concludedInBlock = (page: Page) => page.locator("main input, main textarea").evaluateAll((inputs) => (inputs as HTMLInputElement[]).map((input) => input.value).filter((value) => /^Valor/.test(value)));

test("el mercado activado entra al resumen sin guardar y el valor concluido toma o devuelve el nombre de la fila", { skip: SKIP, timeout: 600_000 }, async () => {
  const id = await valuation();
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1600, height: 1300 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.valuador.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 180_000 });

  // 1. The market off and on again in its section, without saving the document.
  await turnMarket(page, false);
  await tab(page, /CONCLUSI[OÓ]N/);
  const summary = page.locator("[data-conclusion-summary]");
  await summary.waitFor({ timeout: 90_000 });
  await page.waitForFunction(() => document.querySelector('[data-summary-source="mercado-inmuebles"] [data-summary-value]')?.getAttribute("data-summary-value") === "", null, { timeout: 60_000 });
  assert.match(await page.locator('[data-summary-source="mercado-inmuebles"]').innerText(), /No incluido en el informe/);

  await turnMarket(page, true);
  await tab(page, /CONCLUSI[OÓ]N/);
  await summary.waitFor({ timeout: 90_000 });
  await page.waitForFunction(() => document.querySelector('[data-summary-source="mercado-inmuebles"] [data-summary-value]')?.getAttribute("data-summary-value") === "7788000", null, { timeout: 60_000 });
  assert.notEqual(await page.locator("button[data-save-state]:visible").first().getAttribute("data-save-state"), "saved", "the document is still unsaved");

  // The row named his way, and the conclusion with it.
  await summary.getByLabel("Mostrar Valor por enfoque de mercado en el resumen").check();
  const name = summary.getByLabel("Nombre del valor Valor por enfoque de mercado");
  await name.fill(ROW);
  await page.locator("#conclusion-title").click();
  await summary.getByLabel("Concluir con Valor por enfoque de mercado").check();
  const link = page.locator("[data-concluded-value-link]");
  await link.waitFor({ timeout: 30_000 });
  await page.waitForFunction(() => /7,790,000\.00/.test(document.querySelector("[data-concluded-value-link]")?.textContent ?? ""), null, { timeout: 30_000 });
  assert.equal(await marketFigure(page).getAttribute("data-summary-value"), "7788000");
  assert.match(await link.innerText(), /«Valor concluido»\) está vinculado con Valor por enfoque de mercado \(inmuebles en venta\)/);
  if (SHOTS) {
    await summary.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/e2e-1-mercado-activado-sin-guardar.png` });
  }

  // 2. On: the concluded value carries the row's name, in the block and in «Cómo se concluye».
  await page.getByText("El valor concluido lleva el nombre de la fila del resumen").click();
  await page.waitForFunction((row) => document.querySelector("[data-concluded-value-name]")?.textContent === row, ROW, { timeout: 30_000 });
  for (let attempt = 0; attempt < 20 && (await concludedInBlock(page)).filter((value) => value === ROW).length < 3; attempt += 1) await page.waitForTimeout(500);
  assert.ok((await concludedInBlock(page)).filter((value) => value === ROW).length >= 3, "the panel's row, the resumen's row and the concluded value");
  assert.ok(!(await concludedInBlock(page)).includes("Valor concluido"));
  if (SHOTS) {
    await link.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SHOTS}/e2e-2-nombre-de-la-fila.png` });
  }

  // Off: its own name back.
  await page.getByText("El valor concluido lleva el nombre de la fila del resumen").click();
  await page.waitForFunction(() => document.querySelector("[data-concluded-value-name]")?.textContent === "Valor concluido", null, { timeout: 30_000 });
  for (let attempt = 0; attempt < 20 && !(await concludedInBlock(page)).includes("Valor concluido"); attempt += 1) await page.waitForTimeout(500);
  assert.ok((await concludedInBlock(page)).includes("Valor concluido"));
  assert.match(await page.locator("[data-concluded-own-name]").innerText(), /«Valor concluido»/);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/e2e-3-nombre-propio.png` });
  await context.close();
});
