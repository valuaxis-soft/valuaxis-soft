/**
 * A valuation made from «Nuevo avalúo» with the default template (video 9.2):
 * the sections menu numbers the chapters as the dictamen prints them, with no
 * numeral missing, and visiting the calculation sections the first time
 * («ENF. INGRESOS» wrote its pages then) is not a change of the appraiser's:
 * no «Cambios pendientes» and nothing saved. «Vista previa» saves what the
 * editor started from, so the dictamen and the menu read the same numbers.
 * In a browser (E2E_BROWSER or CHROMIUM_PATH; without one it is skipped).
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium, type Browser, type Page } from "playwright-core";

import { AUTH_SESSION_COOKIE } from "../../src/features/auth/constants/auth.constants";
import { BASE_URL, createWorld, prisma, waitForServer, type World } from "./support";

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

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };
const fromRoman = (numeral: string) => [...numeral].reduce((total, digit, index, digits) =>
  total + (ROMAN[digits[index + 1]] > ROMAN[digit] ? -ROMAN[digit] : ROMAN[digit]), 0);

/** The numbers a tab shows: «VII–VIII. ENF. COSTOS» → 7, 8; a tab without a numeral, none. */
function tabNumbers(label: string): number[] {
  const match = /^([IVXLC]+)(?:–([IVXLC]+))?\. /.exec(label);
  if (!match) return [];
  const first = fromRoman(match[1]);
  const last = match[2] ? fromRoman(match[2]) : first;
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

const tabs = (page: Page) => page.locator("[data-section-strip] button").allInnerTexts()
  .then((labels) => labels.map((label) => label.trim()).filter((label) => label && label !== "Sección"));

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

test("a new valuation numbers its menu as its dictamen, and a first visit to the calculations changes nothing", { skip: SKIP, timeout: 300_000 }, async () => {
  const origin = BASE_URL.replace("127.0.0.1", "localhost");
  const context = await browser!.newContext({ viewport: { width: 1512, height: 900 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.admin.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  const documentSaves: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "PUT" && /\/api\/avaluos\/[^/]+\/full$/.test(request.url())) documentSaves.push(request.url());
  });

  // «Nuevo avalúo» with what the screen proposes: the default template.
  await page.goto(`${origin}/workspace?action=new`, { waitUntil: "load", timeout: 120_000 });
  // The form answers once hydrated: the template it proposes is chosen by then.
  await page.waitForFunction(() => (document.querySelector("#create-valuation-template") as HTMLSelectElement | null)?.value, null, { timeout: 60_000 });
  await page.waitForTimeout(1000);
  await page.getByPlaceholder("Ej. Casa en Providencia").fill("Casa inventada E2E");
  await page.getByPlaceholder("Persona o empresa que lo solicita").fill("Cliente Inventado");
  await page.getByRole("button", { name: "Crear y abrir el editor" }).click();
  await page.waitForURL(/\/workspace\?id=/, { timeout: 90_000 });
  const id = /id=([\w-]+)/.exec(page.url())![1];
  await page.locator("[data-section-strip] button", { hasText: "ENF. INGRESOS" }).first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(3000);

  const opened = await tabs(page);
  const numbers = opened.flatMap(tabNumbers);
  assert.deepEqual(numbers, numbers.map((_, index) => index + 1), `the menu skips a numeral: ${opened.join(" | ")}`);

  const saveState = page.locator("[data-save-state]").first();
  for (const name of ["ENF. COSTOS", "ENF. MERCADO VENTA", "MERCADO RENTAS", "MÉTODOS ALTERNATIVOS", "CONCLUSIÓN", "ENF. INGRESOS"]) {
    await page.locator("[data-section-strip] button", { hasText: name }).first().click();
    for (let check = 0; check < 6; check += 1) {
      await page.waitForTimeout(500);
      assert.notEqual(await saveState.getAttribute("data-save-state"), "pending", `«Cambios pendientes» on a first visit to ${name}`);
    }
  }
  await shot(page, "first-visit-ingresos");
  assert.deepEqual(documentSaves, [], "a first visit saved the document");

  // Writing its pages for the first time renumbered what follows: still no numeral missing.
  const visited = await tabs(page);
  const visitedNumbers = visited.flatMap(tabNumbers);
  assert.deepEqual(visitedNumbers, visitedNumbers.map((_, index) => index + 1), `the menu skips a numeral: ${visited.join(" | ")}`);

  // The dictamen reads what is saved: «Vista previa» saves first what the editor started from.
  await page.getByRole("button", { name: "Vista previa" }).first().click();
  await page.waitForURL(/\/dictamen/, { timeout: 90_000 });
  assert.equal(documentSaves.length, 1, "«Vista previa» did not save what the editor shows");
  await page.waitForTimeout(8000);
  const printed = (await page.locator("body").innerText()).split("\n")
    .map((line) => /^\s*([IVXLC]+)\. /.exec(line)?.[1])
    .filter((numeral): numeral is string => Boolean(numeral))
    .map(fromRoman);
  // The pages render twice (the measuring copy and the pages): each numeral once.
  assert.deepEqual([...new Set(printed)], visitedNumbers, `menu ${visited.join(" | ")} vs dictamen ${[...new Set(printed)].join(",")}`);

  // Opened again, the editor starts from what was saved: the same menu, nothing pending.
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 90_000 });
  await page.locator("[data-section-strip] button", { hasText: "ENF. INGRESOS" }).first().click();
  await page.waitForTimeout(3000);
  assert.deepEqual(await tabs(page), visited);
  assert.notEqual(await saveState.getAttribute("data-save-state"), "pending");
  await context.close();
});
