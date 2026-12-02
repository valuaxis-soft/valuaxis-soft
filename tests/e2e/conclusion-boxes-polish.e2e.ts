/**
 * Details of the boxes and the cells of the calculations (QA of videos 9.2
 * and 9.3, 2 Dec 2026), in a browser (E2E_BROWSER or CHROMIUM_PATH; without
 * one it is skipped): a long label of a line of boxes reads on one line, in
 * the editor and in the dictamen; the frame of the boxes is the colour it
 * prints in; a figure of Ingresos names its row in the formula bar; and a
 * click with what is typed right after it loses no key. Invented data.
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Locator, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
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

const installation = (ref: string, description: string, unit: string, quantity: number) => ({
  ref, description, share: "P", unit, quantity, age: 6, usefulLife: 40, conservation: 0.95, conservationRating: null, conservationState: null,
  maintenance: "", ageFactor: null, otherFactor: 1, resultantFactor: null, completion: 1, undivided: 1, unitReplacementCost: 1_000,
});

/** A valuation with costs, a rent market and the income approach, open in the editor at 1512 px. */
async function open(section: RegExp): Promise<Page> {
  const actor = world.a.valuador;
  const id = await createValuation(actor, "Recuadros E2E");
  const costs = await call(actor, "PUT", `/api/avaluos/${id}/costos`, { json: { ...costPayload, installations: [installation("1", "Barda", "m", 30)] } });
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

const shoot = async (target: Locator, name: string) => {
  if (SHOTS) await target.screenshot({ path: `${SHOTS}/${name}.png` });
};

/** How many lines a label takes: its height over its line height. */
const linesOf = (label: Locator) => label.evaluate((element) => {
  const style = getComputedStyle(element);
  const line = Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.3;
  const padding = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom) + Number.parseFloat(style.borderTopWidth) + Number.parseFloat(style.borderBottomWidth);
  return Math.round((element.getBoundingClientRect().height - padding) / line);
});

test("a long label of a line of boxes reads on one line and the frame is the colour it prints in, in the editor and in the dictamen", { skip: SKIP, timeout: 300_000 }, async () => {
  const page = await open(/IX\. MERCADO RENTAS/);
  const editorLine = page.locator("[data-box-line]").filter({ has: page.locator("textarea[aria-label='Etiqueta Superficie rentable del sujeto (m²):']") }).first();
  await editorLine.scrollIntoViewIfNeeded();
  // A thick frame, as in the video.
  await page.locator("[data-box-frame-select]").first().selectOption("thick");
  await page.waitForTimeout(1_500);
  await shoot(editorLine.locator(".."), "editor-recuadros-rentas");
  for (const label of ["Superficie rentable del sujeto (m²):", "Renta homologada a utilizar ($/m²/mes):"]) {
    assert.equal(await linesOf(page.getByRole("textbox", { name: `Etiqueta ${label}`, exact: true }).first()), 1, `${label} in the editor`);
  }
  const editorFrame = await page.locator("[data-box-editor]").first().evaluate((element) => getComputedStyle(element).borderTopColor);

  await page.getByRole("button", { name: "Vista previa" }).click();
  const printed = page.locator("[data-table-summary]").filter({ hasText: "Superficie rentable del sujeto (m²):" }).first();
  await printed.waitFor({ timeout: 60_000 });
  await printed.scrollIntoViewIfNeeded();
  await shoot(printed, "dictamen-recuadros-rentas");
  for (const label of ["Superficie rentable del sujeto (m²):", "Mínimo homologado ($/m²/mes):", "Renta homologada a utilizar ($/m²/mes):"]) {
    assert.equal(await linesOf(printed.locator("th", { hasText: label }).first()), 1, `${label} in the dictamen`);
  }
  // No figure is cut either.
  for (const figure of await printed.locator("td").all()) assert.equal(await linesOf(figure), 1);
  const printedFrame = await printed.locator("[data-conclusion-box]").first().evaluate((element) => getComputedStyle(element).borderTopColor);
  assert.equal(editorFrame, printedFrame);
  await page.context().close();
});

test("a figure of «Determinación del valor» of Ingresos names its row in the formula bar", { skip: SKIP, timeout: 300_000 }, async () => {
  const page = await open(/X\. ENF\. INGRESOS/);
  const figure = page.locator("[data-computed-formula^='= Renta neta mensual × 12']").first();
  await figure.scrollIntoViewIfNeeded();
  await figure.click();
  const bar = page.locator("[data-formula-bar]");
  await bar.waitFor();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ingresos-barra.png`, clip: { ...(await bar.boundingBox())!, height: 80 } });
  const text = await bar.innerText();
  assert.match(text, /Renta neta anual/);
  assert.doesNotMatch(text, /Cifra calculada/);
  await page.context().close();
});

test("a click on a figure with what is typed right after it loses no key", { skip: SKIP, timeout: 300_000 }, async () => {
  const page = await open(/VII\. ENF\. COSTOS/);
  const quantity = page.locator("[data-cost-cell='installations.0.quantity']");
  await quantity.waitFor({ timeout: 60_000 });
  for (const typed of ["47", "125", "9"]) {
    // No pause between the click and the keys: the first one used to be selected again and written over.
    await quantity.click();
    await page.keyboard.type(typed);
    assert.equal(await quantity.inputValue(), typed, `typed ${typed}`);
    await page.keyboard.press("Enter");
    await page.waitForTimeout(800);
    assert.equal(await quantity.inputValue(), typed);
  }
  // A figure shown with its separators ($1,000.00) too.
  const cost = page.locator("[data-cost-cell='installations.0.unitReplacementCost']");
  await cost.click();
  await page.keyboard.type("2500");
  assert.equal((await cost.inputValue()).replace(/[^\d.]/g, ""), "2500");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(800);
  assert.match(await cost.inputValue(), /^\$?\s?2,?500(\.00)?$/);
  // A double click still goes to the end: 9 → 90.
  await quantity.dblclick();
  await page.keyboard.type("0");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(800);
  assert.equal(await quantity.inputValue(), "90");
  await page.context().close();
});
