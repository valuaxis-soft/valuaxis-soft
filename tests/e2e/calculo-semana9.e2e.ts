/**
 * The calculations of week 9 in a browser (videos 9.6 and 9.12, 3 Dec 2026;
 * E2E_BROWSER or CHROMIUM_PATH, skipped without one): a «=» left alone in a
 * cell of the costs gives back what the cell held; Ctrl/⌘+click selects the
 * rating cells of «Cálculo de tasa» without rating them and Escape lets them
 * go; the boxes of a conclusion undo and redo with their own buttons.
 * Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Locator, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { emptyConstruction, emptyInstallation } from "../../src/features/valuations/calculation/cost-types";
import { BASE_URL, addRentMarket, call, costPayload, createValuation, createWorld, incomePayload, prisma, waitForServer, type World } from "./support";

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

/** A valuation with a construction, two installations, a rent market and the income approach, open in a section at 1512 px. */
async function open(section: RegExp): Promise<Page> {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Cálculo semana 9 E2E");
  const construction = { ...emptyConstruction(0), description: "Casa", area: 120, age: 10, usefulLife: 60, conservation: 0.9, unitReplacementCost: 12_000 };
  const installation = (index: number, description: string) => ({ ...emptyInstallation(index), description, quantity: 1, age: 5, usefulLife: 30, conservation: 1, unitReplacementCost: 35_000 });
  const costs = await call(actor, "PUT", `/api/avaluos/${id}/costos`, { json: { ...costPayload, constructions: [construction], installations: [installation(0, "Cisterna"), installation(1, "Barda")] } });
  assert.equal(costs.status, 200);
  await addRentMarket(actor, id);
  assert.equal((await call(actor, "PUT", `/api/avaluos/${id}/ingresos`, { json: incomePayload })).status, 200);
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 950 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.getByText(section).first().click({ timeout: 120_000 });
  // The section's capture is laid in its tables a moment after it shows.
  await page.waitForTimeout(5_000);
  return page;
}

const shoot = async (target: Locator | Page, name: string) => {
  if (SHOTS) await target.screenshot({ path: `${SHOTS}/${name}.png` });
};

test("a «=» left alone in a cell of the costs gives back what it held", { skip: SKIP, timeout: 300_000 }, async () => {
  const page = await open(/ENF\. COSTOS/);
  for (const [path, held] of [["constructions.0.description", "Casa"], ["constructions.0.conservation", "0.9"], ["installations.0.description", "Cisterna"]] as const) {
    const cell = page.locator(`[data-cost-cell="${path}"]`);
    await cell.scrollIntoViewIfNeeded();
    await cell.click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("=");
    await page.locator("body").click({ position: { x: 5, y: 500 } });
    await page.waitForTimeout(1_500);
    assert.equal(await cell.inputValue(), held, path);
  }
  await shoot(page.locator(`[data-cost-cell="constructions.0.description"]`).locator("xpath=ancestor::table[1]"), "despues-igual-solo-costos");
  await page.close();
});

test("Ctrl/⌘+click selects the rating cells without rating them, and Escape lets them go", { skip: SKIP, timeout: 300_000 }, async () => {
  const page = await open(/ENF\. INGRESOS/);
  const table = page.locator("[data-table-editor$='tabla-calculo-tasa']");
  await table.scrollIntoViewIfNeeded();
  const marks = table.locator("button[aria-label*='calificar en']");
  const rated = await table.locator("[data-rating-mark]").count();
  await page.keyboard.down("ControlOrMeta");
  await marks.nth(0).click();
  await marks.nth(5).click();
  await marks.nth(9).click();
  await page.keyboard.up("ControlOrMeta");
  await page.waitForTimeout(500);
  assert.equal(await table.locator("[data-cell-selected]").count(), 3);
  assert.equal(await table.locator("[data-rating-mark]").count(), rated, "selecting does not rate");
  await shoot(table, "despues-ctrl-clic-tasa");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  assert.equal(await table.locator("[data-cell-selected]").count(), 0);
  await page.close();
});

test("the boxes undo and redo with their own buttons", { skip: SKIP, timeout: 300_000 }, async () => {
  const page = await open(/MERCADO RENTAS/);
  const boxes = page.locator("[data-conclusion-boxes='bottom']").first();
  await boxes.scrollIntoViewIfNeeded();
  const undo = boxes.locator("[data-boxes-undo]");
  const redo = boxes.locator("[data-boxes-redo]");
  assert.ok(await undo.isDisabled());
  const before = await boxes.locator("[data-box-row]").count();
  await boxes.getByRole("button", { name: /^Quitar «/ }).first().click();
  await page.waitForTimeout(800);
  assert.equal(await boxes.locator("[data-box-row]").count(), before - 1);
  await undo.click();
  await page.waitForTimeout(800);
  assert.equal(await boxes.locator("[data-box-row]").count(), before, "the row comes back");
  await shoot(boxes, "despues-deshacer-recuadros");
  await redo.click();
  await page.waitForTimeout(800);
  assert.equal(await boxes.locator("[data-box-row]").count(), before - 1, "and goes again");
  await page.close();
});
