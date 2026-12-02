/**
 * The cells of the calculations as Excel (QA of videos 9.2 and 9.3), in a
 * browser (E2E_BROWSER or CHROMIUM_PATH; without one it is skipped): a
 * formula that reads a column deleted gives #REF! and no value, Ctrl+Z gives
 * it back; «Insertar columna» of a cell's menu inserts it; a figure entered
 * with a click is replaced by what is typed; a value over the system's
 * formula shows in the bar with «Fórmula del sistema». Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { BASE_URL, call, costPayload, createValuation, createWorld, prisma, waitForServer, type World } from "./support";

const browserPath = process.env.E2E_BROWSER || process.env.CHROMIUM_PATH;
const SKIP = browserPath ? false : "Sin E2E_BROWSER ni CHROMIUM_PATH";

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

/** A cistern of 1 pza at $40,000 and a fence of 30 m at $1,200, Cons. 0.95: FRe 0.88 and 0.90 (precision shown). */
const installation = (ref: string, description: string, unit: string, quantity: number, usefulLife: number, unitReplacementCost: number) => ({
  ref, description, share: "P", unit, quantity, age: 6, usefulLife, conservation: 0.95, conservationRating: null, conservationState: null,
  maintenance: "", ageFactor: null, otherFactor: 1, resultantFactor: null, completion: 1, undivided: 1, unitReplacementCost,
});

async function costsPage(): Promise<Page> {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Fórmulas E2E");
  const saved = await call(actor, "PUT", `/api/avaluos/${id}/costos`, {
    json: { ...costPayload, installations: [installation("1", "Cisterna", "Pieza", 1, 40, 40_000), installation("2", "Barda", "m", 30, 50, 1_200)] },
  });
  assert.equal(saved.status, 200);
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1500, height: 1000 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: actor.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 120_000 });
  await page.getByText(/VII\. ENF\. COSTOS/).first().click({ timeout: 120_000 });
  await cell(page, "installations.0.resultantFactor").waitFor({ timeout: 60_000 });
  // The section's capture is laid in its tables a moment after it shows.
  await page.waitForTimeout(4_000);
  return page;
}

const cell = (page: Page, path: string) => page.locator(`[data-cost-cell="${path}"]`);
const settle = (page: Page) => page.waitForTimeout(1_500);

test("a formula that reads a column deleted is #REF! and gives nothing; Ctrl+Z brings the value back", { skip: SKIP, timeout: 240_000 }, async () => {
  const page = await costsPage();
  const fre = cell(page, "installations.0.resultantFactor");
  const vnr = cell(page, "installations.0.figures.vnr");
  const table = fre.locator("xpath=ancestor::table[1]");
  await table.locator("xpath=ancestor::*[.//button[@aria-label='Agregar columna']][1]").getByRole("button", { name: "Agregar columna" }).first().click();
  await settle(page);
  const own = table.locator("tbody tr").first().locator("td[data-grid-col]").last();
  const letter = String.fromCharCode(65 + Number(await own.getAttribute("data-grid-col")));
  await own.click();
  await page.waitForTimeout(300);
  await page.keyboard.type("0.5");
  await page.keyboard.press("Enter");
  await settle(page);
  await fre.click();
  await page.waitForTimeout(300);
  await page.keyboard.type(`=I1*J1*K1*${letter}1`);
  await page.keyboard.press("Enter");
  await settle(page);
  // 0.95 × 0.93 × 1 × 0.5 = 0.44175, shown with the factors' decimals: 0.44; V.N.R. 0.44 × $40,000.
  assert.equal(await fre.inputValue(), "0.44");
  assert.equal(await vnr.getAttribute("placeholder"), "$ 17,600.00");

  await table.locator("thead th").filter({ hasText: /Columna|Nueva columna/ }).last().click({ button: "right" });
  await page.getByText("Eliminar columna", { exact: true }).last().click();
  await settle(page);
  assert.equal(await fre.inputValue(), "#REF!");
  assert.match(await fre.getAttribute("data-formula-warning") ?? "", /No da ningún valor/);
  // The cell counts as empty: the system's FRe (0.88) enters, not the 0.44 it gave.
  assert.equal(await vnr.getAttribute("placeholder"), "$ 35,200.00");

  await page.locator("body").click({ position: { x: 5, y: 500 } });
  await page.keyboard.press(process.platform === "darwin" ? "Meta+z" : "Control+z");
  await settle(page);
  assert.equal(await fre.inputValue(), "0.44");
  assert.equal(await vnr.getAttribute("placeholder"), "$ 17,600.00");
  await page.context().close();
});

test("«Insertar columna» of a cell's right click inserts it; a figure entered with a click is replaced; a value over the system's formula leads back to it", { skip: SKIP, timeout: 240_000 }, async () => {
  const page = await costsPage();
  const quantity = cell(page, "installations.1.quantity");
  const table = quantity.locator("xpath=ancestor::table[1]");
  const before = await table.locator("thead th").count();
  await quantity.click({ button: "right" });
  await page.getByText("Insertar columna a la derecha", { exact: true }).last().click();
  await settle(page);
  assert.equal(await table.locator("thead th").count(), before + 1);

  // A click and «4» over «30» leaves 4; a double click goes to the end; F2 too.
  await quantity.click();
  await page.keyboard.type("4");
  await page.keyboard.press("Enter");
  await settle(page);
  assert.equal(await quantity.inputValue(), "4");
  await quantity.dblclick();
  await page.keyboard.type("0");
  await page.keyboard.press("Enter");
  await settle(page);
  assert.equal(await quantity.inputValue(), "40");

  const fre = cell(page, "installations.1.resultantFactor");
  await fre.click();
  await page.waitForTimeout(300);
  await page.keyboard.type("1");
  await page.keyboard.press("Enter");
  await settle(page);
  await fre.click();
  const bar = page.locator("[data-formula-bar]");
  await bar.waitFor();
  // Its letters moved one with the column inserted before them: =J2*K2*L2.
  assert.match(await bar.innerText(), /Valor escrito sobre la fórmula del sistema \(=J2\*K2\*L2\)/);
  await page.locator("[data-formula-reset]").click();
  await settle(page);
  assert.equal(await fre.inputValue(), "");
  assert.equal(await fre.getAttribute("placeholder"), "0.90");
  await page.context().close();
});
