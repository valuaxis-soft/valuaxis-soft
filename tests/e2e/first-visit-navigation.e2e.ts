/**
 * A valuation made from «Nuevo avalúo» with the default template (video 9.2):
 * the sections menu numbers the chapters as the dictamen prints them, with no
 * numeral missing, and visiting the calculation sections the first time is
 * not a change of the appraiser's: no «Cambios pendientes» and nothing saved.
 * «ENF. INGRESOS» writes its pages on opening (15 dic 2026; before, on its
 * first visit, which renumbered the conclusion from X–XII to XI–XIII), so its
 * chapter is numbered from the start and visiting it changes nothing.
 * «Vista previa» saves what the editor started from, so the dictamen and the
 * menu read the same numbers.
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

const origin = BASE_URL.replace("127.0.0.1", "localhost");

/** «Nuevo avalúo» with what the screen proposes, the base template of its class, open in the editor; and the document's saves from then on. */
async function newValuation(name: string) {
  const context = await browser!.newContext({ viewport: { width: 1512, height: 900 } });
  await context.addCookies([{ name: AUTH_SESSION_COOKIE, value: world.a.admin.token, url: origin }]);
  const page = await context.newPage();
  await page.addInitScript("globalThis.__name = (target) => target");
  const documentSaves: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "PUT" && /\/api\/avaluos\/[^/]+\/full$/.test(request.url())) documentSaves.push(request.url());
  });

  await page.goto(`${origin}/workspace?action=new`, { waitUntil: "load", timeout: 120_000 });
  // The form answers once hydrated: the template it proposes is chosen by then.
  await page.waitForFunction(() => Boolean(document.querySelector("[data-base-template] input:checked")), null, { timeout: 60_000 });
  await page.waitForTimeout(1000);
  await page.getByPlaceholder("Ej. Casa en Providencia").fill(name);
  await page.getByPlaceholder("Persona o empresa que lo solicita").fill("Cliente Inventado");
  await page.getByRole("button", { name: "Generar nuevo avalúo" }).click();
  await page.waitForURL(/\/workspace\?id=/, { timeout: 90_000 });
  const id = /id=([\w-]+)/.exec(page.url())![1];
  await page.locator("[data-section-strip] button", { hasText: "ENF. INGRESOS" }).first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(3000);
  return { context, page, id, documentSaves };
}

/** The numerals the dictamen prints at the start of a line, each once (the pages render twice: the measuring copy and the pages). */
async function printedNumerals(page: Page) {
  const printed = (await page.locator("body").innerText()).split("\n")
    .map((line) => /^\s*([IVXLC]+)\. /.exec(line)?.[1])
    .filter((numeral): numeral is string => Boolean(numeral))
    .map(fromRoman);
  return [...new Set(printed)];
}

test("a new valuation numbers its menu as its dictamen, and a first visit to the calculations changes nothing", { skip: SKIP, timeout: 300_000 }, async () => {
  const { context, page, id, documentSaves } = await newValuation("Casa inventada E2E");

  const opened = await tabs(page);
  const numbers = opened.flatMap(tabNumbers);
  assert.deepEqual(numbers, numbers.map((_, index) => index + 1), `the menu skips a numeral: ${opened.join(" | ")}`);
  // The income approach is in the dictamen from the start, without a visit to its section.
  assert.ok(opened.some((label) => /^[IVXLC]+\. ENF\. INGRESOS$/.test(label)), `«ENF. INGRESOS» has no numeral on opening: ${opened.join(" | ")}`);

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

  // Visiting renumbers nothing: the menu reads as on opening.
  const visited = await tabs(page);
  const visitedNumbers = visited.flatMap(tabNumbers);
  assert.deepEqual(visited, opened, "a first visit renumbered the menu");

  // The dictamen reads what is saved: «Vista previa» saves first what the editor started from.
  await page.getByRole("button", { name: "Vista previa" }).first().click();
  await page.waitForURL(/\/dictamen/, { timeout: 90_000 });
  assert.equal(documentSaves.length, 1, "«Vista previa» did not save what the editor shows");
  await page.waitForTimeout(8000);
  const printed = await printedNumerals(page);
  assert.deepEqual(printed, visitedNumbers, `menu ${visited.join(" | ")} vs dictamen ${printed.join(",")}`);

  // Opened again, the editor starts from what was saved: the same menu, nothing pending.
  await page.goto(`${origin}/workspace?id=${id}`, { waitUntil: "domcontentloaded", timeout: 90_000 });
  await page.locator("[data-section-strip] button", { hasText: "ENF. INGRESOS" }).first().click();
  await page.waitForTimeout(3000);
  assert.deepEqual(await tabs(page), visited);
  assert.notEqual(await saveState.getAttribute("data-save-state"), "pending");
  await context.close();
});

test("the income chapter prints in a new valuation whose income section was never visited", { skip: SKIP, timeout: 300_000 }, async () => {
  // 15 dic 2026 («que se muestre»): before, the chapter was missing from the menu's numbers and from the dictamen until the first visit.
  const { context, page, documentSaves } = await newValuation("Casa sin visitar ingresos E2E");
  const opened = await tabs(page);
  const numbers = opened.flatMap(tabNumbers);
  const income = opened.find((label) => / ENF\. INGRESOS$/.test(label));
  assert.ok(income && tabNumbers(income).length === 1, `«ENF. INGRESOS» has no numeral on opening: ${opened.join(" | ")}`);
  assert.deepEqual(documentSaves, [], "writing the income pages on opening saved the document");
  assert.notEqual(await page.locator("[data-save-state]").first().getAttribute("data-save-state"), "pending", "«Cambios pendientes» on opening");

  await page.getByRole("button", { name: "Vista previa" }).first().click();
  await page.waitForURL(/\/dictamen/, { timeout: 90_000 });
  await page.waitForTimeout(8000);
  await shot(page, "income-never-visited-dictamen");
  assert.deepEqual(await printedNumerals(page), numbers, `menu ${opened.join(" | ")} vs dictamen`);
  const chapter = new RegExp(`^\\s*${/^([IVXLC]+)\./.exec(income)![1]}\\. ENFOQUE DE INGRESOS\\s*$`, "m");
  assert.match(await page.locator("body").innerText(), chapter, "the dictamen does not print the income chapter with the menu's numeral");
  await context.close();
});
